import { engine } from '@dcl/sdk/ecs'
import { audio, historyTime } from '../audio'
import { serverNow } from '../net/clock'
import { room } from '../net/messages'
import { ARM_TIMER_MS, CHIRP_REPORT_WINDOW_MS, getShowEntity, ShowState } from '../net/state'
import { chirpDebug, fileTimeSince, hearChirp, LEAD_IN } from './chirp'
import { checkKickoff, isKickoff } from './kickoff'
import { applyEffects, DEFAULT_EFFECTS, getAppliedEffects, sceneryOf, toggledEffects } from './effects'
import { Song, SONGS } from './songs'

// Show control, client side. Admin commands go to the Multiplayer Server as messages; the server
// checks the sender and writes the synced ShowState (net/state.ts), which every client applies here.
//
// When a song starts, in order of priority (owner, 2026-12-12):
//  1. the sync chirp heard in this client's own stream, which carries no stream-lag error, and
//     (for songs without one) the song's opening matched by its fingerprint;
//  2. a chirp another player heard, relayed by the server (for a lost signal, or a player who joins
//     mid-song: the server keeps the start time);
//  3. the 10 s timer after Arm, when nobody heard a chirp (run by the server and by each client).
// A lower-priority start is replaced when a higher one arrives; a chirp heard here re-syncs a song
// started by 2 or 3 during its first CHIRP_RESYNC_WINDOW seconds.

// While a song is in its first seconds, a clearly better fingerprint match re-syncs it, so an early
// false start (guitar noise that happened to match) is corrected when the real kickoff arrives.
const RESYNC_WINDOW = 20 // seconds of song time during which a better match may re-sync
const RESYNC_MARGIN = 0.08 // how much better the new match must score
const CHIRP_RESYNC_WINDOW = 45 // seconds of song time during which a local chirp replaces a backup start

export type SongPhase = 'idle' | 'listening' | 'playing'

// What started the running song on this client.
export type StartSource =
  | 'none'
  | 'local-chirp' // this client heard the chirp
  | 'local-kickoff' // this client matched the song's opening
  | 'server-chirp' // another player heard the chirp
  | 'timer' // nobody heard it within 10 s of Arm
  | 'now' // the admin pressed Start now
  | 'test' // the admin test player (local only)

const LOCAL_SOURCES: StartSource[] = ['local-chirp', 'local-kickoff', 'now', 'test']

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
  source: 'none' as StartSource,
  time: 0, // position in the song's file, seconds
  nextMarker: 0,
  matchScore: 0, // score of the match the timeline is synced to (1 for a chirp or Start now)
  listenBest: 0 // best score heard in the last few seconds while listening, for the panel
}

// The server's command this client is following.
const armed = {
  seq: -1,
  songId: '',
  command: '',
  armedAt: 0, // server ms
  receivedAt: 0 // local ms when this client got it, for the timer before the server clock is known
}

// ── Admin commands (called from the admin panel; the server refuses them from non-admins) ──

// Why the server last refused something this client sent, for the admin panel.
export const refusal = { text: '', at: 0 }

export function toggleEffect(id: string) {
  void room.send('showEffects', { effects: toggledEffects(getAppliedEffects(), id) })
}

export function armSong(songId: string) {
  void room.send('showSong', { command: 'arm', songId })
}

export function startSongNow(songId: string) {
  void room.send('showSong', { command: 'start', songId })
}

export function stopSong() {
  void room.send('showSong', { command: 'stop', songId: '' })
}

// ── Local song runner ──

function beginSong(song: Song, time: number, score: number, source: StartSource) {
  songRun.phase = 'playing'
  songRun.song = song
  songRun.source = source
  songRun.time = time
  songRun.nextMarker = 0
  songRun.matchScore = score
  songWall = wallNow()
  songWallTime = time
}

function endSong() {
  songRun.phase = 'idle'
  songRun.song = null
  songRun.source = 'none'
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
  beginSong(song, time, 1, 'test')
}

export function seekLocalSong(time: number) {
  if (testDriven) songRun.time = time
}

export function stopLocalSong() {
  if (!testDriven) return
  testDriven = false
  endSong()
  applyEffects(DEFAULT_EFFECTS) // clean up, as a stop from the panel does
}

// ── Applying the server's state ──

type ShowValue = ReturnType<typeof ShowState.get>

// File time of the server's start, by this client's estimate of the server clock.
function fileTimeOf(startAt: number): number | null {
  const now = serverNow()
  return now === null ? null : (now - startAt) / 1000
}

// Clean up between songs (owner): stopping a song clears the stage back to the default look, and
// arming or starting one switches straight to the scenery of its opening look (the road, the sea,
// its sky), so nothing from the previous song (a moon, a desert, a planet) lingers while the next
// one begins. Only the scenery: animations, lights and fires wait for the song itself (owner,
// 2026-11-25), when the runner reaches the opening marker at 0:00 of the file. A song that simply
// ends keeps its final look until the next one is armed.
// `live` is false for the state found on joining: a late joiner keeps the effects already applied.
function handleSongCommand(s: ShowValue, live: boolean) {
  testDriven = false
  armed.seq = s.songSeq
  armed.songId = s.songId
  armed.command = s.songCommand
  armed.armedAt = s.armedAt
  armed.receivedAt = Date.now()
  const song = SONGS.find((x) => x.id === s.songId) ?? null
  if (s.songCommand === 'stop' || song === null) {
    endSong()
    if (live) applyEffects(DEFAULT_EFFECTS)
    return
  }
  if (live) applyEffects(sceneryOf(song.markers[0].effects))
  // Wait for this client's own detection; the start time, when the server has one, is applied next.
  songRun.phase = 'listening'
  songRun.song = song
  songRun.source = 'none'
  songRun.listenBest = 0
}

// Applies the server's start time for the current command. Returns false to retry next frame
// (no server clock estimate yet).
function handleServerStart(s: ShowValue): boolean {
  if (s.startAt === 0 || s.songSeq !== armed.seq) return true
  const song = SONGS.find((x) => x.id === s.songId)
  if (!song) return true
  const time = fileTimeOf(s.startAt)
  if (time === null) return false
  if (time > song.end) {
    if (songRun.song?.id === song.id && songRun.source !== 'none') return true // let it end by itself
    endSong() // joined after the song ended
    return true
  }
  if (s.startSource === 'now') {
    beginSong(song, time, 1, 'now')
    return true
  }
  // A start this client found itself has priority over anyone else's.
  if (songRun.song?.id === song.id && LOCAL_SOURCES.includes(songRun.source)) return true
  if (s.startSource === 'chirp') {
    beginSong(song, time, 0, 'server-chirp')
  } else if (s.startSource === 'timer' && songRun.source !== 'timer' && songRun.source !== 'server-chirp') {
    beginSong(song, time, 0, 'timer')
  }
  return true
}

// The 10 s timer on this client, in case the server's start does not arrive (the server runs the
// same timer and writes the same start time).
function runArmTimer() {
  if (songRun.phase !== 'listening' || songRun.song === null || armed.command !== 'arm') return
  const now = serverNow()
  const elapsed = now === null ? Date.now() - armed.receivedAt : now - armed.armedAt
  if (elapsed < ARM_TIMER_MS) return
  const startAt = armed.armedAt + ARM_TIMER_MS + LEAD_IN * 1000
  const time = now === null ? -LEAD_IN + (elapsed - ARM_TIMER_MS) / 1000 : (now - startAt) / 1000
  beginSong(songRun.song, time, 0, 'timer')
}

// Tells the server this client heard the chirp, so players who did not can follow it.
function reportChirp(fileTime: number) {
  const s = getShowEntity()
  const state = s === null ? null : ShowState.get(s)
  const now = serverNow()
  if (state === null || now === null) return
  if (state.songCommand !== 'arm' || state.songSeq !== armed.seq || state.startSource === 'chirp') return
  if (now - state.armedAt > CHIRP_REPORT_WINDOW_MS) return
  void room.send('chirpHeard', { songSeq: state.songSeq, startAt: Math.round(now - fileTime * 1000) })
}

// While a song is armed, the sync chirp heard in the stream starts it at the exact moment for this
// player (chirp.ts). The timeline starts at a negative file time: the chirped file plays its
// lead-in first. Once a song runs on a chirp heard here, or on Start now, chirps are ignored, so
// nothing in the music can restart it; a backup start is replaced by a chirp heard here.
function listenForChirp() {
  const now = wallNow()
  const hit = hearChirp(now, audio.bands)
  if (hit === null) return
  const song = songRun.song
  const replaceable =
    songRun.phase === 'playing' &&
    !LOCAL_SOURCES.includes(songRun.source) &&
    songRun.time < CHIRP_RESYNC_WINDOW
  if (song === null || armed.command !== 'arm' || song.id !== armed.songId || !(songRun.phase === 'listening' || replaceable)) {
    chirpDebug.lastHit += ' · ignored'
    return
  }
  const time = fileTimeSince(hit.start, now)
  beginSong(song, time, 1, 'local-chirp')
  reportChirp(time)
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
    if (isKickoff(check)) beginSong(song, time, check.score, 'local-kickoff')
    return
  }
  if (songRun.time < song.fingerprint.musicStart + RESYNC_WINDOW && isKickoff(check) && check.score > songRun.matchScore + RESYNC_MARGIN) {
    beginSong(song, time, check.score, 'local-kickoff')
  }
}

function runSong() {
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
  if (songRun.time >= song.end) endSong()
}

export function setupShow() {
  room.onMessage('refused', (data) => {
    refusal.text = `${data.action}: ${data.reason}`
    refusal.at = Date.now()
  })

  // What this client last applied of each part of the state (see net/state.ts for the rules).
  let effectsKey = ''
  let songKey = ''
  let startKey = ''
  let songSeen = false

  engine.addSystem(() => {
    const entity = getShowEntity()
    const state = entity === null ? null : ShowState.get(entity)
    if (state !== null) {
      const eKey = `${state.effectsSeq}|${state.effects.join(',')}`
      if (eKey !== effectsKey && (state.effectsSeq > 0 || effectsKey === '')) {
        effectsKey = eKey
        applyEffects(state.effects)
      }
      const sKey = `${state.songSeq}|${state.songCommand}|${state.songId}`
      if (sKey !== songKey && (state.songSeq > 0 || !songSeen)) {
        handleSongCommand(state, songSeen)
        songKey = sKey
        songSeen = true
        startKey = ''
      }
      const tKey = `${state.songSeq}|${state.startAt}|${state.startSource}`
      if (tKey !== startKey && !testDriven && handleServerStart(state)) startKey = tKey
    }
    if (!testDriven) {
      runArmTimer()
      listenForChirp()
    }
    runSong()
  })
}
