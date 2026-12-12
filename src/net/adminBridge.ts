import { engine, Entity, VideoPlayer } from '@dcl/sdk/ecs'
import * as observables from '@dcl/sdk/observables'
import { getAdminMessageBus } from '@dcl/asset-packs/dist/admin-toolkit-ui/admin-message-bus'
import { room } from './messages'
import { AnnouncementState, getShowEntity, LIMITS, ScreenState } from './state'

// Puts the Multiplayer Server between the Admin Toolkit and everyone else. Client-only.
//
// Out of the box the toolkit sends its video and announcement commands peer to peer (comms
// MessageBus) and every client checks the sender against its own copy of the admin list. Here:
//  - the toolkit's senders for the Stage Screen and the announcements are replaced by messages to
//    the server, which applies them only from an admin (server/server.ts);
//  - the server's resulting ScreenState / AnnouncementState is fed back into the toolkit on each
//    client as if this client had sent it ('self'), so the toolkit's own UI and its "keep the
//    screen on the admin's URL" system follow the server;
//  - the toolkit's peer-to-peer video and announcement messages from other players are dropped
//    before the toolkit sees them, so a modified client cannot reach other players that way.
// Other toolkit features keep their own checks: moderation and stream keys go through
// Decentraland's comms-gatekeeper, which checks admin rights itself; smart-item actions are local
// to the admin who triggers them.

const STAGE_SCREEN = 'Stage Screen'

const MSG = {
  SET_VIDEO: 'admin:set-video',
  SET_ANNOUNCEMENT: 'admin:set-announcement',
  CLEAR_ANNOUNCEMENT: 'admin:clear-announcement',
  SYNC_STATE: 'admin:sync-state'
}
const FROM_SERVER_ONLY = new Set([MSG.SET_VIDEO, MSG.SET_ANNOUNCEMENT, MSG.CLEAR_ANNOUNCEMENT, MSG.SYNC_STATE])

type CommsEvent = { message: string; sender: string }
type CommsObservable = {
  add(callback: (e: CommsEvent, state: { skipNextObservers: boolean }) => void, mask?: number, insertFirst?: boolean): unknown
  notifyObservers(e: CommsEvent): boolean
}
// The legacy comms observable the toolkit's MessageBus listens on (internal to the SDK, so untyped).
const onCommsMessage = (observables as unknown as { onCommsMessage: CommsObservable }).onCommsMessage

let screen: Entity | null = null
let patched = false

// Hands a message to the toolkit's listeners on this client only, marked as sent by this client.
function deliverLocally(message: string, payload: unknown) {
  onCommsMessage.notifyObservers({ message: JSON.stringify({ message, payload }), sender: 'self' })
}

function dropPeerAdminMessages() {
  onCommsMessage.add(
    (e, state) => {
      if (e.sender === 'self') return
      try {
        const m = JSON.parse(e.message) as { message?: string }
        if (m.message !== undefined && FROM_SERVER_ONLY.has(m.message)) state.skipNextObservers = true
      } catch (_) {
        // not JSON: not a toolkit message
      }
    },
    -1,
    true // ahead of the toolkit's own listeners
  )
}

type VideoProps = { src?: string; playing?: boolean; volume?: number; loop?: boolean; position?: number }

// Replaces the toolkit's senders once it has started (it fetches the admin list first).
function patchToolkit(): boolean {
  let bus: ReturnType<typeof getAdminMessageBus>
  try {
    bus = getAdminMessageBus()
  } catch (_) {
    return false
  }
  const sendVideo = bus.emitSetVideo.bind(bus)
  bus.emitSetVideo = (entity: Entity, props: VideoProps) => {
    if (entity !== screen) return sendVideo(entity, props) // no other screen is listed in the toolkit
    void room.send('screenSet', {
      src: props.src === undefined ? undefined : props.src.slice(0, LIMITS.url),
      playing: props.playing,
      volume: props.volume,
      loop: props.loop,
      restart: props.position === 0
    })
  }
  bus.emitSetAnnouncement = (text: string, author?: string) => {
    void room.send('announcement', {
      clear: false,
      text: text.slice(0, LIMITS.announcement),
      author: (author ?? '').slice(0, LIMITS.author)
    })
  }
  bus.emitClearAnnouncement = () => {
    void room.send('announcement', { clear: true, text: '', author: '' })
  }
  return true
}

export function setupAdminBridge() {
  dropPeerAdminMessages()

  // What this client last applied (see net/state.ts for the rules).
  let screenKey = ''
  let restartSeen = -1
  let announcementKey = ''
  let bridgedAt = false // whether the server state has been handed to the patched toolkit yet

  engine.addSystem(() => {
    if (screen === null) screen = engine.getEntityOrNullByName(STAGE_SCREEN)
    if (!patched && patchToolkit()) patched = true
    const show = getShowEntity()
    if (show === null || screen === null) return

    // Once the toolkit is ready, hand it the current state again so its own records match.
    const resend = patched && !bridgedAt
    if (resend) bridgedAt = true

    const s = ScreenState.getOrNull(show)
    const sKey = s === null ? '' : `${s.seq}|${s.src}|${s.playing}|${s.volume}|${s.loop}`
    if (s !== null && (resend || (sKey !== screenKey && (s.seq > 0 || screenKey === '')))) {
      const restart = restartSeen >= 0 && s.restartSeq !== restartSeen
      screenKey = sKey
      restartSeen = s.restartSeq
      const video = { src: s.src, playing: s.playing, volume: s.volume, loop: s.loop }
      // The player is written directly (the server keeps its synced copy equal, so this sticks), and
      // the toolkit is told too, so its UI and its own "keep the admin's URL" records agree.
      if (VideoPlayer.has(screen)) {
        const v = VideoPlayer.getMutable(screen)
        Object.assign(v, video)
        if (restart) v.position = 0
      }
      if (patched) deliverLocally(MSG.SET_VIDEO, { entity: screen, ...video, position: restart ? 0 : undefined })
      console.log(`[CLIENT] stage screen: ${s.playing ? 'playing' : 'paused'} ${s.src || '(no source)'}`)
    }

    const a = AnnouncementState.getOrNull(show)
    const aKey = a === null ? '' : `${a.seq}|${a.id}`
    if (a !== null && patched && (resend || (aKey !== announcementKey && (a.seq > 0 || announcementKey === '')))) {
      const first = announcementKey === ''
      announcementKey = aKey
      console.log(`[CLIENT] announcement: ${a.id === '' ? '(none)' : a.text}`)
      if (a.id !== '') deliverLocally(MSG.SET_ANNOUNCEMENT, { text: a.text, author: a.author, id: a.id })
      else if (!first) deliverLocally(MSG.CLEAR_ANNOUNCEMENT, {})
    }
  })
}
