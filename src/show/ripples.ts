import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { comfort } from '../comfort'
import { flashSky, RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { ANOS } from './anosPalette'
import { feel } from './feel'
import { getSongBeat } from './show'

// 5 años después: rings of light set off by the notes and the drums heard in the music (feel.ts).
//
// Ripples on the venue floor, as if each note were a drop landing in a puddle:
//  'notes'  the sad opening and the fade: one ripple for every piano or guitar note, amber for a
//           low note through to pale blue for a high one, bigger for a louder one
//  'drums'  drums and bass in: the notes' ripples, and a wide one for every kick and bass note
//  'jazz'   the dissonant jazz: sickly ripples wherever the stray hits land
//  'alien'  Schadenfreude's chill opening (another song, another palette): its one clear drum,
//           a green ripple for every hit, teal to violet ones for the notes
//  'storm'  the sad melody's return: gold ripples for notes, kicks and snares alike; the hardest
//           kicks also light the clouds like sheet lightning (at most one every 2.5 s)
//  'squall' Chan Chan's storm (another song): cold white ripples on the wet road, for notes,
//           kicks and snares; the lightning is lightning.ts's
//  'dread'  Resistiendo (another song): a cold steel ripple for every note of the tic-toc, a
//           blood-red one for every kick and bass note
//
// Rings in the sky, widening from one point and fading, one for every kick and bass note:
//  'lone'    the funky bass break: from the lone oil blob
//  'groove'  the 70s groove: from the middle of the sunburst, behind the stage
//  'heavy'   heavier: wider, hotter, and a smaller one on the snare
//  'clash'   the dissonant groove: acid green and magenta, kick and snare
//  'frenzy'  Pause for a Little While's frenzy (another song): every color, kick only
//  'dread'   Resistiendo's drums (another song): dark red, from behind the stage, kick only
//  'gaze'    Resistiendo's climax: red, from the eye in the sky, kick and snare
//
// With no analysis (mobile, Bevy, silence) a ripple lands about once a second like plain rain, and
// while a song runs the sky rings go out on beats 1 and 3.
// Photosensitivity: rings widen and fade (no flash); sky rings are at most 2.5 a second.
// Calm visuals: at most one ring every 1.2 s, half as bright, and the clouds are not lit.

const TEXTURE = 'assets/Images/ripple-ring.png'
const FLOOR_POOL = 12
const SKY_POOL = 6
const PAINT_INTERVAL = 0.1
const AREA = { x0: 42, x1: 86, z0: 14, z1: 78 } // the audience pier
const FLOOR_HEIGHT = FLOOR_Y + 0.04
const VIEWER = Vector3.create(64, FLOOR_Y + 1.7, 58) // the middle of the crowd
const STAGE_CENTER = Vector3.create(64, FLOOR_Y + 7.5, 88.2) // just in front of the sunburst
const LONE_BLOB = Vector3.create(64, FLOOR_Y + 1.7 + 40.8, 58 + 62.9) // liquid.ts, blob 0
const FACE_CROWD = Quaternion.lookRotation(Vector3.create(0, 0, -1))
const FACE_FROM_BLOB = Quaternion.lookRotation(Vector3.normalize(Vector3.subtract(VIEWER, LONE_BLOB)))
const SKY_GAP = 0.4 // seconds between sky rings
const CALM_GAP = 1.2
const SHEET_GAP = 2.5 // seconds between sheet-lightning flickers
const LOW_NOTE: RGB = [1, 0.6, 0.3]
const HIGH_NOTE: RGB = [0.6, 0.8, 1]
const BEAST_EYE = Vector3.create(64, FLOOR_Y + 46, 128.5) // just in front of beast.ts's eye in the sky
const FRENZY: RGB[] = [
  [1, 0.1, 0.6],
  [1, 0.8, 0.1],
  [0.1, 0.9, 1],
  [0.6, 0.2, 1],
  [0.3, 1, 0.3],
  [1, 0.4, 0.05]
]
const DREAD: RGB[] = [
  [0.7, 0.03, 0.03],
  [0.9, 0.12, 0.04]
]
const GAZE: RGB[] = [
  [1, 0.05, 0.03],
  [1, 0.3, 0.08]
]
const STEEL_LOW: RGB = [0.5, 0.62, 0.72]
const STEEL_HIGH: RGB = [0.9, 0.95, 1]
const BLOOD: RGB = [0.85, 0.06, 0.04]
const WET_LOW: RGB = [0.7, 0.8, 0.95]
const WET_HIGH: RGB = [1, 1, 1]

export type RippleMode = 'notes' | 'drums' | 'jazz' | 'storm' | 'alien' | 'squall' | 'dread'
export type SkyRingMode = 'lone' | 'groove' | 'heavy' | 'clash' | 'frenzy' | 'dread' | 'gaze'

type Ring = {
  entity: Entity
  born: number
  life: number // seconds; 0 = free
  from: number // diameter, metres
  to: number
  color: RGB
  glow: number
}

const floorRings: Ring[] = []
const skyRings: Ring[] = []
let rippleMode: RippleMode | null = null
let skyMode: SkyRingMode | null = null
let now = 0
let lastFloor = -10
let lastSky = -10
let lastSheet = -10
let nextIdle = 0
let lastBeat: number | null = null
let colorStep = 0
let sincePaint = 0

export function setRipples(next: RippleMode | null) {
  rippleMode = next
}

export function setSkyRings(next: SkyRingMode | null) {
  // Pause for a Little While's frenzy stops at once: its rings in the air go with it.
  if (skyMode === 'frenzy' && next === null) {
    for (const r of skyRings) {
      if (r.life === 0) continue
      r.life = 0
      VisibilityComponent.getMutable(r.entity).visible = false
    }
  }
  skyMode = next
}

function mix(a: RGB, b: RGB, k: number): RGB {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}

// A free ring of the pool, or the oldest one.
function take(pool: Ring[]): Ring {
  let oldest = pool[0]
  for (const r of pool) {
    if (r.life === 0) return r
    if (r.born < oldest.born) oldest = r
  }
  return oldest
}

function start(r: Ring, position: Vector3, from: number, to: number, life: number, color: RGB, glow: number) {
  r.born = now
  r.life = life
  r.from = from
  r.to = to
  r.color = color
  r.glow = comfort.on ? glow * 0.5 : glow
  const tr = Transform.getMutable(r.entity)
  tr.position = position
  tr.scale = Vector3.create(from, from, 1)
  paint(r, 0)
  VisibilityComponent.getMutable(r.entity).visible = true
}

function paint(r: Ring, age: number) {
  const tex = Material.Texture.Common({ src: TEXTURE })
  const fade = (1 - age) * (1 - age)
  const c = r.color
  Material.setPbrMaterial(r.entity, {
    texture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 0.85 * fade),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: r.glow * fade,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

function ripple(size: number, color: RGB, glow: number) {
  const gap = comfort.on ? CALM_GAP : 0.14
  if (now - lastFloor < gap) return
  lastFloor = now
  const p = Vector3.create(AREA.x0 + Math.random() * (AREA.x1 - AREA.x0), FLOOR_HEIGHT, AREA.z0 + Math.random() * (AREA.z1 - AREA.z0))
  start(take(floorRings), p, size * 0.12, size, 1.3 + size * 0.07, color, glow)
}

function skyRing(strength: number, small: boolean) {
  if (skyMode === null || now - lastSky < (comfort.on ? CALM_GAP : SKY_GAP)) return
  lastSky = now
  colorStep += 1
  const palette =
    skyMode === 'lone' ? ANOS.dark : skyMode === 'groove' ? ANOS.seventies : skyMode === 'heavy' ? ANOS.hot : skyMode === 'frenzy' ? FRENZY : skyMode === 'dread' ? DREAD : skyMode === 'gaze' ? GAZE : ANOS.duo
  const color = palette[colorStep % palette.length]
  const reach = (skyMode === 'heavy' || skyMode === 'gaze' ? 1.25 : 1) * (small ? 0.55 : 1) * (0.7 + 0.3 * strength)
  const ring = take(skyRings)
  Transform.getMutable(ring.entity).rotation = skyMode === 'lone' ? FACE_FROM_BLOB : FACE_CROWD
  if (skyMode === 'lone') start(ring, LONE_BLOB, 30, 95 * reach, 1.7, color, 1.6)
  else if (skyMode === 'gaze') start(ring, BEAST_EYE, 30, 130 * reach, 1.8, color, small ? 1.1 : 1.7)
  else start(ring, STAGE_CENTER, 22, 120 * reach, 1.8, color, small ? 1.1 : 1.6)
}

function hear() {
  if (rippleMode !== null) {
    const jazz = rippleMode === 'jazz'
    const storm = rippleMode === 'storm'
    if (feel.note > 0) {
      const color = jazz
        ? ANOS.sickly[Math.floor(Math.random() * ANOS.sickly.length)]
        : rippleMode === 'alien'
          ? mix([0.1, 0.9, 0.75], [0.6, 0.3, 1], feel.pitch)
          : storm
          ? mix(ANOS.gold[1], ANOS.gold[2], feel.pitch)
          : rippleMode === 'squall'
          ? mix(WET_LOW, WET_HIGH, feel.pitch)
          : rippleMode === 'dread'
          ? mix(STEEL_LOW, STEEL_HIGH, feel.pitch)
          : mix(LOW_NOTE, HIGH_NOTE, feel.pitch)
      ripple(2.5 + 6 * feel.note, color, 1 + 0.6 * feel.note)
    }
    if (feel.kick > 0 && rippleMode !== 'notes') {
      const kickColor: RGB =
        jazz ? ANOS.sickly[0] : storm ? ANOS.gold[0] : rippleMode === 'alien' ? [0.3, 1, 0.3] : rippleMode === 'squall' ? WET_LOW : rippleMode === 'dread' ? BLOOD : [1, 0.8, 0.6]
      ripple(7 + 9 * feel.kick, kickColor, 1.3 + 0.7 * feel.kick)
      // The hardest hits of the return light the clouds (skyReactive drops it in calm visuals).
      if (storm && feel.kick > 0.8 && now - lastSheet > SHEET_GAP) {
        lastSheet = now
        flashSky(0.3)
      }
    }
    if (feel.snare > 0 && storm) ripple(4 + 5 * feel.snare, ANOS.gold[3], 1.2)
    if (feel.snare > 0 && rippleMode === 'squall') ripple(4 + 5 * feel.snare, WET_HIGH, 1.1)
  }
  if (feel.kick > 0) skyRing(feel.kick, false)
  if (feel.snare > 0 && (skyMode === 'heavy' || skyMode === 'clash' || skyMode === 'gaze')) skyRing(feel.snare, true)
}

// No analysis on this client: plain rain on the floor, sky rings on beats 1 and 3.
function idle() {
  if (rippleMode !== null && now >= nextIdle) {
    nextIdle = now + 0.6 + Math.random() * 0.9
    const idleColor: RGB =
      rippleMode === 'storm' ? ANOS.gold[0] : rippleMode === 'jazz' ? ANOS.sickly[2] : rippleMode === 'alien' ? [0.3, 1, 0.3] : rippleMode === 'dread' ? STEEL_LOW : rippleMode === 'squall' ? WET_HIGH : HIGH_NOTE
    ripple(3 + Math.random() * 4, idleColor, 0.9)
  }
  const sb = getSongBeat()
  const beat = sb === null ? null : Math.floor(sb.beat)
  if (beat !== null && beat !== lastBeat && lastBeat !== null && beat % 2 === 0) skyRing(0.6, false)
  lastBeat = beat
}

function advance(pool: Ring[], repaint: boolean) {
  for (const r of pool) {
    if (r.life === 0) continue
    const age = (now - r.born) / r.life
    if (age >= 1) {
      r.life = 0
      VisibilityComponent.getMutable(r.entity).visible = false
      continue
    }
    // Fast at first, slowing as it widens.
    const size = r.from + (r.to - r.from) * (1 - (1 - age) * (1 - age))
    Transform.getMutable(r.entity).scale = Vector3.create(size, size, 1)
    if (repaint) paint(r, age)
  }
}

function update(dt: number) {
  now += dt
  if (rippleMode !== null || skyMode !== null) {
    if (feel.heard) hear()
    else idle()
  }
  sincePaint += dt
  const repaint = sincePaint >= PAINT_INTERVAL
  if (repaint) sincePaint = 0
  advance(floorRings, repaint)
  advance(skyRings, repaint)
}

function createRing(rotation: Quaternion): Ring {
  const entity = engine.addEntity()
  Transform.create(entity, { position: Vector3.create(VIEWER.x, FLOOR_Y - 10, VIEWER.z), rotation, scale: Vector3.Zero() })
  MeshRenderer.setPlane(entity)
  VisibilityComponent.create(entity, { visible: false })
  return { entity, born: 0, life: 0, from: 0, to: 0, color: [1, 1, 1], glow: 0 }
}

export function setupRipples() {
  for (let i = 0; i < FLOOR_POOL; i++) floorRings.push(createRing(Quaternion.fromEulerDegrees(90, 0, 0)))
  for (let i = 0; i < SKY_POOL; i++) skyRings.push(createRing(FACE_CROWD))
  engine.addSystem(update)
}
