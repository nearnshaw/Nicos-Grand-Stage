import { engine, Entity, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { FLOOR_Y } from '../venue'

// Demasiado's soft passages: autumn leaves drifting down over the audience and the stage, one
// emitter. Leaves are flat (not billboards) and tumble as they fall, tinted from straw yellow
// through orange to rust (tools/make-demasiado-textures.py draws a pale leaf for the tint).
// At most 260 live leaves; the other song's particle systems are never on during this song.

const TEXTURE = 'assets/Images/leaf.png'
const AREA = { x: 64, z: 62, width: 64, depth: 60 } // audience area and the stage front
const HIGH = FLOOR_Y + 22

let emitter: Entity | null = null
let on = false

export function setLeaves(value: boolean) {
  if (value === on || emitter === null) return
  on = value
  ParticleSystem.getMutable(emitter).active = on // the ones in the air finish falling
}

export function setupLeaves() {
  emitter = engine.addEntity()
  Transform.create(emitter, { position: Vector3.create(AREA.x, HIGH, AREA.z) })
  ParticleSystem.create(emitter, {
    active: false,
    rate: 13,
    maxParticles: 260,
    lifetime: 20,
    initialSize: { start: 0.35, end: 0.6 },
    sizeOverTime: { start: 1, end: 0.9 },
    initialVelocitySpeed: { start: 0.05, end: 0.3 },
    initialColor: { start: Color4.create(1, 0.78, 0.25, 1), end: Color4.create(0.75, 0.22, 0.06, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.8, 0.7, 0.6, 0) },
    gravity: 0.04,
    limitVelocity: { speed: 1.3, dampen: 1 },
    additionalForce: Vector3.create(0.06, 0, -0.05), // a faint breeze toward the audience
    billboard: false,
    initialRotation: Quaternion.fromEulerDegrees(30, 60, 0),
    rotationOverTime: Quaternion.fromEulerDegrees(40, 25, 70),
    texture: { src: TEXTURE },
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(AREA.width, 1, AREA.depth) })
  })
}
