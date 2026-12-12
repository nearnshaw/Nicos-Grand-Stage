import { engine, PlayerIdentityData } from '@dcl/sdk/ecs'
import { EnvVar } from '@dcl/sdk/server'
import { getRealm } from '~system/Runtime'
import { PERFORMER, WORLD_NAME } from '../net/state'

// Who the server accepts admin commands from. Server-only.
//
// The wallet of a message's sender (`context.from`) and of a CRDT write (`senderAddress`) is the one
// Decentraland's comms-gatekeeper authenticated, from the player's signed identity, when it let them
// into this World's scene room: a client cannot claim another wallet. Admins are:
//  - the owner (the performer's wallet);
//  - the wallets in the SHOW_ADMINS environment variable (comma or space separated), set with
//    `sdk-commands storage env set SHOW_ADMINS --value "0x…,0x…"` or the Environment tab at
//    decentraland.org/storage. Re-read every minute, so a change applies without republishing.
// The Admin Toolkit's own allow-list lives in comms-gatekeeper, which the server cannot query (a
// signed fetch from the server is refused there), so an admin added only there sees the panel but
// the server refuses their commands until they are also in SHOW_ADMINS.
// In the local preview everyone is an admin, as the Admin Toolkit itself treats them.

const ADDRESS = /^0x[0-9a-f]{40}$/
const ENV_REFRESH_SECONDS = 60

let extraAdmins = new Set<string>()
let preview = false
let realmName = ''
let realmKnown = false

export function isAddress(value: string): boolean {
  return ADDRESS.test(value.toLowerCase())
}

export function isPreviewServer(): boolean {
  return preview
}

export function isAdmin(address: string): boolean {
  const a = address.toLowerCase()
  if (!ADDRESS.test(a)) return false
  if (preview) return true
  return a === PERFORMER || extraAdmins.has(a)
}

/**
 * Whether this server runs in the owner's World. False only when the realm is known and is another
 * one (a copy of the scene published elsewhere); an unknown realm name is logged, not refused, so a
 * platform change in what the realm reports cannot switch off the chirp relay mid-show.
 */
export function isOwnWorld(): boolean {
  if (preview || !realmKnown || realmName === '') return true
  return realmName === WORLD_NAME
}

/** Whether `address` is a player the server currently sees in the scene. */
export function isInScene(address: string): boolean {
  const a = address.toLowerCase()
  for (const [, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (identity.address.toLowerCase() === a) return true
  }
  return false
}

async function refreshEnvAdmins() {
  const raw = await EnvVar.get('SHOW_ADMINS')
  const next = new Set<string>()
  for (const part of raw.split(/[\s,;]+/)) {
    const a = part.trim().toLowerCase()
    if (ADDRESS.test(a)) next.add(a)
    else if (a !== '') console.log(`[SERVER] SHOW_ADMINS: ignoring "${a}", not a wallet address`)
  }
  if (next.size !== extraAdmins.size || [...next].some((a) => !extraAdmins.has(a))) {
    console.log(`[SERVER] admins besides the owner: ${next.size === 0 ? 'none' : [...next].join(', ')}`)
  }
  extraAdmins = next
}

export async function initAdmins() {
  try {
    const { realmInfo } = await getRealm({})
    preview = realmInfo?.isPreview === true
    realmName = (realmInfo?.realmName ?? '').toLowerCase()
    realmKnown = true
    console.log(`[SERVER] realm "${realmName}"${preview ? ' (preview: everyone is an admin)' : ''}`)
    if (!isOwnWorld()) console.log(`[SERVER] not running in ${WORLD_NAME}: player chirp reports are refused`)
  } catch (e) {
    console.log(`[SERVER] could not read the realm: ${e}`)
  }

  await refreshEnvAdmins().catch((e) => console.log(`[SERVER] SHOW_ADMINS: ${e}`))
  let elapsed = 0
  engine.addSystem((dt: number) => {
    elapsed += dt
    if (elapsed < ENV_REFRESH_SECONDS) return
    elapsed = 0
    refreshEnvAdmins().catch((e) => console.log(`[SERVER] SHOW_ADMINS: ${e}`))
  })
}
