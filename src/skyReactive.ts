import { engine, Skybox, SkyboxTime, Sun, EnvironmentFog, TransitionMode } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { audio } from './audio'
import { comfort } from './comfort'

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
  // The sky below the horizon (seen past the scene's edge) continues the sea: the horizon color
  // times this factor, instead of `nadir`. Also lights the ground (nadir is the ground ambient).
  seaNadir?: number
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
    fixedTime: 65400, // 18:10 (owner, 2026-12-30: 18:30 looked almost like night before the show)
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
  // Demasiado, soft passages: late-autumn dusk. Slate-blue zenith, amber horizon, a low warm sun
  // through light haze; swells gently with the music. Every Demasiado look shares 19:00, so the
  // sun never sweeps between them.
  autumn: {
    fixedTime: 68400, // 19:00
    zenith: [[0.12, 0.14, 0.24], [0.2, 0.2, 0.32]],
    horizon: [[0.7, 0.36, 0.14], [0.95, 0.55, 0.2]],
    rim: [[0.95, 0.5, 0.18], [1.3, 0.75, 0.28]],
    nadir: [[0.12, 0.08, 0.06], [0.22, 0.14, 0.09]],
    clouds: [[0.55, 0.35, 0.3], [0.85, 0.55, 0.38]],
    cloudOpacity: 0.65,
    attack: 2.5,
    release: 0.35,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.8, color: [1.0, 0.65, 0.35] },
    fog: { color: [0.4, 0.26, 0.18], density: 0.003 },
    transition: 4
  },
  // Demasiado, build-ups: the long transition is the build itself, climbing toward a hot gold glare.
  rise: {
    fixedTime: 68400,
    zenith: [[0.3, 0.12, 0.08], [0.6, 0.28, 0.1]],
    horizon: [[1.1, 0.55, 0.15], [1.5, 0.9, 0.3]],
    rim: [[1.6, 0.9, 0.3], [2.2, 1.5, 0.6]],
    nadir: [[0.25, 0.14, 0.08], [0.4, 0.26, 0.12]],
    clouds: [[1.0, 0.6, 0.3], [1.5, 1.1, 0.6]],
    cloudOpacity: 0.85,
    attack: 10,
    release: 1,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 1.1, color: [1.0, 0.75, 0.45] },
    fog: { color: [0.45, 0.25, 0.12], density: 0.002 },
    transition: 3.4
  },
  // Demasiado, the big riff: a heavy dark sky over a fiery horizon that slams with the bass and riff.
  anthem: {
    fixedTime: 68400,
    zenith: [[0.04, 0.02, 0.03], [0.4, 0.06, 0.03]],
    horizon: [[0.2, 0.05, 0.02], [1.0, 0.35, 0.05]],
    rim: [[0.4, 0.1, 0.03], [1.9, 0.75, 0.15]],
    nadir: [[0.08, 0.04, 0.03], [0.4, 0.18, 0.06]],
    clouds: [[0.08, 0.05, 0.05], [1.2, 0.6, 0.2]],
    cloudOpacity: 0.95,
    attack: 20,
    release: 3.5,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.3, color: [1.0, 0.45, 0.2] },
    fog: { color: [0.12, 0.04, 0.02], density: 0.004 },
    stars: 0,
    transition: 1
  },
  // Demasiado, 0:48 double time: the same riff sky running hotter, redder and faster.
  anthemHot: {
    fixedTime: 68400,
    zenith: [[0.1, 0.02, 0.02], [0.65, 0.08, 0.03]],
    horizon: [[0.35, 0.06, 0.02], [1.3, 0.4, 0.06]],
    rim: [[0.7, 0.15, 0.03], [2.3, 0.9, 0.2]],
    nadir: [[0.12, 0.05, 0.03], [0.55, 0.22, 0.07]],
    clouds: [[0.2, 0.06, 0.04], [1.6, 0.7, 0.2]],
    cloudOpacity: 1,
    attack: 26,
    release: 5,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.35, color: [1.0, 0.4, 0.15] },
    fog: { color: [0.16, 0.04, 0.02], density: 0.004 },
    stars: 0,
    transition: 0.6
  },
  // Demasiado, 1:15: more epic. Deep royal blue above a blazing gold horizon, golden clouds.
  // Slow, majestic swells rather than snaps (owner, round 2: slow, awe-inspiring).
  epic: {
    fixedTime: 68400,
    zenith: [[0.04, 0.06, 0.25], [0.15, 0.2, 0.7]],
    horizon: [[0.6, 0.35, 0.1], [1.5, 1.0, 0.35]],
    rim: [[1.0, 0.6, 0.2], [2.6, 1.9, 0.8]],
    nadir: [[0.12, 0.1, 0.12], [0.5, 0.4, 0.3]],
    clouds: [[0.4, 0.3, 0.25], [1.9, 1.5, 0.8]],
    cloudOpacity: 0.85,
    attack: 5,
    release: 0.8,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.9, color: [1.0, 0.8, 0.5] },
    fog: { color: [0.15, 0.12, 0.2], density: 0.002 },
    stars: 2,
    transition: 3
  },
  // Demasiado, riff B: crimson and violet, its build cycles flashed at each crash.
  crimson: {
    fixedTime: 68400,
    zenith: [[0.12, 0.02, 0.12], [0.5, 0.05, 0.35]],
    horizon: [[0.4, 0.04, 0.08], [1.3, 0.25, 0.2]],
    rim: [[0.7, 0.1, 0.15], [2.2, 0.6, 0.5]],
    nadir: [[0.1, 0.04, 0.08], [0.45, 0.15, 0.25]],
    clouds: [[0.25, 0.05, 0.15], [1.5, 0.5, 0.6]],
    cloudOpacity: 0.9,
    attack: 18,
    release: 3,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.3, color: [1.0, 0.4, 0.6] },
    fog: { color: [0.14, 0.03, 0.08], density: 0.004 },
    stars: 1,
    transition: 1
  },
  // Demasiado, 3:02 solo: electric violet and cyan that flicker with the lead guitar (highs drive the clouds).
  solo: {
    fixedTime: 68400,
    zenith: [[0.06, 0.02, 0.2], [0.35, 0.1, 0.8]],
    horizon: [[0.05, 0.2, 0.35], [0.3, 0.9, 1.2]],
    rim: [[0.3, 0.15, 0.6], [1.4, 0.8, 2.2]],
    nadir: [[0.06, 0.05, 0.15], [0.35, 0.25, 0.6]],
    clouds: [[0.15, 0.1, 0.3], [1.2, 0.9, 2.0]],
    cloudOpacity: 0.8,
    attack: 24,
    release: 5,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.3, color: [0.7, 0.6, 1.0] },
    fog: { color: [0.06, 0.05, 0.16], density: 0.003 },
    stars: 4,
    hueCycle: 1 / 20,
    transition: 1
  },
  // Demasiado, 3:57: the near-silence. Dark, barely moving, a faint ember glow on the horizon.
  hush: {
    fixedTime: 68400,
    zenith: [[0.02, 0.02, 0.04], [0.04, 0.03, 0.06]],
    horizon: [[0.12, 0.05, 0.03], [0.2, 0.08, 0.04]],
    rim: [[0.2, 0.08, 0.04], [0.32, 0.12, 0.05]],
    nadir: [[0.04, 0.03, 0.03], [0.07, 0.05, 0.04]],
    clouds: [[0.05, 0.04, 0.05], [0.1, 0.07, 0.07]],
    cloudOpacity: 0.6,
    attack: 3,
    release: 0.5,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.1, color: [1.0, 0.5, 0.3] },
    fog: { color: [0.04, 0.03, 0.03], density: 0.006 },
    stars: 2,
    transition: 2.5
  },
  // Demasiado, 4:14: the final note. A white-gold blaze, the brightest moment of the show.
  blaze: {
    fixedTime: 68400,
    zenith: [[0.6, 0.45, 0.3], [0.9, 0.7, 0.45]],
    horizon: [[1.8, 1.3, 0.7], [2.4, 1.9, 1.1]],
    rim: [[2.6, 2.0, 1.2], [3.2, 2.6, 1.6]],
    nadir: [[0.5, 0.4, 0.3], [0.7, 0.55, 0.4]],
    clouds: [[1.8, 1.5, 1.0], [2.4, 2.0, 1.4]],
    cloudOpacity: 0.9,
    attack: 8,
    release: 1,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 1.6, color: [1.0, 0.9, 0.75] },
    fog: { color: [0.6, 0.45, 0.3], density: 0.002 },
    transition: 0.4
  },
  // Demasiado, after the last note: the blaze cools slowly back into the autumn dusk.
  afterglow: {
    fixedTime: 68400,
    zenith: [[0.12, 0.12, 0.22], [0.14, 0.14, 0.24]],
    horizon: [[0.75, 0.38, 0.14], [0.8, 0.42, 0.16]],
    rim: [[1.0, 0.52, 0.18], [1.1, 0.6, 0.2]],
    nadir: [[0.12, 0.08, 0.06], [0.14, 0.09, 0.07]],
    clouds: [[0.6, 0.38, 0.3], [0.65, 0.42, 0.32]],
    cloudOpacity: 0.6,
    attack: 1,
    release: 0.2,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.8, color: [1.0, 0.65, 0.35] },
    fog: { color: [0.4, 0.26, 0.18], density: 0.003 },
    transition: 10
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
  },
  // Luna Roja, opening: a soft, cozy sunset over the sea. Rose and peach horizon under a dusky
  // violet sky, clouds breathing slowly. Every Luna Roja look shares 19:00, so the sun never sweeps;
  // night falls through the colors and a dimming, reddening sun (the moonlight).
  lunaSunset: {
    fixedTime: 68400, // 19:00
    zenith: [[0.18, 0.12, 0.3], [0.28, 0.16, 0.36]],
    horizon: [[0.95, 0.45, 0.25], [1.15, 0.62, 0.3]],
    rim: [[1.25, 0.6, 0.28], [1.55, 0.85, 0.4]],
    nadir: [[0.16, 0.1, 0.1], [0.26, 0.16, 0.13]],
    seaNadir: 0.55,
    clouds: [[0.9, 0.45, 0.45], [1.15, 0.7, 0.5]],
    cloudOpacity: 0.7,
    attack: 2,
    release: 0.3,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.9, color: [1.0, 0.62, 0.38] },
    fog: { color: [0.45, 0.28, 0.25], density: 0.0025 },
    pulse: { period: 6.4, opacity: 0.2, brightness: 0.2, hue: 0.02, dither: 0.4 },
    transition: 4
  },
  // Luna Roja, 0:24 → 1:32: late dusk while the red moon rises. The 68 s transition lands as the
  // moon clears the horizon: deep blue sky, a rose glow low down, no stars yet (night only falls
  // in the upbeat, owner round 4).
  lunaMoonrise: {
    fixedTime: 68400,
    zenith: [[0.1, 0.08, 0.25], [0.14, 0.1, 0.3]],
    horizon: [[0.6, 0.2, 0.2], [0.75, 0.28, 0.22]],
    rim: [[0.85, 0.28, 0.2], [1.05, 0.38, 0.24]],
    nadir: [[0.12, 0.07, 0.1], [0.18, 0.1, 0.12]],
    seaNadir: 0.55,
    clouds: [[0.55, 0.22, 0.3], [0.75, 0.32, 0.36]],
    cloudOpacity: 0.6,
    attack: 2,
    release: 0.3,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.6, color: [1.0, 0.38, 0.3] },
    fog: { color: [0.25, 0.1, 0.14], density: 0.0025 },
    stars: 0,
    transition: 68
  },
  // Luna Roja, 1:48 interlude: soft dusk under the moon. Blue-violet sky, rose clouds breathing
  // once every two bars. The 4:22 riff (lunaBlaze) is this same sky set on fire.
  lunaInterlude: {
    fixedTime: 68400,
    zenith: [[0.09, 0.06, 0.22], [0.13, 0.08, 0.28]],
    horizon: [[0.5, 0.15, 0.22], [0.65, 0.22, 0.28]],
    rim: [[0.75, 0.22, 0.24], [0.95, 0.32, 0.3]],
    nadir: [[0.11, 0.06, 0.1], [0.16, 0.09, 0.13]],
    seaNadir: 0.55,
    clouds: [[0.6, 0.24, 0.38], [0.85, 0.36, 0.45]],
    cloudOpacity: 0.6,
    attack: 1.5,
    release: 0.25,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.6, color: [1.0, 0.4, 0.36] },
    fog: { color: [0.22, 0.09, 0.15], density: 0.0025 },
    pulse: { period: 6.4, opacity: 0.3, brightness: 0.3, hue: 0.03, dither: 0.35 },
    stars: 0,
    transition: 3
  },
  // Luna Roja, 2:14 upbeat: sky and clouds follow the music, rising fairly quickly and easing down
  // slowly (owner: soft easing coming down); bass lights the zenith magenta, highs the clouds. Night
  // falls over the section's first 4 bars (owner): the 12.8 s transition from the interlude's dusk
  // is the nightfall, and the stars fade in with it. Night time (21:00) from here on.
  lunaGroove: {
    fixedTime: 75600, // 21:00
    zenith: [[0.015, 0.012, 0.05], [0.22, 0.03, 0.22]],
    horizon: [[0.12, 0.04, 0.08], [0.6, 0.14, 0.16]],
    rim: [[0.22, 0.06, 0.09], [1.0, 0.28, 0.2]],
    nadir: [[0.03, 0.02, 0.04], [0.18, 0.06, 0.09]],
    seaNadir: 0.55,
    clouds: [[0.1, 0.04, 0.08], [0.9, 0.32, 0.35]],
    cloudOpacity: 0.6,
    attack: 7,
    release: 0.45,
    peakDecay: 0.08,
    floorRise: 0.25,
    sun: { intensity: 0.9, color: [1.0, 0.38, 0.3] },
    fog: { color: [0.05, 0.02, 0.04], density: 0.0025 },
    stars: 6,
    transition: 12.8 // 4 bars at 150 BPM, 8 beats a bar
  },
  // Luna Roja, 4:22: the interlude's sky, intense. Same violet-over-rose layout, burning crimson
  // and gold, snapping with the drums.
  lunaBlaze: {
    fixedTime: 75600,
    zenith: [[0.12, 0.02, 0.12], [0.6, 0.04, 0.3]],
    horizon: [[0.5, 0.06, 0.1], [1.6, 0.3, 0.15]],
    rim: [[0.9, 0.14, 0.12], [2.4, 0.7, 0.25]],
    nadir: [[0.12, 0.04, 0.08], [0.5, 0.15, 0.15]],
    seaNadir: 0.55,
    clouds: [[0.6, 0.12, 0.25], [2.0, 0.6, 0.45]],
    cloudOpacity: 0.9,
    attack: 20,
    release: 3,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 1, color: [1.0, 0.35, 0.25] },
    fog: { color: [0.2, 0.04, 0.06], density: 0.003 },
    stars: 0,
    transition: 0.8
  },
  // Luna Roja, 5:00: silence. Dark and still, a faint red line on the horizon, many stars.
  lunaHush: {
    fixedTime: 75600,
    zenith: [[0.02, 0.015, 0.06], [0.03, 0.02, 0.08]],
    horizon: [[0.16, 0.04, 0.07], [0.22, 0.06, 0.09]],
    rim: [[0.28, 0.06, 0.08], [0.36, 0.09, 0.1]],
    nadir: [[0.04, 0.02, 0.04], [0.06, 0.03, 0.05]],
    seaNadir: 0.55,
    clouds: [[0.14, 0.05, 0.1], [0.2, 0.08, 0.13]],
    cloudOpacity: 0.4,
    attack: 2,
    release: 0.3,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.6, color: [1.0, 0.36, 0.3] },
    fog: { color: [0.06, 0.02, 0.04], density: 0.003 },
    stars: 6,
    transition: 3
  },
  // Luna Roja, 5:13 → 6:20: the slow escalation. The 66 s transition is the build: the sky warms
  // and brightens toward a fuller version of the interlude, more responsive to the drums.
  lunaSwell: {
    fixedTime: 75600,
    zenith: [[0.07, 0.03, 0.16], [0.18, 0.05, 0.24]],
    horizon: [[0.45, 0.1, 0.16], [0.75, 0.2, 0.2]],
    rim: [[0.8, 0.18, 0.18], [1.2, 0.36, 0.26]],
    nadir: [[0.1, 0.05, 0.08], [0.2, 0.09, 0.12]],
    seaNadir: 0.55,
    clouds: [[0.65, 0.22, 0.35], [1.05, 0.42, 0.45]],
    cloudOpacity: 0.7,
    attack: 4,
    release: 0.4,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.8, color: [1.0, 0.4, 0.32] },
    fog: { color: [0.14, 0.05, 0.1], density: 0.0025 },
    pulse: { period: 3.2, opacity: 0.3, brightness: 0.35, hue: 0.03, dither: 0.3 },
    stars: 3,
    transition: 66
  },
  // Luna Roja, 6:20 → 7:00: fading out into deep night while the moon sets into the sea.
  lunaFade: {
    fixedTime: 75600,
    zenith: [[0.015, 0.01, 0.05], [0.02, 0.015, 0.06]],
    horizon: [[0.08, 0.03, 0.06], [0.1, 0.04, 0.07]],
    rim: [[0.14, 0.04, 0.07], [0.18, 0.05, 0.08]],
    nadir: [[0.03, 0.02, 0.03], [0.04, 0.025, 0.04]],
    seaNadir: 0.55,
    clouds: [[0.06, 0.03, 0.06], [0.08, 0.04, 0.07]],
    cloudOpacity: 0.3,
    attack: 1,
    release: 0.2,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.15, color: [0.9, 0.4, 0.4] },
    fog: { color: [0.03, 0.015, 0.03], density: 0.004 },
    stars: 7,
    transition: 40
  },
  // How Deep Is Your Love, opening: played right after Luna Roja, so it picks up from lunaFade's
  // deep night with the stars, lifted just enough for the moonlight on the water. Barely reactive.
  // Every How Deep look is at 21:00 under Luna Roja's moon (the second half's sunrise only in its
  // colors); clouds breathe once every two bars (5 s).
  hdiylNight: {
    fixedTime: 75600,
    zenith: [[0.02, 0.015, 0.06], [0.035, 0.025, 0.08]],
    horizon: [[0.12, 0.04, 0.08], [0.16, 0.06, 0.1]],
    rim: [[0.2, 0.06, 0.09], [0.26, 0.08, 0.11]],
    nadir: [[0.035, 0.02, 0.04], [0.05, 0.03, 0.05]],
    seaNadir: 0.55,
    clouds: [[0.1, 0.04, 0.08], [0.14, 0.06, 0.1]],
    cloudOpacity: 0.35,
    attack: 1,
    release: 0.2,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.35, color: [1.0, 0.38, 0.32] },
    fog: { color: [0.04, 0.02, 0.04], density: 0.0035 },
    stars: 7,
    transition: 6
  },
  // 0:22, the live guitar comes in: something subtle. The horizon warms a little over 10 s and the
  // clouds start breathing.
  hdiylGlow: {
    fixedTime: 75600,
    zenith: [[0.04, 0.025, 0.11], [0.07, 0.035, 0.15]],
    horizon: [[0.26, 0.07, 0.12], [0.38, 0.11, 0.16]],
    rim: [[0.4, 0.1, 0.13], [0.55, 0.15, 0.17]],
    nadir: [[0.06, 0.03, 0.06], [0.09, 0.05, 0.08]],
    seaNadir: 0.55,
    clouds: [[0.3, 0.1, 0.2], [0.45, 0.16, 0.26]],
    cloudOpacity: 0.45,
    attack: 1.5,
    release: 0.25,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.5, color: [1.0, 0.38, 0.32] },
    fog: { color: [0.08, 0.03, 0.06], density: 0.003 },
    pulse: { period: 5, opacity: 0.2, brightness: 0.2, hue: 0.02, dither: 0.4 },
    stars: 6,
    transition: 10
  },
  // The breeze parts (falling leaves): a warm amber-rose horizon, clouds breathing deeper.
  hdiylBreeze: {
    fixedTime: 75600,
    zenith: [[0.06, 0.03, 0.13], [0.1, 0.05, 0.18]],
    horizon: [[0.45, 0.16, 0.12], [0.6, 0.24, 0.16]],
    rim: [[0.65, 0.24, 0.14], [0.85, 0.34, 0.2]],
    nadir: [[0.08, 0.04, 0.06], [0.13, 0.07, 0.09]],
    seaNadir: 0.55,
    clouds: [[0.55, 0.22, 0.22], [0.8, 0.34, 0.3]],
    cloudOpacity: 0.55,
    attack: 2,
    release: 0.3,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.6, color: [1.0, 0.4, 0.32] },
    fog: { color: [0.12, 0.05, 0.07], density: 0.003 },
    pulse: { period: 5, opacity: 0.25, brightness: 0.25, hue: 0.03, dither: 0.4 },
    stars: 5,
    transition: 4
  },
  // The verses: back to violet with a rose horizon, a little livelier than the guitar's glow.
  hdiylVerse: {
    fixedTime: 75600,
    zenith: [[0.05, 0.03, 0.13], [0.09, 0.04, 0.18]],
    horizon: [[0.32, 0.09, 0.15], [0.48, 0.14, 0.2]],
    rim: [[0.5, 0.13, 0.16], [0.7, 0.2, 0.22]],
    nadir: [[0.07, 0.035, 0.07], [0.11, 0.06, 0.09]],
    seaNadir: 0.55,
    clouds: [[0.38, 0.13, 0.26], [0.6, 0.22, 0.34]],
    cloudOpacity: 0.5,
    attack: 2.5,
    release: 0.3,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.55, color: [1.0, 0.38, 0.32] },
    fog: { color: [0.09, 0.035, 0.07], density: 0.003 },
    pulse: { period: 5, opacity: 0.2, brightness: 0.2, hue: 0.02, dither: 0.4 },
    stars: 6,
    transition: 4
  },
  // The choruses: sky and clouds follow the music (a gentler lunaGroove): bass lights the zenith
  // magenta, highs the rose clouds. Blends in over one bar.
  hdiylChorus: {
    fixedTime: 75600,
    zenith: [[0.04, 0.02, 0.1], [0.2, 0.04, 0.22]],
    horizon: [[0.3, 0.08, 0.14], [0.75, 0.2, 0.22]],
    rim: [[0.45, 0.12, 0.15], [1.1, 0.32, 0.26]],
    nadir: [[0.06, 0.03, 0.06], [0.18, 0.07, 0.1]],
    seaNadir: 0.55,
    clouds: [[0.3, 0.1, 0.18], [1.0, 0.38, 0.4]],
    cloudOpacity: 0.6,
    attack: 5,
    release: 0.4,
    peakDecay: 0.07,
    floorRise: 0.25,
    sun: { intensity: 0.7, color: [1.0, 0.38, 0.3] },
    fog: { color: [0.08, 0.03, 0.06], density: 0.0028 },
    stars: 5,
    transition: 2.5
  },
  // From 2:42, distorted guitar: a milder lunaBlaze, crimson and gold, snapping with the drums.
  hdiylSurge: {
    fixedTime: 75600,
    zenith: [[0.08, 0.02, 0.12], [0.4, 0.04, 0.28]],
    horizon: [[0.4, 0.07, 0.12], [1.2, 0.26, 0.18]],
    rim: [[0.7, 0.12, 0.14], [1.8, 0.55, 0.25]],
    nadir: [[0.1, 0.04, 0.07], [0.35, 0.12, 0.13]],
    seaNadir: 0.55,
    clouds: [[0.45, 0.1, 0.22], [1.5, 0.5, 0.42]],
    cloudOpacity: 0.8,
    attack: 12,
    release: 1.5,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.9, color: [1.0, 0.36, 0.26] },
    fog: { color: [0.15, 0.04, 0.06], density: 0.003 },
    stars: 3,
    transition: 1.2
  },
  // The small build-ups (two bars into each highlight): the 5 s transition is the build, a glare
  // rising on the horizon. The highlight itself is lunaBlaze.
  hdiylBuild: {
    fixedTime: 75600,
    zenith: [[0.2, 0.05, 0.25], [0.4, 0.08, 0.35]],
    horizon: [[1.2, 0.4, 0.25], [1.6, 0.6, 0.3]],
    rim: [[1.8, 0.7, 0.3], [2.4, 1.0, 0.4]],
    nadir: [[0.25, 0.1, 0.12], [0.4, 0.16, 0.16]],
    seaNadir: 0.55,
    clouds: [[1.1, 0.45, 0.4], [1.6, 0.7, 0.5]],
    cloudOpacity: 0.85,
    attack: 6,
    release: 0.6,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 1, color: [1.0, 0.4, 0.28] },
    fog: { color: [0.25, 0.08, 0.1], density: 0.003 },
    stars: 2,
    transition: 5
  },
  // How Deep Is Your Love, the sunrise (owner, 2026-11-27: start at night, a slow sunrise from about
  // halfway, the seagulls with the sun). Still 21:00, so the time never sweeps: the colors are the
  // dawn, and the sun itself is placed by src/show/tossa.ts ('sunrise'), behind stage left, opposite
  // the moon. 2:42, first light: the horizon turns rose under a violet sky, the stars fading.
  hdiylDawn: {
    fixedTime: 75600,
    zenith: [[0.06, 0.05, 0.16], [0.16, 0.08, 0.28]],
    horizon: [[0.45, 0.18, 0.2], [0.9, 0.38, 0.28]],
    rim: [[0.75, 0.3, 0.25], [1.4, 0.65, 0.35]],
    nadir: [[0.08, 0.05, 0.08], [0.2, 0.1, 0.12]],
    seaNadir: 0.55,
    clouds: [[0.4, 0.2, 0.3], [1.0, 0.5, 0.45]],
    cloudOpacity: 0.6,
    attack: 8,
    release: 1.2,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.4, color: [1.0, 0.55, 0.4] },
    fog: { color: [0.18, 0.1, 0.14], density: 0.0028 },
    stars: 3,
    transition: 15
  },
  // 2:57, intense from here on: dawn, brighter and pinker, snapping with the drums; the 20 s
  // transition keeps lightening it into the first build-up.
  hdiylDawnSurge: {
    fixedTime: 75600,
    zenith: [[0.12, 0.1, 0.26], [0.3, 0.16, 0.4]],
    horizon: [[0.7, 0.3, 0.25], [1.4, 0.6, 0.32]],
    rim: [[1.1, 0.5, 0.3], [2.0, 0.95, 0.42]],
    nadir: [[0.12, 0.08, 0.1], [0.3, 0.16, 0.16]],
    seaNadir: 0.55,
    clouds: [[0.7, 0.35, 0.4], [1.6, 0.8, 0.55]],
    cloudOpacity: 0.75,
    attack: 12,
    release: 1.5,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.6, color: [1.0, 0.55, 0.38] },
    fog: { color: [0.3, 0.16, 0.18], density: 0.0026 },
    stars: 1,
    transition: 20
  },
  // The build-ups in the sunrise: the 5 s transition is the build, a golden glare where the sun is
  // coming up.
  hdiylDawnBuild: {
    fixedTime: 75600,
    zenith: [[0.3, 0.22, 0.42], [0.45, 0.3, 0.5]],
    horizon: [[1.6, 0.8, 0.4], [2.0, 1.05, 0.5]],
    rim: [[2.4, 1.3, 0.5], [3.0, 1.7, 0.65]],
    nadir: [[0.3, 0.18, 0.14], [0.45, 0.26, 0.18]],
    seaNadir: 0.55,
    clouds: [[1.5, 0.85, 0.6], [2.0, 1.15, 0.75]],
    cloudOpacity: 0.85,
    attack: 6,
    release: 0.6,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 1, color: [1.0, 0.65, 0.4] },
    fog: { color: [0.45, 0.28, 0.25], density: 0.0025 },
    stars: 0,
    transition: 5
  },
  // The highlights (3:25, 3:58, 4:30): a golden blaze snapping with the drums. On the first one the
  // sun clears the horizon.
  hdiylSunburst: {
    fixedTime: 75600,
    zenith: [[0.35, 0.3, 0.55], [0.6, 0.45, 0.7]],
    horizon: [[1.4, 0.75, 0.35], [2.4, 1.4, 0.6]],
    rim: [[2.2, 1.2, 0.45], [3.4, 2.1, 0.8]],
    nadir: [[0.3, 0.2, 0.15], [0.55, 0.36, 0.22]],
    seaNadir: 0.55,
    clouds: [[1.4, 0.85, 0.55], [2.6, 1.7, 1.0]],
    cloudOpacity: 0.9,
    attack: 20,
    release: 3,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 1.4, color: [1.0, 0.75, 0.45] },
    fog: { color: [0.55, 0.36, 0.28], density: 0.0024 },
    stars: 0,
    transition: 0.8
  },
  // 3:30, the sun just up: rose-gold low sky, the zenith turning blue, still following the drums.
  hdiylSunrise: {
    fixedTime: 75600,
    zenith: [[0.22, 0.25, 0.5], [0.4, 0.35, 0.62]],
    horizon: [[1.0, 0.55, 0.35], [1.6, 0.9, 0.45]],
    rim: [[1.5, 0.85, 0.4], [2.3, 1.35, 0.55]],
    nadir: [[0.25, 0.2, 0.2], [0.4, 0.3, 0.26]],
    seaNadir: 0.55,
    clouds: [[1.0, 0.6, 0.55], [1.8, 1.1, 0.75]],
    cloudOpacity: 0.7,
    attack: 12,
    release: 1.5,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 1.1, color: [1.0, 0.7, 0.45] },
    fog: { color: [0.5, 0.36, 0.32], density: 0.0022 },
    stars: 0,
    transition: 3
  },
  // 4:03, more intense: a clear morning, blue over gold.
  hdiylMorning: {
    fixedTime: 75600,
    zenith: [[0.25, 0.38, 0.7], [0.4, 0.5, 0.85]],
    horizon: [[1.0, 0.72, 0.5], [1.6, 1.1, 0.65]],
    rim: [[1.4, 1.0, 0.6], [2.2, 1.5, 0.8]],
    nadir: [[0.3, 0.3, 0.32], [0.42, 0.4, 0.4]],
    seaNadir: 0.55,
    clouds: [[1.1, 0.85, 0.7], [1.9, 1.4, 1.0]],
    cloudOpacity: 0.6,
    attack: 12,
    release: 1.5,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 1.3, color: [1.0, 0.82, 0.6] },
    fog: { color: [0.62, 0.55, 0.5], density: 0.0018 },
    stars: 0,
    transition: 3
  },
  // 4:35, the fade: a calm, soft morning over the sea, barely reactive; the clouds breathe every two
  // bars (5 s), as in the night looks.
  hdiylMorningCalm: {
    fixedTime: 75600,
    zenith: [[0.24, 0.38, 0.68], [0.28, 0.42, 0.72]],
    horizon: [[0.92, 0.76, 0.6], [1.0, 0.82, 0.66]],
    rim: [[1.25, 0.98, 0.66], [1.35, 1.06, 0.72]],
    nadir: [[0.3, 0.3, 0.32], [0.34, 0.33, 0.34]],
    seaNadir: 0.55,
    clouds: [[1.0, 0.86, 0.78], [1.1, 0.94, 0.84]],
    cloudOpacity: 0.45,
    attack: 1,
    release: 0.2,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 1.2, color: [1.0, 0.86, 0.68] },
    fog: { color: [0.78, 0.72, 0.7], density: 0.0018 },
    pulse: { period: 5.007, opacity: 0.2, brightness: 0.12, hue: 0.015, dither: 0.4 },
    stars: 0,
    transition: 12
  },
  // Resistiendo: something lurks in the dark. Every look is at 21:00, near black, with a cold haze
  // that the eyes and the veins glow through. The opening (the tic-toc) barely moves.
  resistDark: {
    fixedTime: 75600,
    zenith: [[0.01, 0.012, 0.02], [0.02, 0.025, 0.035]],
    horizon: [[0.04, 0.06, 0.07], [0.06, 0.09, 0.1]],
    rim: [[0.06, 0.08, 0.09], [0.09, 0.12, 0.13]],
    nadir: [[0.02, 0.025, 0.03], [0.035, 0.04, 0.045]],
    clouds: [[0.03, 0.035, 0.04], [0.05, 0.06, 0.065]],
    cloudOpacity: 0.7,
    attack: 1.5,
    release: 0.3,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.08, color: [0.5, 0.6, 0.7] },
    fog: { color: [0.025, 0.03, 0.035], density: 0.006 },
    stars: 2,
    transition: 4
  },
  // 1:10, the bass riff: the zenith throbs a deep blood red with it; the horizon stays cold.
  resistRiff: {
    fixedTime: 75600,
    zenith: [[0.015, 0.01, 0.02], [0.14, 0.01, 0.03]],
    horizon: [[0.04, 0.06, 0.07], [0.07, 0.08, 0.09]],
    rim: [[0.06, 0.08, 0.09], [0.12, 0.1, 0.11]],
    nadir: [[0.025, 0.02, 0.03], [0.08, 0.025, 0.035]],
    clouds: [[0.035, 0.03, 0.04], [0.09, 0.04, 0.05]],
    cloudOpacity: 0.75,
    attack: 8,
    release: 1.2,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.1, color: [0.7, 0.4, 0.45] },
    fog: { color: [0.03, 0.025, 0.035], density: 0.006 },
    stars: 2,
    transition: 3
  },
  // 1:45, slightly louder: the same, a notch brighter.
  resistSwell: {
    fixedTime: 75600,
    zenith: [[0.025, 0.012, 0.025], [0.2, 0.015, 0.04]],
    horizon: [[0.06, 0.06, 0.07], [0.12, 0.08, 0.09]],
    rim: [[0.09, 0.08, 0.09], [0.2, 0.1, 0.1]],
    nadir: [[0.03, 0.02, 0.03], [0.1, 0.03, 0.04]],
    clouds: [[0.05, 0.035, 0.045], [0.14, 0.05, 0.06]],
    cloudOpacity: 0.8,
    attack: 9,
    release: 1.3,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.12, color: [0.8, 0.4, 0.4] },
    fog: { color: [0.04, 0.025, 0.035], density: 0.0055 },
    stars: 1,
    transition: 4
  },
  // 2:02, distorted guitars: the horizon turns to rust, the clouds catch a dirty red.
  resistDistort: {
    fixedTime: 75600,
    zenith: [[0.03, 0.01, 0.02], [0.25, 0.02, 0.04]],
    horizon: [[0.16, 0.04, 0.03], [0.4, 0.08, 0.04]],
    rim: [[0.25, 0.06, 0.03], [0.6, 0.12, 0.05]],
    nadir: [[0.05, 0.02, 0.02], [0.14, 0.04, 0.03]],
    clouds: [[0.08, 0.025, 0.025], [0.3, 0.06, 0.04]],
    cloudOpacity: 0.9,
    attack: 12,
    release: 1.8,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 0.15, color: [1.0, 0.3, 0.2] },
    fog: { color: [0.07, 0.02, 0.02], density: 0.005 },
    stars: 0,
    transition: 2
  },
  // 2:20, the drums: red and black snapping with every hit, the clouds lit by the cymbals.
  resistDrums: {
    fixedTime: 75600,
    zenith: [[0.03, 0.005, 0.015], [0.4, 0.02, 0.05]],
    horizon: [[0.2, 0.03, 0.03], [0.75, 0.1, 0.05]],
    rim: [[0.3, 0.05, 0.03], [1.2, 0.2, 0.06]],
    nadir: [[0.06, 0.02, 0.02], [0.22, 0.05, 0.04]],
    clouds: [[0.06, 0.015, 0.02], [0.6, 0.1, 0.06]],
    cloudOpacity: 1,
    attack: 16,
    release: 2.5,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.2, color: [1.0, 0.25, 0.15] },
    fog: { color: [0.08, 0.015, 0.02], density: 0.005 },
    stars: 0,
    transition: 0.8
  },
  // 3:12, quiet again: back to the cold dark, the rust gone from the horizon.
  resistHush: {
    fixedTime: 75600,
    zenith: [[0.012, 0.01, 0.02], [0.06, 0.012, 0.025]],
    horizon: [[0.05, 0.05, 0.06], [0.08, 0.06, 0.07]],
    rim: [[0.07, 0.06, 0.07], [0.12, 0.08, 0.08]],
    nadir: [[0.02, 0.02, 0.025], [0.05, 0.025, 0.03]],
    clouds: [[0.03, 0.03, 0.035], [0.07, 0.04, 0.045]],
    cloudOpacity: 0.75,
    attack: 4,
    release: 0.8,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.08, color: [0.6, 0.5, 0.6] },
    fog: { color: [0.03, 0.025, 0.03], density: 0.006 },
    stars: 1,
    transition: 3
  },
  // 3:30 to the climax: a restrained climb. The 70 s blend is the climb: a dark red glow creeps up
  // the horizon loop by loop, and the sky reacts a little more each time.
  resistCreep: {
    fixedTime: 75600,
    zenith: [[0.03, 0.008, 0.02], [0.22, 0.015, 0.04]],
    horizon: [[0.22, 0.035, 0.03], [0.45, 0.07, 0.04]],
    rim: [[0.35, 0.05, 0.03], [0.7, 0.12, 0.05]],
    nadir: [[0.05, 0.015, 0.02], [0.12, 0.03, 0.03]],
    clouds: [[0.08, 0.02, 0.025], [0.3, 0.05, 0.04]],
    cloudOpacity: 0.95,
    attack: 9,
    release: 1.4,
    peakDecay: 0.07,
    floorRise: 0.2,
    sun: { intensity: 0.14, color: [1.0, 0.3, 0.2] },
    fog: { color: [0.06, 0.015, 0.02], density: 0.0055 },
    stars: 0,
    transition: 70
  },
  // 4:37, the last bar before the climax: the sky splits open behind the stage as the eye opens.
  resistWake: {
    fixedTime: 75600,
    zenith: [[0.25, 0.02, 0.05], [0.4, 0.04, 0.08]],
    horizon: [[1.2, 0.3, 0.08], [1.6, 0.45, 0.1]],
    rim: [[1.8, 0.5, 0.1], [2.4, 0.75, 0.15]],
    nadir: [[0.2, 0.05, 0.04], [0.35, 0.08, 0.05]],
    clouds: [[0.8, 0.15, 0.06], [1.2, 0.3, 0.08]],
    cloudOpacity: 1,
    attack: 8,
    release: 1,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 0.4, color: [1.0, 0.35, 0.15] },
    fog: { color: [0.15, 0.03, 0.02], density: 0.004 },
    stars: 0,
    transition: 2.2
  },
  // 4:39.6, the climax: the attack. Blood red and violet, snapping hard with the drums and the synth.
  resistAttack: {
    fixedTime: 75600,
    zenith: [[0.12, 0.0, 0.1], [0.7, 0.03, 0.4]],
    horizon: [[0.4, 0.04, 0.05], [1.4, 0.2, 0.1]],
    rim: [[0.6, 0.08, 0.05], [2.0, 0.45, 0.12]],
    nadir: [[0.1, 0.02, 0.04], [0.4, 0.06, 0.1]],
    clouds: [[0.25, 0.02, 0.08], [1.4, 0.2, 0.3]],
    cloudOpacity: 1,
    attack: 20,
    release: 3,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.3, color: [1.0, 0.2, 0.25] },
    fog: { color: [0.12, 0.01, 0.04], density: 0.0045 },
    stars: 0,
    transition: 0.6
  },
  // 5:49, the drums die: a dim violet drone, barely moving; the bass in the veins is all that is left.
  resistDrone: {
    fixedTime: 75600,
    zenith: [[0.02, 0.008, 0.03], [0.04, 0.012, 0.05]],
    horizon: [[0.08, 0.03, 0.06], [0.11, 0.04, 0.08]],
    rim: [[0.12, 0.04, 0.07], [0.16, 0.05, 0.09]],
    nadir: [[0.025, 0.015, 0.03], [0.04, 0.02, 0.04]],
    clouds: [[0.05, 0.02, 0.05], [0.08, 0.03, 0.07]],
    cloudOpacity: 0.7,
    attack: 1,
    release: 0.2,
    peakDecay: 0.04,
    floorRise: 0.25,
    sun: { intensity: 0.08, color: [0.7, 0.3, 0.6] },
    fog: { color: [0.03, 0.015, 0.03], density: 0.006 },
    stars: 3,
    transition: 10
  },
  // 5 años después. The whole song stays at 21:00, so the time of day never sweeps between looks.
  // 0:00, sad piano and bluesy guitar: an overcast night in the rain, a dim sodium glow of a city
  // on the horizon that lifts a little with the piano.
  anosRain: {
    fixedTime: 75600,
    zenith: [[0.03, 0.04, 0.07], [0.05, 0.065, 0.1]],
    horizon: [[0.16, 0.12, 0.12], [0.26, 0.18, 0.15]],
    rim: [[0.2, 0.14, 0.12], [0.34, 0.22, 0.16]],
    nadir: [[0.05, 0.055, 0.07], [0.08, 0.08, 0.1]],
    clouds: [[0.08, 0.09, 0.12], [0.14, 0.15, 0.19]],
    cloudOpacity: 1,
    attack: 2,
    release: 0.3,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.1, color: [0.55, 0.62, 0.8] },
    fog: { color: [0.07, 0.08, 0.1], density: 0.008 },
    stars: 0,
    transition: 4
  },
  // 0:32, drums and bass come in gently: the rain eases, the clouds thin a little (20 s).
  anosDrift: {
    fixedTime: 75600,
    zenith: [[0.04, 0.05, 0.09], [0.08, 0.08, 0.14]],
    horizon: [[0.2, 0.14, 0.13], [0.36, 0.22, 0.16]],
    rim: [[0.26, 0.17, 0.14], [0.45, 0.28, 0.18]],
    nadir: [[0.06, 0.06, 0.08], [0.1, 0.09, 0.11]],
    clouds: [[0.1, 0.1, 0.14], [0.2, 0.19, 0.24]],
    cloudOpacity: 0.9,
    attack: 4,
    release: 0.6,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.12, color: [0.6, 0.62, 0.8] },
    fog: { color: [0.08, 0.08, 0.1], density: 0.006 },
    stars: 0,
    transition: 20
  },
  // 1:04, building slowly: the rain has stopped; a warm glow grows on the horizon and the clouds
  // open (30 s).
  anosClearing: {
    fixedTime: 75600,
    zenith: [[0.05, 0.05, 0.12], [0.12, 0.08, 0.2]],
    horizon: [[0.4, 0.2, 0.12], [0.65, 0.32, 0.15]],
    rim: [[0.55, 0.26, 0.12], [0.9, 0.45, 0.18]],
    nadir: [[0.08, 0.06, 0.08], [0.15, 0.1, 0.1]],
    clouds: [[0.18, 0.12, 0.16], [0.4, 0.24, 0.26]],
    cloudOpacity: 0.65,
    attack: 6,
    release: 0.9,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 0.18, color: [0.9, 0.6, 0.4] },
    fog: { color: [0.1, 0.07, 0.07], density: 0.004 },
    stars: 1,
    transition: 30
  },
  // 1:36, the melody stops and the bass plays something funky: dark, the zenith throbbing magenta
  // with each bass note.
  anosFunk: {
    fixedTime: 75600,
    zenith: [[0.02, 0.01, 0.03], [0.3, 0.03, 0.25]],
    horizon: [[0.06, 0.03, 0.06], [0.14, 0.05, 0.1]],
    rim: [[0.08, 0.04, 0.07], [0.2, 0.07, 0.14]],
    nadir: [[0.03, 0.015, 0.03], [0.12, 0.03, 0.09]],
    clouds: [[0.04, 0.02, 0.04], [0.1, 0.04, 0.08]],
    cloudOpacity: 0.6,
    attack: 12,
    release: 2,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 0.08, color: [0.7, 0.3, 0.6] },
    fog: { color: [0.03, 0.015, 0.03], density: 0.005 },
    stars: 2,
    transition: 1.2
  },
  // 1:47, the 70s fuzz groove: burnt orange to mustard with the guitars, a plum zenith turning hot
  // magenta with the bass, the parts of the sky sliding a little against each other.
  anos70s: {
    fixedTime: 75600,
    zenith: [[0.12, 0.03, 0.12], [0.5, 0.08, 0.3]],
    horizon: [[0.6, 0.25, 0.05], [1.1, 0.55, 0.1]],
    rim: [[0.8, 0.35, 0.08], [1.4, 0.85, 0.15]],
    nadir: [[0.1, 0.05, 0.05], [0.3, 0.14, 0.08]],
    clouds: [[0.35, 0.1, 0.25], [1.1, 0.5, 0.4]],
    cloudOpacity: 0.85,
    attack: 12,
    release: 2,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 0.25, color: [1.0, 0.55, 0.25] },
    fog: { color: [0.12, 0.05, 0.06], density: 0.003 },
    stars: 0,
    shimmer: 0.04,
    transition: 1.5
  },
  // 2:29, heavier and funkier: hotter, snapping harder, sliding more.
  anosHeavy: {
    fixedTime: 75600,
    zenith: [[0.2, 0.03, 0.1], [0.75, 0.08, 0.3]],
    horizon: [[0.8, 0.22, 0.04], [1.4, 0.5, 0.08]],
    rim: [[1.0, 0.3, 0.06], [1.9, 0.8, 0.15]],
    nadir: [[0.14, 0.05, 0.05], [0.4, 0.15, 0.08]],
    clouds: [[0.5, 0.1, 0.25], [1.5, 0.45, 0.35]],
    cloudOpacity: 0.95,
    attack: 16,
    release: 2.6,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.3, color: [1.0, 0.45, 0.2] },
    fog: { color: [0.15, 0.05, 0.05], density: 0.003 },
    stars: 0,
    shimmer: 0.07,
    transition: 1
  },
  // 3:01, the dissonant jazz: a sickly green horizon under a violet zenith, every part of the sky
  // wobbling in hue on its own, out of step with the others.
  anosJazz: {
    fixedTime: 75600,
    zenith: [[0.05, 0.03, 0.1], [0.2, 0.08, 0.3]],
    horizon: [[0.12, 0.2, 0.12], [0.3, 0.45, 0.25]],
    rim: [[0.18, 0.25, 0.12], [0.45, 0.55, 0.25]],
    nadir: [[0.05, 0.06, 0.06], [0.12, 0.14, 0.12]],
    clouds: [[0.15, 0.18, 0.12], [0.45, 0.4, 0.3]],
    cloudOpacity: 0.8,
    attack: 9,
    release: 1,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 0.12, color: [0.6, 0.8, 0.5] },
    fog: { color: [0.06, 0.08, 0.06], density: 0.004 },
    stars: 1,
    shimmer: 0.12,
    transition: 2
  },
  // 3:33, the dissonant groove, building: acid green against magenta, arriving over 40 s.
  anosClash: {
    fixedTime: 75600,
    zenith: [[0.15, 0.02, 0.15], [0.7, 0.05, 0.55]],
    horizon: [[0.2, 0.4, 0.05], [0.6, 1.1, 0.1]],
    rim: [[0.3, 0.5, 0.08], [0.9, 1.4, 0.15]],
    nadir: [[0.08, 0.08, 0.06], [0.25, 0.25, 0.12]],
    clouds: [[0.2, 0.05, 0.25], [0.9, 0.3, 1.0]],
    cloudOpacity: 0.9,
    attack: 14,
    release: 2.2,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.2, color: [0.8, 1.0, 0.4] },
    fog: { color: [0.08, 0.1, 0.06], density: 0.003 },
    stars: 0,
    shimmer: 0.08,
    transition: 40
  },
  // 4:58, the sad melody returns with momentum: a stormy blue night in heavy rain, gold breaking
  // through low on the horizon and lighting the clouds as the music swells.
  anosReturn: {
    fixedTime: 75600,
    zenith: [[0.03, 0.05, 0.12], [0.12, 0.16, 0.35]],
    horizon: [[0.45, 0.28, 0.12], [0.9, 0.6, 0.25]],
    rim: [[0.6, 0.36, 0.14], [1.3, 0.85, 0.35]],
    nadir: [[0.07, 0.07, 0.1], [0.16, 0.14, 0.15]],
    clouds: [[0.1, 0.12, 0.18], [0.55, 0.45, 0.35]],
    cloudOpacity: 1,
    attack: 8,
    release: 1,
    peakDecay: 0.07,
    floorRise: 0.2,
    sun: { intensity: 0.3, color: [1.0, 0.75, 0.45] },
    fog: { color: [0.1, 0.1, 0.12], density: 0.006 },
    stars: 0,
    transition: 3
  },
  // 6:02, the fade: the rain eases off and a pale dawn comes up over 35 s, barely moving.
  anosDawn: {
    fixedTime: 75600,
    zenith: [[0.25, 0.3, 0.5], [0.3, 0.35, 0.55]],
    horizon: [[1.0, 0.62, 0.45], [1.1, 0.7, 0.5]],
    rim: [[1.3, 0.8, 0.5], [1.4, 0.9, 0.55]],
    nadir: [[0.25, 0.22, 0.25], [0.3, 0.26, 0.28]],
    clouds: [[0.95, 0.6, 0.65], [1.05, 0.7, 0.7]],
    cloudOpacity: 0.6,
    attack: 1,
    release: 0.2,
    peakDecay: 0.04,
    floorRise: 0.25,
    sun: { intensity: 0.35, color: [1.0, 0.75, 0.55] },
    fog: { color: [0.5, 0.42, 0.42], density: 0.002 },
    stars: 0,
    transition: 35
  },
  // Tossa de Mar, opening: a soft Mediterranean afternoon over the sea. Hazy blue sky over a soft
  // rosé haze with a warm band at the horizon (the sea mirrors the horizon color: a bright peach one turned
  // the whole sea beige and hid the sun's glitter; a blue one made it cold), thin warm clouds breathing every 8 bars (13.7 s at 140 BPM). Every Tossa look shares
  // 18:00, so the time never sweeps; the low sun itself is placed by src/show/tossa.ts, sinking
  // through the song.
  tossaOpen: {
    fixedTime: 64800, // 18:00
    zenith: [[0.2, 0.36, 0.66], [0.24, 0.4, 0.7]],
    horizon: [[0.84, 0.76, 0.7], [0.92, 0.82, 0.76]],
    rim: [[1.25, 0.95, 0.66], [1.38, 1.05, 0.74]],
    nadir: [[0.3, 0.3, 0.32], [0.34, 0.33, 0.34]],
    seaNadir: 0.55,
    clouds: [[1.0, 0.86, 0.78], [1.1, 0.94, 0.84]],
    cloudOpacity: 0.45,
    attack: 2,
    release: 0.3,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 1.2, color: [1.0, 0.88, 0.7] },
    fog: { color: [0.8, 0.74, 0.72], density: 0.0018 },
    pulse: { period: 13.71, opacity: 0.2, brightness: 0.12, hue: 0.015, dither: 0.4 },
    transition: 4
  },
  // 0:11, the main melody: a touch warmer, the clouds breathing every 4 bars and following the music softly.
  tossaMelody: {
    fixedTime: 64800,
    zenith: [[0.2, 0.36, 0.68], [0.28, 0.4, 0.72]],
    horizon: [[0.86, 0.75, 0.68], [0.96, 0.84, 0.74]],
    rim: [[1.3, 0.92, 0.6], [1.45, 1.05, 0.68]],
    nadir: [[0.3, 0.3, 0.32], [0.34, 0.33, 0.34]],
    seaNadir: 0.55,
    clouds: [[1.0, 0.84, 0.76], [1.2, 0.98, 0.84]],
    cloudOpacity: 0.5,
    attack: 3,
    release: 0.4,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 1.25, color: [1.0, 0.86, 0.66] },
    fog: { color: [0.82, 0.74, 0.7], density: 0.0018 },
    pulse: { period: 6.86, opacity: 0.22, brightness: 0.14, hue: 0.015, dither: 0.35 },
    transition: 6
  },
  // 0:39, a teaser of melody B: the horizon turns rosier, the clouds catch pink.
  tossaTeaser: {
    fixedTime: 64800,
    zenith: [[0.22, 0.34, 0.66], [0.3, 0.38, 0.7]],
    horizon: [[0.9, 0.7, 0.68], [1.0, 0.78, 0.74]],
    rim: [[1.3, 0.85, 0.62], [1.45, 0.98, 0.7]],
    nadir: [[0.3, 0.28, 0.32], [0.34, 0.31, 0.34]],
    seaNadir: 0.55,
    clouds: [[1.0, 0.76, 0.76], [1.2, 0.9, 0.86]],
    cloudOpacity: 0.55,
    attack: 4,
    release: 0.5,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 1.25, color: [1.0, 0.84, 0.66] },
    fog: { color: [0.84, 0.72, 0.72], density: 0.0018 },
    pulse: { period: 6.86, opacity: 0.22, brightness: 0.16, hue: 0.02, dither: 0.35 },
    transition: 5
  },
  // 1:06, the main melody with more instruments: richer gold, more responsive.
  tossaFull: {
    fixedTime: 64800,
    zenith: [[0.2, 0.36, 0.7], [0.3, 0.42, 0.78]],
    horizon: [[0.9, 0.76, 0.64], [1.02, 0.86, 0.7]],
    rim: [[1.35, 0.95, 0.58], [1.6, 1.12, 0.68]],
    nadir: [[0.3, 0.3, 0.32], [0.36, 0.34, 0.34]],
    seaNadir: 0.55,
    clouds: [[1.02, 0.84, 0.72], [1.3, 1.04, 0.8]],
    cloudOpacity: 0.55,
    attack: 5,
    release: 0.6,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 1.35, color: [1.0, 0.86, 0.64] },
    fog: { color: [0.84, 0.76, 0.7], density: 0.0016 },
    pulse: { period: 6.86, opacity: 0.2, brightness: 0.14, hue: 0.015, dither: 0.3 },
    transition: 4
  },
  // 1:33, the sunny bright interlude: a clear deep-blue sky, white clouds, the brightest sun.
  tossaSunny: {
    fixedTime: 64800,
    zenith: [[0.16, 0.42, 0.9], [0.22, 0.5, 1.0]],
    horizon: [[0.78, 0.84, 0.9], [0.9, 0.94, 0.96]],
    rim: [[1.3, 1.2, 0.96], [1.45, 1.32, 1.02]],
    nadir: [[0.34, 0.36, 0.38], [0.4, 0.4, 0.42]],
    seaNadir: 0.55,
    clouds: [[1.1, 1.08, 1.04], [1.25, 1.2, 1.12]],
    cloudOpacity: 0.55,
    attack: 5,
    release: 0.7,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 1.8, color: [1.0, 0.96, 0.85] },
    fog: { color: [0.8, 0.84, 0.9], density: 0.0012 },
    transition: 3
  },
  // 2:00, the lead guitar solos over the main melody: golden, the clouds lit by the highs (the lead).
  tossaSolo: {
    fixedTime: 64800,
    zenith: [[0.2, 0.34, 0.68], [0.32, 0.38, 0.74]],
    horizon: [[0.94, 0.74, 0.58], [1.1, 0.86, 0.62]],
    rim: [[1.4, 0.9, 0.52], [1.7, 1.1, 0.6]],
    nadir: [[0.3, 0.29, 0.3], [0.36, 0.33, 0.32]],
    seaNadir: 0.55,
    clouds: [[1.0, 0.78, 0.6], [1.45, 1.08, 0.7]],
    cloudOpacity: 0.6,
    attack: 7,
    release: 0.8,
    peakDecay: 0.07,
    floorRise: 0.25,
    sun: { intensity: 1.45, color: [1.0, 0.84, 0.6] },
    fog: { color: [0.86, 0.74, 0.66], density: 0.0016 },
    transition: 4
  },
  // 2:28, melody B, still acoustic: rose-gold, breathing every 4 bars.
  tossaB: {
    fixedTime: 64800,
    zenith: [[0.24, 0.32, 0.64], [0.32, 0.36, 0.7]],
    horizon: [[0.92, 0.68, 0.64], [1.04, 0.76, 0.7]],
    rim: [[1.32, 0.8, 0.62], [1.5, 0.94, 0.7]],
    nadir: [[0.3, 0.28, 0.3], [0.35, 0.31, 0.33]],
    seaNadir: 0.55,
    clouds: [[1.02, 0.72, 0.74], [1.24, 0.88, 0.86]],
    cloudOpacity: 0.6,
    attack: 5,
    release: 0.6,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 1.35, color: [1.0, 0.8, 0.62] },
    fog: { color: [0.84, 0.7, 0.7], density: 0.0018 },
    pulse: { period: 6.86, opacity: 0.22, brightness: 0.16, hue: 0.02, dither: 0.35 },
    transition: 5
  },
  // 2:55, the lead turns on distortion over the main melody: a saturated orange-gold afternoon,
  // snapping with the drums and the lead.
  tossaBlaze: {
    fixedTime: 64800,
    zenith: [[0.24, 0.28, 0.6], [0.44, 0.3, 0.62]],
    horizon: [[1.2, 0.62, 0.32], [1.6, 0.86, 0.36]],
    rim: [[1.5, 0.72, 0.32], [2.0, 1.02, 0.45]],
    nadir: [[0.32, 0.26, 0.26], [0.42, 0.32, 0.3]],
    seaNadir: 0.55,
    clouds: [[1.1, 0.58, 0.42], [1.7, 0.96, 0.56]],
    cloudOpacity: 0.7,
    attack: 12,
    release: 1.5,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 1.6, color: [1.0, 0.74, 0.48] },
    fog: { color: [0.9, 0.64, 0.5], density: 0.0018 },
    transition: 1.5
  },
  // 3:23, melody B with the distorted lead: the same fire, rose and crimson.
  tossaBlazeB: {
    fixedTime: 64800,
    zenith: [[0.28, 0.22, 0.56], [0.46, 0.25, 0.6]],
    horizon: [[1.2, 0.5, 0.4], [1.6, 0.74, 0.45]],
    rim: [[1.5, 0.56, 0.4], [2.0, 0.9, 0.5]],
    nadir: [[0.32, 0.24, 0.27], [0.42, 0.3, 0.32]],
    seaNadir: 0.55,
    clouds: [[1.1, 0.48, 0.5], [1.65, 0.85, 0.62]],
    cloudOpacity: 0.7,
    attack: 12,
    release: 1.5,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 1.55, color: [1.0, 0.7, 0.5] },
    fog: { color: [0.9, 0.6, 0.55], density: 0.0018 },
    transition: 2
  },
  // 3:50, the main melody super slow without drums: the sky settles into a still sunset gold over 20 s,
  // breathing every 8 bars and barely following the music.
  tossaSlow: {
    fixedTime: 64800,
    zenith: [[0.18, 0.22, 0.48], [0.2, 0.24, 0.5]],
    horizon: [[1.2, 0.62, 0.36], [1.28, 0.68, 0.4]],
    rim: [[1.5, 0.74, 0.4], [1.6, 0.8, 0.44]],
    nadir: [[0.28, 0.24, 0.26], [0.3, 0.26, 0.27]],
    seaNadir: 0.55,
    clouds: [[1.1, 0.6, 0.5], [1.18, 0.66, 0.54]],
    cloudOpacity: 0.6,
    attack: 1,
    release: 0.15,
    peakDecay: 0.04,
    floorRise: 0.25,
    sun: { intensity: 1.15, color: [1.0, 0.66, 0.42] },
    fog: { color: [0.82, 0.58, 0.48], density: 0.002 },
    pulse: { period: 13.71, opacity: 0.25, brightness: 0.18, hue: 0.02, dither: 0.5 },
    transition: 20
  },
  // 4:23, the outro: a nostalgic sunset, rose and violet over a gold horizon, as everything drifts away.
  tossaOutro: {
    fixedTime: 64800,
    zenith: [[0.14, 0.15, 0.4], [0.18, 0.19, 0.46]],
    horizon: [[1.25, 0.55, 0.42], [1.42, 0.66, 0.46]],
    rim: [[1.6, 0.66, 0.36], [1.85, 0.8, 0.45]],
    nadir: [[0.26, 0.2, 0.24], [0.3, 0.23, 0.27]],
    seaNadir: 0.55,
    clouds: [[1.0, 0.5, 0.56], [1.25, 0.66, 0.62]],
    cloudOpacity: 0.65,
    attack: 3,
    release: 0.5,
    peakDecay: 0.06,
    floorRise: 0.25,
    sun: { intensity: 1.05, color: [1.0, 0.56, 0.36] },
    fog: { color: [0.7, 0.45, 0.45], density: 0.002 },
    pulse: { period: 6.86, opacity: 0.2, brightness: 0.15, hue: 0.02, dither: 0.35 },
    transition: 8
  },
  // 4:50, the fade: dusk over 15 s, the lighthouse's lamp the brightest thing on the horizon.
  tossaFade: {
    fixedTime: 64800,
    zenith: [[0.06, 0.06, 0.2], [0.07, 0.07, 0.22]],
    horizon: [[0.72, 0.32, 0.34], [0.78, 0.36, 0.36]],
    rim: [[0.95, 0.38, 0.32], [1.02, 0.42, 0.34]],
    nadir: [[0.12, 0.09, 0.13], [0.13, 0.1, 0.14]],
    seaNadir: 0.55,
    clouds: [[0.5, 0.28, 0.4], [0.55, 0.3, 0.42]],
    cloudOpacity: 0.5,
    attack: 1,
    release: 0.2,
    peakDecay: 0.05,
    floorRise: 0.25,
    sun: { intensity: 0.5, color: [1.0, 0.5, 0.36] },
    fog: { color: [0.3, 0.2, 0.25], density: 0.0022 },
    transition: 15
  },
  // Schadenfreude. All at 21:00, so the time of day never sweeps.
  // The chill opening: a still, near-black teal night full of stars, barely answering the drum.
  schadenStill: {
    fixedTime: 75600,
    zenith: [[0.01, 0.03, 0.05], [0.03, 0.09, 0.1]],
    horizon: [[0.02, 0.08, 0.08], [0.05, 0.2, 0.16]],
    rim: [[0.03, 0.12, 0.1], [0.08, 0.3, 0.22]],
    nadir: [[0.03, 0.05, 0.05], [0.06, 0.1, 0.09]],
    clouds: [[0.03, 0.07, 0.07], [0.1, 0.22, 0.18]],
    cloudOpacity: 0.35,
    attack: 5,
    release: 0.8,
    peakDecay: 0.06,
    floorRise: 0.2,
    sun: { intensity: 0.1, color: [0.5, 0.9, 0.8] },
    fog: { color: [0.02, 0.06, 0.06], density: 0.002 },
    stars: 8,
    transition: 8
  },
  // The bass arrives: a sickly green glow along the horizon that throbs with it.
  schadenHum: {
    fixedTime: 75600,
    zenith: [[0.01, 0.03, 0.06], [0.05, 0.12, 0.2]],
    horizon: [[0.04, 0.16, 0.08], [0.2, 0.75, 0.25]],
    rim: [[0.06, 0.25, 0.1], [0.35, 1.3, 0.4]],
    nadir: [[0.03, 0.06, 0.05], [0.1, 0.2, 0.12]],
    clouds: [[0.04, 0.1, 0.08], [0.2, 0.5, 0.3]],
    cloudOpacity: 0.45,
    attack: 9,
    release: 1.2,
    peakDecay: 0.08,
    floorRise: 0.2,
    sun: { intensity: 0.12, color: [0.5, 1.0, 0.6] },
    fog: { color: [0.03, 0.09, 0.05], density: 0.003 },
    stars: 7,
    transition: 6
  },
  // The four notes: everything goes dark so the pillars of light own the sky.
  schadenSignal: {
    fixedTime: 75600,
    zenith: [[0.0, 0.01, 0.02], [0.02, 0.05, 0.08]],
    horizon: [[0.01, 0.03, 0.04], [0.05, 0.14, 0.14]],
    rim: [[0.02, 0.05, 0.06], [0.1, 0.25, 0.25]],
    nadir: [[0.02, 0.03, 0.04], [0.05, 0.08, 0.09]],
    clouds: [[0.01, 0.02, 0.03], [0.05, 0.1, 0.1]],
    cloudOpacity: 0.3,
    attack: 14,
    release: 2,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.06, color: [0.6, 0.9, 1.0] },
    fog: { color: [0.01, 0.03, 0.04], density: 0.002 },
    stars: 9,
    transition: 0.4
  },
  // The swung beat and the wobbling drones: acid green under violet, the clouds wobbling in hue and
  // brightness every two bars, each part of the sky sliding a little against the others.
  schadenGroove: {
    fixedTime: 75600,
    zenith: [[0.08, 0.02, 0.2], [0.45, 0.08, 0.75]],
    horizon: [[0.08, 0.3, 0.1], [0.35, 1.0, 0.2]],
    rim: [[0.15, 0.5, 0.12], [0.7, 1.6, 0.3]],
    nadir: [[0.05, 0.08, 0.08], [0.2, 0.35, 0.22]],
    clouds: [[0.2, 0.1, 0.35], [0.9, 0.4, 1.2]],
    cloudOpacity: 0.7,
    attack: 14,
    release: 2,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.2, color: [0.6, 1.0, 0.5] },
    fog: { color: [0.05, 0.1, 0.08], density: 0.0025 },
    stars: 5,
    shimmer: 0.07,
    pulse: { period: 4, opacity: 0.25, brightness: 0.35, hue: 0.08, dither: 0.3 },
    transition: 2
  },
  // The cheeky piano: bubblegum pink over mint, bouncing once a bar.
  schadenCheeky: {
    fixedTime: 75600,
    zenith: [[0.12, 0.05, 0.28], [0.5, 0.2, 0.8]],
    horizon: [[0.45, 0.15, 0.35], [1.1, 0.45, 0.8]],
    rim: [[0.2, 0.55, 0.45], [0.5, 1.4, 1.1]],
    nadir: [[0.08, 0.08, 0.1], [0.3, 0.25, 0.3]],
    clouds: [[0.5, 0.3, 0.5], [1.3, 0.9, 0.6]],
    cloudOpacity: 0.75,
    attack: 12,
    release: 2.2,
    peakDecay: 0.1,
    floorRise: 0.2,
    sun: { intensity: 0.25, color: [1.0, 0.7, 0.9] },
    fog: { color: [0.12, 0.07, 0.12], density: 0.002 },
    stars: 4,
    pulse: { period: 2, opacity: 0.2, brightness: 0.3, hue: 0.05, dither: 0.2 },
    transition: 2
  },
  // The synth solo: every color turning round the wheel, the parts of the sky far out of step.
  schadenWarp: {
    fixedTime: 75600,
    zenith: [[0.2, 0.0, 0.4], [0.9, 0.05, 1.0]],
    horizon: [[0.0, 0.4, 0.3], [0.1, 1.3, 0.7]],
    rim: [[0.6, 0.3, 0.0], [2.0, 1.0, 0.2]],
    nadir: [[0.1, 0.06, 0.16], [0.45, 0.25, 0.55]],
    clouds: [[0.1, 0.5, 0.4], [0.5, 1.8, 1.0]],
    cloudOpacity: 0.85,
    attack: 20,
    release: 3.5,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.2, color: [0.8, 1.0, 0.6] },
    fog: { color: [0.08, 0.05, 0.12], density: 0.003 },
    stars: 6,
    hueCycle: 1 / 7,
    shimmer: 0.28,
    pulse: { period: 2, opacity: 0.2, brightness: 0.3, hue: 0.12, dither: 0.5 },
    transition: 2
  },
  // The sky turns inside out: a painted cosmos (a warped nebula, a spiral eye, ringed worlds;
  // tools/make-schadenfreude-textures.py). The image switches in at once; the colors light the venue.
  schadenCosmos: {
    fixedTime: 75600,
    zenith: [[0.1, 0.25, 0.3], [0.3, 0.9, 0.8]],
    horizon: [[0.1, 0.35, 0.2], [0.3, 1.0, 0.5]],
    rim: [[0.4, 0.15, 0.5], [1.4, 0.5, 1.5]],
    nadir: [[0.1, 0.1, 0.15], [0.4, 0.35, 0.5]],
    clouds: [[0, 0, 0], [0, 0, 0]],
    cloudOpacity: 0,
    attack: 18,
    release: 3,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.3, color: [0.7, 1.0, 0.9] },
    fog: { color: [0.06, 0.12, 0.1], density: 0.002 },
    texture: 'assets/Images/schaden-sky.jpg',
    hueCycle: 1 / 6,
    transition: 1.5
  },
  // The break before the four notes return: dark and holding still.
  schadenHush: {
    fixedTime: 75600,
    zenith: [[0.02, 0.01, 0.06], [0.06, 0.03, 0.14]],
    horizon: [[0.05, 0.03, 0.12], [0.14, 0.08, 0.28]],
    rim: [[0.08, 0.05, 0.16], [0.2, 0.12, 0.4]],
    nadir: [[0.03, 0.03, 0.06], [0.08, 0.07, 0.14]],
    clouds: [[0.05, 0.04, 0.1], [0.15, 0.12, 0.3]],
    cloudOpacity: 0.5,
    attack: 3,
    release: 0.6,
    peakDecay: 0.06,
    floorRise: 0.3,
    sun: { intensity: 0.08, color: [0.7, 0.6, 1.0] },
    fog: { color: [0.03, 0.02, 0.06], density: 0.003 },
    stars: 9,
    transition: 1.2
  },
  // The guitar solo: deep violet over blazing magenta and gold, snapping hard with the music.
  schadenBlaze: {
    fixedTime: 75600,
    zenith: [[0.15, 0.02, 0.35], [0.7, 0.1, 1.1]],
    horizon: [[0.5, 0.08, 0.35], [1.5, 0.45, 0.6]],
    rim: [[0.8, 0.35, 0.1], [2.2, 1.5, 0.4]],
    nadir: [[0.1, 0.06, 0.14], [0.5, 0.3, 0.5]],
    clouds: [[0.3, 0.6, 0.5], [0.8, 1.9, 1.3]],
    cloudOpacity: 0.85,
    attack: 24,
    release: 3.5,
    peakDecay: 0.12,
    floorRise: 0.2,
    sun: { intensity: 0.35, color: [1.0, 0.7, 0.9] },
    fog: { color: [0.14, 0.05, 0.14], density: 0.002 },
    stars: 6,
    shimmer: 0.1,
    transition: 1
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
  stars: number // -1 = the renderer's default
}

// Calm visuals (comfort.ts): the sky colors and clouds are a slow follower of the look they would
// otherwise show, so nothing in the sky moves with the beat and every change is gradual. Preset
// changes take at least CALM_TRANSITION, flashes are dropped, and a sky image (which can only
// appear at once) is not shown: the preset's colors, kept in the image's tones, stand in for it.
const CALM_TAU = 2 // seconds: time constant of the follower
const CALM_TRANSITION = 4 // seconds
let calmLook: SkyLook | null = null // what the follower shows; null while calm mode is off
let calmClock = 0 // hueClock when the follower last moved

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
    nadir: p.seaNadir !== undefined ? scaleRGB(hue(sample(p.horizon, mids.level), 1.3), p.seaNadir) : hue(sample(p.nadir, amp.level), 0.5),
    clouds: p.pulse ? scaleRGB(rotateHue(clouds, p.pulse.hue * w), 1 + p.pulse.brightness * w) : clouds,
    cloudOpacity: Math.max(0, Math.min(1, p.cloudOpacity * (1 + (p.pulse?.opacity ?? 0) * w))),
    sunIntensity: sun.intensity,
    sunColor: sun.color,
    fogColor: fog.color,
    fogDensity: fog.density,
    stars: p.stars ?? -1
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
    fogDensity: lerp(a.fogDensity, b.fogDensity, k),
    // Stars fade in and out with the blend (a default on either side snaps to the new look).
    stars: a.stars < 0 || b.stars < 0 ? b.stars : lerp(a.stars, b.stars, k)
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
  // Sun and fog (below) follow `look` itself: they only ever change with a preset blend, which is
  // gradual already. The sky's colors go through the calm follower.
  let sky = look
  if (comfort.on) {
    const k = calmLook === null ? 1 : 1 - Math.exp(-Math.max(0, hueClock - calmClock) / CALM_TAU)
    calmLook = calmLook === null ? look : blendLooks(calmLook, look, k)
    calmClock = hueClock
    sky = calmLook
    flash = 0
  } else {
    calmLook = null
  }
  shown = { ...look, zenith: sky.zenith, horizon: sky.horizon, rim: sky.rim, nadir: sky.nadir, clouds: sky.clouds, cloudOpacity: sky.cloudOpacity, stars: sky.stars }
  Skybox.createOrReplace(engine.RootEntity, {
    skyColors: {
      zenith: flashed(sky.zenith, 1),
      horizon: flashed(sky.horizon, 0.7),
      rim: flashed(sky.rim, 0.7),
      nadir: flashed(sky.nadir, 0.5)
    },
    clouds: { opacity: sky.cloudOpacity, speed: CLOUD_SPEED, color: flashed(sky.clouds, 1) },
    stars: sky.stars < 0 ? undefined : { brightness: sky.stars },
    skyboxTexture: comfort.on ? undefined : p.texture
  })
  if (blending || blendFrom !== null || sunMoved) {
    // Sun and fog only change during a blend or when the sun is moved; write the final values once
    // when it ends.
    Sun.createOrReplace(engine.RootEntity, {
      intensity: look.sunIntensity * sunBoost,
      color: constant(sunColor ?? look.sunColor),
      direction: sunDirection ?? undefined,
      visible: sunVisible
    })
    EnvironmentFog.createOrReplace(engine.RootEntity, { color: constant(look.fogColor), density: look.fogDensity })
    if (!blending) blendFrom = null
    sunMoved = false
  }
}

let sunDirection: Vector3 | null = null // fixed sun direction (a song moving the sun), null = time of day
let sunVisible = true // false hides the sun and moon discs, not their light
let sunBoost = 1 // multiplier on the preset's sun intensity (flashes)
let sunColor: RGB | null = null // replaces the preset's sun color (a song tinting the light)
let sunMoved = false

export function setSunVisible(visible: boolean) {
  if (visible === sunVisible) return
  sunVisible = visible
  sunMoved = true
}

export function setSunColor(color: RGB | null) {
  if (color === sunColor) return
  sunColor = color
  sunMoved = true
}

export function setSunBoost(boost: number) {
  if (Math.abs(boost - sunBoost) < 0.01) return
  sunBoost = boost
  sunMoved = true
}

// Fixes where the sun is (the direction its light travels), or null for the time-of-day path.
// Written with the next sky update.
export function setSunDirection(direction: Vector3 | null) {
  if (direction === null && sunDirection === null) return
  if (direction !== null && sunDirection !== null && Vector3.distanceSquared(direction, sunDirection) < 1e-8) return
  sunDirection = direction
  sunMoved = true
}

// Lightning: lights the whole sky (and with it the ambient light) for a moment. 0..1.
export function flashSky(strength: number) {
  if (comfort.on) return // calm visuals: the sky never flashes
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
  if (comfort.on) blendDuration = Math.max(blendDuration, CALM_TRANSITION)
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
