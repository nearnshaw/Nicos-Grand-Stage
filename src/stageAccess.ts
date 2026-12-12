import { engine, MeshCollider, Transform } from '@dcl/sdk/ecs'
import { movePlayerTo } from '~system/RestrictedActions'
import { isLocalPerformer, localAddress } from './sceneWearables'

// Only the performer may go on stage (owner, 2026-12-12). The "Stage Blocker" entity in the scene
// (an invisible box collider over the stage deck and its steps, set up in the Creator Hub) blocks
// everyone; on the performer's client this removes its collider, so the performer walks through.
// Colliders are each client's own, so a player who still ends up on the deck (a modified client, a
// teleport, a jump from above) is moved back to the front of the stage.

const BLOCKER = 'Stage Blocker'

// The stage deck in scene coordinates: stage-platform.glb (24 m wide, 6 m deep, top 1.02 m above
// the venue floor) inside the Stage group at (56, 2, 71), at (8, 0, 9) in it.
const DECK = { x0: 52, x1: 76, z0: 80, z1: 86, yAbove: 2.6 }
const FRONT_OF_STAGE = { x: 64, y: 2.5, z: 74 }
const LOOK_AT = { x: 64, y: 6, z: 86 }
const MOVE_GAP_MS = 2000

export function setupStageAccess() {
  let decided = false
  let lastMove = 0
  engine.addSystem(() => {
    if (localAddress() === undefined) return // wait for the Explorer to report who this is
    const performer = isLocalPerformer()

    if (!decided) {
      const blocker = engine.getEntityOrNullByName(BLOCKER)
      if (blocker === null) return
      decided = true
      if (performer) MeshCollider.deleteFrom(blocker)
    }
    if (performer) return

    const p = Transform.getOrNull(engine.PlayerEntity)?.position
    if (!p) return
    const onDeck = p.x > DECK.x0 && p.x < DECK.x1 && p.z > DECK.z0 && p.z < DECK.z1 && p.y > DECK.yAbove
    if (!onDeck || Date.now() - lastMove < MOVE_GAP_MS) return
    lastMove = Date.now()
    void movePlayerTo({ newRelativePosition: FRONT_OF_STAGE, cameraTarget: LOOK_AT })
  })
}
