import { engine, Entity, Schemas } from '@dcl/sdk/ecs'

// State the Multiplayer Server owns and syncs to every client. Only the server writes these
// components (its write guard refuses every client write, server/writeGuard.ts); clients read them.
// Defined at module scope: components must exist before the engine seals.

// The one wallet that wears the guitars and may walk onto the stage (owner, 2026-12-12).
export const PERFORMER = '0xe2b6024873d218b2e83b462d3658d8d7c3f55a18'

// The World this scene is published to (scene.json → worldConfiguration.name).
export const WORLD_NAME = 'nicoe.dcl.eth'

// Song sync timings (owner, 2026-12-12).
export const ARM_TIMER_MS = 10_000 // no chirp within this long after Arm: the timeline starts anyway
export const CHIRP_REPORT_WINDOW_MS = 30_000 // a player's chirp report counts only this long after Arm

export enum SyncIds {
  SHOW = 1
}

// Each component carries a sequence number the server bumps on every change. A client applies a
// change when the content differs from what it applied last, but never goes back to a default state
// (seq 0) once it has applied a real one, so a server that restarts without its saved state does not
// wipe a running show (server/server.ts saves the state and restores it on boot).

export const ShowState = engine.defineComponent('stage::ShowState', {
  effects: Schemas.Array(Schemas.String),
  effectsSeq: Schemas.Int,
  songId: Schemas.String,
  songCommand: Schemas.String, // 'arm' | 'start' | 'stop'
  songSeq: Schemas.Int,
  armedAt: Schemas.Int64, // server ms when the song was armed or started
  startAt: Schemas.Int64, // server ms at which the original file's 0:00 plays; 0 = not started yet
  startSource: Schemas.String // '' | 'chirp' (a player heard it) | 'timer' | 'now' (Start now)
})

// Server clock, written every second: clients estimate the server's time from it (net/clock.ts),
// and it doubles as the server's heartbeat.
export const ServerClock = engine.defineComponent('stage::ServerClock', {
  now: Schemas.Int64
})

// The Stage Screen's video, as the admins last set it through the server.
export const ScreenState = engine.defineComponent('stage::ScreenState', {
  seq: Schemas.Int,
  src: Schemas.String,
  playing: Schemas.Boolean,
  volume: Schemas.Float,
  loop: Schemas.Boolean,
  restartSeq: Schemas.Int // grows on each Restart: clients seek the video back to 0
})

// The admin text announcement shown to everyone.
export const AnnouncementState = engine.defineComponent('stage::AnnouncementState', {
  seq: Schemas.Int,
  text: Schemas.String,
  author: Schemas.String,
  id: Schemas.String
})

// What the performer wears: a key of GUITARS (sceneWearables.ts), or '' for no guitar.
export const PerformerState = engine.defineComponent('stage::PerformerState', {
  seq: Schemas.Int,
  guitar: Schemas.String
})

export const SYNCED_COMPONENT_IDS = [
  ShowState.componentId,
  ServerClock.componentId,
  ScreenState.componentId,
  AnnouncementState.componentId,
  PerformerState.componentId
]

// The server's synced show entity, as this client knows it (null until it arrives).
export function getShowEntity(): Entity | null {
  for (const [entity] of engine.getEntitiesWith(ShowState)) return entity
  return null
}

export function isPerformer(address: string | undefined): boolean {
  return address !== undefined && address.toLowerCase() === PERFORMER
}

// Limits the server enforces on what clients send (and the clients respect when sending).
export const LIMITS = {
  url: 1024,
  announcement: 90, // the Admin Toolkit's own cap
  author: 64,
  id: 64
}
