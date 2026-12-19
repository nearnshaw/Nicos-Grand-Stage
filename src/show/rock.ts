import {
  engine,
  Entity,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  ParticleSystem,
  PBParticleSystem_BlendMode,
  PBParticleSystem_SimulationSpace,
  Physics,
  Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { comfort } from '../comfort'
import { flashSky } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { getSongBeat, songRun } from './show'
import { rockSpots, RockSpotStyle } from './spots'

// Demasiado: heavy, epic rock on a 140 BPM grid. Everything here is locked to the song's beat:
//  - flame jets on both sides of the stage, fired on the beat and on the big hits
//  - two monoliths flanking the stage that rise out of the ground and slam it on the beat,
//    each slam kicking up dust and a glowing shockwave ring. In builds they hang in the air
//    trembling harder and harder, then drop on the landing beat. Riff B is four cycles of 16 beats:
//    a 2-bar build (hovering, trembling) released by a slam on its crash, then 2 less tense bars
//    stomping on the beat (owner, 2026-11-27)
//  - the view bump ('shake'): a small upward kick to the local player on the beat, so the camera
//    jolts with every slam (separate effect, so an admin can turn it off)
//  - the spotlights, taken over in a rock style (spots.ts → rockSpots)
// The section look is one exclusive mode (effects 'rock-*'); 'rock-max' makes any of them bigger.
// Calm visuals (comfort.ts): no view bump, softer flames at most one burst every CALM_FLAME_GAP
// seconds, and the slams' glow and shockwave much dimmer. The monoliths still move.

export type RockMode = 'build' | 'riff' | 'drive' | 'epic' | 'riff-b' | 'solo' | 'hush' | 'finale' | 'luna' | 'luna-lights'

type ModeDef = {
  pillars: boolean // the monoliths are up (false: they sink into the ground)
  thump: number // beats between slams (0 = no slams); 'rock-max' halves it
  bump: number // beats between view bumps (0 = none)
  bumpScale: number
  spots: RockSpotStyle | null
  entryHit: boolean // the section opens with a big hit on its first beat
}

// Slam rates (owner, round 2): once a bar on the main riff, every beat in double time, once a bar
// in riff B (every 2 beats when bigger). The main riff's bump comes with its slams only, softer.
// The epic section hides the monoliths (the planet rises instead, planet.ts).
const MODES: Record<RockMode, ModeDef> = {
  build: { pillars: true, thump: 0, bump: 0, bumpScale: 1, spots: 'converge', entryHit: false },
  riff: { pillars: true, thump: 4, bump: 4, bumpScale: 0.7, spots: 'riff', entryHit: true },
  drive: { pillars: true, thump: 1, bump: 1, bumpScale: 1, spots: 'drive', entryHit: true },
  epic: { pillars: false, thump: 0, bump: 0, bumpScale: 1, spots: 'fan', entryHit: true },
  // 16-beat cycles crashing on beats 8 + 16n (measured in the file): the 8 beats before each crash
  // are a build (no slams, see riffBTense), the 8 after it stomp at `thump`.
  'riff-b': { pillars: true, thump: 4, bump: 4, bumpScale: 1, spots: 'converge', entryHit: false },
  solo: { pillars: true, thump: 2, bump: 4, bumpScale: 1, spots: 'solo', entryHit: true },
  hush: { pillars: true, thump: 0, bump: 0, bumpScale: 1, spots: null, entryHit: false },
  finale: { pillars: true, thump: 0, bump: 0, bumpScale: 1, spots: 'sky', entryHit: true },
  // Luna Roja's hard riff: flames and spots only; the monoliths stay down (they would rise out of the sea).
  luna: { pillars: false, thump: 0, bump: 0, bumpScale: 1, spots: 'riff', entryHit: true },
  // Luna Roja's riff before its flames come in (owner, 2026-12-19): the spots only.
  'luna-lights': { pillars: false, thump: 0, bump: 0, bumpScale: 1, spots: 'riff', entryHit: false }
}

const DEFAULT_BPM = 140 // Demasiado's tempo, for effects toggled by hand
const CYCLE = 16 // riff B: beats per build cycle
const CYCLE_CRASH = 8 // riff B: crash beats are CYCLE_CRASH + CYCLE × n
const BUILD_BEATS = 8 // length of a build toggled by hand (in a song it runs to the next marker)

// Monoliths: dark basalt slabs with a molten band at the foot that flares on every slam.
const MONOLITH_X = [34, 94]
const MONOLITH_Z = 88
const MONOLITH_SIZE = Vector3.create(6, 20, 6)
const LIFT = 3.5 // metres a slam falls from
const BUILD_HOVER = 7 // metres they hang during a build
const FALL_TIME = 0.16 // seconds of free fall before each landing
const EMERGE_TIME = 3 // seconds to rise out of the ground (and sink back)
const BAND_COLOR = Color3.create(1, 0.42, 0.08)

// Flame jets just outside the speakers.
const FLARE_X = [44.5, 83.5] // outside the amp towers (x 46-51 and 77-82)
const FLARE_Z = 84
// Luna Roja's riff also bursts flames outward from the screen's top corners (owner), on its snare
// hits. The screen's surround spans x 52.85–75.15 and tops out 13.95 m above the floor, its face at z 85.2.
const CORNERS = [
  { position: Vector3.create(53.2, FLOOR_Y + 13.6, 84.9), side: -1 },
  { position: Vector3.create(74.8, FLOOR_Y + 13.6, 84.9), side: 1 }
]
const CORNER = 2 // index of the first corner flare in `flares`
const FLARE_TEXTURE = 'assets/Images/flare-flame.png'
const SHOCK_TEXTURE = 'assets/Images/shock-ring.png'
const DUST_TEXTURE = 'assets/Images/soft-dot.png'

// View bump: impulse straight up. Small enough to read as a jolt, not a jump.
const BUMP = 5
const SHOCK_TIME = 0.8
const CALM_FLAME_GAP = 1.2 // seconds
const CALM_GLOW = 0.3 // share of a slam's glow and shockwave

type Monolith = {
  body: Entity
  band: Entity
  ring: Entity
  dust: Entity
  x: number
  y: number // height of the base above the ground
  glow: number // 0..1
  glowShown: number
  ringAge: number // seconds since the last slam's ring started; >= SHOCK_TIME = hidden
  ringStrength: number
}

type Flare = { entity: Entity; offAt: number; firing: boolean }

const monoliths: Monolith[] = []
const flares: Flare[] = []

let mode: RockMode | null = null
let bigger = false
let shakeOn = false
let entryPending = false
let modeTime = 0 // song (or local) time when the mode started
let buildEnd = 0 // song (or local) time the build lands on
let presence = 0
let shown = false
let now = 0 // local clock, seconds
let freeBeat = 0
let lastSixteenth: number | null = null
let dustOffAt = 0
let flareSide = 0
let calmFlameAt = -10 // local clock of the last burst let through in calm mode
let cornerSide = 0
let highAvg = 0
let lastAccent = 0
let lastPlayerY: number | null = null
let playerVy = 0

export function setRockMode(next: RockMode | null, max: boolean) {
  bigger = max
  if (next === mode) return
  mode = next
  if (next === null) return
  entryPending = MODES[next].entryHit || (next === 'riff-b' && max)
  modeTime = clock()
  buildEnd = modeTime + (BUILD_BEATS * 60) / bpm()
  // In a song, a build runs exactly to the next marker, where the section it builds into begins.
  // (Markers are applied before the runner moves past them, so look the next one up by time.)
  const nextMarker = songRun.song?.markers.find((mk) => mk.at > modeTime + 0.05)
  if (next === 'build' && songRun.phase === 'playing' && nextMarker) buildEnd = nextMarker.at
}

export function setShake(value: boolean) {
  shakeOn = value
}

function bpm(): number {
  return getSongBeat()?.bpm ?? DEFAULT_BPM
}

// Song time while a song plays, the local clock otherwise (so hand-toggled builds still land).
function clock(): number {
  return songRun.phase === 'playing' && songRun.song !== null ? songRun.time : now
}

function beatNow(): number {
  return getSongBeat()?.beat ?? freeBeat
}

function mod(a: number, n: number) {
  return ((a % n) + n) % n
}

function thumpEvery(m: RockMode): number {
  const n = MODES[m].thump
  return bigger && n > 1 ? n / 2 : n
}

// Riff B's build half: the 2 bars before each crash.
function riffBTense(beat: number): boolean {
  return mode === 'riff-b' && mod(beat - CYCLE_CRASH, CYCLE) >= CYCLE / 2
}

// 0..1 through riff B's build half (0 outside it).
function riffBBuild(beat: number): number {
  return riffBTense(beat) ? (mod(beat - CYCLE_CRASH, CYCLE) - CYCLE / 2) / (CYCLE / 2) : 0
}

function pillarsUp(): boolean {
  return mode !== null && MODES[mode].pillars
}

// ── Flames ──

// strength 0..1: taller, denser, longer jets.
function fire(side: number, strength: number, duration = 0.07 + 0.2 * strength) {
  if (comfort.on) {
    // Bursts fired together (both sides, both corners) count as one.
    if (now - calmFlameAt < CALM_FLAME_GAP && now !== calmFlameAt) return
    calmFlameAt = now
    strength = Math.min(strength, 0.45)
  }
  const f = flares[side]
  const ps = ParticleSystem.getMutable(f.entity)
  const s = Math.min(1.3, strength * (bigger ? 1.25 : 1))
  ps.rate = 260 + 520 * s
  ps.initialVelocitySpeed = { start: 9 + 9 * s, end: 13 + 12 * s }
  ps.initialSize = { start: 1.3 + 0.8 * s, end: 2 + 1.2 * s }
  ps.active = true
  f.firing = true
  f.offAt = Math.max(f.offAt, now + duration)
}

function fireBoth(strength: number, duration?: number) {
  fire(0, strength, duration)
  fire(1, strength, duration)
}

// The screen's top corners, in the riff: a quick burst outward. `which` 0 = left, 1 = right.
function fireCorner(which: number, strength: number) {
  fire(CORNER + which, strength, 0.1 + 0.08 * strength)
}

// Luna Roja's riff: corner bursts on the snare's measured places in its 8-beat bar (beats 3 and 7
// both corners, 4½ and 8 one corner each). `s` counts sixteenths; 32 to a bar.
function cornerBursts(s: number) {
  const place = mod(s, 32) / 4
  if (place === 2 || place === 6) {
    fireCorner(0, 0.9)
    fireCorner(1, 0.9)
  } else if (place === 3.5 || place === 7) {
    cornerSide = 1 - cornerSide
    fireCorner(cornerSide, 0.65)
  }
}

function fireNext(strength: number) {
  flareSide = 1 - flareSide
  fire(flareSide, strength)
}

// ── Slams ──

function impact(strength: number) {
  if (!pillarsUp()) return
  const s = Math.min(1.3, strength * (bigger ? 1.2 : 1)) * (comfort.on ? CALM_GLOW : 1)
  for (const m of monoliths) {
    m.glow = Math.max(m.glow, s)
    m.ringAge = 0
    m.ringStrength = s
    const ps = ParticleSystem.getMutable(m.dust)
    ps.rate = 500 + 400 * s
    ps.active = true
  }
  dustOffAt = now + 0.09
  rockSpots.hit = Math.max(rockSpots.hit, 0.35 + 0.5 * Math.min(1, s))
}

function bump(strength: number) {
  if (mode !== null) strength *= MODES[mode].bumpScale
  if (!shakeOn || comfort.on || !Transform.has(engine.PlayerEntity)) return
  const p = Transform.get(engine.PlayerEntity).position
  // Only players standing in the venue (ground or stage), not mid-jump or outside the scene.
  if (p.x < 0 || p.x > 128 || p.z < 0 || p.z > 128 || p.y > FLOOR_Y + 2.5 || Math.abs(playerVy) > 0.6) return
  Physics.applyImpulseToPlayer(Vector3.create(0, 1, 0), BUMP * Math.min(1.4, strength * (bigger ? 1.25 : 1)))
}

function bigHit(strength: number) {
  fireBoth(strength, 0.3 + 0.3 * strength)
  impact(strength)
  bump(strength)
  rockSpots.hit = 1
  flashSky(0.3 * strength)
}

// ── The beat ──

// Build-up sputter: shots get closer together as `p` (0..1) rises. `s` counts sixteenths.
function sputter(s: number, p: number) {
  const every = p < 0.4 ? 16 : p < 0.65 ? 8 : p < 0.85 ? 4 : 2
  if (s % every === 0) fireNext(0.2 + 0.6 * p)
}

function onSixteenth(s: number) {
  if (mode === null) return
  const beat = Math.floor(s / 4)
  const onBeat = s % 4 === 0
  const def = MODES[mode]

  if (mode === 'build') {
    const p = Math.max(0, Math.min(1, (clock() - modeTime) / Math.max(0.1, buildEnd - modeTime)))
    sputter(s, p)
    return
  }
  if (mode === 'riff-b' && !(onBeat && mod(beat - CYCLE_CRASH, CYCLE) === 0)) {
    // The second half of every cycle sputters up to its crash.
    const p = mod(s / 4 - CYCLE_CRASH, CYCLE) / CYCLE
    if (p >= 0.5) sputter(s, (p - 0.5) * 2)
  }
  if (mode === 'luna' && !entryPending) cornerBursts(s)
  if (!onBeat) return

  const downbeat = beat % 4 === 0
  if (entryPending) {
    entryPending = false
    bigHit(mode === 'finale' ? 1.3 : 1)
    if (mode === 'finale') fireBoth(0.55, 1.6) // the held note
    if (mode === 'luna') {
      fireCorner(0, 1)
      fireCorner(1, 1)
    }
    return
  }
  if (mode === 'riff-b' && mod(beat - CYCLE_CRASH, CYCLE) === 0) {
    bigHit(1)
    return
  }

  // Riff B's builds hold their slams (and the bump) for the crash.
  const tense = riffBTense(beat)
  const thump = thumpEvery(mode)
  if (!tense && thump > 0 && beat % thump === 0) impact(downbeat ? 1 : 0.6)
  if (!tense && def.bump > 0 && beat % def.bump === 0) bump(downbeat ? 1 : 0.6)
  if (downbeat) rockSpots.hit = Math.max(rockSpots.hit, 0.55)

  // Flames (owner, round 2: less often).
  if (mode === 'riff') {
    // Both sides on the 1 of every bar.
    if (downbeat) fireBoth(0.75)
  } else if (mode === 'drive') {
    // Both sides on the 1, one side on the 3.
    if (downbeat) fireBoth(0.75)
    else if (beat % 2 === 0) fireNext(0.5)
  } else if (mode === 'epic') {
    // Slow and grand: one tall pair every two bars.
    if (beat % 8 === 0) fireBoth(0.9, 0.45)
    if (beat % 16 === 0) flashSky(0.15)
  } else if (mode === 'riff-b' && bigger && beat % 8 === 0) {
    fireBoth(0.6)
  } else if (mode === 'solo' && beat % 16 === 0) {
    fireBoth(0.6)
  } else if (mode === 'luna') {
    // On the riff's kicks, measured on beats 1, 4 and 6 of its 8-beat bar (150 BPM).
    const k = mod(beat, 8)
    if (k === 0) fireBoth(0.85)
    else if (k === 5) fireNext(0.65)
    else if (k === 3) fireNext(0.4)
  }
}

// The solo's flames also answer the guitar: sharp rises in the high bands fire a random side.
function soloAccents(dt: number) {
  const raw = audio.bands[5] + audio.bands[6] + audio.bands[7]
  highAvg += (raw - highAvg) * Math.min(1, 2 * dt)
  if (highAvg > 1e-4 && raw > highAvg * 1.6 && now - lastAccent > 0.8) {
    lastAccent = now
    fire(Math.random() < 0.5 ? 0 : 1, 0.5)
  }
}

// ── Motion ──

// Height of the monoliths' base for the current mode, and whether it must be followed exactly
// (a fall timed to land on the beat) rather than eased toward.
function monolithTarget(beat: number): { y: number; exact: boolean } {
  if (mode === null || mode === 'hush' || mode === 'finale') return { y: 0, exact: false }
  if (mode === 'build') {
    const left = buildEnd - clock()
    if (left < FALL_TIME) return { y: BUILD_HOVER * Math.max(0, left / FALL_TIME) ** 2, exact: true }
    return { y: BUILD_HOVER, exact: false }
  }
  const n = thumpEvery(mode)
  if (n === 0) return { y: 0, exact: false }
  if (mode === 'riff-b') {
    // The build: up to the hover, then the drop that lands on the crash.
    const p = mod(beat - CYCLE_CRASH, CYCLE)
    if (p >= CYCLE / 2) {
      const toCrash = ((CYCLE - p) * 60) / bpm()
      if (toCrash < FALL_TIME) return { y: BUILD_HOVER * (toCrash / FALL_TIME) ** 2, exact: true }
      return { y: BUILD_HOVER, exact: false }
    }
    // After the stomp half's last slam, rise to the hover for the next build instead of falling.
    if (p - mod(beat, n) + n >= CYCLE / 2) {
      if ((mod(beat, n) * 60) / bpm() < 0.05) return { y: 0, exact: true }
      return { y: BUILD_HOVER, exact: false }
    }
  }
  const period = (n * 60) / bpm()
  const after = (mod(beat, n) / n) * period // seconds since the last landing
  const before = period - after // seconds to the next one
  const fall = Math.min(FALL_TIME, period * 0.4)
  const lift = LIFT * (1 + 0.6 * Math.log2(n)) // slower slams fall from higher: 3.5, 5.6, 7.7 m
  if (before < fall) return { y: lift * (before / fall) ** 2, exact: true }
  const hold = 0.05
  if (after < hold) return { y: 0, exact: true }
  const k = Math.min(1, (after - hold) / Math.max(0.01, period - fall - hold))
  return { y: lift * (1 - (1 - k) ** 3), exact: true }
}

function paintBand(m: Monolith) {
  m.glowShown = m.glow
  Material.setPbrMaterial(m.band, {
    albedoColor: Color4.create(0.1, 0.04, 0.02, 1),
    emissiveColor: BAND_COLOR,
    emissiveIntensity: 0.6 + 7 * m.glow,
    roughness: 0.6
  })
}

function paintRing(m: Monolith, alpha: number) {
  Material.setPbrMaterial(m.ring, {
    texture: Material.Texture.Common({ src: SHOCK_TEXTURE }),
    alphaTexture: Material.Texture.Common({ src: SHOCK_TEXTURE }),
    albedoColor: Color4.create(1, 0.55, 0.2, alpha),
    emissiveColor: BAND_COLOR,
    emissiveIntensity: 3 * alpha,
    emissiveTexture: Material.Texture.Common({ src: SHOCK_TEXTURE }),
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

function setShown(show: boolean) {
  shown = show
  for (const m of monoliths) {
    VisibilityComponent.getMutable(m.body).visible = show
    VisibilityComponent.getMutable(m.band).visible = show
  }
}

function update(dt: number) {
  now += dt
  freeBeat += (dt * bpm()) / 60

  const py = Transform.getOrNull(engine.PlayerEntity)?.position.y
  if (py !== undefined) {
    if (lastPlayerY !== null && dt > 0) playerVy = (py - lastPlayerY) / dt
    lastPlayerY = py
  }

  for (const f of flares) {
    if (f.firing && now >= f.offAt) {
      f.firing = false
      ParticleSystem.getMutable(f.entity).active = false
    }
  }
  if (dustOffAt > 0 && now >= dustOffAt) {
    dustOffAt = 0
    for (const m of monoliths) ParticleSystem.getMutable(m.dust).active = false
  }

  rockSpots.style = mode === null ? null : MODES[mode].spots
  const beat = beatNow()
  if (mode === 'build') {
    rockSpots.progress = Math.max(0, Math.min(1, (clock() - modeTime) / Math.max(0.1, buildEnd - modeTime)))
  } else if (mode === 'riff-b') {
    rockSpots.progress = mod(beat - CYCLE_CRASH, CYCLE) / CYCLE
  }

  const s = Math.floor(beat * 4)
  if (s !== lastSixteenth) {
    // Never replay a backlog: a seek or a long frame fires only the newest sixteenth.
    if (lastSixteenth !== null && s > lastSixteenth) onSixteenth(s)
    lastSixteenth = s
  }
  if (mode === 'solo') soloAccents(dt)

  presence = pillarsUp() ? Math.min(1, presence + dt / EMERGE_TIME) : Math.max(0, presence - dt / EMERGE_TIME)
  if (presence > 0 && !shown) setShown(true)
  if (!shown) return
  if (presence === 0) {
    setShown(false)
    return
  }

  // Out of the ground on the way in, back into it on the way out.
  const emerge = presence * presence * (3 - 2 * presence)
  const sunk = -(MONOLITH_SIZE.y + 1) * (1 - emerge)
  const target = monolithTarget(beat)
  const building = mode === 'build' ? rockSpots.progress : riffBBuild(beat)
  for (const m of monoliths) {
    m.y = target.exact ? target.y : m.y + (target.y - m.y) * Math.min(1, 5 * dt)
    // Builds make them tremble harder and harder.
    const jitter = building * 0.12
    Transform.getMutable(m.body).position = Vector3.create(
      m.x + (Math.random() - 0.5) * jitter,
      FLOOR_Y + sunk + m.y + MONOLITH_SIZE.y / 2,
      MONOLITH_Z + (Math.random() - 0.5) * jitter
    )
    m.glow = Math.max(building * 0.5, m.glow - 2.5 * dt)
    if (Math.abs(m.glow - m.glowShown) > 0.02) paintBand(m)

    if (m.ringAge < SHOCK_TIME) {
      m.ringAge += dt
      const t = Math.min(1, m.ringAge / SHOCK_TIME)
      const size = 5 + (26 + 14 * m.ringStrength) * (1 - (1 - t) ** 3)
      Transform.getMutable(m.ring).scale = Vector3.create(size, size, 1)
      VisibilityComponent.getMutable(m.ring).visible = t < 1
      paintRing(m, (1 - t) ** 1.5 * Math.min(1, m.ringStrength))
    }
  }
}

// ── Setup ──

// A cone emits along the entity's forward (+Z): `aim` is where the jet points.
function createFlare(position: Vector3, aim: Vector3) {
  const e = engine.addEntity()
  Transform.create(e, { position, rotation: Quaternion.lookRotation(Vector3.normalize(aim), Vector3.create(0, 0, 1)) })
  ParticleSystem.create(e, {
    active: false,
    rate: 500,
    maxParticles: 150,
    lifetime: 0.85,
    initialSize: { start: 1.6, end: 2.4 },
    sizeOverTime: { start: 1, end: 0.35 },
    initialVelocitySpeed: { start: 14, end: 20 },
    initialColor: { start: Color4.create(1, 0.95, 0.8, 1), end: Color4.create(1, 0.7, 0.35, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.9, 0.25, 0.05, 0) },
    gravity: 0.8,
    texture: { src: FLARE_TEXTURE },
    spriteSheet: { tilesX: 4, tilesY: 4, framesPerSecond: 24 },
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Cone({ angle: 6, radius: 0.4 })
  })
  flares.push({ entity: e, offAt: 0, firing: false })
}

function createMonolith(x: number) {
  const body = engine.addEntity()
  Transform.create(body, {
    position: Vector3.create(x, FLOOR_Y - MONOLITH_SIZE.y, MONOLITH_Z),
    scale: MONOLITH_SIZE
  })
  MeshRenderer.setBox(body)
  Material.setPbrMaterial(body, { albedoColor: Color4.create(0.07, 0.065, 0.07, 1), roughness: 0.85, metallic: 0.1 })
  VisibilityComponent.create(body, { visible: false })

  // The molten band, in the body's unit space (the body is scaled to MONOLITH_SIZE).
  const band = engine.addEntity()
  Transform.create(band, { parent: body, position: Vector3.create(0, -0.47, 0), scale: Vector3.create(1.03, 0.05, 1.03) })
  MeshRenderer.setBox(band)
  VisibilityComponent.create(band, { visible: false })

  const ring = engine.addEntity()
  Transform.create(ring, {
    position: Vector3.create(x, FLOOR_Y + 0.08, MONOLITH_Z),
    rotation: Quaternion.fromEulerDegrees(90, 0, 0),
    scale: Vector3.Zero()
  })
  MeshRenderer.setPlane(ring)
  VisibilityComponent.create(ring, { visible: false })

  const dust = engine.addEntity()
  Transform.create(dust, { position: Vector3.create(x, FLOOR_Y + 0.6, MONOLITH_Z) })
  ParticleSystem.create(dust, {
    active: false,
    rate: 700,
    maxParticles: 90,
    lifetime: 1.6,
    initialSize: { start: 1.6, end: 2.6 },
    sizeOverTime: { start: 1, end: 2.2 },
    initialVelocitySpeed: { start: 3, end: 7 },
    initialColor: { start: Color4.create(0.45, 0.38, 0.32, 0.55), end: Color4.create(0.3, 0.26, 0.24, 0.45) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    gravity: 0.15,
    limitVelocity: { speed: 7, dampen: 0.2 },
    texture: { src: DUST_TEXTURE },
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Sphere({ radius: 3.4 })
  })

  const m: Monolith = { body, band, ring, dust, x, y: 0, glow: 0, glowShown: -1, ringAge: SHOCK_TIME, ringStrength: 0 }
  paintBand(m)
  monoliths.push(m)
}

export function setupRock() {
  // Side jets: up, leaning a little outward. Corner bursts: outward and up, a little toward the crowd.
  FLARE_X.forEach((x, i) => createFlare(Vector3.create(x, FLOOR_Y + 0.4, FLARE_Z), Vector3.create((i === 0 ? -1 : 1) * 0.14, 1, 0)))
  for (const c of CORNERS) createFlare(c.position, Vector3.create(c.side * 0.85, 0.55, -0.2))
  MONOLITH_X.forEach((x) => createMonolith(x))
  engine.addSystem(update)
}
