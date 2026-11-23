import { history, FeatureName } from '../audio'
import {
  FINGERPRINT_JUMP_MIN,
  FINGERPRINT_PRE,
  FINGERPRINT_STEP,
  TrackFingerprint
} from './trackFingerprints'

// Recognises a song's kickoff in the live stream by its fingerprint: the shape of the 3 s after the
// track's anchor (overall loudness plus low/mid/high band groups) must correlate with what was just
// heard, right after a clear rise in loudness. Live guitar before the song has little low end and a
// different shape, so it does not match (checked offline in tools/analyze-tracks.py).

// Offline the guitar-like stand-ins topped out at 0.68 and true starts scored 1.0 (0.27–0.99 with
// loud guitar over the intro). TBD: confirm on the real stream.
export const MATCH_MIN = 0.72

const FEATURES: FeatureName[] = ['amp', 'low', 'mid', 'high']

function corr(a: number[], start: number, b: number[]): number {
  const n = b.length
  let ma = 0
  let mb = 0
  for (let i = 0; i < n; i++) {
    ma += a[start + i]
    mb += b[i]
  }
  ma /= n
  mb /= n
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < n; i++) {
    const x = a[start + i] - ma
    const y = b[i] - mb
    num += x * y
    da += x * x
    db += y * y
  }
  const d = Math.sqrt(da * db)
  return d > 0 ? num / d : 0
}

export type KickoffCheck = {
  score: number // mean shape correlation, -1..1
  jump: number // dB rise of the first 0.5 s over the second before
  secondsSinceAnchor: number // how long ago the matched anchor was heard
}

// Scores the newest complete window against the fingerprint. Null until enough history exists.
export function checkKickoff(fp: TrackFingerprint): KickoffCheck | null {
  const w = fp.template.amp.length
  const pre = Math.round(FINGERPRINT_PRE / FINGERPRINT_STEP)
  const amp = history.amp
  const start = amp.length - w
  if (start < pre) return null

  let score = 0
  for (const f of FEATURES) score += corr(history[f], start, fp.template[f])
  score /= FEATURES.length

  let before = 0
  for (let i = start - pre; i < start; i++) before += amp[i]
  before /= pre
  let after = 0
  for (let i = start; i < start + 5; i++) after += amp[i]
  after /= 5

  return { score, jump: after - before, secondsSinceAnchor: w * FINGERPRINT_STEP }
}

export function isKickoff(check: KickoffCheck | null): boolean {
  return check !== null && check.score >= MATCH_MIN && check.jump >= FINGERPRINT_JUMP_MIN
}
