import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { calmRate, comfort } from '../comfort'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { feel } from './feel'
import { getSongBeat } from './show'

// Demasiado: the guitarist as a heroic figure (owner, 2026-12-19). Two huge wings of light unfurl
// behind the stage, as if they were the guitarist's own: nine feathers a side, from the upright
// ones beside the screen out to the long primaries and down to the short ones at the bottom.
// Every feather follows one frequency band (it lengthens and brightens while the band sounds), the
// wings open wider as the music swells, and they beat once a bar.
//  'crimson'   riff B: crimson at the shoulder to violet at the tips
//  'electric'  the solo: violet to cyan
//  'fire'      the final build-up: a phoenix's, orange to gold
//  'blaze'     the final note: white-gold, spread as wide as they go
// With no analysis (mobile, Bevy, silence) the feathers breathe slowly and the wings still beat.
// Calm visuals: the feathers swell slowly (feel.ts) and the wings do not beat.

const TEXTURE = 'assets/Images/feather.png' // the root at the bottom, the tip at the top
const FEATHERS = 9 // a side
const ROOT = { x: 3, y: FLOOR_Y + 7, z: 88.6 } // behind the screen, either side of its middle
const FIRST = 16 // degrees from upright: the innermost feather
const STEP = 11.5 // degrees between feathers, wings fully open
const LENGTHS = [24, 33, 41, 47, 50, 46, 39, 31, 23] // metres: the shape of a wing
const WIDTH = 0.17 // of a feather's length
const ALPHA = 0.45
const UNFURL = 2.2 // seconds
const FOLD = 2.5
const DEFAULT_BPM = 140
const MAX_PAINTS = 6

export type WingsMode = 'crimson' | 'electric' | 'fire' | 'blaze'

type ModeDef = { glow: number; spread: number; inner: RGB; outer: RGB }

const MODES: Record<WingsMode, ModeDef> = {
  crimson: { glow: 1.3, spread: 0.85, inner: [1, 0.08, 0.12], outer: [0.65, 0.15, 1] },
  electric: { glow: 1.6, spread: 0.92, inner: [0.55, 0.2, 1], outer: [0.2, 0.9, 1] },
  fire: { glow: 1.5, spread: 0.9, inner: [1, 0.3, 0.05], outer: [1, 0.8, 0.25] },
  blaze: { glow: 2.2, spread: 1, inner: [1, 0.75, 0.35], outer: [1, 0.95, 0.8] }
}

type Feather = {
  entity: Entity
  side: number // -1 left, +1 right
  index: number // 0 innermost
  length: number
  color: RGB
  painted: { color: RGB; glow: number }
}

const feathers: Feather[] = []
const FACE = Quaternion.lookRotation(Vector3.create(0, 0, -1)) // facing the crowd
let mode: WingsMode | null = null
let def: ModeDef = MODES.crimson
let presence = 0
let shown = false
let now = 0
let freeBeat = 0
let spread = 0.3
let paintFrom = 0

export function setWings(next: WingsMode | null) {
  if (next === mode) return
  mode = next
  if (next !== null) def = MODES[next]
}

function paint(f: Feather, glow: number) {
  const tex = Material.Texture.Common({ src: TEXTURE })
  const c = f.color
  Material.setPbrMaterial(f.entity, {
    texture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, ALPHA),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: glow,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
  f.painted = { color: [c[0], c[1], c[2]], glow }
}

function setShown(value: boolean) {
  shown = value
  for (const f of feathers) VisibilityComponent.getMutable(f.entity).visible = value
}

function update(dt: number) {
  now += dt
  presence = mode !== null ? Math.min(1, presence + dt / UNFURL) : Math.max(0, presence - dt / FOLD)
  if (presence === 0) {
    if (shown) setShown(false)
    spread = 0.3
    return
  }
  if (!shown) setShown(true)

  const sb = getSongBeat()
  freeBeat += (dt * (sb?.bpm ?? DEFAULT_BPM)) / 60
  const beatPos = sb?.beat ?? freeBeat
  // The wings open with the music's swell and beat once a bar: down on the 1, back up over it.
  const bar = beatPos / 4 - Math.floor(beatPos / 4)
  const beatDown = comfort.on ? 0 : 0.14 * Math.exp(-bar * 5)
  const grow = presence * presence * (3 - 2 * presence)
  const target = (0.3 + (def.spread - 0.3) * grow) * (0.85 + 0.15 * (feel.heard ? feel.energy : 0.5)) + beatDown
  spread += (target - spread) * Math.min(1, 8 * dt)
  const colorK = Math.min(1, calmRate(2) * dt)

  let paints = 0
  const n = feathers.length
  paintFrom = (paintFrom + 1) % n
  for (let step = 0; step < n; step++) {
    const f = feathers[(paintFrom + step) % n]
    const level = feel.heard ? feel.bands[f.index % 8] : 0.3 + 0.15 * Math.sin(now * 0.7 + f.index * 0.8)
    const length = f.length * (0.72 + 0.4 * level) * (0.25 + 0.75 * grow)
    // A ripple runs out along the wing, so the feathers never move as one.
    const ripple = 1.5 * Math.sin(now * 1.3 - f.index * 0.6)
    const angle = f.side * ((FIRST + f.index * STEP) * spread + ripple)
    const rotation = Quaternion.multiply(FACE, Quaternion.fromAngleAxis(angle, Vector3.Forward()))
    const along = Vector3.rotate(Vector3.Up(), rotation)
    // A plane turned one way around the facing axis leans the other way in the world for one of
    // the two sides: place each wing on the side its feathers lean to.
    const rootX = 64 + Math.sign(along.x || f.side) * ROOT.x
    const tr = Transform.getMutable(f.entity)
    tr.position = Vector3.create(rootX + (along.x * length) / 2, ROOT.y + (along.y * length) / 2, ROOT.z + f.index * 0.04 + (f.side > 0 ? 0.02 : 0))
    tr.rotation = rotation
    tr.scale = Vector3.create(length * WIDTH, length, 1)

    const t = f.index / (FEATHERS - 1)
    for (let c = 0; c < 3; c++) {
      const want = def.inner[c] + (def.outer[c] - def.inner[c]) * t
      f.color[c] += (want - f.color[c]) * colorK
    }
    const glow = def.glow * (0.45 + 1.1 * level)
    const p = f.painted
    const moved =
      Math.abs(glow - p.glow) > 0.12 * def.glow ||
      Math.abs(f.color[0] - p.color[0]) + Math.abs(f.color[1] - p.color[1]) + Math.abs(f.color[2] - p.color[2]) > 0.06
    if (moved && paints < MAX_PAINTS) {
      paints += 1
      paint(f, glow)
    }
  }
}

export function setupWings() {
  for (const side of [-1, 1]) {
    for (let index = 0; index < FEATHERS; index++) {
      const entity = engine.addEntity()
      Transform.create(entity, { position: Vector3.create(64, ROOT.y, ROOT.z), scale: Vector3.Zero() })
      MeshRenderer.setPlane(entity)
      VisibilityComponent.create(entity, { visible: false })
      feathers.push({ entity, side, index, length: LENGTHS[index], color: [1, 0.3, 0.1], painted: { color: [0, 0, 0], glow: -1 } })
    }
  }
  engine.addSystem(update)
}
