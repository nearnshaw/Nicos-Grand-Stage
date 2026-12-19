import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { comfort } from '../comfort'
import { findPerformer } from '../sceneWearables'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { feel } from './feel'
import { getSongBeat } from './show'

// Demasiado: the guitarist as a heroic figure (owner, 2026-12-19). In the solo and on the final
// note a pillar of light stands on the guitarist, from the stage up into the sky, and follows them
// around the deck. Its width and brightness are the lead guitar's bands (the upper mids), so it
// swells with every phrase; every note heard sends a ring of light climbing up it.
//  'electric'  the solo: violet-white, cyan rings
//  'blaze'     the final note: white-gold, wider
// With the performer away it stands on the middle of the stage. With no analysis (mobile, Bevy,
// silence) it holds a steady width and a ring climbs on every beat.
// Calm visuals: it swells slowly (feel.ts), at most one ring a second, half as bright.

const BEAM_TEXTURE = 'assets/Images/hero-beam.png' // solid at the bottom, fading toward the top
const RING_TEXTURE = 'assets/Images/shock-ring.png'
const STAGE = { x: 64, y: FLOOR_Y + 1, z: 83 } // the middle of the deck
const DECK = { x0: 52, x1: 76, z0: 80, z1: 86 }
const HEIGHT = 95
const RINGS = 6
const RING_CLIMB = 42 // metres
const RING_TIME = 1.5 // seconds
const RING_GAP = 0.22
const FADE = 1.2
const PAINT_INTERVAL = 0.1

export type HeroMode = 'electric' | 'blaze'

type ModeDef = { width: number; glow: number; beam: RGB; ring: RGB }

const MODES: Record<HeroMode, ModeDef> = {
  electric: { width: 1, glow: 1.6, beam: [0.75, 0.6, 1], ring: [0.3, 0.9, 1] },
  blaze: { width: 1.6, glow: 2.4, beam: [1, 0.9, 0.7], ring: [1, 0.75, 0.3] }
}

type Ring = { entity: Entity; age: number; live: boolean; strength: number }

const beams: Entity[] = []
const rings: Ring[] = []
let mode: HeroMode | null = null
let def: ModeDef = MODES.electric
let presence = 0
let shown = false
let now = 0
let lastRing = -10
let lastBeat: number | null = null
let sincePaint = PAINT_INTERVAL
let beamGlow = -1
const at = Vector3.create(STAGE.x, STAGE.y, STAGE.z)

export function setHeroLight(next: HeroMode | null) {
  if (next === mode) return
  mode = next
  if (next === null) return
  def = MODES[next]
  beamGlow = -1
}

function material(texture: string, c: RGB, alpha: number, glow: number) {
  const tex = Material.Texture.Common({ src: texture })
  return {
    texture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, alpha),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: comfort.on ? glow * 0.5 : glow,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  }
}

function launchRing(strength: number) {
  if (now - lastRing < (comfort.on ? 1 : RING_GAP)) return
  lastRing = now
  let ring = rings[0]
  for (const r of rings) {
    if (!r.live) {
      ring = r
      break
    }
    if (r.age > ring.age) ring = r
  }
  ring.age = 0
  ring.live = true
  ring.strength = strength
  VisibilityComponent.getMutable(ring.entity).visible = true
}

function update(dt: number) {
  now += dt
  presence = mode !== null ? Math.min(1, presence + dt / FADE) : Math.max(0, presence - dt / FADE)
  if (presence === 0) {
    if (shown) {
      shown = false
      for (const e of beams) VisibilityComponent.getMutable(e).visible = false
      for (const r of rings) {
        r.live = false
        VisibilityComponent.getMutable(r.entity).visible = false
      }
    }
    lastBeat = null
    return
  }
  if (!shown) {
    shown = true
    for (const e of beams) VisibilityComponent.getMutable(e).visible = true
  }

  // Follow the guitarist around the deck.
  const performer = findPerformer()
  const p = performer === null ? null : (Transform.getOrNull(performer)?.position ?? null)
  const onDeck = p !== null && p.x > DECK.x0 && p.x < DECK.x1 && p.z > DECK.z0 && p.z < DECK.z1
  const k = Math.min(1, 4 * dt)
  at.x += ((onDeck ? p!.x : STAGE.x) - at.x) * k
  at.z += ((onDeck ? p!.z : STAGE.z) - at.z) * k

  // The lead guitar: the upper mids.
  const lead = feel.heard ? Math.max(feel.bands[3], feel.bands[4], feel.bands[5]) : 0.4
  const width = def.width * (1.6 + 4.5 * lead) * presence
  const height = HEIGHT * presence
  for (const e of beams) {
    const tr = Transform.getMutable(e)
    tr.position = Vector3.create(at.x, at.y + height / 2, at.z)
    tr.scale = Vector3.create(width, height, 1)
  }
  const glow = def.glow * (0.5 + lead)
  if (Math.abs(glow - beamGlow) > 0.12 * def.glow) {
    beamGlow = glow
    for (const e of beams) Material.setPbrMaterial(e, material(BEAM_TEXTURE, def.beam, 0.35, glow))
  }

  if (mode !== null) {
    if (feel.heard) {
      if (feel.note > 0) launchRing(feel.note)
    } else {
      const sb = getSongBeat()
      const beat = sb === null ? null : Math.floor(sb.beat)
      if (beat !== null && lastBeat !== null && beat !== lastBeat) launchRing(0.6)
      lastBeat = beat
    }
  }

  sincePaint += dt
  const repaint = sincePaint >= PAINT_INTERVAL
  if (repaint) sincePaint = 0
  for (const r of rings) {
    if (!r.live) continue
    r.age += dt
    const t = r.age / RING_TIME
    if (t >= 1) {
      r.live = false
      VisibilityComponent.getMutable(r.entity).visible = false
      continue
    }
    const size = (2.5 + 7 * t) * (0.7 + 0.5 * r.strength)
    const tr = Transform.getMutable(r.entity)
    tr.position = Vector3.create(at.x, at.y + 0.3 + RING_CLIMB * t * (2 - t), at.z)
    tr.scale = Vector3.create(size, size, 1)
    if (repaint) Material.setPbrMaterial(r.entity, material(RING_TEXTURE, def.ring, 0.8 * (1 - t), 2.2 * (1 - t) * (1 - t)))
  }
}

function createPlane(rotation: Quaternion): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(STAGE.x, FLOOR_Y - 10, STAGE.z), rotation, scale: Vector3.Zero() })
  MeshRenderer.setPlane(e)
  VisibilityComponent.create(e, { visible: false })
  return e
}

export function setupHeroLight() {
  // Two upright planes, crossed, so the pillar shows from every side.
  beams.push(createPlane(Quaternion.Identity()), createPlane(Quaternion.fromEulerDegrees(0, 90, 0)))
  for (let i = 0; i < RINGS; i++) rings.push({ entity: createPlane(Quaternion.fromEulerDegrees(90, 0, 0)), age: 0, live: false, strength: 0 })
  engine.addSystem(update)
}
