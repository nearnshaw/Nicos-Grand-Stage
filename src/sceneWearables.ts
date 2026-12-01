import { AvatarEquippedData, AvatarShape, engine } from '@dcl/sdk/ecs'

// Scene wearables: GLBs in the scene content, named `<name>_<category>.glb`, worn on the player's own rig
// through AvatarShape on the player entity. Local to this client, and only while this scene is current.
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

let guitar: GuitarId | undefined = 'prs'
let applied: string | undefined

export function getGuitar(): GuitarId | undefined {
  return guitar
}

/** Which guitar the local player wears; undefined takes it off. */
export function setGuitar(id: GuitarId | undefined) {
  guitar = id
}

export function setupSceneWearables() {
  engine.addSystem(() => {
    // the profile outfit arrives a few frames after the scene starts, and changes on a backpack save
    const equipped = AvatarEquippedData.getOrNull(engine.PlayerEntity)
    if (!equipped) return
    const key = `${guitar}|${equipped.wearableUrns.join(',')}`
    if (key === applied) return
    applied = key
    // A non-empty list replaces the whole profile outfit, so the profile items go first.
    // A later item wins its category: the guitar replaces any profile hands_wear.
    const shape = AvatarShape.getMutableOrNull(engine.PlayerEntity)
    const wearables = guitar ? [...equipped.wearableUrns, GUITARS[guitar]] : [...equipped.wearableUrns]
    if (shape) shape.wearables = wearables
    else AvatarShape.create(engine.PlayerEntity, { id: '', emotes: [], wearables })
  })
}
