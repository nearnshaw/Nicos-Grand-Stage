import { engine, Skybox, SkyboxTime, Sun, EnvironmentFog, TransitionMode } from '@dcl/sdk/ecs'
import { audio } from './audio'

// Audio-reactive sky (see design/gdd.md → "Sky ↔ FFT mapping").
// The sky colors double as the scene's ambient light: zenith → sky ambient,
// horizon → equator ambient, nadir → ground ambient.
//   zenith          ← bass   (bands 0–1)
//   horizon + rim   ← mids   (bands 2–4)
//   clouds          ← highs  (bands 5–7)
//   nadir (ambient) ← overall amplitude
// With no analysis data (silence, mobile, Bevy) everything rests on the preset's first color.
// Which preset is active is decided by the show effects (src/show/effects.ts).

type SkyboxValue = NonNullable<Parameters<typeof Skybox.createOrReplace>[1]>
type ColorGradient = NonNullable<NonNullable<SkyboxValue['clouds']>['color']>
export type RGB = [number, number, number]
// Color stops spread evenly over the 0..1 level: first = at rest, last = full level. Values above 1 are HDR.
type Ramp = RGB[]

export type SkyPreset = {
  fixedTime: number // seconds since midnight
  zenith: Ramp
  horizon: Ramp
  rim: Ramp
  nadir: Ramp
  clouds: Ramp
  cloudOpacity: number
  attack: number // per second: how fast colors rise on a hit
  release: number // per second: how fast they fall back
  peakDecay: number // per second: how fast the auto-gain forgets a loud passage
  floorRise: number // per second: how fast a sustained level becomes the new "rest" (0 = rest is silence)
  sun?: { intensity: number; color: RGB } // unset = regular time-of-day sun
  fog?: { color: RGB; density: number } // unset = regular fog
  transition?: number // seconds to blend in from the previous look (default DEFAULT_TRANSITION)
  stars?: number // star brightness (night only); unset = default stars
  // Equirectangular sky image. It replaces the sky (clouds and stars too) the moment the preset is
  // chosen, with no blend; the colors above still set the ambient light, so keep them in its tones.
  texture?: string
  hueCycle?: number // turns per second: every color rotates around the hue wheel (0/unset = fixed)
  // Turns of extra hue wobble, different for each part of the sky, so zenith, horizon and clouds
  // slide against each other instead of rotating together.
  shimmer?: number
  // Clouds breathe: opacity, brightness and hue swing on a slow wave roughened by smooth noise.
  pulse?: Pulse
}

type Pulse = {
  period: number // seconds per breath
  opacity: number // ± fraction of cloudOpacity
  brightness: number // ± fraction of the cloud color
  hue: number // ± turns
  dither: number // 0..1: how much of the wave is replaced by smooth noise
}

export const SKY_PRESETS = {
  // Punchy night palette for intense songs: purple/cyan, snaps back fast.
  intense: {
    fixedTime: 75600, // 21:00
    zenith: [[0.03, 0.02, 0.08], [0.55, 0.05, 0.6]],
    horizon: [[0.08, 0.04, 0.14], [0.05, 0.65, 0.9]],
    rim: [[0.15, 0.06, 0.2], [0.3, 1.4, 1.6]],
    nadir: [[0.05, 0.05, 0.09], [0.45, 0.3, 0.6]],
    clouds: [[0.12, 0.12, 0.18], [1.4, 1.1, 0.7]],
    cloudOpacity: 0.6,
    attack: 18,
    release: 3,
    peakDecay: 0.15,
    floorRise: 0
  },
  // Calm sunset: deep red at rest, swelling through orange to yellow; rises quickly, fades slowly.
  // The level is measured against the song's own quiet moments (floorRise), so ordinary passages
  // sit around orange and only swells reach yellow. Clouds run their own dusk-violet → pink → peach-gold ramp.
  sunset: {
    fixedTime: 66600, // 18:30
    zenith: [[0.16, 0.02, 0.05], [0.5, 0.08, 0.03], [0.75, 0.3, 0.04], [0.95, 0.65, 0.12]],
    horizon: [[0.35, 0.07, 0.05], [0.75, 0.22, 0.05], [1.0, 0.5, 0.08], [1.15, 0.85, 0.25]],
    rim: [[0.55, 0.1, 0.05], [1.1, 0.35, 0.07], [1.4, 0.75, 0.15], [1.6, 1.2, 0.4]],
    nadir: [[0.07, 0.04, 0.05], [0.18, 0.08, 0.06], [0.3, 0.18, 0.1], [0.4, 0.3, 0.18]],
    clouds: [[0.25, 0.1, 0.3], [0.7, 0.2, 0.38], [1.0, 0.42, 0.32], [1.2, 0.85, 0.5]],
    cloudOpacity: 0.75,
    attack: 8,
    release: 0.5,
    peakDecay: 0.06,
    floorRise: 0.25
  },
  // Chan Chan, open road: clear deep-blue sky over a pale sandy horizon, hard bright sun, heat haze.
  // Barely reactive — the sky breathes a little with the music.
  desert: {
    fixedTime: 46800, // 13:00
    zenith: [[0.12, 0.32, 0.85], [0.18, 0.42, 1.0]],
    horizon: [[0.95, 0.82, 0.62], [1.1, 0.95, 0.72]],
    rim: [[1.2, 1.0, 0.75], [1.4, 1.2, 0.9]],
    nadir: [[0.55, 0.45, 0.32], [0.65, 0.55, 0.4]],
    clouds: [[1, 1, 1], [1, 1, 1]],
    cloudOpacity: 0,
    attack: 6,
    release: 0.6,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 1.8, color: [1.0, 0.95, 0.85] },
    fog: { color: [0.92, 0.8, 0.62], density: 0.004 },
    transition: 10
  },
  // Chan Chan, weather turning: grey-white clouds roll in, sun dims.
  clouds: {
    fixedTime: 46800, // 13:00, same as desert/storm so the sun never jumps between them
    zenith: [[0.32, 0.4, 0.55], [0.42, 0.5, 0.65]],
    horizon: [[0.68, 0.66, 0.62], [0.8, 0.76, 0.7]],
    rim: [[0.8, 0.75, 0.65], [0.95, 0.88, 0.75]],
    nadir: [[0.35, 0.32, 0.28], [0.45, 0.4, 0.34]],
    clouds: [[0.55, 0.56, 0.6], [0.8, 0.8, 0.82]],
    cloudOpacity: 1,
    attack: 6,
    release: 0.6,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.75, color: [0.9, 0.9, 0.95] },
    fog: { color: [0.62, 0.6, 0.58], density: 0.006 },
    transition: 12
  },
  // Chan Chan, storm: near-black clouds racing, dim violet-grey horizon, almost no sun. Lightning
  // flashes (flashSky) light it up.
  storm: {
    fixedTime: 46800, // 13:00
    zenith: [[0.03, 0.03, 0.05], [0.07, 0.06, 0.1]],
    horizon: [[0.12, 0.11, 0.15], [0.2, 0.18, 0.25]],
    rim: [[0.16, 0.15, 0.2], [0.28, 0.25, 0.35]],
    nadir: [[0.05, 0.05, 0.07], [0.1, 0.09, 0.12]],
    clouds: [[0.03, 0.03, 0.04], [0.07, 0.07, 0.09]],
    cloudOpacity: 1,
    attack: 10,
    release: 1.5,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.12, color: [0.6, 0.62, 0.75] },
    fog: { color: [0.08, 0.08, 0.1], density: 0.012 },
    transition: 8
  },
  // Pause for a Little While, opening and 3:33: an over-the-top color storm. Saturated night colors
  // race around the hue wheel, each part of the sky at its own pace, snapping with the music.
  frenzy: {
    fixedTime: 75600, // 21:00
    zenith: [[0.25, 0.0, 0.45], [0.9, 0.05, 1.0]],
    horizon: [[0.0, 0.35, 0.5], [0.1, 1.2, 1.0]],
    rim: [[0.6, 0.1, 0.3], [2.0, 0.6, 1.2]],
    nadir: [[0.12, 0.05, 0.18], [0.5, 0.25, 0.6]],
    clouds: [[0.5, 0.15, 0.6], [1.8, 1.2, 0.4]],
    cloudOpacity: 0.85,
    attack: 22,
    release: 4,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.2, color: [1.0, 0.6, 1.0] },
    fog: { color: [0.12, 0.04, 0.16], density: 0.002 },
    stars: 5,
    hueCycle: 1 / 5,
    shimmer: 0.18,
    transition: 1.5
  },
  // Pause for a Little While, 0:28: a calm, deep sunset. Barely reacts to the music; the clouds
  // breathe softly in intensity and color, with a little noise so the breathing never looks mechanical.
  dusk: {
    fixedTime: 66600, // 18:30
    zenith: [[0.14, 0.03, 0.09], [0.3, 0.07, 0.12]],
    horizon: [[0.6, 0.16, 0.08], [0.85, 0.3, 0.1]],
    rim: [[0.95, 0.3, 0.08], [1.25, 0.5, 0.12]],
    nadir: [[0.1, 0.05, 0.06], [0.18, 0.09, 0.08]],
    clouds: [[0.65, 0.22, 0.42], [0.95, 0.42, 0.4]],
    cloudOpacity: 0.7,
    attack: 1.5,
    release: 0.25,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.7, color: [1.0, 0.55, 0.3] },
    fog: { color: [0.35, 0.14, 0.12], density: 0.003 },
    pulse: { period: 6.7, opacity: 0.35, brightness: 0.35, hue: 0.035, dither: 0.35 },
    transition: 2.5
  },
  // Pause for a Little While, 2:14: still calm, more momentum. Warmer and a touch brighter, the
  // clouds breathe twice as fast.
  duskFlow: {
    fixedTime: 66600,
    zenith: [[0.2, 0.05, 0.1], [0.4, 0.1, 0.12]],
    horizon: [[0.75, 0.24, 0.08], [1.0, 0.42, 0.12]],
    rim: [[1.1, 0.4, 0.1], [1.45, 0.65, 0.16]],
    nadir: [[0.13, 0.07, 0.07], [0.22, 0.12, 0.09]],
    clouds: [[0.8, 0.3, 0.42], [1.1, 0.55, 0.42]],
    cloudOpacity: 0.75,
    attack: 3,
    release: 0.4,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.8, color: [1.0, 0.6, 0.3] },
    fog: { color: [0.38, 0.16, 0.12], density: 0.0025 },
    pulse: { period: 3.35, opacity: 0.4, brightness: 0.45, hue: 0.045, dither: 0.3 },
    transition: 4
  },
  // Pause for a Little While, 2:54 and 3:20: the build-up. The long transition is the build itself:
  // over 12 s the sky climbs to hot pink and gold and the clouds breathe once per bar.
  duskRise: {
    fixedTime: 66600,
    zenith: [[0.35, 0.06, 0.2], [0.6, 0.12, 0.3]],
    horizon: [[1.0, 0.35, 0.2], [1.3, 0.6, 0.25]],
    rim: [[1.5, 0.6, 0.25], [2.0, 1.0, 0.4]],
    nadir: [[0.2, 0.1, 0.1], [0.32, 0.18, 0.14]],
    clouds: [[1.1, 0.45, 0.6], [1.5, 0.9, 0.55]],
    cloudOpacity: 0.85,
    attack: 6,
    release: 0.8,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 1.0, color: [1.0, 0.7, 0.45] },
    fog: { color: [0.45, 0.2, 0.18], density: 0.002 },
    pulse: { period: 1.67, opacity: 0.3, brightness: 0.5, hue: 0.05, dither: 0.25 },
    transition: 12
  },
  // Eucalidian Membrane, opening: calm, pleasing twilight. Violet zenith, teal horizon, lavender
  // clouds and the first stars; swells slowly with the music.
  membrane: {
    fixedTime: 70200, // 19:30
    zenith: [[0.06, 0.05, 0.22], [0.12, 0.1, 0.4], [0.24, 0.17, 0.58]],
    horizon: [[0.1, 0.32, 0.42], [0.2, 0.55, 0.65], [0.38, 0.8, 0.82]],
    rim: [[0.4, 0.3, 0.6], [0.8, 0.5, 0.9], [1.1, 0.8, 1.1]],
    nadir: [[0.08, 0.08, 0.14], [0.15, 0.12, 0.25], [0.25, 0.2, 0.35]],
    clouds: [[0.3, 0.25, 0.5], [0.6, 0.45, 0.8], [0.9, 0.7, 1.0]],
    cloudOpacity: 0.5,
    attack: 2.5, // slow swells, no snapping: the opening is chill (owner)
    release: 0.35,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.5, color: [0.8, 0.75, 1.0] },
    fog: { color: [0.2, 0.25, 0.4], density: 0.003 },
    stars: 3,
    transition: 6
  },
  // Eucalidian Membrane, 0:48: heavy grey-teal fog swallows the venue; the sky barely moves.
  mist: {
    fixedTime: 70200,
    zenith: [[0.08, 0.1, 0.13], [0.11, 0.14, 0.18]],
    horizon: [[0.18, 0.24, 0.28], [0.26, 0.33, 0.38]],
    rim: [[0.22, 0.28, 0.32], [0.32, 0.4, 0.45]],
    nadir: [[0.09, 0.11, 0.13], [0.14, 0.17, 0.2]],
    clouds: [[0.2, 0.24, 0.28], [0.3, 0.35, 0.4]],
    cloudOpacity: 0.9,
    attack: 3,
    release: 0.3,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.25, color: [0.7, 0.8, 0.9] },
    fog: { color: [0.2, 0.25, 0.3], density: 0.024 },
    stars: 0,
    transition: 8
  },
  // Eucalidian Membrane, 2:14: threatening. Blood-red horizon over a black sky, snapping with the riffs.
  threat: {
    fixedTime: 75600, // 21:00
    zenith: [[0.04, 0.0, 0.0], [0.25, 0.01, 0.01]],
    horizon: [[0.12, 0.02, 0.02], [0.5, 0.05, 0.02]],
    rim: [[0.3, 0.03, 0.02], [1.2, 0.15, 0.03]],
    nadir: [[0.08, 0.03, 0.03], [0.2, 0.04, 0.03]],
    clouds: [[0.05, 0.02, 0.02], [0.35, 0.06, 0.03]],
    cloudOpacity: 1,
    attack: 18,
    release: 3,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.15, color: [1.0, 0.3, 0.2] },
    fog: { color: [0.12, 0.02, 0.02], density: 0.01 },
    stars: 0,
    transition: 4
  },
  // Eucalidian Membrane, 2:42 breakdown: neon night whose colors keep sliding around the hue wheel.
  prism: {
    fixedTime: 75600,
    zenith: [[0.1, 0.0, 0.25], [0.5, 0.05, 0.8]],
    horizon: [[0.0, 0.3, 0.35], [0.1, 0.9, 0.8]],
    rim: [[0.4, 0.1, 0.5], [1.6, 0.4, 1.4]],
    nadir: [[0.1, 0.05, 0.14], [0.35, 0.15, 0.45]],
    clouds: [[0.3, 0.1, 0.4], [1.2, 0.6, 1.4]],
    cloudOpacity: 0.7,
    attack: 12,
    release: 2,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.3, color: [0.9, 0.7, 1.0] },
    fog: { color: [0.1, 0.05, 0.15], density: 0.004 },
    stars: 6,
    hueCycle: 1 / 15,
    transition: 3
  },
  // Eucalidian Membrane, 3:20 climax: the quasicrystal lattice sky (tools/make-membrane-sky.py).
  // Its colors only set the ambient light, which cycles hue faster than the prism sky.
  tessellate: {
    fixedTime: 75600,
    zenith: [[0.15, 0.05, 0.3], [0.5, 0.15, 0.7]],
    horizon: [[0.1, 0.25, 0.35], [0.3, 0.7, 0.8]],
    rim: [[0.4, 0.1, 0.5], [1.4, 0.5, 1.4]],
    nadir: [[0.12, 0.06, 0.16], [0.4, 0.2, 0.5]],
    clouds: [[0, 0, 0], [0, 0, 0]],
    cloudOpacity: 0,
    attack: 14,
    release: 2.5,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.3, color: [0.9, 0.7, 1.0] },
    fog: { color: [0.15, 0.05, 0.2], density: 0.003 },
    texture: 'assets/Images/membrane-sky.jpg',
    hueCycle: 1 / 8,
    transition: 1.5
  },
  // Eucalidian Membrane, 3:44: everything stops. Still indigo night, bright stars, no reaction to the music.
  stillness: {
    fixedTime: 75600,
    zenith: [[0.05, 0.05, 0.16], [0.05, 0.05, 0.16]],
    horizon: [[0.12, 0.12, 0.28], [0.12, 0.12, 0.28]],
    rim: [[0.3, 0.3, 0.6], [0.3, 0.3, 0.6]],
    nadir: [[0.09, 0.09, 0.16], [0.09, 0.09, 0.16]],
    clouds: [[0.15, 0.15, 0.3], [0.15, 0.15, 0.3]],
    cloudOpacity: 0.25,
    attack: 0,
    release: 0,
    peakDecay: 0.1,
    floorRise: 0,
    sun: { intensity: 0.2, color: [0.7, 0.75, 1.0] },
    fog: { color: [0.06, 0.06, 0.14], density: 0.006 },
    stars: 8,
    transition: 1.5
  },
  // Eucalidian Membrane, 4:33 to the end: slowly fading into a near-black void with faint stars.
  void: {
    fixedTime: 75600,
    zenith: [[0.01, 0.01, 0.03], [0.04, 0.03, 0.1]],
    horizon: [[0.03, 0.03, 0.07], [0.08, 0.07, 0.16]],
    rim: [[0.05, 0.04, 0.1], [0.15, 0.1, 0.3]],
    nadir: [[0.03, 0.03, 0.05], [0.06, 0.05, 0.1]],
    clouds: [[0, 0, 0], [0, 0, 0]],
    cloudOpacity: 0,
    attack: 4,
    release: 0.3,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.05, color: [0.6, 0.6, 0.9] },
    fog: { color: [0.02, 0.02, 0.05], density: 0.02 },
    stars: 1.5,
    transition: 20
  }
} satisfies Record<string, SkyPreset>

export type SkyPresetName = keyof typeof SKY_PRESETS

const UPDATE_INTERVAL = 1 / 20 // seconds between sky writes
const PEAK_FLOOR = 0.05 // keeps silence and noise from being amplified to full

let preset: SkyPreset | null = null
let flash = 0 // 0..1, lightning flash; decays quickly
const FLASH_COLOR: RGB = [1.6, 1.65, 2.0]
const FLASH_DECAY = 9 // per second

// Envelope follower with auto-gain: each channel is scaled between its own slowly rising floor
// and decaying peak, so quiet and loud streams both use the full range.
class Channel {
  level = 0
  private peak = PEAK_FLOOR
  private floor = 0

  update(raw: number, dt: number, preset: SkyPreset) {
    this.peak = Math.max(raw, PEAK_FLOOR, this.peak * (1 - preset.peakDecay * dt))
    this.floor = Math.min(raw, this.floor + (raw - this.floor) * Math.min(1, preset.floorRise * dt))
    const target = Math.max(0, Math.min(1, (raw - this.floor) / Math.max(PEAK_FLOOR, this.peak - this.floor)))
    const rate = target > this.level ? preset.attack : preset.release
    this.level += (target - this.level) * Math.min(1, rate * dt)
  }
}

const bass = new Channel()
const mids = new Channel()
const highs = new Channel()
const amp = new Channel()

const DEFAULT_TRANSITION = 3 // seconds
// One cloud speed for every look. The renderer places the cloud layer at speed × total elapsed time,
// so any change of speed (let alone one blended 20 times a second) teleports the whole cloud layer:
// a blended speed made the clouds jump dozens of times during a transition (owner report, 2026-11-23).
const CLOUD_SPEED = 0.015 // radians per second, one turn every ~7 minutes
const DEFAULT_SUN = { intensity: 1, color: [1, 1, 1] as RGB }
const DEFAULT_FOG = { color: [0.7, 0.72, 0.75] as RGB, density: 0.0005 }

// Everything the sky shows at one moment, so two looks can be blended.
type SkyLook = {
  zenith: RGB
  horizon: RGB
  rim: RGB
  nadir: RGB
  clouds: RGB
  cloudOpacity: number
  sunIntensity: number
  sunColor: RGB
  fogColor: RGB
  fogDensity: number
}

let shown: SkyLook | null = null // last look written (before the lightning flash)
let shownTime: number | null = null // fixedTime last written
let blendFrom: SkyLook | null = null // look at the moment the current preset was chosen
let blendTime = 0
let blendDuration = 0

function constant(c: RGB): ColorGradient {
  return { keys: [{ time: 0, color: { r: c[0], g: c[1], b: c[2], a: 1 } }] }
}

function lerp(a: number, b: number, k: number) {
  return a + (b - a) * k
}

function lerpRGB(a: RGB, b: RGB, k: number): RGB {
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]
}

function sample(ramp: Ramp, t: number): RGB {
  const pos = Math.max(0, Math.min(1, t)) * (ramp.length - 1)
  const i = Math.min(ramp.length - 2, Math.floor(pos))
  return lerpRGB(ramp[i], ramp[i + 1], pos - i)
}

// Rotates a color around the grey axis of RGB space: a hue shift that keeps brightness. 1 turn = full wheel.
export function rotateHue(c: RGB, turns: number): RGB {
  const a = turns * Math.PI * 2
  const cos = Math.cos(a)
  const k = (1 - cos) / 3
  const s = Math.sin(a) / Math.sqrt(3)
  return [
    Math.max(0, c[0] * (cos + k) + c[1] * (k - s) + c[2] * (k + s)),
    Math.max(0, c[0] * (k + s) + c[1] * (cos + k) + c[2] * (k - s)),
    Math.max(0, c[0] * (k - s) + c[1] * (k + s) + c[2] * (cos + k))
  ]
}

let hueClock = 0 // seconds, drives hueCycle and shimmer
let pulsePhase = 0 // radians; advances at the active preset's pulse rate, so a period change never jumps
let dither = 0 // smooth noise, -1..1
let ditherTarget = 0
let ditherHold = 0

// Wave of the cloud pulse, -1..1: a sine with part of it replaced by smooth noise.
function pulseWave(p: Pulse): number {
  return Math.sin(pulsePhase) * (1 - p.dither) + dither * p.dither
}

function scaleRGB(c: RGB, k: number): RGB {
  return [c[0] * k, c[1] * k, c[2] * k]
}

function lookOf(p: SkyPreset): SkyLook {
  const sun = p.sun ?? DEFAULT_SUN
  const fog = p.fog ?? DEFAULT_FOG
  const turns = hueClock * (p.hueCycle ?? 0)
  const shimmer = p.shimmer ?? 0
  // Each part wobbles at its own rate, so with shimmer the parts drift apart and back together.
  const hue = (c: RGB, rate = 0): RGB => {
    const t = turns + shimmer * Math.sin(hueClock * rate)
    return t === 0 ? c : rotateHue(c, t)
  }
  const w = p.pulse ? pulseWave(p.pulse) : 0
  const clouds = hue(sample(p.clouds, highs.level), 1.9)
  return {
    zenith: hue(sample(p.zenith, bass.level), 0.7),
    horizon: hue(sample(p.horizon, mids.level), 1.3),
    rim: hue(sample(p.rim, mids.level), 2.3),
    nadir: hue(sample(p.nadir, amp.level), 0.5),
    clouds: p.pulse ? scaleRGB(rotateHue(clouds, p.pulse.hue * w), 1 + p.pulse.brightness * w) : clouds,
    cloudOpacity: Math.max(0, Math.min(1, p.cloudOpacity * (1 + (p.pulse?.opacity ?? 0) * w))),
    sunIntensity: sun.intensity,
    sunColor: sun.color,
    fogColor: fog.color,
    fogDensity: fog.density
  }
}

function blendLooks(a: SkyLook, b: SkyLook, k: number): SkyLook {
  return {
    zenith: lerpRGB(a.zenith, b.zenith, k),
    horizon: lerpRGB(a.horizon, b.horizon, k),
    rim: lerpRGB(a.rim, b.rim, k),
    nadir: lerpRGB(a.nadir, b.nadir, k),
    clouds: lerpRGB(a.clouds, b.clouds, k),
    cloudOpacity: lerp(a.cloudOpacity, b.cloudOpacity, k),
    sunIntensity: lerp(a.sunIntensity, b.sunIntensity, k),
    sunColor: lerpRGB(a.sunColor, b.sunColor, k),
    fogColor: lerpRGB(a.fogColor, b.fogColor, k),
    fogDensity: lerp(a.fogDensity, b.fogDensity, k)
  }
}

// Pushes a color toward the lightning flash color by the current flash.
function flashed(c: RGB, weight: number): ColorGradient {
  return constant(lerpRGB(c, FLASH_COLOR, flash * weight))
}

function writeSky(p: SkyPreset) {
  const target = lookOf(p)
  const blending = blendFrom !== null && blendTime < blendDuration
  const t = blending ? blendTime / blendDuration : 1
  const look = blending ? blendLooks(blendFrom!, target, t * t * (3 - 2 * t)) : target
  shown = look
  Skybox.createOrReplace(engine.RootEntity, {
    skyColors: {
      zenith: flashed(look.zenith, 1),
      horizon: flashed(look.horizon, 0.7),
      rim: flashed(look.rim, 0.7),
      nadir: flashed(look.nadir, 0.5)
    },
    clouds: { opacity: look.cloudOpacity, speed: CLOUD_SPEED, color: flashed(look.clouds, 1) },
    stars: p.stars === undefined ? undefined : { brightness: p.stars },
    skyboxTexture: p.texture
  })
  if (blending || blendFrom !== null) {
    // Sun and fog only change during a blend; write the final values once when it ends.
    Sun.createOrReplace(engine.RootEntity, { intensity: look.sunIntensity, color: constant(look.sunColor) })
    EnvironmentFog.createOrReplace(engine.RootEntity, { color: constant(look.fogColor), density: look.fogDensity })
    if (!blending) blendFrom = null
  }
}

// Lightning: lights the whole sky (and with it the ambient light) for a moment. 0..1.
export function flashSky(strength: number) {
  flash = Math.max(flash, Math.min(1, strength))
  if (preset !== null) writeSky(preset)
}

// null hands the sky back to the regular time-of-day sky. Switching between presets blends from
// whatever is showing now over the new preset's `transition` seconds.
export function setSkyPreset(name: SkyPresetName | null) {
  const next = name === null ? null : SKY_PRESETS[name]
  if (next === preset) return
  preset = next
  if (preset === null) {
    shown = null
    shownTime = null
    blendFrom = null
    Skybox.deleteFrom(engine.RootEntity)
    SkyboxTime.deleteFrom(engine.RootEntity)
    Sun.deleteFrom(engine.RootEntity)
    EnvironmentFog.deleteFrom(engine.RootEntity)
    return
  }
  // A time change animates through every hour in between, and forward-only would sweep almost a
  // whole day going from 21:00 back to 18:30, so take the shorter way round.
  const forward = shownTime === null ? 0 : (preset.fixedTime - shownTime + 86400) % 86400
  SkyboxTime.createOrReplace(engine.RootEntity, {
    fixedTime: preset.fixedTime,
    transitionMode: forward > 43200 ? TransitionMode.TM_BACKWARD : TransitionMode.TM_FORWARD
  })
  shownTime = preset.fixedTime
  blendFrom = shown // null on the first preset: snap to it
  blendTime = 0
  blendDuration = preset.transition ?? DEFAULT_TRANSITION
  if (blendFrom === null) {
    // Nothing to blend from: write the preset's sun and fog straight away.
    blendFrom = lookOf(preset)
    blendDuration = 0
  }
  writeSky(preset)
}

export function setupSkyReactive() {
  let sinceWrite = 0

  engine.addSystem((dt: number) => {
    if (preset === null) return
    const b = audio.bands
    bass.update((b[0] + b[1]) / 2, dt, preset)
    mids.update((b[2] + b[3] + b[4]) / 3, dt, preset)
    highs.update((b[5] + b[6] + b[7]) / 3, dt, preset)
    amp.update(audio.amplitude, dt, preset)
    if (flash > 0) flash = Math.max(0, flash - FLASH_DECAY * dt)
    if (blendFrom !== null) blendTime += dt
    hueClock += dt
    if (preset.pulse) pulsePhase = (pulsePhase + (dt * 2 * Math.PI) / preset.pulse.period) % (2 * Math.PI)
    ditherHold -= dt
    if (ditherHold <= 0) {
      ditherHold = 0.3 + Math.random() * 0.5
      ditherTarget = Math.random() * 2 - 1
    }
    dither += (ditherTarget - dither) * Math.min(1, 2.5 * dt)

    sinceWrite += dt
    if (sinceWrite < UPDATE_INTERVAL) return
    sinceWrite = 0
    writeSky(preset)
  })
}
