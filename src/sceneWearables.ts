import { AvatarEquippedData, AvatarShape, engine, Entity, PlayerIdentityData } from '@dcl/sdk/ecs'
import { room } from './net/messages'
import { getShowEntity, isPerformer, PerformerState } from './net/state'

// Scene wearables: GLBs in the scene content, named `<name>_<category>.glb`, worn on a player's own
// rig through AvatarShape on that player's entity. Only the performer (net/state.ts → PERFORMER)
// wears a guitar (owner, 2026-12-12): every client finds the performer among the players in the
// scene and dresses them in their own profile outfit plus the guitar of the moment, which the
// performer picks and the server syncs (PerformerState). Everyone else keeps their own look.
// These files are copies of wearables/<name>/<name>.glb (that folder is in .dclignore).
export const GUITARS = {
  prs: 'assets/Wearables/green_prs_guitar_hands_wear.glb',
  ibanez: 'assets/Wearables/hollow_ibanez_guitar_hands_wear.glb',
  samick: 'assets/Wearables/samick_guitar_hands_wear.glb',
  ibanez7: 'assets/Wearables/ibanez7_guitar_hands_wear.glb',
  acoustic: 'assets/Wearables/acoustic_guitar_hands_wear.glb',
  bass: 'assets/Wearables/cort_bass_hands_wear.glb'
} as const
export type GuitarId = keyof typeof GUITARS

function isGuitarId(value: string): value is GuitarId {
  return value in GUITARS
}

// The performer's own pick, shown at once on their client while the server confirms it.
let localPick: { guitar: GuitarId | undefined; at: number } | null = null
const LOCAL_PICK_HOLD_MS = 5000

/** The guitar the performer wears right now (undefined: none). */
export function getGuitar(): GuitarId | undefined {
  if (localPick !== null && Date.now() - localPick.at < LOCAL_PICK_HOLD_MS) return localPick.guitar
  const show = getShowEntity()
  const synced = show === null ? 'prs' : PerformerState.getOrNull(show)?.guitar ?? 'prs'
  return isGuitarId(synced) ? synced : undefined
}

/** Performer only: changes the guitar for everyone (the server refuses it from anyone else). */
export function setGuitar(id: GuitarId | undefined) {
  localPick = { guitar: id, at: Date.now() }
  void room.send('performerGuitar', { guitar: id ?? '' })
}

/** The local player's wallet, lower-cased, once the Explorer has reported it. */
export function localAddress(): string | undefined {
  return PlayerIdentityData.getOrNull(engine.PlayerEntity)?.address.toLowerCase()
}

export function isLocalPerformer(): boolean {
  return isPerformer(localAddress())
}

/** The performer's avatar among the players in the scene (null: not here). */
export function findPerformer(): Entity | null {
  if (isLocalPerformer()) return engine.PlayerEntity
  for (const [entity, identity] of engine.getEntitiesWith(PlayerIdentityData)) {
    if (isPerformer(identity.address)) return entity
  }
  return null
}

export function setupSceneWearables() {
  let dressed: Entity | null = null
  let applied = ''
  engine.addSystem(() => {
    const performer = findPerformer()
    // Player entity ids are reused: a new player on the old id gets a fresh entity version and
    // none of the old AvatarShape, so nothing needs undoing when the performer leaves.
    if (performer !== dressed) {
      dressed = performer
      applied = ''
    }
    if (performer === null) return
    // The profile outfit arrives a few frames after the player does, and changes on a backpack save.
    const equipped = AvatarEquippedData.getOrNull(performer)
    if (!equipped) return
    const guitar = getGuitar()
    const key = `${guitar}|${equipped.wearableUrns.join(',')}`
    if (key === applied) return
    applied = key
    // A non-empty list replaces the whole profile outfit, so the profile items go first.
    // A later item wins its category: the guitar replaces any profile hands_wear.
    const wearables = guitar ? [...equipped.wearableUrns, GUITARS[guitar]] : [...equipped.wearableUrns]
    const shape = AvatarShape.getMutableOrNull(performer)
    if (shape) shape.wearables = wearables
    else AvatarShape.create(performer, { id: '', emotes: [], wearables })
  })
}
