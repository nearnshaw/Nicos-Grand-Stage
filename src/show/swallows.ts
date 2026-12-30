import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, TextureWrapMode, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { FLOOR_Y } from '../venue'
import { songRun } from './show'

// Swallows over the venue while no song is on (owner, 2026-12-30): dark silhouettes against the sky,
// darting about in tight banked turns over the stage, the pier where the audience stands and a ring
// around it, swooping low over the crowd and climbing again, now and then chasing each other in
// pairs. Never out over the remote parts of the scene, where nobody would see them.
//  - Each one is a flat sprite flown like a paper plane: it lies along its path, nose first, pitches
//    into its dives and climbs and banks into its turns, so from below it reads as a bird seen from
//    underneath.
//  - Mostly the wings are held wide open. Now and then a short burst of wingbeats (always when
//    climbing), and every few seconds a different wing shape for a moment: swept back, tucked, spread
//    forward to brake, one wing swept. Diving and steep turns take their own wing shapes.
// They show only while the stage is idle (no song armed or playing), and shrink away as one begins.

const TEXTURE = 'assets/Images/swallow.png' // 4 × 2 frames (tools/make-swallow-textures.py)
const SIZE = 1.8 // metres, the sprite's side (wingspan ~1.3 m)
const COUNT = 12
const SPEED = 10 // m/s, level flight
const MAX_TURN = 2.6 // rad/s, a turn ~7 m across
const FLAP_FPS = 26 // four frames a wingbeat: six and a half beats a second
// Where they pick their next point to fly to: over the pier (x 40–88, z 0–96: the audience area,
// the stage, the terrace behind it; src/sea.ts) and about 10 m around it, short of the scene's
// south edge at z 0.
const AREA = { x0: 30, x1: 98, z0: 6, z1: 106 }
const LEASH = 6 // further than this outside the area, they turn straight back
const LOW = FLOOR_Y + 9 // the swoops over the crowd
const HIGH = FLOOR_Y + 34
const FLOOR = FLOOR_Y + 7 // the lowest they ever go
// Over the stage and its rig, between the amp towers (x 48 and 80) and from the stage's front edge to
// behind the screen, they stay above the spotlights (14 m) and the screen.
const STAGE = { x0: 44, x1: 84, z0: 72, z1: 94 }
const OVER_STAGE = FLOOR_Y + 20
const FADE = 1.5 // seconds to show or hide

// Sheet frames.
const OPEN = 0
const FLAP = [0, 1, 2, 3]
const SWEPT = 4
const TUCKED = 5
const SPREAD = 6
const ONE_SWEPT = 7 // the image's left wing, the bird's right seen from below
const POSES = [SWEPT, SWEPT, TUCKED, SPREAD, ONE_SWEPT]

// The sprite's top along the bird's nose and its face down, so from below you see its back face.
const LIE_FLAT = Quaternion.fromEulerDegrees(90, 0, 0)

type Swallow = {
  entity: Entity
  pos: Vector3.MutableVector3
  yaw: number // radians, 0 = +Z, growing toward +X (a right turn)
  pitch: number // radians, nose up
  bank: number // radians, right wing down
  turn: number // rad/s
  speed: number
  pace: number // its own speed, around 1
  target: Vector3.MutableVector3
  retarget: number // seconds until it picks a new point
  leader: number | null // the swallow it chases now and then
  chase: number // seconds: chasing while > 0, flying free while < 0
  wiggle: number
  flapFor: number
  glideFor: number
  frameClock: number
  pose: number
  poseFor: number
  nextPose: number
  frame: number
  mirror: boolean
  presence: number
  shown: boolean
}

const swallows: Swallow[] = []

const deg = (r: number) => (r * 180) / Math.PI
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo)

function wrap(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI
  while (a < -Math.PI) a += 2 * Math.PI
  return a
}

// Over the stage, or within `margin` metres of it.
function overStage(x: number, z: number, margin = 0): boolean {
  return x > STAGE.x0 - margin && x < STAGE.x1 + margin && z > STAGE.z0 - margin && z < STAGE.z1 + margin
}

function pickTarget(b: Swallow) {
  const x = between(AREA.x0, AREA.x1)
  const z = between(AREA.z0, AREA.z1)
  // Mostly high, now and then a swoop down low.
  let y = Math.random() < 0.25 ? between(LOW, LOW + 5) : between(LOW + 6, HIGH)
  if (overStage(x, z, 8)) y = Math.max(y, OVER_STAGE + 2)
  b.target.x = x
  b.target.y = y
  b.target.z = z
  b.retarget = between(1.5, 5)
}

// Plane UVs for a sheet cell, both faces (16 floats: with only the front face's 8, the back face keeps
// the whole sheet). Each face lists bottom-left, top-left, top-right, bottom-right as seen from its own
// side. The back face, seen from below, shows the cell as drawn (mirrored when asked); the front face,
// seen from above, shows it the other way round, as the same bird would look from above.
function cellUvs(frame: number, mirror: boolean): number[] {
  const u0 = (frame % 4) / 4
  const u1 = u0 + 0.25
  const v1 = 1 - Math.floor(frame / 4) / 2
  const v0 = v1 - 0.5
  const drawn = [u0, v0, u0, v1, u1, v1, u1, v0]
  const flipped = [u1, v0, u1, v1, u0, v1, u0, v0]
  return mirror ? [...drawn, ...flipped] : [...flipped, ...drawn]
}

function fly(b: Swallow, dt: number) {
  // Where to: the next point, or close behind the one it chases.
  b.chase -= dt
  if (b.leader !== null && b.chase < -between(5, 12)) b.chase = between(3, 7)
  const lead = b.leader !== null && b.chase > 0 ? swallows[b.leader] : null
  const out = Math.max(AREA.x0 - b.pos.x, b.pos.x - AREA.x1, AREA.z0 - b.pos.z, b.pos.z - AREA.z1)
  if (out > LEASH) {
    // Back toward the nearest point well inside.
    b.target.x = clamp(b.pos.x, AREA.x0 + 10, AREA.x1 - 10)
    b.target.z = clamp(b.pos.z, AREA.z0 + 10, AREA.z1 - 10)
    b.retarget = 0 // a fresh point once back
  } else if (lead !== null && lead.presence > 0) {
    b.target.x = lead.pos.x - Math.sin(lead.yaw) * 3
    b.target.y = lead.pos.y
    b.target.z = lead.pos.z - Math.cos(lead.yaw) * 3
  } else {
    b.retarget -= dt
    const near = Vector3.distance(b.pos, b.target) < 8
    if (b.retarget <= 0 || near) pickTarget(b)
  }
  const dx = b.target.x - b.pos.x
  const dz = b.target.z - b.pos.z
  // Low near the stage: pull up over it in good time.
  const climbing = b.pos.y < OVER_STAGE && overStage(b.pos.x, b.pos.z, 14)
  const dy = (climbing ? Math.max(b.target.y, OVER_STAGE + 6) : b.target.y) - b.pos.y

  // Turn toward it, restless: a weave on top, quick to change.
  b.wiggle += dt * between(1, 3)
  const wantTurn = clamp(wrap(Math.atan2(dx, dz) - b.yaw) * 3, -MAX_TURN, MAX_TURN) + 0.5 * Math.sin(b.wiggle)
  b.turn += (wantTurn - b.turn) * Math.min(1, 4 * dt)
  b.yaw = wrap(b.yaw + b.turn * dt)
  b.pitch += (clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.9, 0.6) - b.pitch) * Math.min(1, 2.5 * dt)
  // Faster down a dive, slower up a climb; banked as steeply as the turn needs.
  b.speed += (SPEED * b.pace - 8 * Math.sin(b.pitch) - b.speed) * Math.min(1, 1.5 * dt)
  b.bank += (clamp(Math.atan((b.speed * b.turn) / 9.8), -1.3, 1.3) - b.bank) * Math.min(1, 6 * dt)

  const level = Math.cos(b.pitch) * b.speed * dt
  b.pos.x += Math.sin(b.yaw) * level
  b.pos.y = Math.max(FLOOR, b.pos.y + Math.sin(b.pitch) * b.speed * dt + (climbing ? 5 * dt : 0))
  b.pos.z += Math.cos(b.yaw) * level
  if (overStage(b.pos.x, b.pos.z)) b.pos.y = Math.max(b.pos.y, OVER_STAGE) // never into the rig
}

function wings(b: Swallow, dt: number): number {
  b.poseFor -= dt
  b.nextPose -= dt
  if (b.nextPose <= 0) {
    b.pose = POSES[Math.floor(Math.random() * POSES.length)]
    b.poseFor = between(0.4, 1.4)
    b.nextPose = b.poseFor + between(2, 7)
  }
  if (b.flapFor > 0) {
    b.flapFor -= dt
    b.frameClock += dt * FLAP_FPS
    return FLAP[Math.floor(b.frameClock) % FLAP.length]
  }
  b.glideFor -= dt
  if (b.glideFor <= 0 || b.pitch > 0.3) {
    b.flapFor = between(0.3, 1.2)
    b.glideFor = between(1.5, 6)
    b.frameClock = 0
  }
  if (b.pitch < -0.45) return TUCKED
  if (b.pitch < -0.2) return SWEPT
  if (Math.abs(b.bank) > 1) return ONE_SWEPT
  return b.poseFor > 0 ? b.pose : OPEN
}

function update(dt: number) {
  const want = songRun.phase === 'idle' ? 1 : 0
  for (const b of swallows) {
    b.presence = want > b.presence ? Math.min(1, b.presence + dt / FADE) : Math.max(0, b.presence - dt / FADE)
    if (b.presence === 0) {
      if (b.shown) {
        b.shown = false
        VisibilityComponent.getMutable(b.entity).visible = false
      }
      continue
    }
    fly(b, dt)
    let frame = wings(b, dt)
    // Between wide open and tucked, one frame of swept back on the way.
    if (frame !== b.frame && (frame === TUCKED || b.frame === TUCKED) && frame !== SWEPT && b.frame !== SWEPT && b.flapFor <= 0) {
      frame = SWEPT
    }
    // The swept wing of a turn on its inside (as drawn, the bird's right wing seen from below).
    const mirror = frame === ONE_SWEPT && b.bank < 0
    if (frame !== b.frame || mirror !== b.mirror) {
      b.frame = frame
      b.mirror = mirror
      MeshRenderer.setPlane(b.entity, cellUvs(frame, mirror))
    }
    if (!b.shown) {
      b.shown = true
      VisibilityComponent.getMutable(b.entity).visible = true
    }
    const s = SIZE * (0.3 + 0.7 * b.presence)
    const tr = Transform.getMutable(b.entity)
    tr.position = b.pos
    tr.rotation = Quaternion.multiply(Quaternion.fromEulerDegrees(-deg(b.pitch), deg(b.yaw), -deg(b.bank)), LIE_FLAT)
    tr.scale = Vector3.create(s, s, 1)
  }
}

export function setupSwallows() {
  for (let i = 0; i < COUNT; i++) {
    const e = engine.addEntity()
    Transform.create(e, { position: Vector3.create(64, -20, 50), scale: Vector3.Zero() })
    MeshRenderer.setPlane(e, cellUvs(OPEN, false))
    VisibilityComponent.create(e, { visible: false })
    Material.setPbrMaterial(e, {
      texture: Material.Texture.Common({ src: TEXTURE, wrapMode: TextureWrapMode.TWM_CLAMP }),
      alphaTexture: Material.Texture.Common({ src: TEXTURE, wrapMode: TextureWrapMode.TWM_CLAMP }),
      roughness: 1,
      metallic: 0,
      castShadows: false,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
    })
    const b: Swallow = {
      entity: e,
      pos: Vector3.create(0, 0, 0),
      yaw: Math.random() * Math.PI * 2,
      pitch: 0,
      bank: 0,
      turn: 0,
      speed: SPEED,
      pace: between(0.85, 1.15),
      target: Vector3.create(0, 0, 0),
      retarget: 0,
      // Every second one chases the one before it, now and then.
      leader: i % 2 === 1 ? i - 1 : null,
      chase: -between(0, 8),
      wiggle: Math.random() * 6.28,
      flapFor: 0,
      glideFor: between(0, 3),
      frameClock: 0,
      pose: OPEN,
      poseFor: 0,
      nextPose: between(1, 6),
      frame: OPEN,
      mirror: false,
      presence: 0,
      shown: false
    }
    pickTarget(b)
    b.pos.x = b.target.x
    b.pos.y = b.target.y
    b.pos.z = b.target.z
    pickTarget(b)
    swallows.push(b)
  }
  engine.addSystem(update)
}
