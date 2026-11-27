import { engine, Entity, AudioSource, AudioStream, audioEventsSystem, MediaState, Transform, VideoPlayer } from '@dcl/sdk/ecs'
import { getRealm, readFile } from '~system/Runtime'
import { AnalysisFrames, simulateAnalysis, stopSimulation } from '../audio'
import { LOCAL_SONG_FILES } from './localSongFiles'
import { SCENE_SONG_FILES } from './sceneSongFiles'
import { Song, SONGS } from './songs'
import { seekLocalSong, startLocalSong, stopLocalSong } from './show'

// Admin test player, on this client only (nothing is synced). Plays a song's backing track and runs
// its timeline in exact sync, feeding the effects the track's pre-computed analysis.
// Where the audio comes from:
//  - bundled with the scene (assets/Audio/test-songs, tools/export-scene-test-songs.py): played as
//    a global AudioSource, in the preview and in the published scene alike;
//  - otherwise, in the local preview only, the original in songs/ through the preview's content
//    server (tools/export-test-data.py; songs/ is never published);
//  - otherwise (the published scene, a song not bundled) there is none: the timeline runs muted,
//    still fed the bundled analysis, so the effects move as they would with the music.
// "From a marker" always replays the visuals muted (a stream cannot seek).

export type TestMode = 'idle' | 'loading' | 'playing' | 'visuals'

export const testRun = {
  mode: 'idle' as TestMode,
  songId: '',
  time: 0, // position in the file, seconds
  error: '',
  noAudio: false // visuals only because this scene has no audio for the song
}

const LOAD_TIMEOUT = 25 // seconds to wait for a bundled clip to report it is playing

const featureCache = new Map<string, AnalysisFrames>()
let player: Entity | null = null // the AudioSource or AudioStream playing the song
let baseUrl = ''
let isPreview: boolean | null = null // null until the realm is known
let loadingFor = 0 // seconds spent waiting for the audio to start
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

async function ensureRealm() {
  if (isPreview !== null) return
  const { realmInfo } = await getRealm({})
  baseUrl = (realmInfo?.baseUrl ?? '').replace(/\/$/, '')
  isPreview = realmInfo?.isPreview === true
}

// The original files in songs/ exist only on this machine, through the local preview.
function previewFiles(song: Song) {
  return isPreview === true ? LOCAL_SONG_FILES[song.fingerprint.file] : undefined
}

// Whether the test player can play this song's music here (false: visuals only). Until the realm is
// known, only the bundled songs count.
export function hasTestAudio(song: Song): boolean {
  return SCENE_SONG_FILES[song.fingerprint.file]?.audio !== undefined || previewFiles(song) !== undefined
}

function bytesToString(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    out += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192)))
  }
  return out
}

async function loadFeatures(song: Song): Promise<AnalysisFrames | null> {
  const file = song.fingerprint.file
  const cached = featureCache.get(file)
  if (cached) return cached
  let frames: AnalysisFrames | null = null
  const bundled = SCENE_SONG_FILES[file]?.features
  if (bundled) {
    try {
      frames = JSON.parse(bytesToString((await readFile({ fileName: bundled })).content)) as AnalysisFrames
    } catch (e) {
      console.log(`[test player] could not read ${bundled}: ${e}`)
    }
  }
  const local = previewFiles(song)
  if (frames === null && local) {
    const res = await fetch(contentUrl(local.features))
    if (res.ok) frames = (await res.json()) as AnalysisFrames
  }
  if (frames !== null) featureCache.set(file, frames)
  return frames
}

function silenceScreen() {
  // One music at a time: pause the show screen on this client while testing.
  const screen = engine.getEntityOrNullByName('Stage Screen')
  if (screen && VideoPlayer.has(screen) && VideoPlayer.get(screen).playing) VideoPlayer.getMutable(screen).playing = false
}

function stopAudio() {
  if (player === null) return
  // A fresh entity every time, so a new song never reads the last one's playback state.
  engine.removeEntity(player)
  player = null
}

function startVisuals(songId: string, from: number) {
  testRun.mode = 'visuals'
  testRun.time = from
  startClock(from)
  startLocalSong(songId, from)
}

async function begin(songId: string, from: number, withAudio: boolean) {
  const song = SONGS.find((s) => s.id === songId)
  if (!song) return
  stopTest()
  testRun.songId = songId
  testRun.time = from
  testRun.error = ''
  testRun.noAudio = false
  testRun.mode = 'loading'
  silenceScreen()

  try {
    await ensureRealm()
    const frames = await loadFeatures(song)
    if (testRun.songId !== songId || testRun.mode !== 'loading') return // replaced or stopped while loading
    if (frames) simulateAnalysis(frames, () => testRun.time)
    else testRun.error = 'no analysis data — effects will not react to the music'

    const bundled = SCENE_SONG_FILES[song.fingerprint.file]?.audio
    const local = previewFiles(song)
    if (!withAudio || (!bundled && !local)) {
      // No audio for this song here (the published scene bundles only some): the show runs muted.
      testRun.noAudio = withAudio
      startVisuals(songId, from)
      return
    }
    player = engine.addEntity()
    loadingFor = 0
    if (bundled) {
      Transform.create(player) // an AudioSource without a Transform never plays
      AudioSource.create(player, { audioClipUrl: bundled, playing: true, global: true, volume: 1, currentTime: 0 })
    } else if (local) {
      AudioStream.create(player, { url: contentUrl(local.audio), playing: true, volume: 1 })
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
  stopAudio()
  stopSimulation()
  stopLocalSong()
  testRun.mode = 'idle'
}

function audioState(e: Entity): MediaState | undefined {
  return AudioSource.has(e) ? audioEventsSystem.getAudioState(e)?.state : AudioStream.getAudioState(e)?.state
}

function update(dt: number) {
  if (testRun.mode === 'loading') {
    if (player === null) return // still reading the analysis
    // The clock starts when the audio actually starts playing.
    const state = audioState(player)
    loadingFor += dt
    if (state === MediaState.MS_PLAYING) {
      testRun.mode = 'playing'
      testRun.time = 0
      startClock(0)
      startLocalSong(testRun.songId, 0)
    } else if (state === MediaState.MS_ERROR) {
      testRun.error = 'the song failed to play'
      stopTest()
    } else if (loadingFor > LOAD_TIMEOUT && AudioSource.has(player)) {
      // No playback event (some clients send none): start anyway, the sync may be off.
      testRun.error = 'no playback event from the audio: the timeline started anyway, sync may be off'
      testRun.mode = 'playing'
      testRun.time = 0
      startClock(0)
      startLocalSong(testRun.songId, 0)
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
  void ensureRealm().catch(() => undefined)
}
