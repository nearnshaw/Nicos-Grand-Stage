import { engine } from '@dcl/sdk/ecs'

// Deny-by-default: the server refuses every CRDT write a client sends, on every component and every
// entity, including entities a modified client invents. The server's own writes skip validators, so
// the synced show state (net/state.ts) is written by the server alone, and nothing a client sends
// can change what other players see. Admin changes reach the server as messages instead, where the
// sender is checked (server/server.ts).
//
// Writes this refuses in normal play, all harmless, each kept on the client that made it:
//  - core::VideoPlayer / core::GltfNodeModifiers on the Stage Screen (network id 8002): the screen's
//    video is set by the server through ScreenState, and every client applies it locally;
//  - core-schema::Sync-Components on the Stage Screen: at start every client's Admin Toolkit rewrites
//    the screen's sync list without VideoPlayer, to carry video over its own message bus. The server
//    keeps VideoPlayer synced, and equal to ScreenState (applyScreenToVideo in server/server.ts), so
//    what it sends back is the admin's video. Refused, unlike in a scene where the toolkit's bus
//    drives the screen: there the server's copy is the default clip, and casts flip back to it;
//  - asset-packs::VideoControlState on the Admin Toolkit entity (8000): only the stream key's expiry,
//    which each admin's panel fetches for itself. Refusing it also keeps the server from creating
//    that entity, whose arrival would break the next client's own syncEntity(…, 8000).
// Call once, from the server branch of main(): it covers every component defined by then, and main()
// runs after the engine is sealed, so that is every component there is.

const LOG_EVERY_MS = 60_000

export function installWriteGuard() {
  const lastLog = new Map<string, number>()
  for (const component of engine.componentsIter()) {
    const name = component.componentName
    component.validateBeforeChange((value) => {
      const now = Date.now()
      if (now - (lastLog.get(name) ?? 0) > LOG_EVERY_MS) {
        lastLog.set(name, now)
        console.log(`[SERVER] refused a client write to ${name} (entity ${value.entity}) from ${value.senderAddress}`)
      }
      return false
    })
  }
}
