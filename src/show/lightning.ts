import { engine, Entity, Material, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { comfort } from '../comfort'
import { flashSky } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { songRun } from './show'
import { CHAN_CHAN_HITS } from './songs'

// Visual-only weather for Chan Chan (no sound: the music is the only audio).
//  'lightning'        big jagged bolts in the distance, triggered only by hard accents: an overall
//                     loudness accent (guitar-accented beats) or a crash-level hit in the top bands
//                     (6-7, cymbals). Each lights up the sky. Also strikes on its own after a long
//                     quiet stretch so the storm never goes dead.
//  'lightning-hits'   Chan Chan's stop-time part (owner, 2026-12-19: improve the song): a bolt on
//                     every "chan", the hits the performer strums (CHAN_CHAN_HITS in songs.ts, file
//                     times), and nothing in between. One short flash each, at least CUE_GAP
//                     apart and never more than three in any second. Outside that song (the effect toggled by hand) it works like
//                     'lightning'.
//  'distant-thunder'  faint flickers in the clouds every few seconds, no bolt.
// Photosensitivity: a strike is two short flashes and strikes are at least COOLDOWN apart, which
// keeps it under 3 flashes per second.
// Calm visuals (comfort.ts): a bolt shows once, steadily, for CALM_BOLT seconds, at most one every
// CALM_COOLDOWN seconds, and the sky does not flash (skyReactive drops the flash).

const SEGMENTS = 16
const BRANCH_SEGMENTS = 6
const BOLTS = 2
const COOLDOWN = 3 // seconds between strikes (owner, 2026-12-19: it was 0.9 and felt constant)
const IDLE_STRIKE = 15 // strike anyway after this many quiet seconds
const CALM_COOLDOWN = 5
const CALM_BOLT = 0.4
const CUE_GAP = 0.3 // seconds between strikes on the chans (the closest chans are 0.31 s apart)
const CUE_MAX_PER_SECOND = 3 // photosensitivity: a chan that would be the fourth flash in a second is skipped
const CUE_LATE = 0.25 // a chan this far behind the clock is skipped (after a jump in the timeline)

// Accent detection, at 10 steps per second against the last WINDOW steps. Relative only, so it
// works whatever the scale of the analysis values (live stream vs test data). Tuned offline on
// Chan Chan's storm sections. Round 2 (owner, 2026-12-19: fewer, only the main accented beats):
// stricter ratios and a 3 s cooldown give about 10 strikes a minute in the loud storm parts and 6 in
// the stop-time part, on its loudest chans (it was about 30 and 13).
const STEP = 0.1
const WINDOW = 80 // 8 s
const ACCENTS = [
  { name: 'amp', percentile: 0.98, ratio: 2.0 }, // guitar-accented beats: overall loudness accents
  { name: 'top', percentile: 0.99, ratio: 2.6 } // hard cymbals: crash-level hits in bands 6-7
] as const
const RISE = 1.15 // and it must be rising: this many times the previous step
const PULSES: Array<[number, number]> = [
  [0, 0.12], // [start, end] seconds after the strike: on, off, on again
  [0.2, 0.3]
]

type Bolt = { parts: Entity[]; born: number; shown: boolean; single: boolean }

const bolts: Bolt[] = []
let next = 0
let lightningOn = false
let cuesOn = false
let cueIndex = 0
let cueTime = -1 // the song time the cues were last checked at
const cueStrikes: number[] = [] // clock times of the last strikes on chans
let distantOn = false
let sinceStrike = 0
let nextDistant = 4
const windows: Record<string, number[]> = { amp: [], top: [] }
const sums: Record<string, number> = { amp: 0, top: 0 }
let stepFrames = 0
let stepTime = 0
let clock = 0
const distantFlickers: number[] = [] // clock times of pending faint flickers

function rand(a: number, b: number) {
  return a + Math.random() * (b - a)
}

function segment(e: Entity, a: Vector3, b: Vector3, thickness: number) {
  const dir = Vector3.subtract(b, a)
  const len = Vector3.length(dir)
  Transform.createOrReplace(e, {
    position: Vector3.lerp(a, b, 0.5),
    rotation: Quaternion.fromToRotation(Vector3.Up(), Vector3.normalize(dir)),
    scale: Vector3.create(thickness, len, thickness)
  })
}

// A fresh jagged path from high in the sky down toward the far ground, plus one branch.
function shape(bolt: Bolt) {
  // In front of the audience (who face +z): behind the stage, or far out on either side.
  const behind = Math.random() < 0.6
  const x = behind ? rand(16, 112) : Math.random() < 0.5 ? rand(4, 28) : rand(100, 124)
  const z = behind ? rand(95, 125) : rand(60, 122)
  const top = Vector3.create(x, FLOOR_Y + rand(75, 95), z)
  const bottom = FLOOR_Y + rand(0, 12)
  const pts: Vector3[] = [top]
  for (let i = 1; i <= SEGMENTS; i++) {
    const p = pts[i - 1]
    const dy = (top.y - bottom) / SEGMENTS
    pts.push(Vector3.create(p.x + rand(-4.5, 4.5), p.y - dy, Math.min(126, Math.max(2, p.z + rand(-2.5, 2.5)))))
  }
  for (let i = 0; i < SEGMENTS; i++) segment(bolt.parts[i], pts[i], pts[i + 1], i < 4 ? 1.1 : 0.7)
  let b = pts[Math.floor(rand(4, 9))]
  const side = Math.random() < 0.5 ? -1 : 1
  for (let i = 0; i < BRANCH_SEGMENTS; i++) {
    const n = Vector3.create(b.x + side * rand(2, 5), b.y - rand(3, 6), Math.min(126, Math.max(2, b.z + rand(-2, 2))))
    segment(bolt.parts[SEGMENTS + i], b, n, 0.45)
    b = n
  }
}

function show(bolt: Bolt, visible: boolean) {
  if (bolt.shown === visible) return
  bolt.shown = visible
  for (const e of bolt.parts) VisibilityComponent.createOrReplace(e, { visible })
}

function strike(strength: number, single = false) {
  const bolt = bolts[next]
  next = (next + 1) % bolts.length
  shape(bolt)
  bolt.born = clock
  bolt.single = single
  show(bolt, true)
  flashSky(0.25 + 0.25 * strength) // at most half-way to white: storm light, not a white-out
  sinceStrike = 0
}

// Averages the analysis into 0.1 s steps; on each new step returns the accent strength (0..1)
// if the step is an accent in any of the ACCENTS signals, else 0.
function stepAccent(dt: number): number {
  sums.amp += audio.amplitude
  sums.top += audio.bands[6] + audio.bands[7]
  stepFrames += 1
  stepTime += dt
  if (stepTime < STEP) return 0
  let strength = 0
  for (const a of ACCENTS) {
    const w = windows[a.name]
    const x = sums[a.name] / stepFrames
    if (w.length === WINDOW) {
      const sorted = [...w].sort((p, q) => p - q)
      const threshold = sorted[Math.floor(a.percentile * (WINDOW - 1))]
      const mean = w.reduce((p, q) => p + q, 0) / WINDOW
      const prev = w[WINDOW - 1]
      if (x >= threshold && x > mean * a.ratio && x > prev * RISE && x > 1e-5) {
        strength = Math.max(strength, Math.min(1, (x / mean - a.ratio) / a.ratio + 0.5))
      }
    }
    w.push(x)
    if (w.length > WINDOW) w.shift()
    sums[a.name] = 0
  }
  stepFrames = 0
  stepTime = 0
  return strength
}

function update(dt: number) {
  clock += dt
  const accent = stepAccent(dt)

  const onCues = cuesOn && songRun.phase === 'playing' && songRun.song?.id === 'chan-chan'
  if (onCues) {
    sinceStrike += dt
    const t = songRun.time
    // First look, or the timeline jumped: start from the next chan.
    if (cueTime < 0 || t < cueTime || t - cueTime > 1) {
      cueIndex = 0
      while (cueIndex < CHAN_CHAN_HITS.length && CHAN_CHAN_HITS[cueIndex] < t) cueIndex++
    }
    cueTime = t
    while (cueIndex < CHAN_CHAN_HITS.length && CHAN_CHAN_HITS[cueIndex] <= t) {
      const crowded = cueStrikes.length >= CUE_MAX_PER_SECOND && clock - cueStrikes[cueStrikes.length - CUE_MAX_PER_SECOND] < 1
      if (t - CHAN_CHAN_HITS[cueIndex] < CUE_LATE && !crowded && sinceStrike >= (comfort.on ? CALM_COOLDOWN : CUE_GAP)) {
        strike(0.5, true)
        cueStrikes.push(clock)
        if (cueStrikes.length > CUE_MAX_PER_SECOND) cueStrikes.shift()
      }
      cueIndex++
    }
  } else if (lightningOn || cuesOn) {
    cueTime = -1
    sinceStrike += dt
    if (sinceStrike >= (comfort.on ? CALM_COOLDOWN : COOLDOWN) && (accent > 0 || sinceStrike >= IDLE_STRIKE)) {
      strike(accent > 0 ? accent : 0.5)
    }
  }

  for (const bolt of bolts) {
    if (bolt.born < 0) continue
    const age = clock - bolt.born
    // A strike on a chan is one flash; the others flicker twice.
    const pulses = bolt.single ? PULSES.slice(0, 1) : PULSES
    const on = comfort.on ? age < CALM_BOLT : pulses.some(([a, b]) => age >= a && age < b)
    show(bolt, on)
    if (!bolt.single && age >= PULSES[1][0] && age < PULSES[1][0] + dt) flashSky(0.2)
    if (age >= Math.max(CALM_BOLT, pulses[pulses.length - 1][1])) bolt.born = -1
  }

  if (distantOn) {
    nextDistant -= dt
    if (nextDistant <= 0) {
      nextDistant = rand(4, 11)
      distantFlickers.push(clock, clock + rand(0.15, 0.3))
    }
  }
  while (distantFlickers.length > 0 && distantFlickers[0] <= clock) {
    distantFlickers.shift()
    flashSky(rand(0.08, 0.15))
  }
}

export function setLightning(on: boolean, onCues = false) {
  if (on === lightningOn && onCues === cuesOn) return
  // From nothing: wait a full gap before the first strike. From one kind of lightning to the
  // other, the time since the last strike carries over, so a chan right after the change lands.
  if (!lightningOn && !cuesOn) sinceStrike = 0
  lightningOn = on
  cuesOn = onCues
  cueTime = -1
  if (!on && !onCues) for (const b of bolts) show(b, false)
}

export function setDistantThunder(on: boolean) {
  distantOn = on
  nextDistant = rand(1, 4)
}

export function setupLightning() {
  for (let i = 0; i < BOLTS; i++) {
    const parts: Entity[] = []
    for (let j = 0; j < SEGMENTS + BRANCH_SEGMENTS; j++) {
      const e = engine.addEntity()
      Transform.create(e)
      MeshRenderer.setBox(e)
      Material.setPbrMaterial(e, {
        albedoColor: Color4.create(1, 1, 1, 1),
        emissiveColor: Color3.create(0.75, 0.85, 1),
        emissiveIntensity: 12,
        roughness: 1,
        metallic: 0
      })
      VisibilityComponent.create(e, { visible: false })
      parts.push(e)
    }
    bolts.push({ parts, born: -1, shown: false, single: false })
  }
  engine.addSystem(update)
}
