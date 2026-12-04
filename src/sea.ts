import { ColliderLayer, engine, Entity, Material, MaterialTransparencyMode, MeshCollider, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { FLOOR_Y, SCENE_BOUNDS } from './venue'

// The sea around the venue (the "Sea" Water Plane Smart Item, over the whole scene), only for the
// songs that want it (owner: Luna Roja; the other songs have no water).
//  - 'sea' (effect): the outer ground lifts away and the water around the pier shows. Without it,
//    solid ground at floor height covers everything around the pier (the venue as it was before the
//    sea), so other songs' scenery, like Demasiado's monoliths, stands on land wherever it likes.
//  - Waves: left at the Water Plane's own scale (~13.5 m per repeat, its script keeps them that size
//    in the scene however big the water is). Owner: a bigger sea has more waves, not bigger ones.
//  - Surface: glossy but not mirror-smooth, so the moonlight's shine spreads into a wider path on
//    the water rather than a thin line (owner: the reflection was oddly slim). Not metallic, dark
//    blue instead of the item's teal: a metallic surface tints its shine with its own color, which
//    turned the moon's red reflection white-cyan (owner: the reflection is white); a non-metallic
//    one shines in the light's own color. (Tried rougher and half-metallic: the shine vanished.)
//  - Nobody goes in the water (owner): while the sea shows, invisible walls line the pier's edges,
//    and anyone who still ends up below the floor over the sea is put back on the nearest edge.
//  - 'sea-day' (effect): a daytime Mediterranean blue for Tossa de Mar's afternoon, instead of the
//    moonlit songs' dark blue. Still not metallic, so the sun's shine on it stays the sun's color.
//    Opaque, so the glints of src/show/tossa.ts draw on top of it.
//  - 'venue-walls' (effect): the same walls on land, so players stay on the pier and cannot walk
//    out to the scenery around it (owner, Resistiendo: the eyes and tentacles in the dark). Anyone
//    already out there when they come up is put back on the nearest edge.

const LAYERS = ['Water Layer 1', 'Water Layer 2', 'Water Layer 3', 'Water Layer 4', 'Water Layer 5']
const ROUGHNESS = 0.22
const METALLIC = 0
const ALBEDO = { r: 0.04, g: 0.07, b: 0.11, a: 0.7 }
const DAY_ALBEDO = { r: 0.01, g: 0.12, b: 0.24, a: 1 }
// By day the top layer is drawn opaque: as a blended surface the whole sea sorts in front of the
// sun's glitter (one particle system, sorted as a whole) and hid every glint over the water.
const TOP_LAYER = 'Water Layer 1'
let topLayerMode: MaterialTransparencyMode | undefined | null = null // the item's own, before day
const CHECK_EVERY = 2 // seconds
const RESCUE_EVERY = 0.5

// The pier: the audience area (ramp included, z 0–10) and the terrace behind the stage, one strip
// (Venue Ground, Venue Ramp and Venue Terrace in the editor).
const PIER = { x0: 40, x1: 88, z0: 0, z1: 96 }
const BOUNDS = SCENE_BOUNDS
// Everything else, as solid ground at floor height while there is no sea.
const OUTER_GROUND = [
  { x0: BOUNDS.x0, x1: PIER.x0, z0: BOUNDS.z0, z1: BOUNDS.z1 },
  { x0: PIER.x1, x1: BOUNDS.x1, z0: BOUNDS.z0, z1: BOUNDS.z1 },
  { x0: PIER.x0, x1: PIER.x1, z0: PIER.z1, z1: BOUNDS.z1 }
]
const GROUND_BOTTOM = -0.6 // just under the water's surface layers
const GROUND_COLOR = Color4.create(0.16, 0.15, 0.15, 1) // as the Venue Ground
const WALL = 0.4 // thickness, just outside the edge
const WALL_TOP = FLOOR_Y + 10 // well above a jump
// Every edge of the pier that faces the sea (the south end, at the scene's edge, stays open).
const WALLS = [
  { x0: PIER.x0 - WALL, x1: PIER.x0, z0: PIER.z0, z1: PIER.z1 + WALL },
  { x0: PIER.x1, x1: PIER.x1 + WALL, z0: PIER.z0, z1: PIER.z1 + WALL },
  { x0: PIER.x0, x1: PIER.x1, z0: PIER.z1, z1: PIER.z1 + WALL }
]

const ground: Entity[] = []
const walls: Entity[] = []
let seaOpen = false
let day = false
let surfaceDue = false
let wallsOn = false
let applied: boolean | null = null
let wallsApplied: boolean | null = null

export function setSea(open: boolean) {
  seaOpen = open
}

export function setSeaDay(on: boolean) {
  if (on === day) return
  day = on
  surfaceDue = true
}

export function setVenueWalls(on: boolean) {
  wallsOn = on
}

function onPier(x: number, z: number, margin = 0): boolean {
  return x >= PIER.x0 - margin && x <= PIER.x1 + margin && z >= PIER.z0 - margin && z <= PIER.z1 + margin
}

// The nearest point on the pier, a metre in from its edge.
function nearestPier(x: number, z: number): Vector3 {
  const px = Math.max(PIER.x0 + 1, Math.min(PIER.x1 - 1, x))
  const pz = Math.max(PIER.z0 + 1, Math.min(PIER.z1 - 1, z))
  return Vector3.create(px, FLOOR_Y + 0.2, pz)
}

function box(r: { x0: number; x1: number; z0: number; z1: number }, y0: number, y1: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, {
    position: Vector3.create((r.x0 + r.x1) / 2, (y0 + y1) / 2, (r.z0 + r.z1) / 2),
    scale: Vector3.create(r.x1 - r.x0, y1 - y0, r.z1 - r.z0)
  })
  return e
}

function apply() {
  const walled = seaOpen || wallsOn
  if (walled !== wallsApplied) {
    wallsApplied = walled
    for (const e of walls) {
      if (walled) MeshCollider.setBox(e, ColliderLayer.CL_PHYSICS)
      else MeshCollider.deleteFrom(e)
    }
  }
  if (applied === seaOpen) return
  applied = seaOpen
  // The meshes go entirely while the sea shows: merely hidden, they still cast shadows over the
  // water beneath them, and water in shadow loses the moonlight's shine.
  for (const e of ground) {
    if (seaOpen) {
      MeshRenderer.deleteFrom(e)
      MeshCollider.deleteFrom(e)
    } else {
      MeshRenderer.setBox(e)
      MeshCollider.setBox(e)
    }
  }
}

function fitSurface() {
  LAYERS.forEach((name) => {
    const e = engine.getEntityOrNullByName(name)
    if (e === null) return
    const m = Material.getMutableOrNull(e)
    if (m?.material?.$case !== 'pbr') return
    const pbr = m.material.pbr
    if (pbr.roughness !== ROUGHNESS) pbr.roughness = ROUGHNESS
    if (pbr.metallic !== METALLIC) pbr.metallic = METALLIC
    const want = day ? DAY_ALBEDO : ALBEDO
    const c = pbr.albedoColor
    if (c === undefined || c.r !== want.r || c.g !== want.g || c.b !== want.b || c.a !== want.a) pbr.albedoColor = { ...want }
    if (name !== TOP_LAYER) return
    if (topLayerMode === null) topLayerMode = pbr.transparencyMode
    const mode = day ? MaterialTransparencyMode.MTM_OPAQUE : topLayerMode
    if (pbr.transparencyMode !== mode) pbr.transparencyMode = mode
  })
}

function rescue() {
  if (!seaOpen && !wallsOn) return
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  if (p === undefined) return
  const inside = p.x > BOUNDS.x0 && p.x < BOUNDS.x1 && p.z > BOUNDS.z0 && p.z < BOUNDS.z1
  if (!inside || onPier(p.x, p.z)) return
  // Over the sea: once they are below the floor. On land: anyone off the pier, past its walls.
  if (seaOpen && p.y > FLOOR_Y - 0.3) return
  if (!seaOpen && onPier(p.x, p.z, WALL + 0.5)) return
  void movePlayerTo({ newRelativePosition: nearestPier(p.x, p.z) })
}

export function setupSea() {
  for (const r of OUTER_GROUND) {
    const e = box(r, GROUND_BOTTOM, FLOOR_Y)
    // The ground casts no shadows: nothing lies below it, and the Forest's meadow planes sit just above it.
    Material.setPbrMaterial(e, { albedoColor: GROUND_COLOR, metallic: 0, roughness: 1, castShadows: false })
    ground.push(e)
  }
  for (const w of WALLS) walls.push(box(w, -1, WALL_TOP))
  apply()

  let sinceSurface = CHECK_EVERY
  let sinceRescue = 0
  engine.addSystem((dt: number) => {
    apply()
    sinceSurface += dt
    if (sinceSurface >= CHECK_EVERY || surfaceDue) {
      sinceSurface = 0
      surfaceDue = false
      fitSurface()
    }
    sinceRescue += dt
    if (sinceRescue >= RESCUE_EVERY) {
      sinceRescue = 0
      rescue()
    }
  })
}
