import { engine, Entity, Material, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { calmRate } from '../comfort'
import { feel } from './feel'

// The speakers of the two giant amp stacks beside the stage move with the deep notes (owner,
// 2026-12-19: in every song, very subtle). Always on: it is part of the stage, not an effect.
//
// The cones in the stage model (tools/stage/build_stage.py, amp_cab) are baked into one mesh and
// cannot move, so each of the sixteen gets a cone and a dust cap made here, just in front of the
// model's own and covering them, as children of the tower's entity (they follow it if it is moved
// in the editor). With the bass (feel.bass: sub-bass and bass against their own recent peak) each
// cone pushes out and widens and its dust cap swells (round 2, owner: the first amounts could
// only be seen from right in front of the stack; it must read from the back of the audience area). At rest they sit still, so
// with no analysis (mobile, Bevy, silence) the stacks look as they always did.
// They fall back twice as fast as feel.bass does (owner, 2026-12-19: shrinking looked too damped;
// half as much), so they follow the unsmoothed level at their own rates.
// Calm visuals: they swell slowly (calmRate).
// The numbers below are the model's, for S = 6: keep them in step with the build script.

const TOWERS = ['Amp Tower Left', 'Amp Tower Right'] // the editor's names
const CAB_HEIGHT = 4.5
const GRILLE = { width: 4.066, height: 3.87 } // the cloth the cones sit on
const FRONT = -1.2 // local z just in front of the model's own cones (the stack faces -z)
const CONE_RADIUS = 0.774
const CAP_RADIUS = 0.271
const THICKNESS = 0.02
const PUSH = 0.128 // metres a cone moves out on the loudest bass
const CONE_SWELL = 0.056 // share of its radius
const CAP_SWELL = 0.32 // all three 20 % down from round 2 (owner, 2026-12-19: a tad less)
const RISE = 16 // per second
const FALL = 6 // feel.bass falls at 3
const STEP = 0.02 // the level must move this much before the cones are moved again

type Cone = { cone: Entity; cap: Entity; x: number; y: number }

const cones: Cone[] = []
let shownLevel = 0
let level = 0
let pending = true

// A disc facing the audience: a cylinder's axis is its local Y, laid along the tower's Z.
const FACING = Quaternion.fromEulerDegrees(90, 0, 0)

function disc(parent: Entity, color: Color4): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, rotation: FACING })
  MeshRenderer.setCylinder(e)
  Material.setPbrMaterial(e, { albedoColor: color, roughness: 0.8, metallic: 0, castShadows: false })
  return e
}

function place(level: number) {
  for (const c of cones) {
    const cone = Transform.getMutable(c.cone)
    const coneSize = CONE_RADIUS * 2 * (1 + CONE_SWELL * level)
    cone.position = Vector3.create(c.x, c.y, FRONT - PUSH * level)
    cone.scale = Vector3.create(coneSize, THICKNESS, coneSize)
    const cap = Transform.getMutable(c.cap)
    const capSize = CAP_RADIUS * 2 * (1 + CAP_SWELL * level)
    cap.position = Vector3.create(c.x, c.y, FRONT - THICKNESS - PUSH * level)
    cap.scale = Vector3.create(capSize, THICKNESS, capSize)
  }
  shownLevel = level
}

// The towers are the editor's entities: they may not be there on the first frames.
function build(): boolean {
  const towers = TOWERS.map((name) => engine.getEntityOrNullByName(name))
  if (towers.some((t) => t === null)) return false
  for (const tower of towers) {
    for (const cab of [0, 1]) {
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          cones.push({
            cone: disc(tower as Entity, Color4.create(0.2, 0.17, 0.13, 1)),
            cap: disc(tower as Entity, Color4.create(0.06, 0.06, 0.06, 1)),
            x: sx * GRILLE.width * 0.24,
            y: cab * CAB_HEIGHT + CAB_HEIGHT / 2 + sy * GRILLE.height * 0.24
          })
        }
      }
    }
  }
  place(0)
  return true
}

function update(dt: number) {
  if (pending) {
    if (!build()) return
    pending = false
  }
  const target = feel.heard ? feel.bassNow : 0
  level += (target - level) * Math.min(1, calmRate(target > level ? RISE : FALL) * dt)
  if (Math.abs(level - shownLevel) < STEP) return
  place(level)
}

export function setupSpeakerCones() {
  engine.addSystem(update)
}
