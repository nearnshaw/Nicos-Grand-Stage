import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { comfort } from '../comfort'
import { RGB } from '../skyReactive'
import { seededRandom } from './anosPalette'
import { feel } from './feel'

// How Deep Is Your Love: each note a drop on the still sea. Every note heard opens one slow ring
// on the water beside the pier or beyond the stage, which widens and fades over a few seconds.
// Louder notes open wider rings; low notes fall near the pier, high ones further out.
// One subtle layer (owner, 2026-12-19: these songs are chill, less is more).
//  'moon'    the night: few, dim rose-silver, the moon's color on the water
//  'shine'   the choruses: a little more often and brighter
//  'dawn'    first light: pale gold
//  'morning' the sun is up: warm white, bright enough to read on a daylit sea
// With no analysis (mobile, Bevy, silence) a drop falls on its own every few seconds.
// Calm visuals: nothing flashes here; the rings stay as they are.

const TEXTURE = 'assets/Images/ripple-ring.png'
const COUNT = 10
const SURFACE_Y = 0.4 + 0.25 // just over the water (src/sea.ts)
const FLAT = Quaternion.fromEulerDegrees(90, 0, 0)
const ALPHA_STEP = 0.06
const IDLE_GAP = 3.2

// Open water the crowd can see: both sides of the pier, and beyond the stage.
const ZONES = [
  { x0: 6, x1: 33, z0: 30, z1: 112 },
  { x0: 95, x1: 122, z0: 30, z1: 112 },
  { x0: 14, x1: 114, z0: 116, z1: 150 }
]

export type SeaDropsMode = 'moon' | 'shine' | 'dawn' | 'morning'

type ModeDef = { gap: number; life: number; reach: number; glow: number; alpha: number; color: RGB }

const MODES: Record<SeaDropsMode, ModeDef> = {
  moon: { gap: 0.8, life: 4.5, reach: 6, glow: 1.3, alpha: 0.4, color: [1, 0.62, 0.6] },
  shine: { gap: 0.5, life: 4, reach: 7, glow: 1.8, alpha: 0.5, color: [1, 0.72, 0.62] },
  dawn: { gap: 0.5, life: 4, reach: 7.5, glow: 2, alpha: 0.5, color: [1, 0.85, 0.6] },
  morning: { gap: 0.45, life: 3.6, reach: 8, glow: 2.6, alpha: 0.6, color: [1, 0.95, 0.82] }
}

type Drop = { entity: Entity; born: number; life: number; reach: number; glow: number; top: number; color: RGB; alpha: number; on: boolean }

const drops: Drop[] = []
let mode: SeaDropsMode | null = null
let def: ModeDef = MODES.moon
let now = 0
let last = -10
let next = 0
const random = seededRandom(1977)

export function setSeaDrops(to: SeaDropsMode | null) {
  if (to === mode) return
  mode = to
  if (to !== null) def = MODES[to]
}

function paint(d: Drop, alpha: number) {
  d.alpha = alpha
  const tex = Material.Texture.Common({ src: TEXTURE })
  const c = d.color
  Material.setPbrMaterial(d.entity, {
    texture: tex,
    alphaTexture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, alpha),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: d.glow,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

function fall(pitch: number, strength: number) {
  const d = drops[next]
  next = (next + 1) % COUNT
  // Low notes near the pier, high ones further out; beyond the stage about one in three.
  const zone = ZONES[random() < 0.34 ? 2 : random() < 0.5 ? 0 : 1]
  const out = Math.min(1, Math.max(0, pitch + (random() - 0.5) * 0.4))
  const x =
    zone === ZONES[0]
      ? zone.x1 - out * (zone.x1 - zone.x0)
      : zone === ZONES[1]
        ? zone.x0 + out * (zone.x1 - zone.x0)
        : zone.x0 + random() * (zone.x1 - zone.x0)
  const z = zone === ZONES[2] ? zone.z0 + out * (zone.z1 - zone.z0) : zone.z0 + random() * (zone.z1 - zone.z0)
  d.on = true
  d.born = now
  d.life = def.life
  d.reach = def.reach * (0.6 + 0.7 * strength)
  d.glow = def.glow
  d.top = def.alpha
  d.color = def.color
  Transform.getMutable(d.entity).position = Vector3.create(x, SURFACE_Y, z)
  paint(d, d.top)
  VisibilityComponent.getMutable(d.entity).visible = true
}

function update(dt: number) {
  now += dt
  if (mode !== null && now - last >= def.gap) {
    if (feel.heard) {
      if (feel.note > 0) {
        last = now
        fall(feel.pitch, feel.note)
      }
    } else if (now - last >= IDLE_GAP) {
      last = now
      fall(random(), 0.5)
    }
  }
  for (const d of drops) {
    if (!d.on) continue
    const k = (now - d.born) / d.life
    if (k >= 1) {
      d.on = false
      VisibilityComponent.getMutable(d.entity).visible = false
      continue
    }
    // Widening fast at first, then slowing, as a ring on water does.
    const size = 2 * d.reach * (0.08 + 0.92 * (1 - (1 - k) * (1 - k)))
    Transform.getMutable(d.entity).scale = Vector3.create(size, size, 1)
    const alpha = d.top * (1 - k) * (comfort.on ? 0.8 : 1)
    if (Math.abs(alpha - d.alpha) >= ALPHA_STEP) paint(d, alpha)
  }
}

export function setupSeaDrops() {
  for (let i = 0; i < COUNT; i++) {
    const entity = engine.addEntity()
    Transform.create(entity, { position: Vector3.create(20, SURFACE_Y, 60), rotation: FLAT, scale: Vector3.Zero() })
    MeshRenderer.setPlane(entity)
    VisibilityComponent.create(entity, { visible: false })
    drops.push({ entity, born: 0, life: 1, reach: 1, glow: 1, top: 0.5, color: MODES.moon.color, alpha: 0, on: false })
  }
  engine.addSystem(update)
}
