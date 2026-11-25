import { engine, Entity, Schemas } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { historyTime } from '../audio'
import { checkKickoff, isKickoff } from './kickoff'
import { applyEffects, DEFAULT_EFFECTS, getAppliedEffects, toggledEffects } from './effects'
import { Song, SONGS } from './songs'

// Show control. The admin panel writes commands into the synced ShowState; every client applies
// them locally. Song timelines run per client from that client's own detection of when the music
// starts, because stream latency differs between players.

enum SyncIds {
  SHOW_STATE = 1
}

export const ShowState = engine.defineComponent('stage::ShowState', {
  effects: Schemas.Array(Schemas.String),
  effectsSeq: Schemas.Int,
  songId: Schemas.String,
  songCommand: Schemas.String, // 'arm' | 'start' | 'stop'
  songSeq: Schemas.Int
})

// While a song is in its first seconds, a clearly better fingerprint match re-syncs it, so an early
// false start (guitar noise that happened to match) is corrected when the real kickoff arrives.
const RESYNC_WINDOW = 20 // seconds of song time during which a better match may re-sync
const RESYNC_MARGIN = 0.08 // how much better the new match must score

export type SongPhase = 'idle' | 'listening' | 'playing'

// A playing song's clock follows real time, not a sum of frame times: a stalled frame drops time
// from the sum while the stream keeps playing, which left the visuals up to a beat behind the music
// by the end of a song (owner, 2026-11-23). See the same fix in testPlayer.ts.
let songWall = 0 // wall clock (s) when songRun.time was last anchored
let songWallTime = 0 // songRun.time at that moment

function wallNow() {
  return Date.now() / 1000
}

export const songRun = {
  phase: 'idle' as SongPhase,
  song: null as Song | null,
  time: 0, // position in the song's file, seconds
  nextMarker: 0,
  matchScore: 0, // score of the match the timeline is synced to (1 for Start now)
  listenBest: 0 // best score heard in the last few seconds while listening, for the panel
}

let showEntity: Entity | null = null

function writeState(change: (s: ReturnType<typeof ShowState.getMutable>) => void) {
  if (showEntity === null) return
  change(ShowState.getMutable(showEntity))
}

// ── Admin commands (called from the admin panel) ──

export function toggleEffect(id: string) {
  const next = toggledEffects(getAppliedEffects(), id)
  writeState((s) => {
    s.effects = next
    s.effectsSeq += 1
  })
}

export function armSong(songId: string) {
  sendSongCommand('arm', songId)
}

export function startSongNow(songId: string) {
  sendSongCommand('start', songId)
}

export function stopSong() {
  sendSongCommand('stop', '')
}

function sendSongCommand(command: string, songId: string) {
  writeState((s) => {
    s.songCommand = command
    s.songId = songId
    s.songSeq += 1
  })
}

// ── Local song runner ──

function beginSong(song: Song, time: number, score: number) {
  songRun.phase = 'playing'
  songRun.song = song
  songRun.time = time
  songRun.nextMarker = 0
  songRun.matchScore = score
  songWall = wallNow()
  songWallTime = time
}

// Beat position in the running song (fractional beats since its first known downbeat), or null when
// no song with known tempo is playing. Used to lock visuals to the music's tempo.
export function getSongBeat(): { beat: number; bpm: number } | null {
  const song = songRun.song
  if (songRun.phase !== 'playing' || !song?.beat) return null
  return { beat: ((songRun.time - song.beat.first) * song.beat.bpm) / 60, bpm: song.beat.bpm }
}

// ── Local-only control for the admin test player (never synced) ──

let testDriven = false

// Starts (or jumps) this client's timeline to `time` seconds into the file, re-applying the look
// that should be active at that moment. The caller then keeps time with seekLocalSong.
export function startLocalSong(songId: string, time: number) {
  const song = SONGS.find((s) => s.id === songId)
  if (!song) return
  testDriven = true
  beginSong(song, time, 1)
}

export function seekLocalSong(time: number) {
  if (testDriven) songRun.time = time
}

export function stopLocalSong() {
  if (!testDriven) return
  testDriven = false
  songRun.phase = 'idle'
  songRun.song = null
  applyEffects(DEFAULT_EFFECTS) // clean up, as a stop from the panel does
}

// Clean up between songs (owner): stopping a song clears the stage back to the default look, and
// arming or starting one switches straight to its opening look, so nothing from the previous song
// (a moon, a desert, a planet) lingers while the next one begins. A song that simply ends keeps
// its final look until the next one is armed.
function handleSongCommand(command: string, songId: string) {
  testDriven = false
  const song = SONGS.find((s) => s.id === songId) ?? null
  if (command === 'stop' || song === null) {
    songRun.phase = 'idle'
    songRun.song = null
    applyEffects(DEFAULT_EFFECTS)
    return
  }
  applyEffects(song.markers[0].effects)
  if (command === 'start') {
    beginSong(song, 0, 1)
    return
  }
  songRun.phase = 'listening'
  songRun.song = song
  songRun.listenBest = 0
}

let lastCheckedStep = -1

// Runs once per new analysis step: listens for the armed song's kickoff, or re-syncs early in a song.
function listen(song: Song) {
  if (historyTime === lastCheckedStep) return
  lastCheckedStep = historyTime
  const check = checkKickoff(song.fingerprint)
  if (check === null) return
  // File position of "now" if the window just heard was the song's anchor.
  const fp = song.fingerprint
  const time = fp.musicStart + fp.anchor + check.secondsSinceAnchor

  if (songRun.phase === 'listening') {
    songRun.listenBest = Math.max(check.score, songRun.listenBest * 0.97)
    if (isKickoff(check)) beginSong(song, time, check.score)
    return
  }
  if (songRun.time < song.fingerprint.musicStart + RESYNC_WINDOW && isKickoff(check) && check.score > songRun.matchScore + RESYNC_MARGIN) {
    beginSong(song, time, check.score)
  }
}

function runSong(dt: number) {
  const song = songRun.song
  if (song === null) return
  if (testDriven) {
    // The test player owns the clock; it calls seekLocalSong every frame.
  } else if (songRun.phase === 'listening' || songRun.time < song.fingerprint.musicStart + RESYNC_WINDOW) {
    listen(song)
  }
  if (songRun.phase !== 'playing') return

  if (!testDriven) songRun.time = songWallTime + (wallNow() - songWall)
  while (songRun.nextMarker < song.markers.length && song.markers[songRun.nextMarker].at <= songRun.time) {
    applyEffects(song.markers[songRun.nextMarker].effects)
    songRun.nextMarker += 1
  }
  if (songRun.time >= song.end) {
    songRun.phase = 'idle'
    songRun.song = null
  }
}

export function setupShow() {
  showEntity = engine.addEntity()
  ShowState.create(showEntity, {
    effects: DEFAULT_EFFECTS,
    effectsSeq: 0,
    songId: '',
    songCommand: '',
    songSeq: 0
  })
  syncEntity(showEntity, [ShowState.componentId], SyncIds.SHOW_STATE)

  let seenEffectsSeq = -1
  let seenSongSeq = 0

  engine.addSystem((dt: number) => {
    if (showEntity === null) return
    const state = ShowState.get(showEntity)
    if (state.effectsSeq !== seenEffectsSeq) {
      seenEffectsSeq = state.effectsSeq
      applyEffects(state.effects)
    }
    if (state.songSeq !== seenSongSeq) {
      seenSongSeq = state.songSeq
      handleSongCommand(state.songCommand, state.songId)
    }
    runSong(dt)
  })
}
