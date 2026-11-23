import { engine, Entity, AudioAnalysis, AudioAnalysisView } from '@dcl/sdk/ecs'
import { FINGERPRINT_STEP } from './show/trackFingerprints'

// One shared read of the show stream's audio analysis per frame, used by the sky and the song runner.
// Values stay 0 while silent and on clients without analysis (mobile streams, Bevy).

const AUDIO_SOURCE_NAME = 'Stage Screen' // entity with the VideoPlayer carrying the show stream
const HISTORY_STEPS = 120 // 12 s of feature steps

export const audio: AudioAnalysisView = { amplitude: 0, bands: new Array<number>(8).fill(0) }

// Per-step history (FINGERPRINT_STEP seconds each) of the same features tools/analyze-tracks.py
// fingerprints: overall amplitude and the low (bands 0-1), mid (2-4) and high (5-7) groups, in dB.
export type FeatureName = 'amp' | 'low' | 'mid' | 'high'
export const history: Record<FeatureName, number[]> = { amp: [], low: [], mid: [], high: [] }
export let historyTime = 0 // seconds since setup at the end of the newest step

const sums: Record<FeatureName, number> = { amp: 0, low: 0, mid: 0, high: 0 }
// The admin test player plays songs through a stream the analysis cannot read, so it supplies the
// track's pre-computed analysis (songs/features, tools/export-test-data.py) in sync with playback.
export type AnalysisFrames = { step: number; amp: number[]; bands: number[][] }
let simulated: { frames: AnalysisFrames; time: () => number } | null = null

export function simulateAnalysis(frames: AnalysisFrames, time: () => number) {
  simulated = { frames, time }
}

export function stopSimulation() {
  simulated = null
}

let stepElapsed = 0
let stepFrames = 0
let source: Entity | null = null

function toDb(v: number): number {
  return 20 * Math.log10(Math.max(v, 1e-5))
}

function readSimulated(sim: { frames: AnalysisFrames; time: () => number }) {
  const f = sim.frames
  const i = Math.max(0, Math.min(f.amp.length - 1, Math.floor(sim.time() / f.step)))
  audio.amplitude = f.amp[i]
  for (let k = 0; k < 8; k++) audio.bands[k] = f.bands[k][i]
}

function readAudio(dt: number) {
  if (simulated !== null) {
    readSimulated(simulated)
  } else if (source === null) {
    source = engine.getEntityOrNullByName(AUDIO_SOURCE_NAME)
    if (source === null) return
    if (!AudioAnalysis.has(source)) AudioAnalysis.createAudioAnalysis(source)
    AudioAnalysis.tryReadIntoView(source, audio)
  } else {
    AudioAnalysis.tryReadIntoView(source, audio)
  }

  const b = audio.bands
  sums.amp += audio.amplitude
  sums.low += b[0] + b[1]
  sums.mid += b[2] + b[3] + b[4]
  sums.high += b[5] + b[6] + b[7]
  stepFrames += 1
  stepElapsed += dt
  if (stepElapsed < FINGERPRINT_STEP) return

  for (const name of Object.keys(history) as FeatureName[]) {
    const h = history[name]
    h.push(toDb(sums[name] / stepFrames))
    if (h.length > HISTORY_STEPS) h.shift()
    sums[name] = 0
  }
  historyTime += stepElapsed
  stepElapsed = 0
  stepFrames = 0
}

// Analyse a different audio entity than the Stage Screen (e.g. an AudioStream, or a test clip).
export function setAudioSource(entity: Entity) {
  if (!AudioAnalysis.has(entity)) AudioAnalysis.createAudioAnalysis(entity)
  source = entity
}

export function setupAudio() {
  // Higher priority runs earlier: read before the systems that consume `audio` (default 100000).
  engine.addSystem(readAudio, 200000)
}
