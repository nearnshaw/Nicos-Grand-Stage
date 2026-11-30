import {
  ColliderLayer,
  engine,
  Entity,
  GltfContainer,
  Material,
  MeshCollider,
  MeshRenderer,
  TextureMovementType,
  TextureWrapMode,
  Transform,
  Tween,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { FLOOR_Y } from '../venue'
import { getSongBeat } from './show'

// Chan Chan's desert road. Everything here is created once at scene start, hidden, and shown by the
// show effects (effects.ts): 'desert' shows the set, 'road-moving' runs the conveyor, 'wind' blows
// debris across. Code-made entities only, so nothing here fights the editor's own layout.
//
// While the desert is on, players are kept on the road (owner): invisible walls stand along both
// road edges, and anyone outside the road is moved back to the middle of it (checked when the
// desert starts and twice a second after, so late arrivals and edge cases are caught too).
//
// The strip under the stage and the audience (road + shoulders) stays in place but its textures
// scroll, so it reads as the road we are driving on. Both sides slide toward the audience (-z) like
// a conveyor. The scrolling is a continuous texture tween run by the renderer every display frame;
// scene code only sends a new speed when it changes. (It used to rewrite the materials' offset from
// a system, which looked smooth in preview but jumped in the published scene, where the scene's
// tick rate drops and gets uneven.) The road is locked to the song's tempo: it covers METERS_PER_BEAT each beat, a
// telephone pole passes every bar, and on every beat a new prop pops up on the horizon on each side
// (props that reach the near end wait to be popped up again).

const SIZE = 128 // scene is 8x8 parcels
const STRIP_X0 = 44 // centre strip: road plus sand shoulders
const STRIP_X1 = 84
const ROAD_X0 = 52 // asphalt, as wide as the stage
const ROAD_X1 = 76
const Z_MIN = 2 // props travel between these, inside the scene bounds
const Z_MAX = 126
const FADE = 8 // metres at the near end over which props shrink out

const METERS_PER_BEAT = 7 // road speed = this × beats per second (118.5 BPM → 13.8 m/s)
const DEFAULT_BPM = 118 // when no song with a known tempo is running (e.g. effects toggled by hand)
const SPEED_EASE = 0.7 // per second: how quickly the road speeds up / slows down
const SPEED_RESEND = 0.03 // re-send the ground scroll tweens when speed drifts by this share of cruise
const SAND_TILE = 14 // metres of sand per texture repeat (2 beats)
const ROAD_TILE = ROAD_X1 - ROAD_X0 // the road texture is square: one repeat per road width
const POP_TIME = 0.35 // seconds of the pop-up animation
const POPS_PER_BEAT = 1 // per side

const SAND_TEXTURE = 'assets/Images/desert-sand.png'
const ROAD_TEXTURE = 'assets/Images/desert-road-3.png'

type PropKind = { src: string; scale: [number, number]; squashY?: number; weight: number }

const PROPS: PropKind[] = [
  { src: 'assets/asset-packs/cactus_1/Cactus 1.glb', scale: [0.9, 1.5], weight: 3 },
  { src: 'assets/asset-packs/cactus_2/Cactus 2.glb', scale: [0.9, 1.4], weight: 3 },
  { src: 'assets/asset-packs/cactus_3/Cactus 3.glb', scale: [0.9, 1.5], weight: 3 },
  { src: 'assets/asset-packs/cactus_4/Cactus 4.glb', scale: [1.0, 1.6], weight: 2 },
  { src: 'assets/asset-packs/desert_cactus/desert_cactus/desert_cactus.glb', scale: [4, 6.5], weight: 2 },
  { src: 'assets/asset-packs/big_rock/RockLarge_01/RockLarge_01.glb', scale: [1.5, 4], weight: 3 },
  { src: 'assets/asset-packs/rock_cluster/Rock_Patch_02/Rock_Patch_02.glb', scale: [3, 5], weight: 2 },
  { src: 'assets/asset-packs/medium_sand_dune/SandPatchMedium_01/SandPatchMedium_01.glb', scale: [4, 9], squashY: 0.6, weight: 3 },
  { src: 'assets/asset-packs/mysterious_dead_tree/Tree_Dead_04/Tree_Dead_04.glb', scale: [0.9, 1.3], weight: 1 }
]
const POLE = 'assets/asset-packs/telephone_pole_1/Telephone_Pole_1.glb'
const POLE_SPACING = METERS_PER_BEAT * 4 // one pole passes per bar
const POLE_COUNT = Math.floor((Z_MAX - Z_MIN) / POLE_SPACING)
const PROPS_PER_SIDE = 26

type Mover = {
  entity: Entity
  x: number
  z: number
  scale: Vector3
  side: -1 | 1
  pole: boolean
  rotY: number
  waiting: boolean // reached the near end, hidden until the next pop-up
  born: number // clock time of its pop-up, -1 if it was placed without one
}
type Debris = { entity: Entity; x: number; y: number; z: number; vx: number; phase: number; spin: number; size: Vector3; roll: boolean }

const movers: Mover[] = []
const debris: Debris[] = []
const sandPlanes: Entity[] = []
const staticParts: Entity[] = []

const walls: Entity[] = []
const WALL_HEIGHT = 20
const ROAD_CENTER_X = (ROAD_X0 + ROAD_X1) / 2
const STAGE_FRONT_Z = 79 // the stage platform runs z 80-86 across the full road width
const STAGE_BACK_Z = 87
const STAGE_LOOK_AT = Vector3.create(ROAD_CENTER_X, FLOOR_Y + 6, 86)
const KEEP_CHECK = 0.5 // seconds between position checks

let desertOn = false
let sinceKeepCheck = 0
let windOn = false
let moving = false
let speed = 0
let sentSpeed = 0 // ground scroll speed (m/s) the texture tweens are running at
let clock = 0
let freeBeat = 0 // beat counter when no song tempo is known
let lastBeat = -1

function rand(a: number, b: number) {
  return a + Math.random() * (b - a)
}

function pickProp(): PropKind {
  const total = PROPS.reduce((s, p) => s + p.weight, 0)
  let r = Math.random() * total
  for (const p of PROPS) {
    r -= p.weight
    if (r <= 0) return p
  }
  return PROPS[0]
}

function sideX(side: -1 | 1): number {
  return side < 0 ? rand(3, STRIP_X0 - 4) : rand(STRIP_X1 + 4, SIZE - 3)
}

// tileX / tileZ: texture repeats across / along the plane; along z one repeat is SIZE / tileZ metres.
function flatPlane(x0: number, x1: number, texture: string, tileX: number, tileZ: number, y: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, {
    position: Vector3.create((x0 + x1) / 2, FLOOR_Y + y, SIZE / 2),
    rotation: Quaternion.fromEulerDegrees(90, 0, 0),
    scale: Vector3.create(x1 - x0, SIZE, 1)
  })
  MeshRenderer.setPlane(e)
  Material.setPbrMaterial(e, {
    texture: Material.Texture.Common({
      src: texture,
      wrapMode: TextureWrapMode.TWM_REPEAT,
      tiling: { x: tileX, y: tileZ },
      offset: { x: 0, y: 0 }
    }),
    roughness: 1,
    metallic: 0,
    specularIntensity: 0
  })
  VisibilityComponent.create(e, { visible: false })
  grounds.push({ entity: e, metersPerRepeat: SIZE / tileZ })
  return e
}

type Ground = { entity: Entity; metersPerRepeat: number }
const grounds: Ground[] = []

// Scrolls every ground plane toward the audience at `metersPerSecond`. A re-sent continuous
// texture tween starts from the material's current offset, so changing speed does not jump.
function setGroundSpeed(metersPerSecond: number) {
  sentSpeed = metersPerSecond
  for (const g of grounds) {
    Tween.setTextureMoveContinuous(g.entity, Vector2.create(0, 1), metersPerSecond / g.metersPerRepeat, TextureMovementType.TMT_OFFSET)
  }
}

function placeMover(m: Mover, z: number, fresh: boolean) {
  m.z = z
  if (fresh && !m.pole) {
    const kind = pickProp()
    const s = rand(kind.scale[0], kind.scale[1])
    m.scale = Vector3.create(s, s * (kind.squashY ?? 1), s)
    m.x = sideX(m.side)
    m.rotY = rand(0, 360)
    GltfContainer.createOrReplace(m.entity, { src: kind.src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  }
}

// 0 → overshoot → 1 over POP_TIME.
function popScale(age: number): number {
  if (age < 0) return 1
  const t = Math.min(1, age / POP_TIME)
  return t < 0.45 ? (1.25 * t) / 0.45 : 1.25 - 0.25 * ((t - 0.45) / 0.55)
}

function writeMover(m: Mover) {
  // Pop up at the far end, shrink out at the near end. Poles fade in at the far end instead.
  const near = Math.max(0, Math.min(1, (m.z - Z_MIN) / FADE))
  const far = m.pole ? Math.max(0, Math.min(1, (Z_MAX - m.z) / FADE)) : 1
  const k = m.waiting ? 0 : Math.min(near, far) * (m.born >= 0 ? popScale(clock - m.born) : 1)
  Transform.createOrReplace(m.entity, {
    position: Vector3.create(m.x, FLOOR_Y, m.z),
    rotation: Quaternion.fromEulerDegrees(0, m.rotY, 0),
    scale: Vector3.scale(m.scale, k)
  })
}

function createMovers() {
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < PROPS_PER_SIDE; i++) {
      const m: Mover = { entity: engine.addEntity(), x: 0, z: 0, scale: Vector3.One(), side, pole: false, rotY: 0, waiting: false, born: -1 }
      placeMover(m, Z_MIN + ((i + Math.random()) / PROPS_PER_SIDE) * (Z_MAX - Z_MIN), true)
      VisibilityComponent.create(m.entity, { visible: false })
      writeMover(m)
      movers.push(m)
    }
    // Telephone poles: a regular row just outside the shoulder, the strongest sense of speed.
    for (let i = 0; i < POLE_COUNT; i++) {
      const m: Mover = {
        entity: engine.addEntity(),
        x: side < 0 ? STRIP_X0 - 2 : STRIP_X1 + 2,
        z: Z_MIN + 4 + i * POLE_SPACING,
        scale: Vector3.create(1.7, 1.7, 1.7),
        side,
        pole: true,
        rotY: side < 0 ? 0 : 180,
        waiting: false,
        born: -1
      }
      GltfContainer.create(m.entity, { src: POLE, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
      VisibilityComponent.create(m.entity, { visible: false })
      writeMover(m)
      movers.push(m)
    }
  }
}

const DEBRIS_COUNT = 40
const TUMBLEWEEDS = 12

function resetDebris(d: Debris, anywhere: boolean) {
  d.x = anywhere ? rand(0, SIZE) : rand(-6, 0)
  d.z = rand(Z_MIN, Z_MAX)
  d.y = FLOOR_Y + (d.roll ? d.size.y / 2 : rand(1, 14))
  d.vx = d.roll ? rand(8, 13) : rand(12, 22)
  d.phase = rand(0, Math.PI * 2)
}

function createDebris() {
  for (let i = 0; i < DEBRIS_COUNT; i++) {
    const roll = i < TUMBLEWEEDS
    const e = engine.addEntity()
    const s = rand(0.7, 1.4)
    const size = roll ? Vector3.create(s, s * 0.85, s) : Vector3.create(rand(0.3, 0.7), 0.04, rand(0.2, 0.5))
    if (roll) {
      MeshRenderer.setSphere(e)
      Material.setPbrMaterial(e, { albedoColor: Color4.create(0.42, 0.3, 0.17, 1), roughness: 1, metallic: 0 })
    } else {
      MeshRenderer.setBox(e)
      const tone = rand(0.35, 0.7)
      Material.setPbrMaterial(e, { albedoColor: Color4.create(tone, tone * 0.8, tone * 0.5, 1), roughness: 1, metallic: 0 })
    }
    const d: Debris = { entity: e, x: 0, y: 0, z: 0, vx: 0, phase: 0, spin: rand(2, 7), size, roll }
    resetDebris(d, true)
    Transform.create(e, { position: Vector3.create(d.x, d.y, d.z), scale: size })
    VisibilityComponent.create(e, { visible: false })
    debris.push(d)
  }
}

function setVisible(entities: Entity[], visible: boolean) {
  for (const e of entities) VisibilityComponent.createOrReplace(e, { visible })
}

// The player's own avatar only: every client keeps its own player on the road.
function keepPlayerOnRoad() {
  const pos = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!pos) return
  const inScene = pos.x >= 0 && pos.x <= SIZE && pos.z >= 0 && pos.z <= SIZE
  const onRoad = pos.x >= ROAD_X0 + 0.3 && pos.x <= ROAD_X1 - 0.3
  if (!inScene || onRoad) return
  // Middle of the road at the same distance along it; beside the stage, step in front of it.
  let z = Math.max(Z_MIN, Math.min(Z_MAX, pos.z))
  if (z > STAGE_FRONT_Z && z < STAGE_BACK_Z) z = STAGE_FRONT_Z - 2
  void movePlayerTo({ newRelativePosition: Vector3.create(ROAD_CENTER_X, FLOOR_Y + 0.2, z), cameraTarget: STAGE_LOOK_AT })
}

function setWalls(on: boolean) {
  for (const w of walls) {
    if (on) MeshCollider.setBox(w, ColliderLayer.CL_PHYSICS)
    else MeshCollider.deleteFrom(w)
  }
}

export function setDesert(on: boolean) {
  if (on === desertOn) return
  desertOn = on
  if (on) keepPlayerOnRoad()
  setWalls(on)
  sinceKeepCheck = 0
  setVisible(staticParts, on)
  setVisible(sandPlanes, on)
  setVisible(movers.map((m) => m.entity), on)
  if (!on) {
    setWind(false)
    setGroundSpeed(0)
  }
}

export function setRoadMoving(on: boolean) {
  moving = on
}

export function setWind(on: boolean) {
  const show = on && desertOn
  if (show === windOn) return
  windOn = show
  setVisible(debris.map((d) => d.entity), show)
}

// Pops a waiting prop up on the horizon on this side, as a fresh random kind.
function popUp(side: -1 | 1) {
  const m = movers.find((x) => !x.pole && x.waiting && x.side === side)
  if (!m) return
  m.waiting = false
  m.born = clock
  placeMover(m, Z_MAX - rand(0, 3), true)
  writeMover(m)
}

function update(dt: number) {
  if (!desertOn) return
  clock += dt
  sinceKeepCheck += dt
  if (sinceKeepCheck >= KEEP_CHECK) {
    sinceKeepCheck = 0
    keepPlayerOnRoad()
  }
  const songBeat = getSongBeat()
  const bpm = songBeat?.bpm ?? DEFAULT_BPM
  freeBeat += (dt * bpm) / 60
  const beat = Math.floor(songBeat?.beat ?? freeBeat)

  const cruise = (METERS_PER_BEAT * bpm) / 60
  const target = moving ? cruise : 0
  speed += (target - speed) * Math.min(1, SPEED_EASE * dt)
  if (Math.abs(target - speed) < 0.05) speed = target // settle exactly, so the road stays on the beat
  if (speed !== sentSpeed && (speed === target || Math.abs(speed - sentSpeed) >= SPEED_RESEND * cruise)) {
    setGroundSpeed(speed)
  }

  // Something new appears on the horizon on every beat while the road is really moving.
  if (beat !== lastBeat) {
    lastBeat = beat
    if (moving && speed > cruise * 0.6) {
      for (let i = 0; i < POPS_PER_BEAT; i++) {
        popUp(-1)
        popUp(1)
      }
    }
  }

  const travel = Math.min(5, speed * dt) // guard against long frames
  for (const m of movers) {
    if (m.waiting) continue
    m.z -= travel
    if (m.z < Z_MIN) {
      if (m.pole) m.z += POLE_COUNT * POLE_SPACING
      else m.waiting = true
    }
    writeMover(m)
  }
  if (windOn) {
    const t = Date.now() / 1000
    for (const d of debris) {
      d.x += d.vx * dt
      d.z -= speed * dt
      if (d.x > SIZE || d.z < Z_MIN) resetDebris(d, false)
      if (d.z < Z_MIN) d.z += Z_MAX - Z_MIN
      const flutterY = d.roll ? Math.abs(Math.sin(t * 3 + d.phase)) * 0.6 : Math.sin(t * 2.3 + d.phase) * 1.2
      Transform.createOrReplace(d.entity, {
        position: Vector3.create(d.x, d.y + flutterY, d.z),
        rotation: Quaternion.fromEulerDegrees(d.roll ? 0 : t * 90 * d.spin, d.roll ? 0 : t * 60, -t * 57 * d.spin),
        scale: d.size
      })
    }
  }
}

export function setupDesert() {
  sandPlanes.push(flatPlane(0, STRIP_X0, SAND_TEXTURE, STRIP_X0 / SAND_TILE, SIZE / SAND_TILE, 0.03))
  sandPlanes.push(flatPlane(STRIP_X1, SIZE, SAND_TEXTURE, (SIZE - STRIP_X1) / SAND_TILE, SIZE / SAND_TILE, 0.03))
  // Centre strip: packed-sand shoulders and the asphalt road; both scroll with the road speed.
  staticParts.push(flatPlane(STRIP_X0, ROAD_X0, SAND_TEXTURE, (ROAD_X0 - STRIP_X0) / SAND_TILE, SIZE / SAND_TILE, 0.03))
  staticParts.push(flatPlane(ROAD_X1, STRIP_X1, SAND_TEXTURE, (STRIP_X1 - ROAD_X1) / SAND_TILE, SIZE / SAND_TILE, 0.03))
  staticParts.push(flatPlane(ROAD_X0, ROAD_X1, ROAD_TEXTURE, 1, SIZE / ROAD_TILE, 0.035))
  // Invisible walls along both road edges; their colliders exist only while the desert is on.
  for (const x of [ROAD_X0 - 0.25, ROAD_X1 + 0.25]) {
    const w = engine.addEntity()
    Transform.create(w, { position: Vector3.create(x, FLOOR_Y + WALL_HEIGHT / 2, SIZE / 2), scale: Vector3.create(0.5, WALL_HEIGHT, SIZE) })
    walls.push(w)
  }
  createMovers()
  createDebris()
  engine.addSystem(update)
}
