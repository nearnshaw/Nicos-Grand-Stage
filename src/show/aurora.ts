import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { feel } from './feel'

// Pause for a Little While, the calm parts (owner, 2026-12-19: very soothing, a marked contrast
// with the over-the-top start and end). Nine tall curtains of light hang in the dusk sky beyond the
// stage and round to both sides, like a slow aurora. Each one breathes with one frequency band and
// with the music's overall swell, following them slowly, so nothing here ever lands on a hit:
// the curtains only brighten, stretch and drift.
//  'calm'  the calm sunset: rose, violet and peach, dim
//  'flow'  more momentum: a little brighter, drifting faster, a touch of teal
//  'rise'  the build-ups: the curtains stretch upward and brighten over the build
// They come in over several seconds and go out in half a second, so the frenzy cuts them off.
// With no analysis (mobile, Bevy, silence) they breathe slowly on their own.
// Calm visuals: nothing to change, they never move faster than a slow swell.

const TEXTURE = 'assets/Images/aurora-curtain.png' // bright near the bottom, fading upward
const CURTAINS = 9
const VIEWER = Vector3.create(64, FLOOR_Y + 1.7, 58) // the middle of the crowd
const RADIUS = 104 // metres from the crowd to the nearest curtain
const SPREAD = 80 // degrees to each side of straight behind the stage
const WIDTH = 40
const HEIGHT = 46
const BOTTOM = FLOOR_Y + 13 // above the screen and the trees
const FADE_IN = 6 // seconds
const FADE_OUT = 0.5
const FOLLOW = 0.9 // per second: how fast a curtain follows the music
const MAX_PAINTS = 3
const RISE_TIME = 12 // seconds over which 'rise' stretches the curtains
// The bands a guitar and a pad live in, so the quiet parts still move.
const BANDS = [2, 3, 1, 4, 2, 5, 3, 1, 4]

export type AuroraMode = 'calm' | 'flow' | 'rise'

type ModeDef = { alpha: number; glow: number; drift: number; palette: RGB[] }

const ROSE: RGB = [1, 0.45, 0.55]
const VIOLET: RGB = [0.62, 0.42, 1]
const PEACH: RGB = [1, 0.66, 0.42]
const TEAL: RGB = [0.35, 0.85, 0.8]

const MODES: Record<AuroraMode, ModeDef> = {
  calm: { alpha: 0.2, glow: 0.7, drift: 1, palette: [ROSE, VIOLET, PEACH] },
  flow: { alpha: 0.26, glow: 0.95, drift: 1.7, palette: [ROSE, TEAL, VIOLET, PEACH] },
  rise: { alpha: 0.34, glow: 1.4, drift: 1.3, palette: [PEACH, ROSE, VIOLET] }
}

type Curtain = {
  entity: Entity
  home: Vector3
  tangent: Vector3
  rotation: Quaternion
  band: number
  phase: number
  rate: number
  level: number
  painted: { color: RGB; alpha: number; glow: number }
}

const curtains: Curtain[] = []
let mode: AuroraMode | null = null
let def: ModeDef = MODES.calm
let presence = 0
let shown = false
let now = 0
let modeTime = 0
let stretch = 0
let paintFrom = 0

export function setAurora(next: AuroraMode | null) {
  if (next === mode) return
  mode = next
  if (next === null) return
  def = MODES[next]
  modeTime = now
}

function paint(c: Curtain, color: RGB, alpha: number, glow: number) {
  const tex = Material.Texture.Common({ src: TEXTURE })
  Material.setPbrMaterial(c.entity, {
    texture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(color[0] * 0.5, color[1] * 0.5, color[2] * 0.5, alpha),
    emissiveColor: Color3.create(color[0], color[1], color[2]),
    emissiveIntensity: glow,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
  c.painted = { color, alpha, glow }
}

function setShown(value: boolean) {
  shown = value
  for (const c of curtains) VisibilityComponent.getMutable(c.entity).visible = value
}

function update(dt: number) {
  now += dt
  presence = mode !== null ? Math.min(1, presence + dt / FADE_IN) : Math.max(0, presence - dt / FADE_OUT)
  if (presence === 0) {
    if (shown) setShown(false)
    stretch = 0
    return
  }
  if (!shown) setShown(true)

  const grow = presence * presence * (3 - 2 * presence)
  const stretchTarget = mode === 'rise' ? Math.min(1, (now - modeTime) / RISE_TIME) : 0
  stretch += (stretchTarget - stretch) * Math.min(1, 0.8 * dt)

  let paints = 0
  paintFrom = (paintFrom + 1) % CURTAINS
  for (let step = 0; step < CURTAINS; step++) {
    const i = (paintFrom + step) % CURTAINS
    const c = curtains[i]
    const t = now * 0.11 * def.drift * c.rate + c.phase
    const target = feel.heard ? 0.55 * feel.bands[c.band] + 0.45 * feel.energy : 0.35 + 0.2 * Math.sin(now * 0.35 * c.rate + c.phase)
    c.level += (target - c.level) * Math.min(1, FOLLOW * dt)

    const height = HEIGHT * (0.85 + 0.3 * c.level + 0.45 * stretch)
    const width = WIDTH * (1 + 0.14 * Math.sin(t * 1.7))
    const slide = 7 * Math.sin(t)
    const tr = Transform.getMutable(c.entity)
    tr.position = Vector3.create(c.home.x + c.tangent.x * slide, BOTTOM + height / 2, c.home.z + c.tangent.z * slide)
    tr.rotation = Quaternion.multiply(c.rotation, Quaternion.fromAngleAxis(3.5 * Math.sin(t * 0.8 + 1), Vector3.Forward()))
    tr.scale = Vector3.create(width, height, 1)

    // Its color wanders between two neighbours of the palette.
    const p = def.palette
    const a = p[i % p.length]
    const b = p[(i + 1) % p.length]
    const k = 0.5 + 0.5 * Math.sin(t * 0.6 + i)
    const color: RGB = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
    const alpha = def.alpha * (0.45 + 0.75 * c.level + 0.25 * stretch) * grow
    const glow = def.glow * (0.5 + 0.9 * c.level + 0.4 * stretch)
    const was = c.painted
    const moved =
      Math.abs(alpha - was.alpha) > 0.012 ||
      Math.abs(glow - was.glow) > 0.08 ||
      Math.abs(color[0] - was.color[0]) + Math.abs(color[1] - was.color[1]) + Math.abs(color[2] - was.color[2]) > 0.05
    if (moved && paints < MAX_PAINTS) {
      paints += 1
      paint(c, color, alpha, glow)
    }
  }
}

export function setupAurora() {
  for (let i = 0; i < CURTAINS; i++) {
    const azimuth = ((-SPREAD + (i * 2 * SPREAD) / (CURTAINS - 1)) * Math.PI) / 180 // 0 = straight behind the stage
    // Every other curtain a little further out, so neighbours overlap without sharing a depth.
    const radius = RADIUS + (i % 2) * 9 + i * 0.7
    const home = Vector3.create(VIEWER.x + Math.sin(azimuth) * radius, BOTTOM + HEIGHT / 2, VIEWER.z + Math.cos(azimuth) * radius)
    const toViewer = Vector3.normalize(Vector3.create(VIEWER.x - home.x, 0, VIEWER.z - home.z))
    const entity = engine.addEntity()
    Transform.create(entity, { position: home, scale: Vector3.Zero() })
    MeshRenderer.setPlane(entity)
    VisibilityComponent.create(entity, { visible: false })
    curtains.push({
      entity,
      home,
      tangent: Vector3.create(Math.cos(azimuth), 0, -Math.sin(azimuth)),
      rotation: Quaternion.lookRotation(toViewer),
      band: BANDS[i],
      phase: i * 1.9,
      rate: 0.75 + ((i * 5) % 4) * 0.17,
      level: 0.3,
      painted: { color: [0, 0, 0], alpha: -1, glow: -1 }
    })
  }
  engine.addSystem(update)
}
