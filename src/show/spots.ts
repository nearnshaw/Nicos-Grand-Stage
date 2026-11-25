import {
  engine,
  Entity,
  LightSource,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { getSongBeat } from './show'

// 'spots-dance': the stage spotlights go wild. The three truss spots (Smart Items placed in the
// editor) are taken over while the effect is on, and four more heads join them: two at the top
// corners of the screen and two uplights on the stage floor. Every head sweeps on its own path,
// switching between unison, mirrored and free-for-all patterns every two bars, and every head
// changes color on the beat. Spot lights have no visible beam in the air, so each head also carries
// a fake beam: three crossed planes with a soft wedge texture. When the effect stops, the truss
// spots ease back to their own aim and color.
// Demasiado drives the same heads in a rock style instead (rockSpots, written by rock.ts): warm
// colors, symmetric poses that snap on the beat, beams converging skyward through the build-ups,
// and a flash on every big hit.
// 5 años después drives them in its own styles (setSongSpots, from its effects): see SongSpotStyle.

const DEFAULT_BPM = 128 // when no song with a known tempo is running (effect toggled by hand)
const FADE_TIME = 1.2 // seconds for beams to grow in / shrink away
const AIM_RATE = 7 // per second: how quickly a head swings toward its moving target
const PATTERN_BEATS = 8 // a new movement pattern every two bars
const BEAM_LENGTH = 38
const BEAM_PLANES = 3
const BEAM_ALPHA = 0.32
const BEAM_GLOW = 1.6
const BEAM_TEXTURE = 'assets/Images/beam-wedge.png'
const LIGHT_INTENSITY = 180000 // matches the truss spots

// Saturated, high-contrast palette. Kept off pure red: every head changes color on the beat.
const PALETTE: RGB[] = [
  [1, 0.1, 0.75],
  [0.15, 0.6, 1],
  [1, 0.85, 0.1],
  [0.2, 1, 0.45],
  [0.65, 0.2, 1],
  [1, 0.45, 0.1],
  [0.1, 1, 1]
]

type HeadDef = {
  name?: string // editor spot to take over; unset = a head created here
  position: Vector3 // world position (the truss spots' own position is kept)
  light: boolean // created heads: carry a real spot light too
  yaw: [number, number] // centre and swing, degrees; 0 = toward the audience, + = toward +x
  elevation: [number, number] // centre and swing, degrees; negative = down
  beamWidth: number // metres across at the far end
}

// Stage group origin (56, FLOOR_Y, 71); the screen spans x 53-75, its frame sits at z 85.6.
const HEAD_DEFS: HeadDef[] = [
  { name: 'Stage Spot Left', position: Vector3.create(58, FLOOR_Y + 14, 85), light: true, yaw: [-15, 50], elevation: [-35, 28], beamWidth: 10 },
  { name: 'Stage Spot Center', position: Vector3.create(64, FLOOR_Y + 14, 85), light: true, yaw: [0, 55], elevation: [-35, 28], beamWidth: 10 },
  { name: 'Stage Spot Right', position: Vector3.create(70, FLOOR_Y + 14, 85), light: true, yaw: [15, 50], elevation: [-35, 28], beamWidth: 10 },
  { position: Vector3.create(53.2, FLOOR_Y + 14.3, 85), light: true, yaw: [-30, 45], elevation: [-10, 35], beamWidth: 9 },
  { position: Vector3.create(74.8, FLOOR_Y + 14.3, 85), light: true, yaw: [30, 45], elevation: [-10, 35], beamWidth: 9 },
  { position: Vector3.create(54.5, FLOOR_Y + 1.2, 84), light: false, yaw: [-20, 40], elevation: [58, 18], beamWidth: 8 },
  { position: Vector3.create(73.5, FLOOR_Y + 1.2, 84), light: false, yaw: [20, 40], elevation: [58, 18], beamWidth: 8 }
]

// Demasiado's styles: 'riff' snaps to a new pose every bar, 'drive' every two beats, 'fan' rolls
// slow wide sweeps up into the sky, 'converge' aims every beam at a point that climbs from the crowd to high above
// the stage as `progress` goes 0 → 1, 'solo' is a free-for-all in cooler colors, 'sky' points
// everything straight up.
export type RockSpotStyle = 'riff' | 'drive' | 'fan' | 'converge' | 'solo' | 'sky' | SongSpotStyle

// 5 años después's styles: 'groove' sways every beam left and right once a bar, dipping on the
// snare, in 70s colors that change every bar; 'funk' is twice as fast, the heads alternating so the
// beams cross; 'clash' snaps every head to its own pose every two beats, in clashing colors that
// change every beat; 'sweep' rolls slow, wide, warm-white sweeps up into the rain.
export type SongSpotStyle = 'groove' | 'funk' | 'clash' | 'sweep'
let songStyle: SongSpotStyle | null = null

export function setSongSpots(style: SongSpotStyle | null) {
  songStyle = style
}

export const rockSpots = {
  style: null as RockSpotStyle | null,
  progress: 0, // 0..1, for 'converge'
  hit: 0 // 0..1, decays here; beams widen and lights brighten with it
}

const ROCK_PALETTE: RGB[] = [
  [1, 0.85, 0.6],
  [1, 0.55, 0.12],
  [1, 0.75, 0.25],
  [1, 0.38, 0.08],
  [1, 0.95, 0.85]
]
const SEVENTIES_PALETTE: RGB[] = [
  [1, 0.55, 0.1],
  [1, 0.15, 0.6],
  [1, 0.8, 0.2],
  [0.1, 0.8, 0.75],
  [0.7, 0.2, 1]
]
const CLASH_PALETTE: RGB[] = [
  [0.55, 1, 0.1],
  [1, 0.1, 0.8],
  [0.15, 0.4, 1],
  [1, 0.5, 0.05]
]
const SWEEP_PALETTE: RGB[] = [
  [1, 0.9, 0.75],
  [1, 0.78, 0.5]
]
const SOLO_PALETTE: RGB[] = [
  [0.55, 0.25, 1],
  [0.2, 0.6, 1],
  [1, 0.2, 0.6],
  [1, 0.75, 0.25],
  [0.2, 1, 1]
]
// Symmetric poses for 'riff' and 'drive': yaw per side (s = -1 left, +1 right, 0 centre), elevation.
const ROCK_POSES: { yaw: (s: number) => number; el: number }[] = [
  { yaw: (s) => s * 28, el: -28 }, // V, opening outward
  { yaw: (s) => -s * 22, el: -30 }, // crossing over the crowd
  { yaw: () => -25, el: -24 }, // all to the left
  { yaw: () => 25, el: -24 }, // all to the right
  { yaw: (s) => s * 45, el: 22 }, // wide, up into the sky
  { yaw: () => 0, el: -14 } // straight down the middle
]
const HIT_DECAY = 3 // per second

type Head = {
  def: HeadDef
  pivot: Entity // carries the beams (and the light, for created heads)
  light: Entity | null // the entity whose LightSource follows the dance
  home: { rotation: Quaternion; color: Color3; intensity: number } | null // a taken-over spot's own setup
  beams: Entity[]
  aim: Quaternion
  phase: [number, number] // per-axis phase offsets for the free pattern
  rate: [number, number] // per-axis speed multipliers for the free pattern
  color: RGB // shown
}

const heads: Head[] = []
let on = false
let danceOn = false
let rockPose = 0
let rockColor = 0
let presence = 0
let shown = false
let freeBeat = 0
let lastBeat: number | null = null
let pattern = 0
let kick = 0
let kickAvg = 0
let swing = 0 // radians; the dance's own clock, pushed forward by bass hits
let grooveBeat = 0 // fractional beat, for the styles locked to the beat

function rand(a: number, b: number) {
  return a + Math.random() * (b - a)
}

function direction(yawDeg: number, elevationDeg: number): Vector3 {
  const yaw = (yawDeg * Math.PI) / 180
  const el = (elevationDeg * Math.PI) / 180
  return Vector3.create(Math.sin(yaw) * Math.cos(el), Math.sin(el), -Math.cos(yaw) * Math.cos(el))
}

function paintBeams(h: Head) {
  const c = h.color
  for (const b of h.beams) {
    Material.setPbrMaterial(b, {
      texture: Material.Texture.Common({ src: BEAM_TEXTURE }),
      albedoColor: Color4.create(c[0], c[1], c[2], BEAM_ALPHA),
      emissiveColor: Color3.create(c[0], c[1], c[2]),
      emissiveIntensity: BEAM_GLOW,
      emissiveTexture: Material.Texture.Common({ src: BEAM_TEXTURE }),
      roughness: 1,
      metallic: 0,
      castShadows: false,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
    })
  }
  if (h.light !== null && LightSource.has(h.light)) LightSource.getMutable(h.light).color = Color3.create(c[0], c[1], c[2])
}

function createHead(def: HeadDef, i: number) {
  const pivot = engine.addEntity()
  const aim = Quaternion.lookRotation(direction(def.yaw[0], def.elevation[0]))
  Transform.create(pivot, { position: def.position, rotation: aim })
  // Three planes crossed around the beam axis (local +Z). A plane's texture top (the lamp end of
  // the wedge) is its +Y, turned to point back at the lamp.
  const beams: Entity[] = []
  for (let k = 0; k < BEAM_PLANES; k++) {
    const b = engine.addEntity()
    const roll = Quaternion.fromEulerDegrees(0, 0, (k * 180) / BEAM_PLANES)
    Transform.create(b, {
      parent: pivot,
      position: Vector3.create(0, 0, BEAM_LENGTH / 2),
      rotation: Quaternion.multiply(roll, Quaternion.fromEulerDegrees(-90, 0, 0)),
      scale: Vector3.Zero()
    })
    MeshRenderer.setPlane(b)
    VisibilityComponent.create(b, { visible: false })
    beams.push(b)
  }
  let light: Entity | null = null
  if (def.light && def.name === undefined) {
    light = pivot
    LightSource.create(pivot, {
      type: LightSource.Type.Spot({ innerAngle: 14, outerAngle: 22 }),
      intensity: LIGHT_INTENSITY,
      shadow: false,
      active: false
    })
  }
  const h: Head = {
    def,
    pivot,
    light,
    home: null,
    beams,
    aim,
    phase: [rand(0, Math.PI * 2), rand(0, Math.PI * 2)],
    rate: [rand(0.6, 1.4), rand(0.7, 1.6)],
    color: PALETTE[i % PALETTE.length]
  }
  paintBeams(h)
  heads.push(h)
}

// The editor's truss spots exist once the scene has loaded; take them over the first time the
// dance starts and remember how they were set up.
function takeOverSpots() {
  for (const h of heads) {
    if (h.def.name === undefined || h.light !== null) continue
    const e = engine.getEntityOrNullByName(h.def.name)
    if (e === null || !LightSource.has(e) || !Transform.has(e)) continue
    h.light = e
    const ls = LightSource.get(e)
    h.home = { rotation: { ...Transform.get(e).rotation }, color: { ...(ls.color ?? Color3.White()) }, intensity: ls.intensity ?? LIGHT_INTENSITY }
  }
}

// Where head `i` should point right now, under the current pattern.
function target(h: Head, i: number, pattern: number, sw = swing): Quaternion {
  const [yc, ys] = h.def.yaw
  const [ec, es] = h.def.elevation
  let a = sw
  let b = sw * 1.5
  if (pattern === 1) {
    // Mirrored: the left half sweeps opposite to the right half.
    if (h.def.position.x < 64) a = -a
  } else if (pattern === 2) {
    // Free for all: every head on its own Lissajous path.
    a = sw * h.rate[0] + h.phase[0]
    b = sw * h.rate[1] * 1.5 + h.phase[1]
  } else if (pattern === 3) {
    // Fan: a wave rolling across the heads.
    a = sw + i * 0.9
    b = sw * 2 + i * 0.9
  }
  return Quaternion.lookRotation(direction(yc + ys * Math.sin(a), ec + es * Math.sin(b)))
}

function side(h: Head): number {
  return Math.sign(Math.round(h.def.position.x - 64))
}

function isUplight(h: Head): boolean {
  return h.def.position.y < FLOOR_Y + 2
}

function aimAt(h: Head, x: number, y: number, z: number): Quaternion {
  const p = h.def.position
  return Quaternion.lookRotation(Vector3.normalize(Vector3.create(x - p.x, y - p.y, z - p.z)))
}

// Where head `i` points under the rock style.
function rockTarget(h: Head, i: number, style: RockSpotStyle): Quaternion {
  const s = side(h)
  if (style === 'converge') {
    // A point that climbs from the middle of the crowd to high above the stage.
    const p = Math.max(0, Math.min(1, rockSpots.progress))
    return aimAt(h, 64 + s * 6 * (1 - p), FLOOR_Y + 2 + 58 * p ** 1.5, 55 + 35 * p)
  }
  if (style === 'sky') return Quaternion.lookRotation(direction(s * 12 + (i % 2) * 6 - 3, 78))
  if (style === 'groove' || style === 'funk') {
    // One sway per bar (groove) or per half bar (funk, every other head mirrored so the beams
    // cross); every beam dips on the snare.
    const beat = grooveBeat
    const a = (beat * Math.PI) / (style === 'funk' ? 1 : 2) + (style === 'funk' && i % 2 === 1 ? Math.PI : 0)
    const dip = Math.floor(beat) % 2 === 1 ? Math.exp(-(beat - Math.floor(beat)) * 4) : 0
    const yaw = s * 10 + 26 * Math.sin(a)
    if (isUplight(h)) return Quaternion.lookRotation(direction(yaw * 0.6, 60 - 8 * dip))
    return Quaternion.lookRotation(direction(yaw, -16 - 12 * dip))
  }
  if (style === 'sweep') {
    // Slow and wide, lifted into the rain over the crowd.
    const a = swing * 0.12 + i * 0.9
    return Quaternion.lookRotation(direction(s * 18 + 30 * Math.sin(a), isUplight(h) ? 66 + 10 * Math.sin(a * 0.7) : 8 + 26 * Math.sin(a * 0.6)))
  }
  if (style === 'clash') {
    // Each head its own pose: the poses of the rock riff, shuffled per head.
    const pose = ROCK_POSES[(rockPose + i * 2) % ROCK_POSES.length]
    if (isUplight(h)) return Quaternion.lookRotation(direction(pose.yaw(s) * 0.7, pose.el > 0 ? 70 : 50))
    return Quaternion.lookRotation(direction(pose.yaw(s) + (i % 2 === 0 ? 8 : -8), pose.el))
  }
  // The solo's free-for-all at under half the dance's speed (owner, round 3: slower).
  if (style === 'solo') return target(h, i, 2, swing * 0.4)
  if (style === 'fan') {
    // Slow and grand (the epic section, under the rising planet): wide sweeps lifted into the sky.
    const a = swing * 0.2 + i * 0.9
    return Quaternion.lookRotation(direction(s * 22 + 32 * Math.sin(a), isUplight(h) ? 62 + 12 * Math.sin(a * 0.7) : 18 + 22 * Math.sin(a * 0.6)))
  }
  const pose = ROCK_POSES[rockPose]
  const yaw = pose.yaw(s)
  if (isUplight(h)) return Quaternion.lookRotation(direction(yaw * 0.7, pose.el > 0 ? 72 : 52))
  return Quaternion.lookRotation(direction(yaw, pose.el))
}

function onBeat(beat: number) {
  const style = rockSpots.style ?? songStyle
  if (style !== null) {
    onRockBeat(beat, style)
    return
  }
  if (beat % PATTERN_BEATS === 0) pattern = (pattern + 1 + Math.floor(Math.random() * 3)) % 4
  const step = pattern === 2 ? -1 : 1 + Math.floor(Math.random() * 2)
  heads.forEach((h, i) => {
    h.color = PALETTE[step < 0 ? Math.floor(Math.random() * PALETTE.length) : (beat * step + i * 2) % PALETTE.length]
    paintBeams(h)
  })
}

function onRockBeat(beat: number, style: RockSpotStyle) {
  if (style === 'groove' || style === 'funk' || style === 'clash' || style === 'sweep') {
    onSongBeat(beat, style)
    return
  }
  const every = style === 'riff' ? 4 : style === 'drive' ? 2 : style === 'solo' ? 1 : 4
  if (beat % every !== 0) return
  rockPose = (rockPose + 1 + Math.floor(Math.random() * (ROCK_POSES.length - 1))) % ROCK_POSES.length
  rockColor += 1
  heads.forEach((h, i) => {
    h.color =
      style === 'solo'
        ? SOLO_PALETTE[(rockColor + i) % SOLO_PALETTE.length]
        : ROCK_PALETTE[(rockColor + (style === 'fan' ? i : 0)) % ROCK_PALETTE.length]
    paintBeams(h)
  })
}

function onSongBeat(beat: number, style: SongSpotStyle) {
  if (style === 'clash' && beat % 2 === 0) rockPose = (rockPose + 1 + Math.floor(Math.random() * (ROCK_POSES.length - 1))) % ROCK_POSES.length
  const every = style === 'groove' ? 4 : style === 'funk' ? 2 : style === 'clash' ? 1 : 8
  if (beat % every !== 0) return
  rockColor += 1
  const palette = style === 'clash' ? CLASH_PALETTE : style === 'sweep' ? SWEEP_PALETTE : SEVENTIES_PALETTE
  heads.forEach((h, i) => {
    h.color = palette[(rockColor + i * (style === 'clash' ? 1 : 2)) % palette.length]
    paintBeams(h)
  })
}

function updateKick(dt: number) {
  const raw = audio.bands[0] + audio.bands[1]
  kickAvg += (raw - kickAvg) * Math.min(1, 1.5 * dt)
  const hit = kickAvg > 1e-4 ? Math.min(1, Math.max(0, raw / kickAvg - 1.15)) : 0
  kick = hit > kick ? hit : Math.max(0, kick - 4 * dt)
}

function setShown(show: boolean) {
  shown = show
  for (const h of heads) {
    for (const b of h.beams) VisibilityComponent.getMutable(b).visible = show
    if (h.light !== null && h.home === null) LightSource.getMutable(h.light).active = show
  }
  if (show) return
  // Fully faded: hand the truss spots back exactly as they were.
  for (const h of heads) {
    if (h.light === null || h.home === null) continue
    Transform.getMutable(h.light).rotation = { ...h.home.rotation }
    const ls = LightSource.getMutable(h.light)
    ls.color = { ...h.home.color }
    ls.intensity = h.home.intensity
  }
}

export function setSpotsDance(value: boolean) {
  danceOn = value
}

function update(dt: number) {
  const style = rockSpots.style ?? songStyle
  on = danceOn || style !== null
  rockSpots.hit = Math.max(0, rockSpots.hit - HIT_DECAY * dt)
  presence = on ? Math.min(1, presence + dt / FADE_TIME) : Math.max(0, presence - dt / FADE_TIME)
  if (presence > 0 && !shown) {
    takeOverSpots()
    setShown(true)
  }
  if (!shown) return
  if (presence === 0) {
    setShown(false)
    return
  }

  updateKick(dt)
  const sb = getSongBeat()
  const bpm = sb?.bpm ?? DEFAULT_BPM
  freeBeat += (dt * bpm) / 60
  grooveBeat = sb?.beat ?? freeBeat
  const beat = Math.floor(grooveBeat)
  if (beat !== lastBeat) {
    if (lastBeat !== null && on) onBeat(beat)
    lastBeat = beat
  }
  // One full sweep every four beats; bass hits shove it forward.
  swing += ((dt * bpm) / 60) * (Math.PI / 2) * (1 + kick * 1.5)

  const grow = presence * presence * (3 - 2 * presence)
  // The rock poses snap; everything else glides.
  const k = Math.min(1, (style === 'riff' || style === 'drive' || style === 'clash' ? AIM_RATE * 2.2 : AIM_RATE) * dt)
  const hit = rockSpots.hit
  heads.forEach((h, i) => {
    h.aim = Quaternion.slerp(h.aim, style !== null ? rockTarget(h, i, style) : target(h, i, pattern), k)
    if (h.light !== null && LightSource.has(h.light)) {
      const want = style !== null ? LIGHT_INTENSITY * (0.75 + 0.75 * hit) : (h.home?.intensity ?? LIGHT_INTENSITY)
      if (LightSource.get(h.light).intensity !== want) LightSource.getMutable(h.light).intensity = want
    }
    Transform.getMutable(h.pivot).rotation = h.aim
    if (h.light !== null && h.home !== null) {
      // Truss spots: dance while on, then swing back to their own aim as the beams fade.
      Transform.getMutable(h.light).rotation = on ? h.aim : Quaternion.slerp(h.home.rotation, h.aim, grow)
    }
    const w = h.def.beamWidth * (1 + kick * 0.15 + hit * 0.6)
    // Beams grow out of the lamp: the plane's centre stays halfway along its current length.
    for (const b of h.beams) {
      const t = Transform.getMutable(b)
      t.position = Vector3.create(0, 0, (BEAM_LENGTH * grow) / 2)
      t.scale = Vector3.create(w * grow, BEAM_LENGTH * grow, 1)
    }
  })
}

export function setupSpots() {
  HEAD_DEFS.forEach((def, i) => createHead(def, i))
  engine.addSystem(update)
}
