import { engine, Entity, Material, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { RGB } from '../skyReactive'

// The moving lights on the stage structure. The stage models (tools/stage/build_stage.py) carry
// only the fixed half of each fixture, a yoke on the truss or on the deck. The head itself is made
// here as a child of the light's pivot, so the can turns with its beam and its lens shows the
// beam's color. Mounts are listed where each light is defined (spots.ts, lunaSpots.ts) and must
// match the yokes in the models: the build script prints them.

const BODY_RADIUS = 0.24
const BODY_LENGTH = 0.62
const LENS_RADIUS = 0.2
const IDLE_COLOR: RGB = [1, 0.64, 0.32] // warm, as the fixed cans in the models
const IDLE_GLOW = 0.6

export type FixtureHead = { lens: Entity }

// Adds a head to `pivot`, pointing along the pivot's local +Z (the way its light and beams point).
export function createFixtureHead(pivot: Entity): FixtureHead {
  const body = engine.addEntity()
  // A cylinder's axis is its local Y: lay it along the pivot's Z.
  const along = Quaternion.fromEulerDegrees(90, 0, 0)
  Transform.create(body, {
    parent: pivot,
    rotation: along,
    scale: Vector3.create(BODY_RADIUS * 2, BODY_LENGTH, BODY_RADIUS * 2)
  })
  MeshRenderer.setCylinder(body)
  Material.setPbrMaterial(body, { albedoColor: Color4.create(0.05, 0.05, 0.055, 1), roughness: 0.6, metallic: 0.3 })
  const lens = engine.addEntity()
  Transform.create(lens, {
    parent: pivot,
    position: Vector3.create(0, 0, BODY_LENGTH / 2 + 0.012),
    rotation: along,
    scale: Vector3.create(LENS_RADIUS * 2, 0.02, LENS_RADIUS * 2)
  })
  MeshRenderer.setCylinder(lens)
  const head = { lens }
  setFixtureLens(head, null)
  return head
}

// The lens glows in the beam's color while its light is on; `null` is the idle warm glow.
export function setFixtureLens(head: FixtureHead, color: RGB | null, glow = 4) {
  const c = color ?? IDLE_COLOR
  Material.setPbrMaterial(head.lens, {
    albedoColor: Color4.create(c[0], c[1], c[2], 1),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: color === null ? IDLE_GLOW : glow,
    roughness: 0.4,
    metallic: 0,
    castShadows: false
  })
}
