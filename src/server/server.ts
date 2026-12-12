import { engine, Entity, VideoPlayer } from '@dcl/sdk/ecs'
import { syncEntity } from '@dcl/sdk/network'
import { Storage } from '@dcl/sdk/server'
import { room } from '../net/messages'
import {
  AnnouncementState,
  ARM_TIMER_MS,
  CHIRP_REPORT_WINDOW_MS,
  LIMITS,
  PERFORMER,
  PerformerState,
  ScreenState,
  ServerClock,
  ShowState,
  SYNCED_COMPONENT_IDS,
  SyncIds
} from '../net/state'
import { LEAD_IN } from '../show/chirp'
import { DEFAULT_EFFECTS, EFFECTS } from '../show/effects'
import { SONGS } from '../show/songs'
import { GUITARS } from '../sceneWearables'
import { initAdmins, isAddress, isAdmin, isInScene, isOwnWorld } from './admins'
import { installWriteGuard } from './writeGuard'

// The Multiplayer Server: the one writer of the show state every client follows.
//  - Admin commands (effects, songs, the Stage Screen's video, announcements) arrive as messages and
//    are applied only when the sender is an admin (admins.ts).
//  - Arm starts a 10 s timer. A chirp report from any player in the scene, within 30 s of Arm, sets
//    the song's start for everyone; with no report by the end of the timer the song starts anyway.
//    Clients give their own detection priority over both (show/show.ts).
//  - The state is saved to Storage on change and restored on boot, so a restart keeps the show.

const LEAD_IN_MS = Math.round(LEAD_IN * 1000)
const CLOCK_EVERY = 1 // seconds between ServerClock heartbeats
const SAVE_DELAY = 2 // seconds of quiet before the state is saved
const REFUSED_REPLY_GAP_MS = 2000 // at most one "refused" reply per sender in this time
const STORAGE_KEY = 'show-state-v1'
const URL_PREFIXES = ['https://', 'livekit-video://']

const SONG_IDS = new Set(SONGS.map((s) => s.id))
const EFFECT_IDS = new Set(EFFECTS.map((e) => e.id))

let show: Entity
let dirty = false
let changedSinceBoot = false
const chirpReporters = new Set<string>() // senders who reported a chirp for the current songSeq
const lastRefusal = new Map<string, number>()

// The Stage Screen's video player is synced from the composite, and the server answers every refused
// client write with its own value of it. So the server keeps that value equal to ScreenState: a
// client's local copy (set through the Admin Toolkit, net/adminBridge.ts) then matches what the
// server sends back, and players who join later get the video straight from the sync.
function applyScreenToVideo() {
  const screen = engine.getEntityOrNullByName('Stage Screen')
  const video = screen === null ? null : VideoPlayer.getMutableOrNull(screen)
  if (video === null) {
    console.log('[SERVER] Stage Screen has no VideoPlayer: the screen state is not applied')
    return
  }
  const s = ScreenState.get(show)
  video.src = s.src
  video.playing = s.playing
  video.volume = s.volume
  video.loop = s.loop
}

function markChanged() {
  dirty = true
  changedSinceBoot = true
}

function refuse(address: string, action: string, reason: string) {
  console.log(`[SERVER] refused ${action} from ${address}: ${reason}`)
  const now = Date.now()
  if (now - (lastRefusal.get(address) ?? 0) < REFUSED_REPLY_GAP_MS) return
  lastRefusal.set(address, now)
  void room.send('refused', { action, reason }, { to: [address] })
}

// Wraps a handler so a thrown error is logged and skips that message instead of stopping the server.
function handle<T>(action: string, fn: (data: T, from: string) => void) {
  return (data: T, context?: { from: string }) => {
    if (!context) return
    try {
      fn(data, context.from.toLowerCase())
    } catch (e) {
      console.log(`[SERVER] ${action} failed: ${e}`)
    }
  }
}

function requireAdmin(from: string, action: string): boolean {
  if (isAdmin(from)) return true
  refuse(from, action, 'not an admin')
  return false
}

function registerHandlers() {
  room.onMessage(
    'showEffects',
    handle('showEffects', (data, from) => {
      if (!requireAdmin(from, 'effects')) return
      const effects = data.effects.filter((id, i, all) => EFFECT_IDS.has(id) && all.indexOf(id) === i)
      if (effects.length !== data.effects.length) return refuse(from, 'effects', 'unknown effect')
      const s = ShowState.getMutable(show)
      s.effects = effects
      s.effectsSeq += 1
      markChanged()
    })
  )

  room.onMessage(
    'showSong',
    handle('showSong', (data, from) => {
      if (!requireAdmin(from, 'song')) return
      const now = Date.now()
      const s = ShowState.getMutable(show)
      if (data.command === 'stop') {
        s.songCommand = 'stop'
        s.songId = ''
        s.armedAt = now
        s.startAt = 0
        s.startSource = ''
      } else if ((data.command === 'arm' || data.command === 'start') && SONG_IDS.has(data.songId)) {
        s.songCommand = data.command
        s.songId = data.songId
        s.armedAt = now
        // Start now: the chirped file reaches the original's 0:00 after its lead-in.
        s.startAt = data.command === 'start' ? now + LEAD_IN_MS : 0
        s.startSource = data.command === 'start' ? 'now' : ''
      } else {
        return refuse(from, 'song', 'unknown command or song')
      }
      s.songSeq += 1
      chirpReporters.clear()
      // Each song's guitar goes on the performer when it is armed or started (songs.ts → performer).
      const part = SONGS.find((x) => x.id === data.songId)?.performer
      const guitar = part === undefined ? undefined : part.guitar ?? ''
      if (data.command !== 'stop' && guitar !== undefined && PerformerState.get(show).guitar !== guitar) {
        const p = PerformerState.getMutable(show)
        p.guitar = guitar
        p.seq += 1
      }
      console.log(`[SERVER] song ${data.command} ${data.songId} by ${from}`)
      markChanged()
    })
  )

  room.onMessage(
    'chirpHeard',
    handle('chirpHeard', (data, from) => {
      const s = ShowState.get(show)
      const now = Date.now()
      // Stale or duplicate reports are expected (several players hear the same chirp): drop quietly.
      if (s.songCommand !== 'arm' || data.songSeq !== s.songSeq) return
      if (s.startSource === 'chirp' || chirpReporters.has(from)) return
      chirpReporters.add(from)
      if (!isAddress(from)) return refuse(from, 'chirp', 'not a wallet')
      if (!isOwnWorld()) return refuse(from, 'chirp', 'not this World')
      if (!isInScene(from)) return refuse(from, 'chirp', 'not in the scene')
      if (now - s.armedAt > CHIRP_REPORT_WINDOW_MS) return refuse(from, 'chirp', 'more than 30 s after Arm')
      // The file's 0:00 comes 1.2 s after the chirp starts, so it cannot be before Arm (1 s of slack
      // for the reporter's clock estimate), nor more than a few seconds after the report arrives.
      if (!Number.isFinite(data.startAt) || data.startAt < s.armedAt - 1000 || data.startAt > now + LEAD_IN_MS + 3000) {
        return refuse(from, 'chirp', 'start time out of range')
      }
      const m = ShowState.getMutable(show)
      m.startAt = Math.round(data.startAt)
      m.startSource = 'chirp'
      console.log(`[SERVER] chirp reported by ${from}: file 0:00 at ${m.startAt} (${m.startAt - now} ms from now)`)
      markChanged()
    })
  )

  room.onMessage(
    'screenSet',
    handle('screenSet', (data, from) => {
      if (!requireAdmin(from, 'screen')) return
      if (data.src !== undefined) {
        const src = data.src.trim()
        if (src.length > LIMITS.url || (src !== '' && !URL_PREFIXES.some((p) => src.startsWith(p)))) {
          return refuse(from, 'screen', 'not an https or live stream URL')
        }
      }
      if (data.volume !== undefined && !Number.isFinite(data.volume)) return refuse(from, 'screen', 'bad volume')
      const s = ScreenState.getMutable(show)
      if (data.src !== undefined) s.src = data.src.trim()
      if (data.playing !== undefined) s.playing = data.playing
      if (data.volume !== undefined) s.volume = Math.min(1, Math.max(0, data.volume))
      if (data.loop !== undefined) s.loop = data.loop
      if (data.restart) {
        s.restartSeq += 1
        s.playing = true
      }
      s.seq += 1
      applyScreenToVideo()
      console.log(`[SERVER] screen set by ${from}: ${s.playing ? 'playing' : 'paused'} ${s.src}`)
      markChanged()
    })
  )

  room.onMessage(
    'announcement',
    handle('announcement', (data, from) => {
      if (!requireAdmin(from, 'announcement')) return
      const s = AnnouncementState.getMutable(show)
      s.text = data.clear ? '' : data.text.slice(0, LIMITS.announcement)
      s.author = data.clear ? '' : data.author.slice(0, LIMITS.author)
      s.id = data.clear ? '' : `${Date.now()}-${from.slice(2, 10)}`
      s.seq += 1
      console.log(`[SERVER] announcement ${data.clear ? 'cleared' : 'set'} by ${from}`)
      markChanged()
    })
  )

  room.onMessage(
    'performerGuitar',
    handle('performerGuitar', (data, from) => {
      if (from !== PERFORMER) return refuse(from, 'guitar', 'not the performer')
      if (data.guitar !== '' && !(data.guitar in GUITARS)) return refuse(from, 'guitar', 'unknown guitar')
      const s = PerformerState.getMutable(show)
      if (s.guitar === data.guitar) return
      s.guitar = data.guitar
      s.seq += 1
      markChanged()
    })
  )
}

// ── Timers: heartbeat, the Arm timer, saving ──

function serverSystem() {
  let clockElapsed = 0
  let quietElapsed = 0
  return (dt: number) => {
    try {
      clockElapsed += dt
      if (clockElapsed >= CLOCK_EVERY) {
        clockElapsed = 0
        ServerClock.getMutable(show).now = Date.now()
      }

      const s = ShowState.get(show)
      if (s.songCommand === 'arm' && s.startAt === 0 && Date.now() >= s.armedAt + ARM_TIMER_MS) {
        // Nobody reported the chirp in time: the timeline runs from the lead-in, as with Start now.
        const m = ShowState.getMutable(show)
        m.startAt = s.armedAt + ARM_TIMER_MS + LEAD_IN_MS
        m.startSource = 'timer'
        console.log(`[SERVER] no chirp reported ${ARM_TIMER_MS / 1000} s after Arm: starting ${s.songId} on the timer`)
        markChanged()
      }

      if (dirty) {
        quietElapsed += dt
        if (quietElapsed >= SAVE_DELAY) {
          dirty = false
          quietElapsed = 0
          void save()
        }
      }
    } catch (e) {
      console.log(`[SERVER] system error: ${e}`)
    }
  }
}

type Saved = {
  show: ReturnType<typeof ShowState.get>
  screen: ReturnType<typeof ScreenState.get>
  announcement: ReturnType<typeof AnnouncementState.get>
  performer: ReturnType<typeof PerformerState.get>
}

async function save() {
  const value: Saved = {
    show: { ...ShowState.get(show), effects: [...ShowState.get(show).effects] },
    screen: { ...ScreenState.get(show) },
    announcement: { ...AnnouncementState.get(show) },
    performer: { ...PerformerState.get(show) }
  }
  const ok = await Storage.set(STORAGE_KEY, value).catch((e) => {
    console.log(`[SERVER] save failed: ${e}`)
    return false
  })
  if (!ok) {
    console.log('[SERVER] save did not persist, retrying on the next change')
    dirty = true
  }
}

async function restore() {
  const saved = await Storage.get<Saved>(STORAGE_KEY)
  if (saved === null) return
  if (changedSinceBoot) {
    console.log('[SERVER] a command arrived before the saved state loaded: keeping the new state')
    return
  }
  ShowState.createOrReplace(show, { ...saved.show, effects: [...saved.show.effects] })
  ScreenState.createOrReplace(show, saved.screen)
  AnnouncementState.createOrReplace(show, saved.announcement)
  PerformerState.createOrReplace(show, saved.performer)
  applyScreenToVideo()
  console.log(`[SERVER] restored the saved show state (song ${saved.show.songCommand} ${saved.show.songId})`)
}

export function initServer() {
  installWriteGuard()

  show = engine.addEntity()
  ShowState.create(show, {
    effects: DEFAULT_EFFECTS,
    effectsSeq: 0,
    songId: '',
    songCommand: '',
    songSeq: 0,
    armedAt: 0,
    startAt: 0,
    startSource: ''
  })
  ServerClock.create(show, { now: Date.now() })
  ScreenState.create(show, { seq: 0, src: '', playing: false, volume: 1, loop: true, restartSeq: 0 })
  AnnouncementState.create(show, { seq: 0, text: '', author: '', id: '' })
  PerformerState.create(show, { seq: 0, guitar: 'prs' })
  syncEntity(show, SYNCED_COMPONENT_IDS, SyncIds.SHOW)

  // Every handler before the first await: a message with no handler yet is dropped.
  registerHandlers()
  engine.addSystem(serverSystem())

  initAdmins().catch((e) => console.log(`[SERVER] admin setup failed: ${e}`))
  restore().catch((e) => console.log(`[SERVER] could not read the saved state: ${e}`))
  console.log('[SERVER] show server ready')
}
