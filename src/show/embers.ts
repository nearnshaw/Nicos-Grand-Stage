import { engine, Entity, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, Transform } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { FLOOR_Y } from '../venue'

// Pause for a Little While: soft red particles over the audience and the stage, one emitter.
//  'embers-fall'   they drift down like snow from a layer high above
//  'embers-rise'   the build-ups: they float slowly upward from the ground, and the ones already
//                  falling slow down, stop and rise with them
//  'embers-drift'  more momentum: they also drift toward the audience, a little faster
// The particles live in world space, so moving the emitter between the high and the low layer never
// drags the ones already in the air. The sprite is a soft disc (tools/make-pause-textures.py).
// At most 600 live particles; the Membrane's systems (970) are never on during this song.

const TEXTURE = 'assets/Images/soft-dot.png'
const AREA = { x: 64, z: 60, width: 60, depth: 64 } // audience area and the stage front
const HIGH = FLOOR_Y + 24 // falling particles start here
const LOW = FLOOR_Y + 0.6 // rising particles start here
const RATE = 26
const LIFETIME = 22

type Mode = 'off' | 'fall' | 'rise'

let mode: Mode = 'off'
let drift = false
let emitter: Entity | null = null
let written = ''

function write() {
  if (emitter === null) return
  const key = `${mode}|${drift}`
  if (key === written) return
  written = key
  const ps = ParticleSystem.getMutable(emitter)
  ps.active = mode !== 'off'
  if (mode === 'off') return // the live ones finish their lives as they are
  const rising = mode === 'rise'
  Transform.getMutable(emitter).position = Vector3.create(AREA.x, rising ? LOW : HIGH, AREA.z)
  // Gravity applies to every live particle, so flipping it turns the falling snow around.
  ps.gravity = rising ? -0.03 : drift ? 0.06 : 0.04
  ps.limitVelocity = { speed: rising ? 0.75 : drift ? 1.8 : 1.1, dampen: 1 }
  ps.additionalForce = drift && !rising ? Vector3.create(0, 0, -0.25) : Vector3.Zero()
}

export function setEmbers(fall: boolean, rise: boolean, driftOn: boolean) {
  mode = rise ? 'rise' : fall ? 'fall' : 'off'
  drift = driftOn
  write()
}

export function setupEmbers() {
  emitter = engine.addEntity()
  Transform.create(emitter, { position: Vector3.create(AREA.x, HIGH, AREA.z) })
  ParticleSystem.create(emitter, {
    active: false,
    rate: RATE,
    maxParticles: 600,
    lifetime: LIFETIME,
    initialSize: { start: 0.25, end: 0.6 },
    sizeOverTime: { start: 1, end: 0.6 },
    initialVelocitySpeed: { start: 0.05, end: 0.2 },
    initialColor: { start: Color4.create(0.85, 0.04, 0.08, 0.9), end: Color4.create(1, 0.22, 0.14, 0.75) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    gravity: 0.04,
    limitVelocity: { speed: 1.1, dampen: 1 },
    texture: { src: TEXTURE },
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(AREA.width, 1, AREA.depth) })
  })
}
