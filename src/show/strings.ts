import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { calmRate, comfort } from '../comfort'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { feel } from './feel'

// Demasiado: six giant guitar strings stretched over the crowd, from the lighting bar above the
// screen to high behind the audience, fanning out like the strings of a guitar seen from the
// bridge. Each string vibrates with one frequency band (the low E on the sub-bass, up to the high
// E on the upper mids): a vibrating string blurs into a spindle, so its width is the band's level.
// A note heard in the music also plucks the string nearest its pitch, and a kick plucks the low E.
// In the first riffs and again from the bigger riff B to the end (owner, 2026-12-19: liked, for
// part of the song).
//  'soft'      thin amber strings, barely moving (panel only)
//  'fire'      the riffs and build-ups: orange to gold, vibrating wide
//  'epic'      under the rising planet: royal blue to gold, slower and wider
//  'crimson'   riff B: crimson to violet
//  'electric'  the solo: violet to cyan, the widest
//  'ember'     the near-silence: dim red, almost still
//  'blaze'     the final note: white-gold, everything ringing
// With no analysis (mobile, Bevy, silence) the strings hum faintly, each at its own slow pace.
// Calm visuals: the strings swell slowly (feel.ts) and are not plucked.

const BLUR_TEXTURE = 'assets/Images/string-blur.png'
const CORE_TEXTURE = 'assets/Images/glow-line.png'
const STRINGS = 6
const NUT = { y: FLOOR_Y + 15.5, z: 84, spacing: 1.2 } // above the screen
const BRIDGE = { y: FLOOR_Y + 34, z: 14, spacing: 9 } // high behind the crowd
const FADE_IN = 2 // seconds
const FADE_OUT = 2.5
const PLUCK_DECAY = 2.5 // per second
const MAX_PAINTS = 4

export type StringsMode = 'soft' | 'fire' | 'epic' | 'crimson' | 'electric' | 'ember' | 'blaze'

type ModeDef = {
  swing: number // metres a fully sounding low E blurs across (the high E half of it)
  glow: number
  low: RGB // the low E's color
  high: RGB // the high E's
  colorRate: number // per second
}

const MODES: Record<StringsMode, ModeDef> = {
  soft: { swing: 1.6, glow: 0.7, low: [1, 0.6, 0.2], high: [1, 0.8, 0.5], colorRate: 0.5 },
  fire: { swing: 4.5, glow: 1.6, low: [1, 0.3, 0.05], high: [1, 0.8, 0.25], colorRate: 2 },
  epic: { swing: 5, glow: 1.5, low: [0.2, 0.35, 1], high: [1, 0.8, 0.3], colorRate: 0.6 },
  crimson: { swing: 5, glow: 1.7, low: [1, 0.08, 0.12], high: [0.7, 0.15, 1], colorRate: 2 },
  electric: { swing: 6, glow: 2, low: [0.55, 0.2, 1], high: [0.2, 0.9, 1], colorRate: 2 },
  ember: { swing: 1.2, glow: 0.5, low: [0.8, 0.15, 0.05], high: [0.9, 0.35, 0.1], colorRate: 1 },
  blaze: { swing: 7, glow: 2.6, low: [1, 0.75, 0.35], high: [1, 0.95, 0.8], colorRate: 6 }
}

type GuitarString = {
  blurs: Entity[] // two crossed planes, so the spindle shows from below and from the side
  cores: Entity[]
  nut: Vector3 // the end above the screen
  bridge: Vector3 // the end behind the crowd
  length: number
  thickness: number // of the core, metres
  pluck: number // 0..1, decays
  color: RGB
  painted: { color: RGB; glow: number }
}

const strings: GuitarString[] = []
let mode: StringsMode | null = null
let def: ModeDef = MODES.soft
let presence = 0
let shown = false
let now = 0
let paintFrom = 0

export function setStrings(next: StringsMode | null) {
  if (next === mode) return
  mode = next
  if (next !== null) def = MODES[next]
}

function material(texture: string, c: RGB, alpha: number, glow: number) {
  const tex = Material.Texture.Common({ src: texture })
  return {
    texture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, alpha),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: glow,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  }
}

function paint(s: GuitarString, glow: number) {
  for (const e of s.blurs) Material.setPbrMaterial(e, material(BLUR_TEXTURE, s.color, 0.3, glow * 0.6))
  for (const e of s.cores) Material.setPbrMaterial(e, material(CORE_TEXTURE, s.color, 0.9, glow * 1.4))
  s.painted = { color: [s.color[0], s.color[1], s.color[2]], glow }
}

function setShown(value: boolean) {
  shown = value
  for (const s of strings) for (const e of [...s.blurs, ...s.cores]) VisibilityComponent.getMutable(e).visible = value
}

function update(dt: number) {
  now += dt
  presence = mode !== null ? Math.min(1, presence + dt / FADE_IN) : Math.max(0, presence - dt / FADE_OUT)
  if (presence === 0) {
    if (shown) setShown(false)
    return
  }
  if (!shown) setShown(true)

  // A note plucks the string nearest its pitch; a kick plucks the low E.
  if (!comfort.on) {
    if (feel.note > 0) {
      const s = strings[Math.max(1, Math.min(STRINGS - 1, Math.round(1 + feel.pitch * (STRINGS - 2))))]
      s.pluck = Math.max(s.pluck, feel.note)
    }
    if (feel.kick > 0) strings[0].pluck = Math.max(strings[0].pluck, feel.kick)
  }

  const grow = presence * presence * (3 - 2 * presence)
  const colorK = Math.min(1, calmRate(def.colorRate) * dt)
  let paints = 0
  paintFrom = (paintFrom + 1) % STRINGS
  for (let step = 0; step < STRINGS; step++) {
    const i = (paintFrom + step) % STRINGS
    const s = strings[i]
    s.pluck = Math.max(0, s.pluck - PLUCK_DECAY * dt)
    const level = feel.heard ? Math.min(1, feel.bands[i] + 0.6 * s.pluck) : 0.1 + 0.06 * Math.sin(now * (0.5 + 0.13 * i) + i)
    // The low E swings twice as wide as the high E.
    const width = s.thickness + def.swing * (1 - (0.5 * i) / (STRINGS - 1)) * level
    // The strings grow out from the stage as they appear.
    const length = s.length * grow
    const middle = Vector3.lerp(s.nut, s.bridge, grow / 2)
    for (let p = 0; p < 2; p++) {
      const blur = Transform.getMutable(s.blurs[p])
      blur.position = middle
      blur.scale = Vector3.create(width, length, 1)
      const core = Transform.getMutable(s.cores[p])
      core.position = middle
      core.scale = Vector3.create(s.thickness * (1 + 0.6 * level), length, 1)
    }

    const t = i / (STRINGS - 1)
    for (let c = 0; c < 3; c++) {
      const target = def.low[c] + (def.high[c] - def.low[c]) * t
      s.color[c] += (target - s.color[c]) * colorK
    }
    const glow = def.glow * (0.45 + 1.1 * level)
    const pt = s.painted
    const moved =
      Math.abs(glow - pt.glow) > 0.12 * def.glow ||
      Math.abs(s.color[0] - pt.color[0]) + Math.abs(s.color[1] - pt.color[1]) + Math.abs(s.color[2] - pt.color[2]) > 0.06
    if (moved && paints < MAX_PAINTS) {
      paints += 1
      paint(s, glow)
    }
  }
}

function createPlane(position: Vector3, rotation: Quaternion): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position, rotation, scale: Vector3.Zero() })
  MeshRenderer.setPlane(e)
  VisibilityComponent.create(e, { visible: false })
  return e
}

export function setupStrings() {
  for (let i = 0; i < STRINGS; i++) {
    const side = i - (STRINGS - 1) / 2
    const nut = Vector3.create(64 + side * NUT.spacing, NUT.y, NUT.z)
    const bridge = Vector3.create(64 + side * BRIDGE.spacing, BRIDGE.y, BRIDGE.z)
    const along = Vector3.normalize(Vector3.subtract(bridge, nut))
    // A plane's length is its +Y: one plane facing up and down, one facing sideways.
    const sideways = Vector3.normalize(Vector3.cross(along, Vector3.Up()))
    const upward = Vector3.normalize(Vector3.cross(sideways, along))
    const rotations = [Quaternion.lookRotation(upward, along), Quaternion.lookRotation(sideways, along)]
    const color: RGB = [1, 0.6, 0.2]
    strings.push({
      blurs: rotations.map((r) => createPlane(nut, r)),
      cores: rotations.map((r) => createPlane(nut, r)),
      nut,
      bridge,
      length: Vector3.distance(nut, bridge),
      thickness: 0.4 - 0.04 * i,
      pluck: 0,
      color,
      painted: { color: [0, 0, 0], glow: -1 }
    })
  }
  engine.addSystem(update)
}
