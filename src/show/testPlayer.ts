import { engine, Entity, AudioStream, MediaState, VideoPlayer } from '@dcl/sdk/ecs'
import { getRealm } from '~system/Runtime'
import { AnalysisFrames, simulateAnalysis, stopSimulation } from '../audio'
import { LOCAL_SONG_FILES } from './localSongFiles'
import { SONGS } from './songs'
import { seekLocalSong, startLocalSong, stopLocalSong } from './show'

// Admin test player, LOCAL PREVIEW ONLY and on this client only (nothing is synced).
// Plays a backing track from songs/ through the preview's content server (the files are never
// uploaded) and runs that song's timeline in exact sync, feeding the effects the track's
// pre-computed analysis. A stream cannot seek, so "from a marker" replays the visuals muted.

export type TestMode = 'idle' | 'loading' | 'playing' | 'visuals'

export const testRun = {
  mode: 'idle' as TestMode,
  songId: '',
  time: 0, // position in the file, seconds
  error: ''
}

const featureCache = new Map<string, AnalysisFrames>()
let stream: Entity | null = null
let baseUrl = ''
// The song clock follows real time from when playback started, not a sum of frame times: frame
// times lose whatever a stalled frame skips, and the visuals fell behind the music by about a beat
// over Demasiado (owner, 2026-11-23). The audio plays on regardless of frame stalls.
let startWall = 0 // wall clock (s) at file time `startFrom`
let startFrom = 0
let dtSum = 0 // the old frame-time clock, kept only to log how far it would have drifted
let nextDriftLog = 0
const DRIFT_LOG_EVERY = 30 // seconds

function wallNow() {
  return Date.now() / 1000
}

function startClock(from: number) {
  startWall = wallNow()
  startFrom = from
  dtSum = from
  nextDriftLog = from + DRIFT_LOG_EVERY
}

function contentUrl(id: string) {
  return `${baseUrl}/content/contents/${id}`
}

async function ensureBaseUrl() {
  if (baseUrl) return
  const { realmInfo } = await getRealm({})
  baseUrl = (realmInfo?.baseUrl ?? '').replace(/\/$/, '')
}

async function loadFeatures(file: string): Promise<AnalysisFrames | null> {
  const cached = featureCache.get(file)
  if (cached) return cached
  const ids = LOCAL_SONG_FILES[file]
  if (!ids) return null
  const res = await fetch(contentUrl(ids.features))
  if (!res.ok) return null
  const frames = (await res.json()) as AnalysisFrames
  featureCache.set(file, frames)
  return frames
}

function silenceScreen() {
  // One music at a time: pause the show screen on this client while testing.
  const screen = engine.getEntityOrNullByName('Stage Screen')
  if (screen && VideoPlayer.has(screen) && VideoPlayer.get(screen).playing) VideoPlayer.getMutable(screen).playing = false
}

function stopStream() {
  if (stream !== null && AudioStream.has(stream)) AudioStream.getMutable(stream).playing = false
}

async function begin(songId: string, from: number, withAudio: boolean) {
  const song = SONGS.find((s) => s.id === songId)
  if (!song) return
  stopTest()
  testRun.songId = songId
  testRun.time = from
  testRun.error = ''
  testRun.mode = withAudio ? 'loading' : 'visuals'
  silenceScreen()

  try {
    await ensureBaseUrl()
    const ids = LOCAL_SONG_FILES[song.fingerprint.file]
    if (!baseUrl || !ids) throw new Error('song files not found — run tools/export-test-data.py')
    const frames = await loadFeatures(song.fingerprint.file)
    if (testRun.songId !== songId) return // replaced while loading
    if (frames) simulateAnalysis(frames, () => testRun.time)
    else testRun.error = 'no analysis data — effects will not react to the music'

    if (withAudio) {
      if (stream === null) stream = engine.addEntity()
      AudioStream.createOrReplace(stream, { url: contentUrl(ids.audio), playing: true, volume: 1 })
    } else {
      startClock(from)
      startLocalSong(songId, from)
    }
  } catch (e) {
    testRun.error = `${e}`
    testRun.mode = 'idle'
  }
}

export function testPlay(songId: string) {
  void begin(songId, 0, true)
}

export function testVisualsFrom(songId: string, time: number) {
  void begin(songId, time, false)
}

export function stopTest() {
  stopStream()
  stopSimulation()
  stopLocalSong()
  testRun.mode = 'idle'
}

function update(dt: number) {
  if (testRun.mode === 'loading') {
    // The clock starts when the stream actually starts playing.
    if (stream !== null && AudioStream.getAudioState(stream)?.state === MediaState.MS_PLAYING) {
      testRun.mode = 'playing'
      testRun.time = 0
      startClock(0)
      startLocalSong(testRun.songId, 0)
    } else if (stream !== null && AudioStream.getAudioState(stream)?.state === MediaState.MS_ERROR) {
      testRun.error = 'the song stream failed to play'
      stopTest()
    }
    return
  }
  if (testRun.mode !== 'playing' && testRun.mode !== 'visuals') return
  testRun.time = startFrom + (wallNow() - startWall)
  dtSum += dt
  if (testRun.time >= nextDriftLog) {
    nextDriftLog += DRIFT_LOG_EVERY
    console.log(`[test player] ${testRun.time.toFixed(1)} s: summed frame times lag real time by ${(testRun.time - dtSum).toFixed(3)} s`)
  }
  seekLocalSong(testRun.time)
  const song = SONGS.find((s) => s.id === testRun.songId)
  if (song && testRun.time > song.end + 2) stopTest()
}

export function setupTestPlayer() {
  engine.addSystem(update)
}
