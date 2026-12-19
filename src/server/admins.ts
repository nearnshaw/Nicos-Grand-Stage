import { engine, PlayerIdentityData, timers } from '@dcl/sdk/ecs'
import { getRealm, getSceneInformation } from '~system/Runtime'
import { room } from '../net/messages'
import { PERFORMER, WORLD_NAME } from '../net/state'

// Who the server accepts admin commands from. Server-only.
//
// The wallet of a message's sender (`context.from`) and of a CRDT write (`senderAddress`) is the one
// Decentraland's comms-gatekeeper authenticated, from the player's signed identity, when it let them
// into this World's scene room: a client cannot claim another wallet. Admins are:
//  - the owner (the performer's wallet);
//  - the Admin Toolkit's admins: the list its Moderation panel manages, kept by comms-gatekeeper.
// In the local preview everyone is an admin, as the Admin Toolkit itself treats them.
//
// How the server gets the toolkit's list: comms-gatekeeper's /scene-admin answers only a request
// signed by a player, and the server's own signed fetch is signed by a scene identity it refuses.
// So a client signs that request and hands over the headers (net/adminList.ts), and the server
// makes the call itself. The list comes from comms-gatekeeper, not from the client, so any player's
// signature will do and none can add itself. comms-gatekeeper picks whose list to answer with from
// the parcel and realm in the signed metadata, so the server checks those name this World: a
// signature for another World, where the sender is an admin, would hand over that World's list.
// The URL is checked too, since the signature does not cover the host.
//
// The list is trusted for LIST_TTL_MS. Once it is older, the server asks the room for fresh headers
// every REQUEST_INTERVAL_MS (they carry a timestamp, so they cannot be kept for later), and keeps
// using the old list meanwhile. An admin added in the panel counts here within about LIST_TTL_MS;
// until the first list arrives, after the first player joins, only the owner is an admin.

const ADDRESS = /^0x[0-9a-f]{40}$/
const SCENE_ADMIN_URL = /^https:\/\/comms-gatekeeper\.decentraland\.(org|zone)\/scene-admin$/
const LIST_TTL_MS = 5 * 60_000
const REQUEST_INTERVAL_MS = 30_000
const FETCH_TIMEOUT_MS = 10_000

let toolkitAdmins = new Set<string>()
let listFetchedAt = 0
let fetching = false
let sceneParcels = new Set<string>()
let preview = false
let realmName = ''
let realmKnown = false

export function isAddress(value: string): boolean {
  return ADDRESS.test(value.toLowerCase())
}

export function isPreviewServer(): boolean {
  return preview
}

/** Synchronous, so validators could call it too: it reads the last list fetched. */
export function isAdmin(address: string): boolean {
  const a = address.toLowerCase()
  if (!ADDRESS.test(a)) return false
  if (preview) return true
  return a === PERFORMER || toolkitAdmins.has(a)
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

function isListStale(): boolean {
  return Date.now() - listFetchedAt >= LIST_TTL_MS
}

/** The World whose list we want: the one this server runs in, or the owner's while that is unknown. */
function thisWorld(): string {
  return realmKnown && realmName !== '' ? realmName : WORLD_NAME
}

/** The x-identity-* headers of an offer, lower-cased, or null when there are none. */
function parseAuthHeaders(json: string): Record<string, string> | null {
  try {
    const parsed = JSON.parse(json) as unknown
    if (parsed === null || typeof parsed !== 'object') return null
    const headers: Record<string, string> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (/^x-identity-/i.test(key) && typeof value === 'string') headers[key.toLowerCase()] = value
    }
    return Object.keys(headers).length > 0 ? headers : null
  } catch (_) {
    return null
  }
}

/** Whether the signed metadata asks for this World's list: one of its parcels, in this World. */
function signedForThisWorld(headers: Record<string, string>): boolean {
  try {
    const meta = JSON.parse(headers['x-identity-metadata'] ?? '') as {
      parcel?: unknown
      realm?: { hostname?: unknown; serverName?: unknown }
    }
    const parcel = typeof meta.parcel === 'string' ? meta.parcel.replace(/\s/g, '') : ''
    const hostname = typeof meta.realm?.hostname === 'string' ? meta.realm.hostname.toLowerCase() : ''
    const serverName = typeof meta.realm?.serverName === 'string' ? meta.realm.serverName.toLowerCase() : ''
    return sceneParcels.has(parcel) && hostname.includes('worlds-content-server') && serverName === thisWorld()
  } catch (_) {
    return false
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = timers.setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms)
    promise.then(
      (value) => {
        timers.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        timers.clearTimeout(timer)
        reject(error)
      }
    )
  })
}

async function fetchToolkitAdmins(url: string, headers: Record<string, string>): Promise<Set<string> | null> {
  const response = await fetch(url, { method: 'GET', headers })
  const body = await response.text()
  if (!response.ok) {
    console.log(`[SERVER] admin list: comms-gatekeeper answered ${response.status}: ${body.slice(0, 200)}`)
    return null
  }
  // [{ admin, name, canBeRemoved }], as the Admin Toolkit's getSceneAdmins() reads it.
  const rows = JSON.parse(body || '[]') as unknown
  if (!Array.isArray(rows)) {
    console.log('[SERVER] admin list: comms-gatekeeper did not answer with a list')
    return null
  }
  const next = new Set<string>()
  for (const row of rows as { admin?: unknown }[]) {
    const a = typeof row?.admin === 'string' ? row.admin.trim().toLowerCase() : ''
    if (ADDRESS.test(a)) next.add(a)
  }
  return next
}

async function onOffer(url: string, authHeaders: string, from: string) {
  if (preview || fetching || !isListStale()) return
  if (!SCENE_ADMIN_URL.test(url)) {
    console.log(`[SERVER] admin list: refused an offer from ${from} for ${url.slice(0, 120)}`)
    return
  }
  const headers = parseAuthHeaders(authHeaders)
  if (headers === null) {
    console.log(`[SERVER] admin list: refused an offer from ${from} without identity headers`)
    return
  }
  if (!signedForThisWorld(headers)) {
    console.log(`[SERVER] admin list: refused an offer from ${from} signed for another scene`)
    return
  }

  fetching = true
  try {
    const next = await withTimeout(fetchToolkitAdmins(url, headers), FETCH_TIMEOUT_MS)
    if (next === null) return
    const changed = next.size !== toolkitAdmins.size || [...next].some((a) => !toolkitAdmins.has(a))
    toolkitAdmins = next
    listFetchedAt = Date.now()
    if (changed) {
      console.log(`[SERVER] Admin Toolkit admins: ${next.size === 0 ? 'none' : [...next].join(', ')}`)
    }
  } catch (e) {
    console.log(`[SERVER] admin list: could not read it: ${e}`)
  } finally {
    fetching = false
  }
}

async function readSceneParcels() {
  const { metadataJson } = await getSceneInformation({})
  const parcels = (JSON.parse(metadataJson) as { scene?: { parcels?: unknown } }).scene?.parcels
  sceneParcels = new Set(
    Array.isArray(parcels) ? parcels.filter((p): p is string => typeof p === 'string').map((p) => p.replace(/\s/g, '')) : []
  )
  if (sceneParcels.size === 0) console.log('[SERVER] admin list: no parcels in the scene metadata; offers will be refused')
}

export async function initAdmins() {
  room.onMessage('adminHeaders', (data, context) => {
    if (!context) return
    onOffer(data.url, data.authHeaders, context.from.toLowerCase()).catch((e) =>
      console.log(`[SERVER] admin list: ${e}`)
    )
  })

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

  await readSceneParcels().catch((e) => console.log(`[SERVER] admin list: could not read the scene parcels: ${e}`))

  let elapsed = 0
  engine.addSystem((dt: number) => {
    elapsed += dt * 1000
    if (elapsed < REQUEST_INTERVAL_MS) return
    elapsed = 0
    if (!preview && !fetching && isListStale()) void room.send('adminHeadersWanted', {})
  })
}
