import { Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'

// Messages between clients and the Multiplayer Server. Imported statically from index.ts so both
// sides register the schemas at module load. Clients send intents; the server checks who sent them
// (context.from, the wallet the platform authenticated when the player joined this World's room)
// and whether the values make sense, then writes the synced state in net/state.ts.

export const Messages = {
  // ── Admin → server (refused unless the sender is an admin, server/admins.ts) ──
  // The full list of effects the admin wants on (the panel computes the toggle).
  showEffects: Schemas.Map({ effects: Schemas.Array(Schemas.String) }),
  // 'arm' | 'start' | 'stop'
  showSong: Schemas.Map({ command: Schemas.String, songId: Schemas.String }),
  // The Admin Toolkit's video controls for the Stage Screen (unset fields stay as they are).
  screenSet: Schemas.Map({
    src: Schemas.Optional(Schemas.String),
    playing: Schemas.Optional(Schemas.Boolean),
    volume: Schemas.Optional(Schemas.Float),
    loop: Schemas.Optional(Schemas.Boolean),
    restart: Schemas.Boolean
  }),
  // The Admin Toolkit's text announcements.
  announcement: Schemas.Map({ clear: Schemas.Boolean, text: Schemas.String, author: Schemas.String }),

  // ── Performer → server (refused from any other wallet) ──
  performerGuitar: Schemas.Map({ guitar: Schemas.String }),

  // ── Any player → server ──
  // This player heard the sync chirp of the armed song (`songSeq`): by its estimate of the server's
  // clock, the original file's 0:00 plays at `startAt`. Valid only for 30 s after Arm.
  chirpHeard: Schemas.Map({ songSeq: Schemas.Int, startAt: Schemas.Int64 }),

  // A signed GET of comms-gatekeeper's /scene-admin, for the server to make itself (server/admins.ts):
  // the URL signed and the x-identity-* headers from getHeaders(), as a JSON object.
  adminHeaders: Schemas.Map({ url: Schemas.String, authHeaders: Schemas.String }),

  // ── Server → every client ──
  // The server's copy of the admin list is out of date: send fresh adminHeaders (net/adminList.ts).
  adminHeadersWanted: Schemas.Map({}),

  // ── Server → one client ──
  refused: Schemas.Map({ action: Schemas.String, reason: Schemas.String })
}

export const room = registerMessages(Messages)
