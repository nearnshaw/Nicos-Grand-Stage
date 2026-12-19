import { engine, Entity, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, TextureWrapMode, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { FLOOR_Y } from '../venue'
import { feel } from './feel'

// 5 años después: rain over the audience and the stage, one emitter.
//  'soft'   the sad opening: a thin, steady drizzle, pale blue
//  'light'  easing off: fewer drops (also the fade at the end)
//  'heavy'  the sad melody's return, with momentum: dense, faster drops, lit warm by the spots
// Chan Chan's desert storm (another song, another look: cold and grey):
//  'storm'    the storm breaks: a downpour
//  'drizzle'  the stop-time part and the near-silence: thin rain, the storm holding its breath
// Drops are thin streaks on billboards (tools/make-anos-textures.py), so they read as falling lines
// from anywhere in the crowd. They live in world space; switching modes rewrites the emitter's
// rate and look, and turning it off lets the drops in the air finish falling.
// The rain follows the music: it thins in the quiet passages and thickens with every swell
// (feel.energy, the overall loudness against the loudest recent passage). With no analysis it
// falls at its mode's own steady rate.
// At most 700 live particles; no other song's particle systems are on during this song.

const TEXTURE = 'assets/Images/rain-streak.png'
const AREA = { x: 64, z: 60, width: 64, depth: 66 } // audience area and the stage front
const HIGH = FLOOR_Y + 20
const FALL_SPEED = 11 // m/s, terminal
const LIFETIME = 2.1 // seconds: from HIGH to just under the floor at FALL_SPEED

export type RainMode = 'soft' | 'light' | 'heavy' | 'storm' | 'drizzle'

type Look = { rate: number; size: number; color: Color4; speed: number }

const LOOKS: Record<RainMode, Look> = {
  soft: { rate: 160, size: 0.75, color: Color4.create(0.7, 0.8, 1, 0.38), speed: FALL_SPEED },
  light: { rate: 60, size: 0.7, color: Color4.create(0.75, 0.82, 1, 0.3), speed: FALL_SPEED },
  heavy: { rate: 330, size: 1, color: Color4.create(1, 0.88, 0.7, 0.5), speed: FALL_SPEED * 1.25 },
  storm: { rate: 360, size: 1.05, color: Color4.create(0.8, 0.86, 0.95, 0.5), speed: FALL_SPEED * 1.3 },
  drizzle: { rate: 80, size: 0.75, color: Color4.create(0.78, 0.84, 0.95, 0.34), speed: FALL_SPEED }
}

let emitter: Entity | null = null
let mode: RainMode | null = null
const FOLLOW_INTERVAL = 0.25 // seconds between rate updates
const FOLLOW = 0.9 // the rate swings from 55 % in a quiet passage to 145 % on a swell
let sinceFollow = 0
let shownRate = 0

function follow(dt: number) {
  if (emitter === null || mode === null) return
  sinceFollow += dt
  if (sinceFollow < FOLLOW_INTERVAL) return
  sinceFollow = 0
  const rate = Math.round(LOOKS[mode].rate * (feel.heard ? 1 + FOLLOW * (feel.energy - 0.5) : 1))
  if (Math.abs(rate - shownRate) < 0.06 * LOOKS[mode].rate) return
  shownRate = rate
  ParticleSystem.getMutable(emitter).rate = rate
}

// The Explorer asks for a particle texture once, when it first sees it, and never again: if that
// request fails (seen in the published scene, where the drops stayed white quads), nothing retries.
// Changing the wrap mode makes it a new texture to the Explorer, so it asks again. Clamp and mirror
// draw a sprite the same, so each time the rain starts it swaps between them.
let textureTurn = 0
function rainTexture() {
  return { src: TEXTURE, wrapMode: textureTurn % 2 === 0 ? TextureWrapMode.TWM_CLAMP : TextureWrapMode.TWM_MIRROR }
}

export function setRain(next: RainMode | null) {
  if (next === mode || emitter === null) return
  const starting = mode === null
  mode = next
  const ps = ParticleSystem.getMutable(emitter)
  if (starting) {
    textureTurn++
    ps.texture = rainTexture()
  }
  ps.active = mode !== null
  if (mode === null) return
  const look = LOOKS[mode]
  ps.rate = look.rate
  shownRate = look.rate
  ps.initialSize = { start: look.size * 0.8, end: look.size * 1.2 }
  ps.initialColor = { start: look.color, end: Color4.create(look.color.r * 0.85, look.color.g * 0.9, look.color.b, look.color.a * 0.7) }
  ps.limitVelocity = { speed: look.speed, dampen: 1 }
  ps.lifetime = (LIFETIME * FALL_SPEED) / look.speed
}

export function setupRain() {
  emitter = engine.addEntity()
  // A box emits along the emitter's forward (+Z): point it down, so the box lies flat over the crowd.
  Transform.create(emitter, {
    position: Vector3.create(AREA.x, HIGH, AREA.z),
    rotation: Quaternion.lookRotation(Vector3.create(0, -1, 0), Vector3.create(0, 0, 1))
  })
  const look = LOOKS.soft
  ParticleSystem.create(emitter, {
    active: false,
    rate: look.rate,
    maxParticles: 700,
    lifetime: LIFETIME,
    initialSize: { start: look.size * 0.8, end: look.size * 1.2 },
    initialVelocitySpeed: { start: 3, end: 5 },
    initialColor: { start: look.color, end: look.color },
    // Faint high up, so drops never pop into view; clearest at eye level.
    colorOverTime: { start: Color4.create(1, 1, 1, 0.25), end: Color4.create(1, 1, 1, 1) },
    gravity: 2.5,
    limitVelocity: { speed: look.speed, dampen: 1 },
    additionalForce: Vector3.create(0.4, 0, -0.3), // a faint slant toward the audience
    texture: rainTexture(),
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(AREA.width, AREA.depth, 3) })
  })
  engine.addSystem(follow)
}
