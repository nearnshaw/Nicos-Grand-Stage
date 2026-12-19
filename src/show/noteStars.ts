import {
  Billboard,
  BillboardMode,
  engine,
  Entity,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'
import { comfort } from '../comfort'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { seededRandom } from './anosPalette'
import { feel } from './feel'

// Luna Roja: the guitar lights the stars. Every note heard lights one star in the sky over the
// sea, which then fades over several seconds: higher notes light stars higher up, louder notes
// brighter ones. A quiet passage leaves two or three in the sky, a busy one a small constellation.
// One subtle layer (owner, 2026-12-19: these songs are chill, less is more).
//  'dusk'   the first stars, from the guitar's entrance: few, warm white, slow
//  'night'  the interlude and the slow build: rose-white
//  'groove' the upbeat: more of them, quicker to fade
// With no analysis (mobile, Bevy, silence) a star lights on its own every few seconds.
// Calm visuals: each star swells in slowly instead of appearing at once.

const TEXTURE = 'assets/Images/soft-dot.png'
const COUNT = 36
const VIEWER = Vector3.create(64, FLOOR_Y + 1.7, 62) // the middle of the crowd
const RADIUS = 125 // metres from the crowd, inside the scene's box
const EL_LOW = 15 // degrees: clear of the moon and the stage
const EL_HIGH = 52
const AZ_SPREAD = 95 // degrees to each side of the stage
const ALPHA_STEP = 0.07 // repaint a star only when its brightness has moved this far
const IDLE_GAP = 2.6 // seconds between stars when nothing is heard

export type NoteStarsMode = 'dusk' | 'night' | 'groove'

type ModeDef = { gap: number; life: number; size: number; glow: number; color: RGB }

const MODES: Record<NoteStarsMode, ModeDef> = {
  dusk: { gap: 0.9, life: 6, size: 1.5, glow: 2.4, color: [1, 0.9, 0.72] },
  night: { gap: 0.6, life: 5.5, size: 1.7, glow: 2.8, color: [1, 0.82, 0.8] },
  groove: { gap: 0.32, life: 4, size: 1.9, glow: 3.2, color: [1, 0.86, 0.66] }
}

type Star = { entity: Entity; el: number; born: number; life: number; size: number; glow: number; color: RGB; alpha: number; on: boolean }

const stars: Star[] = [] // sorted from the lowest to the highest in the sky
let mode: NoteStarsMode | null = null
let def: ModeDef = MODES.dusk
let now = 0
let last = -10
const random = seededRandom(1969)

export function setNoteStars(next: NoteStarsMode | null) {
  if (next === mode) return
  mode = next
  if (next !== null) def = MODES[next]
}

function paint(s: Star, alpha: number) {
  s.alpha = alpha
  const tex = Material.Texture.Common({ src: TEXTURE })
  const c = s.color
  Material.setPbrMaterial(s.entity, {
    texture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, alpha),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: s.glow,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

// The free star nearest the height the note asks for.
function light(pitch: number, strength: number) {
  const want = Math.round(pitch * (COUNT - 1) + (random() - 0.5) * 8)
  let best: Star | null = null
  let bestGap = COUNT
  stars.forEach((s, i) => {
    const gap = Math.abs(i - want)
    if (!s.on && gap < bestGap) {
      best = s
      bestGap = gap
    }
  })
  const s = best as Star | null
  if (s === null) return
  s.on = true
  s.born = now
  s.life = def.life
  s.size = def.size * (0.7 + 0.6 * strength)
  s.glow = def.glow * (0.7 + 0.5 * strength)
  s.color = def.color
  paint(s, 0)
  VisibilityComponent.getMutable(s.entity).visible = true
}

function update(dt: number) {
  now += dt
  if (mode !== null && now - last >= def.gap) {
    if (feel.heard) {
      if (feel.note > 0) {
        last = now
        light(feel.pitch, feel.note)
      }
    } else if (now - last >= IDLE_GAP) {
      last = now
      light(random(), 0.5)
    }
  }
  const rise = comfort.on ? 1.5 : 0.25 // seconds to full brightness
  for (const s of stars) {
    if (!s.on) continue
    const age = now - s.born
    if (age >= s.life) {
      s.on = false
      VisibilityComponent.getMutable(s.entity).visible = false
      continue
    }
    // Up quickly, then a long even fade with a faint twinkle.
    const k = age < rise ? age / rise : 1 - (age - rise) / (s.life - rise)
    const twinkle = comfort.on ? 1 : 0.92 + 0.08 * Math.sin(now * 3.1 + s.el)
    const size = s.size * (0.55 + 0.45 * k) * twinkle
    Transform.getMutable(s.entity).scale = Vector3.create(size, size, 1)
    const alpha = 0.95 * k
    if (Math.abs(alpha - s.alpha) >= ALPHA_STEP) paint(s, alpha)
  }
}

export function setupNoteStars() {
  const place = seededRandom(2014)
  const spots: { el: number; az: number }[] = []
  for (let i = 0; i < COUNT; i++) {
    spots.push({ el: EL_LOW + ((i + place()) / COUNT) * (EL_HIGH - EL_LOW), az: (place() * 2 - 1) * AZ_SPREAD })
  }
  for (const spot of spots) {
    const el = (spot.el * Math.PI) / 180
    const az = (spot.az * Math.PI) / 180
    const position = Vector3.create(
      VIEWER.x + RADIUS * Math.cos(el) * Math.sin(az),
      VIEWER.y + RADIUS * Math.sin(el),
      VIEWER.z + RADIUS * Math.cos(el) * Math.cos(az)
    )
    const entity = engine.addEntity()
    Transform.create(entity, { position, scale: Vector3.Zero() })
    MeshRenderer.setPlane(entity)
    Billboard.create(entity, { billboardMode: BillboardMode.BM_ALL })
    VisibilityComponent.create(entity, { visible: false })
    stars.push({ entity, el: spot.el, born: 0, life: 1, size: 1, glow: 1, color: MODES.dusk.color, alpha: 0, on: false })
  }
  engine.addSystem(update)
}
