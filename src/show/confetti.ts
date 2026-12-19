import {
  engine,
  Entity,
  ParticleSystem,
  PBParticleSystem,
  PBParticleSystem_BlendMode,
  PBParticleSystem_SimulationSpace,
  TextureWrapMode,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { comfort } from '../comfort'
import { FLOOR_Y } from '../venue'
import { feel } from './feel'

// Pause for a Little While, the frenzy at the start and the end (owner, 2026-12-19: over the top,
// in marked contrast with the calm parts): a storm of confetti over the audience and the stage.
// Round 2 (owner, 2026-12-19: the frenzy was a bit too much; a sprite instead of plain colored
// shapes, and less colorful): the pieces are soft four-point sparkles in two warm ranges, gold to
// warm white and rose to peach. 'light' is the tamer final section: under half as many, softer gusts.
// It follows the music: more of it the louder the passage, and a thick gust on every kick.
// When the frenzy stops the pieces in the air go with it, at once (the emitters' particle systems
// are removed, not paused; owner, 2026-11-25, about the spotlights: nothing lingers), and the calm
// part's slow red snow is all that is left.
// With no analysis (mobile, Bevy, silence) it falls at a steady rate.
// Calm visuals: a steady, thinner fall, no gusts.
// At most 400 live particles.

const TEXTURE = 'assets/Images/confetti.png'
const AREA = { x: 64, z: 60, width: 62, depth: 64 } // audience area and the stage front
const HIGH = FLOOR_Y + 17
const RATE = { full: 46, light: 20 } // per emitter
const LIFETIME = 2.6
const FOLLOW_INTERVAL = 0.12
const GUST = 0.3 // seconds a kick's gust lasts

export type ConfettiMode = 'full' | 'light'

const COLORS: [Color4, Color4][] = [
  [Color4.create(1, 0.78, 0.3, 1), Color4.create(1, 0.95, 0.82, 1)], // gold to warm white
  [Color4.create(1, 0.5, 0.55, 1), Color4.create(1, 0.75, 0.55, 1)] // rose to peach
]

const emitters: Entity[] = []
let on = false
let mode: ConfettiMode = 'full'
let sinceFollow = 0
let gust = 0
let shownRate = 0
let textureTurn = 0

// See rain.ts: a particle texture whose first request failed is never asked for again, unless its
// wrap mode changes, so each start swaps between two modes that draw a sprite the same.
function texture() {
  return { src: TEXTURE, wrapMode: textureTurn % 2 === 0 ? TextureWrapMode.TWM_CLAMP : TextureWrapMode.TWM_MIRROR }
}

export function setConfetti(nextMode: ConfettiMode | null) {
  const next = nextMode !== null
  if (nextMode !== null) mode = nextMode
  if (next === on || emitters.length === 0) return
  sinceFollow = 0
  gust = 0
  on = next
  if (on) textureTurn++
  emitters.forEach((e, i) => {
    if (on) ParticleSystem.createOrReplace(e, system(i))
    else ParticleSystem.deleteFrom(e)
  })
  shownRate = RATE[mode]
}

function system(i: number): PBParticleSystem {
  const [from, to] = COLORS[i]
  return {
    active: true,
    rate: RATE[mode],
    maxParticles: 200,
    lifetime: LIFETIME,
    initialSize: { start: 0.3, end: 0.7 },
    initialVelocitySpeed: { start: 2, end: 6 },
    initialColor: { start: from, end: to },
    // Clear all the way down, fading in the last moments above the floor.
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0.5) },
    gravity: 1.6,
    limitVelocity: { speed: 7.5, dampen: 1 },
    additionalForce: Vector3.create(0.5, 0, -0.4),
    texture: texture(),
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(AREA.width, AREA.depth, 3) })
  }
}

function follow(dt: number) {
  if (!on) return
  gust = Math.max(0, gust - dt)
  if (feel.kick > 0 && !comfort.on) gust = GUST
  sinceFollow += dt
  if (sinceFollow < FOLLOW_INTERVAL) return
  sinceFollow = 0
  const level = comfort.on ? 0.6 : feel.heard ? 0.45 + 0.9 * feel.energy + (gust > 0 ? (mode === 'light' ? 0.5 : 0.9) : 0) : 1
  const rate = Math.round(RATE[mode] * level)
  if (Math.abs(rate - shownRate) < 0.08 * RATE[mode]) return
  shownRate = rate
  for (const e of emitters) ParticleSystem.getMutable(e).rate = rate
}

export function setupConfetti() {
  COLORS.forEach(() => {
    const e = engine.addEntity()
    // A box emits along the emitter's forward (+Z): point it down, so the box lies flat over the crowd.
    Transform.create(e, {
      position: Vector3.create(AREA.x, HIGH, AREA.z),
      rotation: Quaternion.lookRotation(Vector3.create(0, -1, 0), Vector3.create(0, 0, 1))
    })
    emitters.push(e)
  })
  engine.addSystem(follow)
}
