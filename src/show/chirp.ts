// Recognises the sync chirp in the stream's audio: the few soft tone bursts that
// tools/make-sync-chirp.py puts before every backing track. The chirp is the same for all songs; the
// admin arms the song, and the chirp says exactly when this player hears it start, because it
// travels inside the audio.
//
// A chirp is PATTERN.length slots of SYMBOL seconds, each a burst of the low tone (0) or the high
// tone (1), with both tones silent just before and after.
// The detector does not need to know which analysis bands the two tones land in: it tries every
// pair of bands and looks for the pattern in them, one band loud while the other is quiet and back.
// Each band is only compared with itself (burst on against burst off), so steady sound under the
// chirp (amp hum, a held note, room noise) does not hide it, and levels and gains do not matter.
//
// No SDK imports here, so the detector can be run offline (tools/test-chirp.py).

// Must match tools/make-sync-chirp.py.
export const SYMBOL = 0.15
export const CHIRP_AT = 0.3 // seconds into the chirped file where the chirp starts
export const LEAD_IN = 1.5 // seconds the chirped file adds before the original file
const PATTERN = [0, 1, 0, 1]
const SLOTS = PATTERN.length

// TBD on the real stream: how many times louder a band must be during its own bursts than between
// them. Offline (mp3 through the modelled bands) a clean chirp gives over 100x.
const CONTRAST = 2.5
const FLOOR = 1e-6
// The part of each slot that is read, as fractions of the slot: the burst fills the first 80 %,
// fading in and out.
const READ_FROM = 0.2
const READ_TO = 0.7
const BUFFER_SECONDS = (SLOTS + 3) * SYMBOL
const REPEAT_BLOCK = 1.0 // seconds after a hit during which nothing else is decoded
// TBD on the real stream: seconds the analysis lags the audio, taken off the detected start.
export const ANALYSIS_LAG = 0

type Frame = { t: number; bands: number[] }

const frames: Frame[] = []
let lastHitAt = -10

export type ChirpHit = {
  start: number // time (same clock as `now`) at which the chirp's first burst began
}

// For the admin panel: what the detector is hearing.
export const chirpDebug = {
  loudest: -1, // loudest band right now, -1 in silence
  lastHit: '' // the last chirp recognised
}

// level[slot + 1][band]: mean level of each band in the read part of slots -1 (before the chirp)
// to SLOTS (after it), for a chirp starting at `start`. Null when a slot has no reading.
const level: number[][] = []
for (let i = 0; i < SLOTS + 2; i++) level.push([0, 0, 0, 0, 0, 0, 0, 0])
const counts: number[] = new Array<number>(SLOTS + 2).fill(0)

function readSlots(start: number): boolean {
  for (let i = 0; i < SLOTS + 2; i++) {
    counts[i] = 0
    for (let k = 0; k < 8; k++) level[i][k] = 0
  }
  for (const f of frames) {
    const pos = (f.t - start) / SYMBOL + 1
    const i = Math.floor(pos)
    if (i < 0 || i >= SLOTS + 2) continue
    const within = pos - i
    if (within < READ_FROM || within > READ_TO) continue
    counts[i] += 1
    for (let k = 0; k < 8; k++) level[i][k] += f.bands[k]
  }
  for (let i = 0; i < SLOTS + 2; i++) {
    if (counts[i] === 0) return false
    for (let k = 0; k < 8; k++) level[i][k] /= counts[i]
  }
  return true
}

// Loudest "off" and quietest "on" of band k over the pattern, given which symbol turns it on.
function patternRange(k: number, onSymbol: number): { on: number; off: number } {
  let on = Infinity
  let off = 0
  for (let i = 0; i < SLOTS; i++) {
    const v = level[i + 1][k]
    if (PATTERN[i] === onSymbol) on = Math.min(on, v)
    else off = Math.max(off, v)
  }
  return { on, off }
}

// How clearly the pattern shows in bands a (low tone) and b (high tone) for the slots just read:
// the smaller of the two bands' on/off ratios, or 0 when it is not there.
function patternContrast(a: number, b: number): number {
  const ra = patternRange(a, 0)
  const rb = patternRange(b, 1)
  if (ra.on < FLOOR || rb.on < FLOOR) return 0
  if (ra.on < CONTRAST * ra.off || rb.on < CONTRAST * rb.off) return 0
  // Both tones off just before and just after the chirp: under the midpoint (in dB) between the
  // pattern's on and off levels.
  const ta = Math.sqrt(ra.on * Math.max(ra.off, FLOOR))
  const tb = Math.sqrt(rb.on * Math.max(rb.off, FLOOR))
  for (const i of [0, SLOTS + 1]) if (level[i][a] > ta || level[i][b] > tb) return 0
  return Math.min(ra.on / Math.max(ra.off, FLOOR), rb.on / Math.max(rb.off, FLOOR))
}

// Where between two frames the A and B bands cross over (in log level), or null.
function crossing(near: number, a: number, b: number): number | null {
  let best: number | null = null
  for (let i = 1; i < frames.length; i++) {
    const f0 = frames[i - 1]
    const f1 = frames[i]
    if (f1.t < near - SYMBOL / 2 || f0.t > near + SYMBOL / 2) continue
    const d0 = Math.log((f0.bands[a] + FLOOR) / (f0.bands[b] + FLOOR))
    const d1 = Math.log((f1.bands[a] + FLOOR) / (f1.bands[b] + FLOOR))
    if (d0 === d1 || d0 > 0 === d1 > 0) continue
    const t = f0.t + ((f1.t - f0.t) * d0) / (d0 - d1)
    if (best === null || Math.abs(t - near) < Math.abs(best - near)) best = t
  }
  return best
}

// Feed one analysis reading per frame. Returns a hit on the frame a complete chirp is recognised.
export function hearChirp(now: number, bands: number[]): ChirpHit | null {
  frames.push({ t: now, bands: bands.slice(0, 8) })
  while (frames.length > 0 && frames[0].t < now - BUFFER_SECONDS) frames.shift()
  let loudest = 0
  for (let k = 1; k < 8; k++) if (bands[k] > bands[loudest]) loudest = k
  chirpDebug.loudest = bands[loudest] > FLOOR ? loudest : -1
  if (now - lastHitAt < REPEAT_BLOCK) return null

  // Assume the chirp ended a little more than half a slot ago, so the slot after it has been read.
  const start = now - (SLOTS + READ_TO) * SYMBOL
  if (frames[0].t > start - SYMBOL * (1 - READ_FROM) || !readSlots(start)) return null
  let best = 0
  let bestA = 0
  let bestB = 0
  for (let a = 0; a < 7; a++) {
    for (let b = a + 1; b < 8; b++) {
      const c = patternContrast(a, b)
      if (c > best) {
        best = c
        bestA = a
        bestB = b
      }
    }
  }
  if (best === 0) return null

  // Fine timing from the changes of tone. A burst fades out a little before its slot ends, so a
  // change is heard about half the gap before the slot boundary.
  let sum = 0
  let n = 0
  for (let k = 1; k < SLOTS; k++) {
    if (PATTERN[k] === PATTERN[k - 1]) continue
    const c = crossing(start + k * SYMBOL, bestA, bestB)
    if (c !== null) {
      sum += c - k * SYMBOL
      n += 1
    }
  }
  const fine = n > 0 ? sum / n + 0.015 : start
  lastHitAt = now
  chirpDebug.lastHit = `bands ${bestA} and ${bestB}, contrast ${best.toFixed(0)}x`
  return { start: (Math.abs(fine - start) < SYMBOL / 2 ? fine : start) - ANALYSIS_LAG }
}

// File time (in the ORIGINAL file's clock, negative before its start) for a chirp heard at `start`.
export function fileTimeSince(start: number, now: number): number {
  return now - start + CHIRP_AT - LEAD_IN
}
