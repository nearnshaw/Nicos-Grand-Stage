import {
  engine,
  Entity,
  GltfContainer,
  MeshCollider,
  MeshRenderer,
  ParticleSystem,
  PBGltfContainer,
  PBMeshCollider,
  PBMeshRenderer,
  PBParticleSystem,
  Transform
} from '@dcl/sdk/ecs'
import { DEFAULT_EFFECTS, getAppliedEffects } from './effects'
import { songRun } from './show'

// The surroundings before the show (owner, 2026-12-04: the scene was too empty around the pier).
// Everything is drawn in the Creator Hub, under the "Surroundings" entity, so it can be edited there:
//  - "Forest": the meadow, the hills along the scene's edges, the pine groves and rocks. Shown
//    before the show, and through Pause for a Little While and 5 años después (owner: keep the
//    forest for those two songs).
//  - "Preshow Lights": the string lights across the audience area (assets/Models/preshow/
//    festoon-row.glb, made by tools/make-festoon.py) and the fireflies beside the pier. Before the
//    show only.
//  - "Terrain": the ground around the pier, with its body of water to the right of the stage
//    (owner, 2026-12-26). Part of the venue itself: shown before the show and through every song
//    except Chan Chan and Demasiado, whose scenery (the desert road, the monoliths) takes its place.
// "Before the show" is no song armed or playing and the default look applied: arming or starting
// any song clears it at once, and so does an admin effect toggled by hand. A song that ends keeps
// its final look, so this stays away until the stage is stopped back to the default.
//
// Hidden parts lose their models, meshes, colliders and particles entirely: merely hidden, they
// would still cast shadows on the songs' scenery and the water.
// What they had in the editor is kept and put back when they show again.

const FOREST_SONGS = ['pause-for-a-little-while', '5-anos-despues']
const TERRAIN_OFF_SONGS = ['chan-chan', 'demasiado']

type Part = {
  entity: Entity
  gltf?: PBGltfContainer
  mesh?: PBMeshRenderer
  collider?: PBMeshCollider
  particles?: PBParticleSystem
}
type Group = { name: string; parts: Part[] | null; shown: boolean | null }

const forest: Group = { name: 'Forest', parts: null, shown: null }
const lights: Group = { name: 'Preshow Lights', parts: null, shown: null }
const terrain: Group = { name: 'Terrain', parts: null, shown: null }

let lastSong: string | null = null // the song armed or played last, until the stage is reset

// A plain, writable copy of a component value as the editor set it.
function copy<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function isUnder(entity: Entity, group: Entity): boolean {
  let parent = Transform.getOrNull(entity)?.parent
  for (let depth = 0; parent !== undefined && parent !== engine.RootEntity && depth < 16; depth++) {
    if (parent === group) return true
    parent = Transform.getOrNull(parent)?.parent
  }
  return false
}

// The group's parts, as the editor made them. Null until the scene's composite is loaded.
function collect(group: Group): Part[] | null {
  if (group.parts !== null) return group.parts
  const root = engine.getEntityOrNullByName(group.name)
  if (root === null) return null
  const parts: Part[] = []
  for (const [entity] of engine.getEntitiesWith(Transform)) {
    if (!isUnder(entity, root)) continue
    parts.push({
      entity,
      gltf: GltfContainer.has(entity) ? copy<PBGltfContainer>(GltfContainer.get(entity)) : undefined,
      mesh: MeshRenderer.has(entity) ? copy<PBMeshRenderer>(MeshRenderer.get(entity)) : undefined,
      collider: MeshCollider.has(entity) ? copy<PBMeshCollider>(MeshCollider.get(entity)) : undefined,
      particles: ParticleSystem.has(entity) ? copy<PBParticleSystem>(ParticleSystem.get(entity)) : undefined
    })
  }
  group.parts = parts
  return parts
}

function setShown(group: Group, show: boolean) {
  const parts = collect(group)
  if (parts === null || show === group.shown) return
  group.shown = show
  for (const p of parts) {
    if (show) {
      if (p.gltf) GltfContainer.createOrReplace(p.entity, p.gltf)
      if (p.mesh) MeshRenderer.createOrReplace(p.entity, p.mesh)
      if (p.collider) MeshCollider.createOrReplace(p.entity, p.collider)
      if (p.particles) ParticleSystem.createOrReplace(p.entity, p.particles)
    } else {
      GltfContainer.deleteFrom(p.entity)
      MeshRenderer.deleteFrom(p.entity)
      MeshCollider.deleteFrom(p.entity)
      ParticleSystem.deleteFrom(p.entity) // removed rather than paused, so the ones in the air go too
    }
  }
}

function isDefaultLook(): boolean {
  const applied = getAppliedEffects()
  return applied.length === DEFAULT_EFFECTS.length && DEFAULT_EFFECTS.every((id) => applied.includes(id))
}

export function setupPreshow() {
  engine.addSystem(() => {
    const preshow = songRun.phase === 'idle' && isDefaultLook()
    if (songRun.song !== null) lastSong = songRun.song.id
    if (preshow) lastSong = null
    setShown(lights, preshow)
    setShown(forest, preshow || (lastSong !== null && FOREST_SONGS.includes(lastSong)))
    setShown(terrain, lastSong === null || !TERRAIN_OFF_SONGS.includes(lastSong))
  })
}
