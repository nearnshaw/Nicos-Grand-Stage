import { engine } from '@dcl/sdk/ecs'
import { getShowEntity, ServerClock } from './state'

// This client's estimate of the server's clock, from the ServerClock heartbeat. Each heartbeat gives
// `server time - local time` minus however long it took to arrive, so the largest recent sample is
// the closest to the true offset. Local clocks can be seconds apart between players; server time is
// what the song start times are written in.

const SAMPLES = 30
const ALIVE_MS = 5000 // heartbeats come every second; none for this long and the server is down

const samples: number[] = []
let offset: number | null = null
let lastBeat = -1
let lastBeatLocal = 0

/** Estimated server time in ms, or null before the first heartbeat. */
export function serverNow(): number | null {
  return offset === null ? null : Date.now() + offset
}

/** Whether heartbeats are arriving (the server is up and this client is synced). */
export function serverAlive(): boolean {
  return lastBeat >= 0 && Date.now() - lastBeatLocal < ALIVE_MS
}

export function setupServerClock() {
  engine.addSystem(() => {
    const entity = getShowEntity()
    if (entity === null) return
    const beat = ServerClock.getOrNull(entity)?.now ?? 0
    if (beat <= 0 || beat === lastBeat) return
    lastBeat = beat
    lastBeatLocal = Date.now()
    samples.push(beat - lastBeatLocal)
    if (samples.length > SAMPLES) samples.shift()
    offset = Math.max(...samples)
  })
}
