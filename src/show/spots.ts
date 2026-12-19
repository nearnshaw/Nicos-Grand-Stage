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
import { comfort } from '../comfort'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { feel } from './feel'
import { createFixtureHead, FixtureHead, setFixtureLens } from './fixtures'
import { getSongBeat } from './show'

// 'spots-dance': the stage spotlights go wild. Every head sits on a yoke of the stage structure
// (see fixtures.ts): five on the bar over the screen, two on each amp tower's crossbar and two
// uplights on the deck. The three middle ones on the bar are the truss spots (Smart Items placed
// in the editor), taken over while the effect is on. Every head sweeps on its own path,
// switching between unison, mirrored and free-for-all patterns every two bars, and every head
// changes color on the beat. Spot lights have no visible beam in the air, so each head also carries
// a fake beam: three crossed planes with a soft wedge texture. When the effect stops, the truss
// spots ease back to their own aim and color.
// Demasiado drives the same heads in a rock style instead (rockSpots, written by rock.ts): warm
// colors, symmetric poses that snap on the beat, beams converging skyward through the build-ups,
// and a flash on every big hit.
// Calm visuals (comfort.ts): the heads glide slowly, never snap or flash, and change color only
// every 16 beats.
// 5 años después drives them in its own styles (setSongSpots, from its effects): see SongSpotStyle.

const DEFAULT_BPM = 128 // when no song with a known tempo is running (effect toggled by hand)
const FADE_TIME = 1.2 // seconds for beams to grow in / shrink away
// The dance ('spots-dance') goes out much faster: it ends on a hit, and beams still shrinking and
// lamps still lit into the calm that follows read as lights left on (owner, 2026-11-25).
const DANCE_OUT_TIME = 0.3
const CALM_AIM_RATE = 1.2 // per second, calm visuals: how quickly a head follows its target
const CALM_SWING = 0.3 // calm visuals: share of the sweep speed
const CALM_COLOR_BEATS = 16 // calm visuals: beats between color (and pose) changes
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

// The mounts, from tools/stage/build_stage.py. Stage centre (the middle of the platform's front
// edge) is world (64, FLOOR_Y, 80); the amp towers stand at x 48.4 and 79.6, turned 14 degrees in.
const BAR_Y = FLOOR_Y + 14.12
const BAR_Z = 84.65
const TOWER_Y = FLOOR_Y + 16.72
const HEAD_DEFS: HeadDef[] = [
  { name: 'Stage Spot Left', position: Vector3.create(59, BAR_Y, BAR_Z), light: true, yaw: [-15, 50], elevation: [-35, 28], beamWidth: 10 },
  { name: 'Stage Spot Center', position: Vector3.create(64, BAR_Y, BAR_Z), light: true, yaw: [0, 55], elevation: [-35, 28], beamWidth: 10 },
  { name: 'Stage Spot Right', position: Vector3.create(69, BAR_Y, BAR_Z), light: true, yaw: [15, 50], elevation: [-35, 28], beamWidth: 10 },
  { position: Vector3.create(54, BAR_Y, BAR_Z), light: true, yaw: [-30, 45], elevation: [-10, 35], beamWidth: 9 },
  { position: Vector3.create(74, BAR_Y, BAR_Z), light: true, yaw: [30, 45], elevation: [-10, 35], beamWidth: 9 },
  { position: Vector3.create(52.8, FLOOR_Y + 1.62, 83), light: false, yaw: [-20, 40], elevation: [58, 18], beamWidth: 8 },
  { position: Vector3.create(75.2, FLOOR_Y + 1.62, 83), light: false, yaw: [20, 40], elevation: [58, 18], beamWidth: 8 },
  { position: Vector3.create(45.95, TOWER_Y, 83.74), light: false, yaw: [10, 40], elevation: [-22, 30], beamWidth: 9 },
  { position: Vector3.create(50.03, TOWER_Y, 84.76), light: false, yaw: [25, 40], elevation: [-28, 28], beamWidth: 9 },
  { position: Vector3.create(77.97, TOWER_Y, 84.76), light: false, yaw: [-25, 40], elevation: [-28, 28], beamWidth: 9 },
  { position: Vector3.create(82.05, TOWER_Y, 83.74), light: false, yaw: [-10, 40], elevation: [-22, 30], beamWidth: 9 }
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
// Resistiendo's styles: 'dread' is the slow sweep in dark reds, searchlights looking for something
// in the dark; 'attack' is the climax, every head snapping to its own pose every two beats, in reds
// and a white-hot orange that change once a bar (never on the beat: saturated red).
export type SongSpotStyle = 'groove' | 'funk' | 'clash' | 'sweep' | 'luna' | 'dread' | 'attack'
let songStyle: SongSpotStyle | null = null

// Luna Roja's upbeat ('luna', owner 2026-12-19: more lights joining as the part builds, their
// intensity on the lows like the two yellow spots of lunaSpots.ts). The heads come on in pairs,
// beams raised into the night in a fan, swaying slowly, each beam's brightness and width following
// the bass. The three truss spots that light the stage stay as they are.
const LUNA_ORDER = [7, 10, 8, 9, 3, 4, 5, 6] // HEAD_DEFS: outer towers, inner towers, the bar, the deck
const LUNA_COLORS: RGB[] = [
  [1, 0.8, 0.22],
  [1, 0.6, 0.25]
]
const LUNA_JOIN = 2.5 // seconds for a head to come on
const LUNA_PAINT = 0.08 // seconds between repaints
const LUNA_SWAY = 6.4 // seconds: two bars at 150 BPM
let lunaLit = 0 // how many of LUNA_ORDER are on
let lunaClock = 0
let lunaSincePaint = 0
const lunaShare: number[] = []
const lunaPainted: number[] = []

export function setSongSpots(style: SongSpotStyle | null, lit = 0) {
  lunaLit = lit
  // Resistiendo's reds are there from the first moment: no beam shows the last song's colors
  // in the dark while it waits for its next color change.
  if ((style === 'dread' || style === 'attack') && style !== songStyle) {
    const palette = style === 'dread' ? DREAD_PALETTE : ATTACK_PALETTE
    heads.forEach((h, i) => {
      h.color = palette[i % palette.length]
      paintBeams(h)
    })
  }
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
const DREAD_PALETTE: RGB[] = [
  [0.85, 0.05, 0.04],
  [0.6, 0.03, 0.06]
]
const ATTACK_PALETTE: RGB[] = [
  [1, 0.06, 0.03],
  [1, 0.3, 0.08],
  [0.8, 0.03, 0.1]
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
  fixture: FixtureHead // the can on the yoke, turning with the pivot
  aim: Quaternion
  phase: [number, number] // per-axis phase offsets for the free pattern
  rate: [number, number] // per-axis speed multipliers for the free pattern
  color: RGB // shown
}

const heads: Head[] = []
let on = false
let danceOn = false
let dancePace = 1
let quickOut = false // the dance was the last thing on: fade out in DANCE_OUT_TIME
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
let wasLuna = false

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
  setFixtureLens(h.fixture, c)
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
    fixture: createFixtureHead(pivot),
    aim,
    phase: [rand(0, Math.PI * 2), rand(0, Math.PI * 2)],
    rate: [rand(0.6, 1.4), rand(0.7, 1.6)],
    color: PALETTE[i % PALETTE.length]
  }
  paintBeams(h)
  setFixtureLens(h.fixture, null)
  heads.push(h)
}

// The editor's truss spots exist once the scene has loaded; find them then and remember how they
// were set up. While idle, their cans point where their own lights do.
let allTaken = false
// A head at rest: its can back to its own aim, the lens in its idle glow (a truss spot's lens
// in that spot's own color, since its light stays on).
function restHead(h: Head) {
  if (h.home !== null) {
    Transform.getMutable(h.pivot).rotation = { ...h.home.rotation }
    setFixtureLens(h.fixture, [h.home.color.r, h.home.color.g, h.home.color.b], 2.5)
  } else {
    setFixtureLens(h.fixture, null)
  }
}

function takeOverSpots() {
  allTaken = true
  for (const h of heads) {
    if (h.def.name === undefined || h.light !== null) continue
    const e = engine.getEntityOrNullByName(h.def.name)
    if (e === null || !LightSource.has(e) || !Transform.has(e)) {
      allTaken = false
      continue
    }
    h.light = e
    const ls = LightSource.get(e)
    h.home = { rotation: { ...Transform.get(e).rotation }, color: { ...(ls.color ?? Color3.White()) }, intensity: ls.intensity ?? LIGHT_INTENSITY }
    if (!shown) restHead(h)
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
  if (style === 'sweep' || style === 'dread') {
    // Slow and wide, lifted into the rain over the crowd.
    const a = swing * 0.12 + i * 0.9
    return Quaternion.lookRotation(direction(s * 18 + 30 * Math.sin(a), isUplight(h) ? 66 + 10 * Math.sin(a * 0.7) : 8 + 26 * Math.sin(a * 0.6)))
  }
  if (style === 'clash' || style === 'attack') {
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
  if (comfort.on && beat % CALM_COLOR_BEATS !== 0) return
  const style = rockSpots.style ?? songStyle
  if (style === 'luna') return // steady colors, no poses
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
  if (style === 'groove' || style === 'funk' || style === 'clash' || style === 'sweep' || style === 'dread' || style === 'attack') {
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
  if ((style === 'clash' || style === 'attack') && beat % 2 === 0) rockPose = (rockPose + 1 + Math.floor(Math.random() * (ROCK_POSES.length - 1))) % ROCK_POSES.length
  const every = style === 'groove' || style === 'attack' ? 4 : style === 'funk' ? 2 : style === 'clash' ? 1 : 8
  if (beat % every !== 0) return
  rockColor += 1
  const palette =
    style === 'clash' ? CLASH_PALETTE : style === 'sweep' ? SWEEP_PALETTE : style === 'dread' ? DREAD_PALETTE : style === 'attack' ? ATTACK_PALETTE : SEVENTIES_PALETTE
  heads.forEach((h, i) => {
    h.color = palette[(rockColor + i * (style === 'clash' ? 1 : 2)) % palette.length]
    paintBeams(h)
  })
}

// Luna Roja's upbeat: see LUNA_ORDER.
function updateLuna(dt: number, grow: number) {
  lunaClock += dt
  lunaSincePaint += dt
  const repaint = lunaSincePaint >= LUNA_PAINT
  if (repaint) lunaSincePaint = 0
  const level = feel.heard ? feel.bass : 0.35
  const wave = Math.sin((lunaClock * 2 * Math.PI) / LUNA_SWAY)
  heads.forEach((h, i) => {
    const rank = LUNA_ORDER.indexOf(i)
    const want = rank >= 0 && rank < lunaLit ? 1 : 0
    const share = (lunaShare[i] = want > (lunaShare[i] ?? 0) ? Math.min(1, (lunaShare[i] ?? 0) + dt / LUNA_JOIN) : Math.max(0, (lunaShare[i] ?? 0) - dt / LUNA_JOIN))
    const g = grow * share * share * (3 - 2 * share)
    if (h.home !== null) {
      // A truss spot: left lighting the stage as it does at rest, no beam.
      Transform.getMutable(h.pivot).rotation = { ...h.home.rotation }
    } else {
      const s = side(h)
      // A fan over the crowd: the towers lean out the most, each pair swaying against the next.
      const lean = isUplight(h) ? 14 : rank < 2 ? 46 : rank < 4 ? 30 : 16
      const yaw = s * (lean + 10 * wave * (rank % 4 < 2 ? 1 : -1))
      const el = (isUplight(h) ? 64 : 50) + 6 * Math.cos((lunaClock * 2 * Math.PI) / LUNA_SWAY + rank)
      h.aim = Quaternion.slerp(h.aim, Quaternion.lookRotation(direction(yaw, el)), Math.min(1, 3 * dt))
      Transform.getMutable(h.pivot).rotation = h.aim
      if (h.light !== null && LightSource.has(h.light)) LightSource.getMutable(h.light).intensity = LIGHT_INTENSITY * g * (0.2 + 0.8 * level)
    }
    const w = h.def.beamWidth * 0.8 * (0.8 + 0.4 * level)
    for (const b of h.beams) {
      const t = Transform.getMutable(b)
      t.position = Vector3.create(0, 0, (BEAM_LENGTH * g) / 2)
      t.scale = Vector3.create(w * g, BEAM_LENGTH * g, 1)
    }
    const shown = g > 0 ? 0.1 + 0.9 * level : -1
    if (!repaint || Math.abs(shown - (lunaPainted[i] ?? -2)) < 0.05) return
    lunaPainted[i] = shown
    if (g === 0) {
      restHead(h)
      return
    }
    const c = LUNA_COLORS[rank < 0 ? 0 : (rank >> 1) % LUNA_COLORS.length]
    h.color = c
    setFixtureLens(h.fixture, c, 0.6 + 4 * level)
    for (const b of h.beams) {
      Material.setPbrMaterial(b, {
        texture: Material.Texture.Common({ src: BEAM_TEXTURE }),
        emissiveTexture: Material.Texture.Common({ src: BEAM_TEXTURE }),
        albedoColor: Color4.create(c[0], c[1], c[2], 0.1 + 0.36 * level),
        emissiveColor: Color3.create(c[0], c[1], c[2]),
        emissiveIntensity: 0.6 + 2.4 * level,
        roughness: 1,
        metallic: 0,
        castShadows: false,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
      })
    }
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
  if (show) {
    for (const h of heads) setFixtureLens(h.fixture, h.color)
    return
  }
  // Fully faded: hand the truss spots back exactly as they were.
  for (const h of heads) {
    restHead(h)
    if (h.light === null || h.home === null) continue
    Transform.getMutable(h.light).rotation = { ...h.home.rotation }
    const ls = LightSource.getMutable(h.light)
    ls.color = { ...h.home.color }
    ls.intensity = h.home.intensity
  }
}

// `pace`: share of the dance's sweep speed (Schadenfreude's guitar solo runs it at half).
export function setSpotsDance(value: boolean, pace = 1) {
  dancePace = pace
  danceOn = value
}

function update(dt: number) {
  const style = rockSpots.style ?? songStyle
  on = danceOn || style !== null
  if (on) quickOut = style === null
  rockSpots.hit = Math.max(0, rockSpots.hit - HIT_DECAY * dt)
  // 5 años después, the heavier sections: the beams widen and the lamps brighten on every snare
  // heard in the music (beats 2 and 4, 1.5 a second).
  if ((songStyle === 'funk' || songStyle === 'clash') && feel.snare > 0) rockSpots.hit = Math.max(rockSpots.hit, 0.5 * feel.snare)
  presence = on ? Math.min(1, presence + dt / FADE_TIME) : Math.max(0, presence - dt / (quickOut ? DANCE_OUT_TIME : FADE_TIME))
  if (presence > 0 && !shown) {
    takeOverSpots()
    setShown(true)
  }
  if (!shown) {
    if (!allTaken) takeOverSpots()
    return
  }
  if (presence === 0) {
    setShown(false)
    return
  }

  const calm = comfort.on
  updateKick(dt)
  if (calm) kick = 0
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
  swing += ((dt * bpm) / 60) * (Math.PI / 2) * (1 + kick * 1.5) * (calm ? CALM_SWING : 1) * (danceOn && style === null ? dancePace : 1)

  const grow = presence * presence * (3 - 2 * presence)
  // The rock poses snap; everything else glides.
  const k = Math.min(1, (calm ? CALM_AIM_RATE : style === 'riff' || style === 'drive' || style === 'clash' || style === 'attack' ? AIM_RATE * 2.2 : AIM_RATE) * dt)
  const hit = calm ? 0 : rockSpots.hit
  if (style === 'luna') {
    wasLuna = true
    updateLuna(dt, grow)
    return
  }
  if (wasLuna) {
    // Back from Luna Roja's look: every head gets its beam's usual paint again.
    wasLuna = false
    lunaShare.length = 0
    lunaPainted.length = 0
    heads.forEach((h) => paintBeams(h))
  }
  heads.forEach((h, i) => {
    h.aim = Quaternion.slerp(h.aim, style !== null ? rockTarget(h, i, style) : target(h, i, pattern), k)
    if (h.light !== null && LightSource.has(h.light)) {
      // A head's own lamp dims with its beam, so it is dark by the time the beam is gone. (A truss
      // spot goes back to its own setup instead: it is lit in the venue's resting look too.)
      const want = (style !== null ? LIGHT_INTENSITY * (0.75 + 0.75 * hit) : (h.home?.intensity ?? LIGHT_INTENSITY)) * (h.home === null ? grow : 1)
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
