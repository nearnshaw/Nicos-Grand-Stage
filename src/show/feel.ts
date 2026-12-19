import { engine } from '@dcl/sdk/ecs'
import { audio } from '../audio'
import { calmRate } from '../comfort'

// What the music is doing right now, worked out once per frame from the audio analysis and shared
// by the visuals that follow it (5 años después's city lights, sunburst, ripples and rain).
// Everything is relative to the sound's own recent past, never an absolute value, so it works
// whatever the scale of the analysis (the live stream, the test player's data, the mobile client).
// With no analysis (silence, mobile streams, Bevy) every level rests at 0 and `heard` is false:
// each visual has its own resting look for that.
// Calm visuals (comfort.ts): the levels swell slowly instead of following every hit.

const PEAK_DECAY = 0.15 // per second: how fast the auto-gain forgets a loud passage
const PEAK_FLOOR = 0.002
const HEARD_HOLD = 2 // seconds of silence before `heard` goes false

export const feel = {
  heard: false, // analysis data seen in the last couple of seconds
  // The bass (bands 0 and 1), 0..1: the oil blobs' pulse (design/gdd.md → Proven recipe).
  bass: 0,
  // The same before smoothing, for a visual that follows it at its own speed (speakerCones.ts).
  bassNow: 0,
  // Overall loudness against the loudest recent passage, 0..1, following slowly: swells, not hits.
  energy: 0,
  // Each band against its own recent peak, 0..1: quick to rise, softer to fall.
  bands: new Array<number>(8).fill(0),
  // Hits heard this frame, 0 when none, else their strength up to 1:
  kick: 0, // the bass jumping: the kick drum, a bass note, a low piano note
  snare: 0, // the top bands jumping: the snare, cymbals
  note: 0, // the mids jumping: a piano or guitar note, a stab
  // For a note: where it sits, 0 (low mids) to 1 (highs), from the bands sounding with it.
  pitch: 0
}

const peaks = new Array<number>(8).fill(PEAK_FLOOR)
let bassPeak = 0.01
let ampPeak = 0.01
let silence = HEARD_HOLD
let clock = 0

// A jump in a group of bands: well above its own running average and near its recent peak.
type Detector = { bands: number[]; ratio: number; near: number; gap: number; avg: number; peak: number; last: number }

function detector(bands: number[], ratio: number, near: number, gap: number): Detector {
  return { bands, ratio, near, gap, avg: 0, peak: PEAK_FLOOR, last: -10 }
}

// Tuned on the track's own analysis (tools: the bundled test data): in the grooves the kick
// detector fires on about 1.1 hits a second and the snare one on beats 2 and 4.
const kickDet = detector([0, 1], 1.45, 0.55, 0.22)
const snareDet = detector([5, 6, 7], 1.6, 0.5, 0.3)
const noteDet = detector([2, 3, 4], 1.3, 0.4, 0.16)

function detect(d: Detector, dt: number): number {
  let x = 0
  for (const b of d.bands) x += audio.bands[b]
  const hit = x > d.avg * d.ratio && x > d.peak * d.near && clock - d.last > d.gap
  d.avg += (x - d.avg) * Math.min(1, 6 * dt)
  d.peak = Math.max(x, PEAK_FLOOR, d.peak * (1 - PEAK_DECAY * dt))
  if (!hit) return 0
  d.last = clock
  return Math.min(1, x / d.peak)
}

function update(dt: number) {
  clock += dt
  const b = audio.bands
  silence = audio.amplitude > 0 ? 0 : silence + dt
  feel.heard = silence < HEARD_HOLD

  // The bass: quick to rise, softer to fall, squared so only the hits really swell.
  const rawBass = b[0] + b[1]
  bassPeak = Math.max(rawBass, 0.01, bassPeak * (1 - PEAK_DECAY * dt))
  const bassTarget = Math.min(1, rawBass / bassPeak) ** 2
  feel.bassNow = bassTarget
  feel.bass += (bassTarget - feel.bass) * Math.min(1, calmRate(bassTarget > feel.bass ? 16 : 3) * dt)

  ampPeak = Math.max(audio.amplitude, 0.01, ampPeak * (1 - 0.05 * dt))
  const ampTarget = Math.min(1, audio.amplitude / ampPeak)
  feel.energy += (ampTarget - feel.energy) * Math.min(1, calmRate(ampTarget > feel.energy ? 3 : 0.8) * dt)

  for (let i = 0; i < 8; i++) {
    peaks[i] = Math.max(b[i], PEAK_FLOOR, peaks[i] * (1 - PEAK_DECAY * dt))
    const target = Math.min(1, b[i] / peaks[i]) ** 1.5
    feel.bands[i] += (target - feel.bands[i]) * Math.min(1, calmRate(target > feel.bands[i] ? 18 : 4) * dt)
  }

  feel.kick = detect(kickDet, dt)
  feel.snare = detect(snareDet, dt)
  feel.note = detect(noteDet, dt)
  if (feel.note > 0) {
    // The centre of the bands 1..6, each against its own peak: low notes near 0, high ones near 1.
    let sum = 0
    let weight = 0
    for (let i = 1; i <= 6; i++) {
      const v = Math.min(1, b[i] / peaks[i]) ** 2
      sum += v * (i - 1)
      weight += v
    }
    feel.pitch = weight > 0 ? sum / weight / 5 : 0.5
  }
}

export function setupFeel() {
  // After the analysis is read (audio.ts, 200000), before the visuals that use it (default 100000).
  engine.addSystem(update, 150000)
}
