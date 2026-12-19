import {
  Billboard,
  BillboardMode,
  engine,
  Entity,
  LightSource,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  TextureWrapMode,
  Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { calmRate, comfort } from '../comfort'
import { flashSky } from '../skyReactive'
import { FLOOR_Y, SCENE_BOUNDS } from '../venue'
import { getSongBeat, songRun } from './show'

// Resistiendo: something huge lurks in the dark around the venue, waiting to attack.
//  - 'pendulum': a giant crescent blade on a heavy steel arm, swinging over the front of the crowd,
//    a tic at one end of its swing and a toc at the other, every two beats (~1.1 s, like a big
//    clock). A thick arm with collars and a hub, in the blade's own shade and glow, so it reads as
//    a pendulum, not a moon.
//    Blade and arm glint on each tic. It lowers a little while it is out, never past the top of
//    the screen (owner), and is pulled back up when it goes.
//  - 'eyes-few' / 'eyes-many' / 'eyes-swarm': eyeshine, pairs of animal eyes catching the light in
//    the dark around the venue, low to the ground, opening one by one and blinking. 'eyes-red'
//    turns them red; 'eyes-creep' brings them slowly closer (they back off when it ends). They
//    stay off the pier, beyond its walls.
//  - 'veins': cracks in the ground under the crowd glowing red with the bass, the song's heartbeat.
//  - 'tentacles-lurk' / 'tentacles-rise' / 'tentacles-thrash': six dark tentacles around the
//    venue, curling toward the crowd. Lurking, only their tips show; rising, they climb a step
//    with every loop of the riff (32 beats), coil through each loop's drum fill and recoil on its
//    first beat; thrashing, they are fully up and whip about. A song can give them its own loop
//    (`beat.loop` in songs.ts: Demasiado's 16-beat phrases); the fill is always its last bar. They recoil on the snare hits like a
//    spring (no jumps: their wave speed and size glide between modes).
//  - 'the-eye': a colossal eye opens in the sky behind the stage over one bar, then follows each
//    player with its gaze (every client sees it look at them). Its lids close over a round iris
//    (a sprite sheet of lid frames in front of it), so the iris never squashes. When it goes, the
//    lids drop quickly to a slit, it peeps for a couple of seconds, then shuts.
//  - 'eye-lasers': red beams from its pupil sweeping the crowd in patterns that change every 2 bars.
//  - 'fill-lights': the drums, seen. One light over the crowd flashes warm on the kick and cold
//    white on the snare, the veins flare on the kick and the eyes on the snare; strongest in the
//    last two bars of each loop, where the fills are. At most 3 flashes a second (photosensitivity).
// Locked to the song's beat (110 BPM) when one is playing; toggled by hand, to a free 110 BPM clock.

const BPM = 110
const LOOP = 32 // beats per loop of the main riff; the loops start on beat 128 (1:10.2), a multiple of 32
const FILL_LIGHTS = 24 // the fill lights are strongest over the last two bars

// ── Pendulum ──
// Pivot high over the front of the crowd, in front of the screen (its face is at z 85.5).
// The blade's lowest edge is 0.39 of its height below its centre (pendulum-blade.png). At the end
// of its descent it is 18 m above the floor, above the sightline to the screen's top (13.45 m) from
// anywhere past z 60, so it never covers the screen (owner, round 2).
const PIVOT = Vector3.create(64, FLOOR_Y + 52, 76)
const ARM_START = 25 // m from the pivot to the blade's centre when it comes out
const ARM_END = 31 // m after DESCENT_TIME
const DESCENT_TIME = 200 // seconds: in Resistiendo it is out 1:10 → 4:37
const SWING_BEATS = 2
const SWING = 17 // degrees either side
const BLADE_W = 16
const BLADE_H = 8
const ARM_RADIUS = 0.55
const COLLARS = [0.3, 0.55, 0.8] // along the arm, as shares of its length
const DROP_TIME = 6 // seconds to lower in from above, and to be pulled back up
const HIDE_LIFT = 60 // metres above its place while away
const GLINT_DECAY = 5 // per second
const BLADE_TEXTURE = 'assets/Images/pendulum-blade.png'
const STEEL = Color3.create(0.55, 0.65, 0.8)
const BODY_SHADE = 0.24 // the blade body's grey in pendulum-blade.png
const STEEL_RED = Color3.create(1, 0.25, 0.15)

// ── Eyes in the dark ──
const EYE_PAIRS = 36
const EYE_COUNT = { few: 10, many: 24, swarm: 36 }
const EYE_CENTER = { x: 64, z: 58 }
const EYE_SIZE = 0.34 // m, one eye's glow
const EYE_STAGGER = 7 // seconds over which newly woken eyes open, one by one
const OPEN_RATE = 0.8 // per second
const CLOSE_RATE = 1.4
const BLINK_TIME = 0.18
const CREEP_TIME = 85 // seconds to come all the way in
const CREEP_NEAR = 0.6 // share of their distance they end at
const CREEP_BACK = 12 // seconds to back off
// The pier (sea.ts) runs x 40–88 the full length of the venue; eyes keep this far out from its
// middle, beyond its walls, so they only ever watch from the sides.
const OFF_PIER = 30
// Eyeshine colours: two kinds of creature, amber and a pale green-gold. 'eyes-red' turns all red.
const SHINE = [Color3.create(1, 0.62, 0.2), Color3.create(0.75, 0.9, 0.35)]
const RED = Color3.create(1, 0.08, 0.04)
const EYE_TEXTURE = 'assets/Images/eyeshine.png'

// ── Veins ──
const VEINS_CENTER = Vector3.create(64, FLOOR_Y + 0.06, 52)
const VEINS_SIZE = 84
const VEINS_COLOR = Color3.create(1, 0.16, 0.04)
const VEINS_TEXTURE = 'assets/Images/veins.png'

// ── Tentacles ──
// Around the venue on the outer ground: behind the stage's sides, the flanks, behind the crowd.
// The two behind the stage stand well out to the sides (owner, 2026-11-27: at x 22 and 106 they
// sat right behind Demasiado's monoliths, x 34 and 94, seen from the crowd, and curled into them).
const TENTACLE_BASES = [
  { x: 0, z: 104 },
  { x: 128, z: 104 },
  { x: 6, z: 66 },
  { x: 122, z: 66 },
  { x: 20, z: 16 },
  { x: 108, z: 16 }
]
const SEGMENTS = 10
const SEG_LEN = 3.6
const R_BASE = 2.4
const R_TIP = 0.25
const CURL = 4.5 // degrees per segment, leaning toward the crowd
const RISE_RATE = 0.16 // per second
const SINK_RATE = 0.1
// Recoil is a damped spring: hits kick its velocity, so the tentacles whip back and settle.
const SPRING = 9 // rad/s
const DAMPING = 0.45
const RECOIL = 7 // degrees per segment at a recoil of 1

export type TentacleMode = 'lurk' | 'rise' | 'thrash'

type TentacleDef = {
  base: number // how far up (0..1) when the mode starts
  step: number // added at each new loop
  max: number
  amp: number // degrees of wave per segment
  speed: number // radians per second of the wave
  crash: number // sky flash on each loop's first beat (0 = none)
}

const TENTACLE_MODES: Record<TentacleMode, TentacleDef> = {
  lurk: { base: 0.22, step: 0.05, max: 0.45, amp: 3, speed: 0.6, crash: 0 },
  rise: { base: 0.55, step: 0.15, max: 1, amp: 5, speed: 1.1, crash: 0.3 },
  thrash: { base: 1, step: 0, max: 1, amp: 9, speed: 2.4, crash: 0.4 }
}

// ── The eye in the sky ──
// Behind the stage, above everything. Its white is a pointed almond (half-height 1 − u²); the
// iris (0.56 of its height) and its gaze offsets are sized so the iris never leaves the almond.
// The lids are a plane 4 % larger in front, showing one of 32 frames of beast-lids.png.
const BEAST_POS = Vector3.create(64, FLOOR_Y + 46, 130)
const BEAST_W = 46
const BEAST_H = 23
const IRIS = BEAST_H * 0.56
const LIDS_SCALE = 1.04
const LID_FRAMES = 32
const LID_COLS = 4
const LID_ROWS = 8
const GAZE_X = 6.2 // metres the iris moves either way
const GAZE_Y = 1.15
const OPEN_TIME = (60 / BPM) * 4 // one bar: the marker one bar early lands it fully open on the climax
const SHUT_SHARE = 0.25 // of OPEN_TIME it first shows shut, a dark almond in the splitting sky
// Closing (owner, round 3: the slow close felt laggy): the lids drop quickly to a slit, the eye
// peeps through it for a couple of seconds, still following you, then shuts.
const CLOSE_TO_PEEP = 0.7 // seconds from open to the slit
const PEEP = 0.1 // openness of the slit
const PEEP_HOLD = 2.5 // seconds peeping
const SHUT_TIME = 0.35
const BEAST_EYE_TEXTURE = 'assets/Images/beast-eye.png'
const IRIS_TEXTURE = 'assets/Images/beast-iris.png'
const LIDS_TEXTURE = 'assets/Images/beast-lids.png'

const LASERS = 6
const LASER_TARGET = { x: 64, z: 58 }
const LASER_COLOR = Color3.create(1, 0.08, 0.04)

// ── Fill lights ──
const FILL_LIGHT_POS = Vector3.create(64, FLOOR_Y + 10, 62)
const KICK_COLOR = Color3.create(1, 0.45, 0.2) // warm, not a saturated red (photosensitivity)
const SNARE_COLOR = Color3.create(0.75, 0.85, 1)
const KICK_CANDELA = 60000
const SNARE_CANDELA = 90000
const FLASH_GAP = 0.34 // seconds between any two flashes: at most 3 a second
const FLASH_DECAY = 7 // per second
const OUTSIDE_FILLS = 0.45 // strength of the flashes before the last two bars of a loop

const PAINT_INTERVAL = 0.05

// Live drum hits: sharp jumps over the recent average that also reach a share of the recent peak.
// Snare in the crack bands (as for How Deep Is Your Love's moon, luna.ts); kick in the lowest two.
// Tuned on the file's analysis: ~35 snares and ~50 kicks a minute in the loud sections.
const CRACK_JUMP = 1.8
const CRACK_PEAK = 0.7
const CRACK_GAP = 0.45 // seconds
const KICK_JUMP = 1.5
const KICK_PEAK = 0.7
const KICK_GAP = 0.3

let now = 0 // local clock, seconds

// ── State ──

let pendulumOn = false
let pendulumK = 0 // 0 = away, 1 = in place
let pendulumTime = 0 // seconds out, for the descent
let lastTic: number | null = null
let glint = 0
let glintPainted = -1
let pendulumRed = false
let pendulumRedPainted: boolean | null = null
let sincePendulumPaint = 0
let pivot: Entity | null = null
let arm: Entity | null = null
let blade: Entity | null = null
const collars: Entity[] = []
const steel: Entity[] = [] // hub, arm, collars, socket: one material
let socket: Entity | null = null
let pendulumShown = false

type EyePair = {
  root: Entity
  eyes: Entity[]
  kind: number // index into SHINE
  angle: number // radians from north (+Z, the stage) toward east (+X)
  distance: number
  near: number // share of its distance it creeps in to
  height: number
  size: number
  rank: number // order in which pairs wake
  open: number
  wakeAt: number | null // local time it starts opening
  nextBlink: number
  blinkUntil: number
  phase: number
  shown: boolean
}

const eyePairs: EyePair[] = []
let eyeCount = 0
let eyesRed = false
let eyesRedPainted: boolean | null = null
let creepOn = false
let creep = 0
let widen = 0

let veinsOn = false
let veins: Entity | null = null
let veinsK = 0
let bassAvg = 0
let bassPeak = 0.01
let pulse = 0
let veinsPainted = -1
let sinceVeinsPaint = 0

type Tentacle = { root: Entity; joints: Entity[]; meshes: Entity[]; tip: Entity; phase: number; x: number; z: number }
const tentacles: Tentacle[] = []
let tentacleMode: TentacleMode | null = null
let tentacleDef: TentacleDef = TENTACLE_MODES.lurk
let rise = 0
let riseTarget = 0
let loopAtStart = 0
let lastLoop: number | null = null
let coil = 0
let recoil = 0
let recoilVel = 0
let wave = 0 // the wave's phase, advanced by its (gliding) speed
let waveSpeed = TENTACLE_MODES.lurk.speed
let waveAmp = TENTACLE_MODES.lurk.amp
let tipFlare = 0
let tentaclesShown = false

let beastOn = false
let lasersOn = false
let beastK = 0 // 0 = closed, 1 = open: how far through opening
let closeTime = 0 // seconds since it was told to close
let openAtClose = 0 // openness when it was told to close
let beastRoot: Entity | null = null
let iris: Entity | null = null
let lids: Entity | null = null
let lidFrame = -1
let gazeX = 0
let gazeY = 0
let saccadeAt = 0
let saccadeX = 0
let blinkAt = 0
let blinkK = 0 // 0..1 of a blink in progress
let openness = 0
let landed = false
let irisFlare = 0
let irisPainted = -1
let sinceIrisPaint = 0
let beastShown = false
const lasers: Entity[] = []
let laserLevel = 0
let synthPeak = 0.01
let lasersShown = false

let fillLightsOn = false
let fillLight: Entity | null = null
let lightLevel = 0
let lightColor = KICK_COLOR
let lastFlash = -10
let kickFlare = 0
let lightActive = false

let crackAvg = 0
let crackPeak = 0.01
let lastCrack = -10
let kickAvg = 0
let kickPeak = 0.01
let lastKick = -10

// ── Effect setters (effects.ts) ──

export function setPendulum(on: boolean) {
  pendulumOn = on
}

export function setLurkers(count: 'few' | 'many' | 'swarm' | null, red: boolean, creepValue: boolean) {
  const next = count === null ? 0 : EYE_COUNT[count]
  // Pairs that just woke open one by one over the next few seconds.
  for (const pair of eyePairs) {
    if (pair.rank >= eyeCount && pair.rank < next) {
      pair.wakeAt = now + ((pair.rank - eyeCount) / Math.max(1, next - eyeCount)) * EYE_STAGGER
      pair.nextBlink = pair.wakeAt + 3 + random() * 5 // the first blink once fully open
    }
    if (pair.rank >= next) pair.wakeAt = null
  }
  eyeCount = next
  eyesRed = red
  pendulumRed = red // the blade's glint turns red with the eyes
  creepOn = creepValue
}

export function setVeins(on: boolean) {
  veinsOn = on
}

// The tentacles' skin. 'beast': Resistiendo's and Demasiado's, near-black with a dull red sheen and
// red tips. 'alien': Schadenfreude's (owner, 2026-12-19: tentacles there too, in another palette),
// wet dark teal with an acid-green sheen and magenta tips.
export type TentacleLook = 'beast' | 'alien'
let tentacleLook: TentacleLook = 'beast'

function paintTentacles() {
  const alien = tentacleLook === 'alien'
  for (const t of tentacles) {
    for (const mesh of t.meshes) {
      Material.setPbrMaterial(mesh, {
        albedoColor: alien ? Color4.create(0.02, 0.1, 0.09, 1) : Color4.create(0.06, 0.025, 0.07, 1),
        emissiveColor: alien ? Color3.create(0.1, 0.9, 0.45) : Color3.create(0.3, 0.02, 0.14),
        emissiveIntensity: alien ? 0.45 : 0.35,
        metallic: 0.2,
        roughness: alien ? 0.15 : 0.3
      })
    }
    Material.setPbrMaterial(t.tip, {
      albedoColor: alien ? Color4.create(1, 0.15, 0.85, 1) : Color4.create(1, 0.1, 0.05, 1),
      emissiveColor: alien ? Color3.create(1, 0.15, 0.85) : RED,
      emissiveIntensity: 4,
      castShadows: false
    })
  }
}

export function setTentacleLook(look: TentacleLook) {
  if (look === tentacleLook) return
  tentacleLook = look
  paintTentacles()
}

export function setTentacles(mode: TentacleMode | null) {
  if (mode === tentacleMode) return
  tentacleMode = mode
  if (mode === null) return
  tentacleDef = TENTACLE_MODES[mode]
  loopAtStart = loopIndex(beatNow())
  lastLoop = loopAtStart
}

export function setBeastEye(on: boolean, lasersValue: boolean) {
  if (on && !beastOn) {
    landed = false
    // Told to open again while closing: the lids part from where they are.
    if (beastShown) beastK = SHUT_SHARE
  }
  if (!on && beastOn) {
    closeTime = 0
    openAtClose = openness
  }
  beastOn = on
  lasersOn = lasersValue
}

export function setFillLights(on: boolean) {
  fillLightsOn = on
}

// ── Helpers ──

function beatNow(): number {
  return getSongBeat()?.beat ?? (now * BPM) / 60
}

// The loop the tentacles keep time with: the playing song's own, or Resistiendo's 32-beat riff.
function tentacleLoop(): { beats: number; offset: number } {
  const song = songRun.song
  return (songRun.phase === 'playing' && song?.beat?.loop) || { beats: LOOP, offset: 0 }
}

function loopIndex(beat: number): number {
  const shape = tentacleLoop()
  return Math.floor((beat - shape.offset) / shape.beats)
}

function smooth(k: number) {
  return k * k * (3 - 2 * k)
}

function texture(src: string) {
  return Material.Texture.Common({ src, wrapMode: TextureWrapMode.TWM_CLAMP })
}

// A seeded random sequence, so every client places the eyes and tentacles the same way.
let seed = 9
function random() {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

// Visibility that also hides the entity's children (by default it does not, which left hidden
// parents' children showing: the eye in the sky as a thin line all song long, closed eyes).
function hidden(entity: Entity) {
  VisibilityComponent.create(entity, { visible: false, propagateToChildren: true })
}

function show(entity: Entity, visible: boolean) {
  VisibilityComponent.getMutable(entity).visible = visible
}

function updateDrums(dt: number) {
  const crack = audio.bands[5] + audio.bands[6]
  crackAvg += (crack - crackAvg) * Math.min(1, 6 * dt)
  crackPeak = Math.max(crack, 0.01, crackPeak * (1 - 0.15 * dt))
  const kick = audio.bands[0] + audio.bands[1]
  kickAvg += (kick - kickAvg) * Math.min(1, 6 * dt)
  kickPeak = Math.max(kick, 0.01, kickPeak * (1 - 0.15 * dt))
}

// 0..1 strength of a snare hit heard right now, or null.
function snareHit(): number | null {
  const crack = audio.bands[5] + audio.bands[6]
  if (crack > crackAvg * CRACK_JUMP && crack > crackPeak * CRACK_PEAK && now - lastCrack > CRACK_GAP) {
    lastCrack = now
    return Math.min(1, crack / crackPeak)
  }
  return null
}

function kickHit(): number | null {
  const kick = audio.bands[0] + audio.bands[1]
  if (kick > kickAvg * KICK_JUMP && kick > kickPeak * KICK_PEAK && now - lastKick > KICK_GAP) {
    lastKick = now
    return Math.min(1, kick / kickPeak)
  }
  return null
}

// ── Pendulum ──

function paintBlade() {
  if (blade === null) return
  const color = pendulumRed ? STEEL_RED : STEEL
  Material.setPbrMaterial(blade, {
    texture: texture(BLADE_TEXTURE),
    emissiveTexture: texture(BLADE_TEXTURE),
    emissiveColor: color,
    emissiveIntensity: 0.25 + 2.6 * glint,
    metallic: 0.85,
    roughness: 0.3,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
    alphaTest: 0.5,
    castShadows: false
  })
  // The hub, arm, collars and socket share one material in the blade's own shade (owner, round 3:
  // the brighter handle looked white): the blade texture's body grey, glowing as much as the
  // blade's body does (its emissive is scaled by that same grey), glinting with it.
  const steelMaterial = {
    albedoColor: Color4.create(BODY_SHADE * 0.92, BODY_SHADE * 0.96, BODY_SHADE, 1),
    emissiveColor: color,
    emissiveIntensity: BODY_SHADE * (0.25 + 2.6 * glint),
    metallic: 0.85,
    roughness: 0.3,
    castShadows: false
  }
  for (const e of steel) Material.setPbrMaterial(e, steelMaterial)
  glintPainted = glint
  pendulumRedPainted = pendulumRed
}

function updatePendulum(dt: number, beat: number) {
  if (pivot === null || arm === null || blade === null || socket === null) return
  pendulumK = pendulumOn ? Math.min(1, pendulumK + dt / DROP_TIME) : Math.max(0, pendulumK - dt / DROP_TIME)
  if (pendulumK > 0 && !pendulumShown) {
    pendulumShown = true
    show(pivot, true)
  }
  if (!pendulumShown) return
  if (pendulumK === 0) {
    pendulumShown = false
    pendulumTime = 0
    lastTic = null
    show(pivot, false)
    return
  }
  if (pendulumOn) pendulumTime += dt
  const len = ARM_START + (ARM_END - ARM_START) * smooth(Math.min(1, pendulumTime / DESCENT_TIME))
  const angle = SWING * Math.cos((Math.PI * beat) / SWING_BEATS)
  const tic = Math.floor(beat / SWING_BEATS + 0.02)
  if (lastTic !== null && tic !== lastTic) glint = comfort.on ? 0.25 : 1 // calm visuals: a faint glint
  lastTic = tic
  glint = Math.max(0, glint - GLINT_DECAY * dt * glint - 0.2 * dt)

  const p = Transform.getMutable(pivot)
  p.position = Vector3.create(PIVOT.x, PIVOT.y + HIDE_LIFT * (1 - smooth(pendulumK)), PIVOT.z)
  p.rotation = Quaternion.fromEulerDegrees(0, 0, angle)
  const a = Transform.getMutable(arm)
  a.position = Vector3.create(0, -len / 2, 0)
  a.scale = Vector3.create(1, len, 1)
  COLLARS.forEach((share, i) => {
    Transform.getMutable(collars[i]).position = Vector3.create(0, -len * share, 0)
  })
  Transform.getMutable(socket).position = Vector3.create(0, -len + BLADE_H * 0.08, 0)
  Transform.getMutable(blade).position = Vector3.create(0, -len, 0)

  sincePendulumPaint += dt
  if (sincePendulumPaint >= PAINT_INTERVAL && (Math.abs(glint - glintPainted) > 0.03 || pendulumRed !== pendulumRedPainted)) {
    sincePendulumPaint = 0
    paintBlade()
  }
}

// ── Eyes ──

function paintEyes() {
  for (const pair of eyePairs) {
    const color = eyesRed ? RED : SHINE[pair.kind]
    for (const e of pair.eyes) {
      Material.setPbrMaterial(e, {
        texture: texture(EYE_TEXTURE),
        emissiveTexture: texture(EYE_TEXTURE),
        albedoColor: Color4.create(color.r, color.g, color.b, 1),
        emissiveColor: color,
        emissiveIntensity: 1.8,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
        castShadows: false
      })
    }
  }
  eyesRedPainted = eyesRed
}

function updateEyes(dt: number) {
  if (eyesRed !== eyesRedPainted) paintEyes()
  creep = creepOn ? Math.min(1, creep + dt / CREEP_TIME) : Math.max(0, creep - dt / CREEP_BACK)
  const k = smooth(creep)
  widen = Math.max(0, widen - 4 * dt)

  for (const pair of eyePairs) {
    const awake = pair.wakeAt !== null && now >= pair.wakeAt
    if (awake && now >= pair.nextBlink) {
      pair.blinkUntil = now + BLINK_TIME
      pair.nextBlink = now + 2.5 + random() * 6.5
    }
    const wantOpen = awake && now >= pair.blinkUntil
    pair.open = wantOpen
      ? Math.min(1, pair.open + (now < pair.blinkUntil + 0.3 ? 6 : OPEN_RATE) * dt)
      : Math.max(0, pair.open - (awake ? 10 : CLOSE_RATE) * dt)
    if (pair.open > 0 && !pair.shown) {
      pair.shown = true
      show(pair.root, true)
    }
    if (!pair.shown) continue
    if (pair.open === 0 && !awake) {
      pair.shown = false
      show(pair.root, false)
      continue
    }
    const d = pair.distance * (1 - (1 - pair.near) * k)
    const t = Transform.getMutable(pair.root)
    t.position = Vector3.create(
      EYE_CENTER.x + Math.sin(pair.angle) * d,
      pair.height + 0.08 * Math.sin(now * 0.7 + pair.phase),
      EYE_CENTER.z + Math.cos(pair.angle) * d
    )
    const s = pair.size * (1 + 0.3 * widen)
    t.scale = Vector3.create(s, s * Math.max(0.02, pair.open), s)
  }
}

// ── Veins ──

function paintVeins(glow: number) {
  if (veins === null) return
  Material.setPbrMaterial(veins, {
    texture: texture(VEINS_TEXTURE),
    emissiveTexture: texture(VEINS_TEXTURE),
    albedoColor: Color4.create(VEINS_COLOR.r, VEINS_COLOR.g, VEINS_COLOR.b, Math.min(1, 0.25 + glow * 0.5)),
    emissiveColor: VEINS_COLOR,
    emissiveIntensity: glow * 2.2,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    castShadows: false
  })
  veinsPainted = glow
}

function updateVeins(dt: number, beat: number) {
  if (veins === null) return
  veinsK = veinsOn ? Math.min(1, veinsK + dt / 3) : Math.max(0, veinsK - dt / 4)
  const bass = audio.bands[0] + audio.bands[1]
  bassAvg += (bass - bassAvg) * Math.min(1, 2 * dt)
  bassPeak = Math.max(bass, 0.01, bassPeak * (1 - 0.1 * dt))
  // The level against the recent average and peak: the riff's notes stand out, the drone does not.
  // Without analysis (e.g. mobile) a heartbeat on the beat stands in for it.
  const level =
    bassPeak <= 0.0101 ? Math.exp(-6 * (beat - Math.floor(beat))) : Math.max(0, (bass - bassAvg * 0.7) / Math.max(0.01, bassPeak - bassAvg * 0.7))
  pulse += (level - pulse) * Math.min(1, calmRate(level > pulse ? 14 : 2.5) * dt)

  if (veinsK === 0) {
    if (veinsPainted !== 0) {
      show(veins, false)
      veinsPainted = 0
    }
    return
  }
  if (veinsPainted === 0) show(veins, true)
  const glow = veinsK * (0.2 + 1.3 * pulse ** 1.5 + 1.2 * kickFlare)
  sinceVeinsPaint += dt
  if (sinceVeinsPaint >= PAINT_INTERVAL && Math.abs(glow - veinsPainted) > 0.03) {
    sinceVeinsPaint = 0
    paintVeins(glow)
  }
}

// ── Tentacles ──

function updateTentacles(dt: number, beat: number, snare: number | null) {
  const def = tentacleDef
  let coilTarget = 0
  if (tentacleMode !== null) {
    const shape = tentacleLoop()
    const loop = loopIndex(beat)
    if (lastLoop !== null && loop > lastLoop && tentacleMode !== 'lurk') {
      // The first beat of a loop, after its fill: recoil, flash.
      recoilVel += 1.4 * SPRING
      tipFlare = 1
      if (def.crash > 0) flashSky(def.crash)
    }
    lastLoop = loop
    riseTarget = Math.min(def.max, def.base + def.step * Math.max(0, loop - loopAtStart))
    const inLoop = beat - shape.offset - loop * shape.beats
    const fill = shape.beats - 4
    if (tentacleMode !== 'lurk' && inLoop >= fill) coilTarget = (inLoop - fill) / 4
    if (snare !== null) recoilVel += (0.5 + 0.5 * snare) * SPRING * 0.6
  } else {
    riseTarget = 0
  }
  // Everything glides: mode changes ease the wave's size and speed instead of jumping its phase.
  const step = Math.min(dt, 0.05)
  coil += (coilTarget - coil) * Math.min(1, 4 * step)
  waveSpeed += (def.speed - waveSpeed) * Math.min(1, 0.8 * step)
  waveAmp += (def.amp - waveAmp) * Math.min(1, 1.5 * step)
  wave += waveSpeed * step
  recoilVel += (-SPRING * SPRING * recoil - 2 * DAMPING * SPRING * recoilVel) * step
  recoil += recoilVel * step
  tipFlare = Math.max(0, tipFlare - 3 * dt)
  rise = rise < riseTarget ? Math.min(riseTarget, rise + RISE_RATE * dt) : Math.max(riseTarget, rise - SINK_RATE * dt)

  if (rise > 0 && !tentaclesShown) {
    tentaclesShown = true
    for (const t of tentacles) show(t.root, true)
  }
  if (!tentaclesShown) return
  if (rise === 0) {
    tentaclesShown = false
    for (const t of tentacles) show(t.root, false)
    return
  }

  const baseY = FLOOR_Y - SEGMENTS * SEG_LEN * (1 - rise)
  const tipSize = 1.1 * (1 + 0.5 * Math.max(tipFlare, kickFlare))
  for (const t of tentacles) {
    Transform.getMutable(t.root).position = Vector3.create(t.x, baseY, t.z)
    for (let i = 0; i < SEGMENTS; i++) {
      const ramp = 0.35 + (0.65 * i) / (SEGMENTS - 1)
      const w = wave + t.phase - 0.55 * i
      const forward = CURL * (1 + 1.2 * coil) - RECOIL * recoil * ramp + waveAmp * ramp * Math.sin(w)
      const side = waveAmp * 0.8 * ramp * Math.sin(w * 0.8 + t.phase * 1.7)
      Transform.getMutable(t.joints[i]).rotation = Quaternion.fromEulerDegrees(forward, 0, side)
    }
    Transform.getMutable(t.tip).scale = Vector3.create(tipSize, tipSize, tipSize)
  }
}

// ── The eye in the sky and its lasers ──

function paintIris() {
  if (iris === null) return
  Material.setPbrMaterial(iris, {
    texture: texture(IRIS_TEXTURE),
    emissiveTexture: texture(IRIS_TEXTURE),
    emissiveColor: Color3.create(1, 0.75, 0.4),
    emissiveIntensity: 1.3 + 2.5 * irisFlare,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
    alphaTest: 0.5,
    castShadows: false
  })
  irisPainted = irisFlare
}

// Shows lid frame `frame` (0 = shut, LID_FRAMES − 1 = open). Frames run left to right, top to
// bottom; a texture's v runs up from its bottom row.
function paintLids(frame: number) {
  if (lids === null) return
  const col = frame % LID_COLS
  const row = Math.floor(frame / LID_COLS)
  const lidTexture = (src: string) =>
    Material.Texture.Common({
      src,
      wrapMode: TextureWrapMode.TWM_CLAMP,
      tiling: { x: 1 / LID_COLS, y: 1 / LID_ROWS },
      offset: { x: col / LID_COLS, y: 1 - (row + 1) / LID_ROWS }
    })
  Material.setPbrMaterial(lids, {
    texture: lidTexture(LIDS_TEXTURE),
    emissiveTexture: lidTexture(LIDS_TEXTURE),
    emissiveColor: Color3.create(1, 0.5, 0.4),
    emissiveIntensity: 0.6,
    roughness: 0.6,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
    alphaTest: 0.5,
    castShadows: false
  })
  lidFrame = frame
}

function laserTarget(i: number, beat: number): Vector3 {
  const pattern = Math.floor(beat / 8) % 3
  const a = (i / LASERS) * Math.PI * 2
  if (pattern === 0) {
    // A ring turning over the crowd.
    const r = 14
    const turn = a + (beat * Math.PI) / 8
    return Vector3.create(LASER_TARGET.x + r * Math.cos(turn), FLOOR_Y, LASER_TARGET.z + r * Math.sin(turn))
  }
  if (pattern === 1) {
    // A fan sweeping left and right, two beats each way.
    return Vector3.create(
      LASER_TARGET.x + (i - (LASERS - 1) / 2) * 6 * Math.cos((beat * Math.PI) / 2),
      FLOOR_Y,
      LASER_TARGET.z + 10 * Math.sin((beat * Math.PI) / 8 + i)
    )
  }
  // All on one point that wanders in a figure eight.
  const s = (beat * Math.PI) / 8
  return Vector3.create(LASER_TARGET.x + 16 * Math.sin(s) + Math.cos(a) * 1.5, FLOOR_Y, LASER_TARGET.z + 8 * Math.sin(2 * s) + Math.sin(a) * 1.5)
}

function updateBeast(dt: number, beat: number, snare: number | null) {
  if (beastRoot === null || iris === null) return
  if (beastOn) beastK = Math.min(1, beastK + dt / OPEN_TIME)
  else if (beastShown) {
    closeTime += dt
    if (closeTime >= CLOSE_TO_PEEP + PEEP_HOLD + SHUT_TIME) beastK = 0
  }
  if (beastK > 0 && !beastShown) {
    beastShown = true
    show(beastRoot, true)
    blinkAt = now + 8 + random() * 6
  }
  if (beastShown && beastK === 0) {
    beastShown = false
    show(beastRoot, false)
  }
  if (beastOn && beastK === 1 && !landed) {
    landed = true
    flashSky(0.7)
    if (!comfort.on) irisFlare = 1
  }

  if (beastShown) {
    // Opening: shut for the first part of the bar, then the lids part, fast at first. Closing:
    // down to a slit, peeping, then shut. Blinks now and then once fully open.
    if (beastOn && beastK === 1 && now >= blinkAt) {
      blinkK = 1
      blinkAt = now + 8 + random() * 6
    }
    blinkK = Math.max(0, blinkK - dt / 0.45)
    const blink = blinkK > 0 ? Math.abs(blinkK * 2 - 1) : 1 // closes and reopens
    let parted: number
    if (beastOn) parted = 1 - (1 - Math.max(0, (beastK - SHUT_SHARE) / (1 - SHUT_SHARE))) ** 3
    else if (closeTime < CLOSE_TO_PEEP) {
      const k = closeTime / CLOSE_TO_PEEP
      const peep = Math.min(PEEP, openAtClose)
      parted = openAtClose + (peep - openAtClose) * (1 - (1 - k) ** 2)
    } else if (closeTime < CLOSE_TO_PEEP + PEEP_HOLD) {
      // A slight unsteady flutter of the lids while it peeps.
      parted = Math.min(PEEP, openAtClose) * (1 + 0.2 * Math.sin(closeTime * 5.3) * Math.sin(closeTime * 1.7))
    } else {
      parted = Math.min(PEEP, openAtClose) * Math.max(0, 1 - (closeTime - CLOSE_TO_PEEP - PEEP_HOLD) / SHUT_TIME)
    }
    openness = parted * blink
    const frame = Math.round(openness * (LID_FRAMES - 1))
    if (frame !== lidFrame) paintLids(frame)

    // It looks at this client's camera, with small darting glances now and then.
    const cam = Transform.getOrNull(engine.CameraEntity)?.position ?? Vector3.create(64, FLOOR_Y + 1.7, 58)
    const dz = Math.max(1, BEAST_POS.z - cam.z)
    if (now >= saccadeAt) {
      saccadeAt = now + 1.5 + random() * 3
      saccadeX = (random() - 0.5) * 0.25
    }
    const tx = Math.max(-1, Math.min(1, ((cam.x - BEAST_POS.x) / dz) * 2.4 + saccadeX))
    const ty = Math.max(-1, Math.min(1, ((cam.y - BEAST_POS.y) / dz + 0.6) * 1.5))
    const k = Math.min(1, 6 * dt)
    gazeX += (tx - gazeX) * k
    gazeY += (ty - gazeY) * k
    Transform.getMutable(iris).position = Vector3.create(gazeX * GAZE_X, gazeY * GAZE_Y, -0.3)

    if (snare !== null && beastOn && !comfort.on) irisFlare = Math.max(irisFlare, 0.4 + 0.6 * snare)
    irisFlare = Math.max(0, irisFlare - 3 * dt)
    sinceIrisPaint += dt
    if (sinceIrisPaint >= PAINT_INTERVAL && Math.abs(irisFlare - irisPainted) > 0.04) {
      sinceIrisPaint = 0
      paintIris()
    }
  } else {
    openness = 0
  }

  // Lasers: from the pupil, only while the eye is wide open. Their width follows the synth (mids).
  const synth = audio.bands[3] + audio.bands[4]
  synthPeak = Math.max(synth, 0.01, synthPeak * (1 - 0.1 * dt))
  // Calm visuals: the lasers keep one steady width.
  const synthLevel = synthPeak <= 0.0101 || comfort.on ? 0.5 : Math.min(1, synth / synthPeak)
  const want = lasersOn && beastOn && openness > 0.95 ? 1 : 0
  laserLevel += (want - laserLevel) * Math.min(1, (want > laserLevel ? 1.5 : 6) * dt)
  if (laserLevel > 0.01 && !lasersShown) {
    lasersShown = true
    for (const beam of lasers) show(beam, true)
  }
  if (!lasersShown) return
  if (laserLevel <= 0.01) {
    lasersShown = false
    for (const beam of lasers) show(beam, false)
    return
  }
  const from = Vector3.create(BEAST_POS.x + gazeX * GAZE_X, BEAST_POS.y + gazeY * GAZE_Y, BEAST_POS.z - 1)
  const width = laserLevel * (0.12 + 0.3 * synthLevel)
  for (let i = 0; i < LASERS; i++) {
    const to = laserTarget(i, beat)
    const dir = Vector3.subtract(to, from)
    const t = Transform.getMutable(lasers[i])
    t.position = Vector3.lerp(from, to, 0.5)
    t.rotation = Quaternion.lookRotation(dir)
    t.scale = Vector3.create(width, width, Vector3.length(dir))
  }
}

// ── Fill lights ──

function flash(strength: number, color: Color3) {
  if (comfort.on) return false // calm visuals: no drum lights at all
  if (now - lastFlash < FLASH_GAP) return false
  lastFlash = now
  lightLevel = Math.max(lightLevel, strength)
  lightColor = color
  return true
}

function updateFillLights(dt: number, beat: number, kick: number | null, snare: number | null) {
  if (fillLight === null) return
  if (fillLightsOn) {
    const inLoop = beat - Math.floor(beat / LOOP) * LOOP
    const strength = inLoop >= FILL_LIGHTS ? 1 : OUTSIDE_FILLS
    // The snare wins when both land together.
    if (snare !== null && flash(strength * (0.6 + 0.4 * snare), SNARE_COLOR)) widen = Math.max(widen, strength)
    else if (kick !== null && flash(strength * (0.6 + 0.4 * kick), KICK_COLOR)) kickFlare = Math.max(kickFlare, strength)
  }
  lightLevel = Math.max(0, lightLevel - FLASH_DECAY * dt * Math.max(lightLevel, 0.2))
  kickFlare = Math.max(0, kickFlare - 5 * dt)
  const active = lightLevel > 0.01
  if (!active && !lightActive) return
  const l = LightSource.getMutable(fillLight)
  lightActive = active
  l.active = active
  l.color = lightColor
  l.intensity = lightLevel * (lightColor === SNARE_COLOR ? SNARE_CANDELA : KICK_CANDELA)
}

function update(dt: number) {
  now += dt
  updateDrums(dt)
  const beat = beatNow()
  const listening = tentacleMode !== null || beastOn || fillLightsOn
  const snare = listening ? snareHit() : null
  const kick = fillLightsOn ? kickHit() : null
  if (snare !== null && (tentacleMode !== null || beastOn)) widen = Math.max(widen, 0.6 + 0.4 * snare)
  updateFillLights(dt, beat, kick, snare)
  updatePendulum(dt, beat)
  updateEyes(dt)
  updateVeins(dt, beat)
  updateTentacles(dt, beat, snare)
  updateBeast(dt, beat, snare)
}

// ── Setup ──

function setupPendulum() {
  pivot = engine.addEntity()
  Transform.create(pivot, { position: Vector3.create(PIVOT.x, PIVOT.y + HIDE_LIFT, PIVOT.z) })
  hidden(pivot)

  // A hub at the pivot: a thick disc facing the crowd with a ball in its middle.
  const hub = engine.addEntity()
  Transform.create(hub, { parent: pivot, rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: Vector3.create(1, 0.8, 1) })
  MeshRenderer.setCylinder(hub, 1.8, 1.8)
  const ball = engine.addEntity()
  Transform.create(ball, { parent: pivot, scale: Vector3.create(1.6, 1.6, 1.6) })
  MeshRenderer.setSphere(ball)

  arm = engine.addEntity()
  Transform.create(arm, { parent: pivot, position: Vector3.create(0, -ARM_START / 2, 0), scale: Vector3.create(1, ARM_START, 1) })
  MeshRenderer.setCylinder(arm, ARM_RADIUS * 0.8, ARM_RADIUS)

  // Collars along the arm: they catch the glint and give the arm its scale.
  for (const share of COLLARS) {
    const c = engine.addEntity()
    Transform.create(c, { parent: pivot, position: Vector3.create(0, -ARM_START * share, 0), scale: Vector3.create(1, 0.7, 1) })
    MeshRenderer.setCylinder(c, ARM_RADIUS * 1.8, ARM_RADIUS * 1.8)
    collars.push(c)
  }

  socket = engine.addEntity()
  Transform.create(socket, { parent: pivot, position: Vector3.create(0, -ARM_START, 0), scale: Vector3.create(2.2, 2.2, 1.2) })
  MeshRenderer.setSphere(socket)
  steel.push(hub, ball, arm, socket, ...collars)

  blade = engine.addEntity()
  Transform.create(blade, { parent: pivot, position: Vector3.create(0, -ARM_START, 0), scale: Vector3.create(BLADE_W, BLADE_H, 1) })
  MeshRenderer.setPlane(blade)
  paintBlade()
}

function setupEyes() {
  const ranks = Array.from({ length: EYE_PAIRS }, (_, i) => i)
  for (let i = ranks.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[ranks[i], ranks[j]] = [ranks[j], ranks[i]]
  }
  for (let i = 0; i < EYE_PAIRS; i++) {
    // Both sides of the venue (40°–140° east, 220°–320° west of north), never on the pier.
    const side = i % 2 === 0 ? 1 : -1
    const deg = 40 + ((Math.floor(i / 2) + random() * 0.8) / (EYE_PAIRS / 2)) * 100
    const angle = side > 0 ? (deg * Math.PI) / 180 : ((360 - deg) * Math.PI) / 180
    const giant = i % 6 === 3
    const sin = Math.abs(Math.sin(angle))
    const minDistance = OFF_PIER / sin
    let distance = minDistance / CREEP_NEAR + random() * 14
    // Keep them inside the scene with a 4 m margin.
    const b = SCENE_BOUNDS
    const maxX = Math.sin(angle) > 0 ? (b.x1 - 4 - EYE_CENTER.x) / Math.sin(angle) : (EYE_CENTER.x - b.x0 - 4) / -Math.sin(angle)
    const maxZ = Math.cos(angle) > 0 ? (b.z1 - 4 - EYE_CENTER.z) / Math.cos(angle) : (EYE_CENTER.z - b.z0 - 4) / -Math.cos(angle)
    distance = Math.max(minDistance + 4, Math.min(distance, maxX, maxZ))
    const root = engine.addEntity()
    Transform.create(root, { position: Vector3.create(EYE_CENTER.x, FLOOR_Y - 10, EYE_CENTER.z) })
    Billboard.create(root, { billboardMode: BillboardMode.BM_Y })
    hidden(root)
    // Eye spacing for an animal's head: 0.2–0.35 m apart; the few big ones further.
    const gap = giant ? 0.55 : 0.2 + random() * 0.15
    const eyes: Entity[] = []
    for (const s of [-1, 1]) {
      const e = engine.addEntity()
      Transform.create(e, { parent: root, position: Vector3.create((s * gap) / 2, 0, 0), scale: Vector3.create(EYE_SIZE, EYE_SIZE, 1) })
      MeshRenderer.setPlane(e)
      eyes.push(e)
    }
    eyePairs.push({
      root,
      eyes,
      kind: random() < 0.6 ? 0 : 1,
      angle,
      distance,
      near: Math.max(CREEP_NEAR, minDistance / distance),
      // Low to the ground: crouching animals, the big ones a little higher.
      height: FLOOR_Y + (giant ? 1.6 + random() * 1.2 : 0.3 + random() * 0.9),
      size: giant ? 1.9 : 0.8 + random() * 0.45,
      rank: ranks[i],
      open: 0,
      wakeAt: null,
      nextBlink: 0,
      blinkUntil: 0,
      phase: random() * 6.3,
      shown: false
    })
  }
  paintEyes()
}

function setupVeins() {
  veins = engine.addEntity()
  Transform.create(veins, {
    position: VEINS_CENTER,
    rotation: Quaternion.fromEulerDegrees(90, 0, 0),
    scale: Vector3.create(VEINS_SIZE, VEINS_SIZE, 1)
  })
  MeshRenderer.setPlane(veins)
  hidden(veins)
  paintVeins(0)
}

function setupTentacles() {
  for (const base of TENTACLE_BASES) {
    const root = engine.addEntity()
    // Facing the middle of the venue, so each one curls toward the crowd.
    const yaw = (Math.atan2(EYE_CENTER.x - base.x, EYE_CENTER.z - base.z) * 180) / Math.PI
    Transform.create(root, { position: Vector3.create(base.x, FLOOR_Y - SEGMENTS * SEG_LEN, base.z), rotation: Quaternion.fromEulerDegrees(0, yaw, 0) })
    hidden(root)
    const joints: Entity[] = []
    const meshes: Entity[] = []
    let parent = root
    for (let i = 0; i < SEGMENTS; i++) {
      const joint = engine.addEntity()
      Transform.create(joint, { parent, position: Vector3.create(0, i === 0 ? 0 : SEG_LEN, 0) })
      const r0 = R_BASE + ((R_TIP - R_BASE) * i) / SEGMENTS
      const r1 = R_BASE + ((R_TIP - R_BASE) * (i + 1)) / SEGMENTS
      const mesh = engine.addEntity()
      // A little longer than a segment, so bends don't open gaps.
      Transform.create(mesh, { parent: joint, position: Vector3.create(0, SEG_LEN / 2, 0), scale: Vector3.create(1, SEG_LEN * 1.15, 1) })
      MeshRenderer.setCylinder(mesh, r0, r1)
      meshes.push(mesh)
      joints.push(joint)
      parent = joint
    }
    const tip = engine.addEntity()
    Transform.create(tip, { parent, position: Vector3.create(0, SEG_LEN, 0) })
    MeshRenderer.setSphere(tip)
    tentacles.push({ root, joints, meshes, tip, phase: random() * 6.3, x: base.x, z: base.z })
  }
  paintTentacles()
}

function setupSkyEye() {
  beastRoot = engine.addEntity()
  Transform.create(beastRoot, { position: BEAST_POS })
  hidden(beastRoot)

  const white = engine.addEntity()
  Transform.create(white, { parent: beastRoot, scale: Vector3.create(BEAST_W, BEAST_H, 1) })
  MeshRenderer.setPlane(white)
  Material.setPbrMaterial(white, {
    texture: texture(BEAST_EYE_TEXTURE),
    emissiveTexture: texture(BEAST_EYE_TEXTURE),
    emissiveColor: Color3.create(1, 0.7, 0.4),
    emissiveIntensity: 0.7,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
    alphaTest: 0.5,
    castShadows: false
  })

  iris = engine.addEntity()
  Transform.create(iris, { parent: beastRoot, position: Vector3.create(0, 0, -0.3), scale: Vector3.create(IRIS, IRIS, 1) })
  MeshRenderer.setPlane(iris)
  paintIris()

  lids = engine.addEntity()
  Transform.create(lids, { parent: beastRoot, position: Vector3.create(0, 0, -0.7), scale: Vector3.create(BEAST_W * LIDS_SCALE, BEAST_H * LIDS_SCALE, 1) })
  MeshRenderer.setPlane(lids)
  paintLids(0)

  for (let i = 0; i < LASERS; i++) {
    const beam = engine.addEntity()
    Transform.create(beam, { position: BEAST_POS, scale: Vector3.create(0, 0, 1) })
    MeshRenderer.setBox(beam)
    Material.setPbrMaterial(beam, {
      albedoColor: Color4.create(1, 0.1, 0.05, 0.55),
      emissiveColor: LASER_COLOR,
      emissiveIntensity: 5,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
      castShadows: false
    })
    hidden(beam)
    lasers.push(beam)
  }
}

function setupFillLight() {
  fillLight = engine.addEntity()
  Transform.create(fillLight, { position: FILL_LIGHT_POS })
  LightSource.create(fillLight, {
    type: LightSource.Type.Point({}),
    color: KICK_COLOR,
    intensity: 0,
    range: 45,
    shadow: false,
    active: false
  })
}

export function setupBeast() {
  setupPendulum()
  setupEyes()
  setupVeins()
  setupTentacles()
  setupSkyEye()
  setupFillLight()
  engine.addSystem(update)
}
