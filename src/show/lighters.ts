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
import { getSongBeat } from './show'

// Demasiado's quiet passages: a crowd holding lighters up for the guitarist (owner, 2026-12-19:
// the guitarist as a heroic figure). Small flames float at arm's length above the audience area,
// swaying together once a bar. Each flame's size follows one of the mid bands (the guitar and the
// keys), so they flare with every phrase, and all of them lift a little as the music swells.
//  'warm'   the soft passages: 30 warm flames
//  'gold'   the epic section, under the rising planet: all 46, brighter
//  'ember'  the near-silence: 16 dim red ones, barely swaying
// With no analysis (mobile, Bevy, silence) they flicker on their own.
// Calm visuals: they swell slowly (feel.ts); the sway is a movement, so it stays.

const TEXTURE = 'assets/Images/soft-dot.png'
const COUNT = 46
const AREA = { x0: 42, x1: 86, z0: 16, z1: 76 } // the audience pier
const HELD = FLOOR_Y + 2.3 // metres: a raised arm
const SIZE = 0.5
const FADE_IN = 3 // seconds
const FADE_OUT = 1.5
const DEFAULT_BPM = 140

export type LightersMode = 'warm' | 'gold' | 'ember'

type ModeDef = { count: number; size: number; glow: number; sway: number; color: RGB }

const MODES: Record<LightersMode, ModeDef> = {
  warm: { count: 30, size: 1, glow: 2.2, sway: 0.35, color: [1, 0.62, 0.22] },
  gold: { count: 46, size: 1.25, glow: 3, sway: 0.45, color: [1, 0.78, 0.4] },
  ember: { count: 16, size: 0.8, glow: 1.4, sway: 0.12, color: [1, 0.3, 0.1] }
}

type Flame = { entity: Entity; home: Vector3; band: number; phase: number; presence: number; shown: boolean }

const flames: Flame[] = []
let mode: LightersMode | null = null
let def: ModeDef = MODES.warm
let painted: LightersMode | null = null
let now = 0
let freeBeat = 0
let lift = 0

export function setLighters(next: LightersMode | null) {
  if (next === mode) return
  mode = next
  if (next !== null) def = MODES[next]
}

// Every flame shares one look, so they are painted only when the mode changes; the music moves
// their size.
function paintAll() {
  const tex = Material.Texture.Common({ src: TEXTURE })
  const c = def.color
  for (const f of flames) {
    Material.setPbrMaterial(f.entity, {
      texture: tex,
      emissiveTexture: tex,
      albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 0.9),
      emissiveColor: Color3.create(c[0], c[1], c[2]),
      emissiveIntensity: def.glow,
      roughness: 1,
      metallic: 0,
      castShadows: false,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
    })
  }
}

function update(dt: number) {
  now += dt
  if (mode === null && !flames.some((f) => f.shown)) return
  if (mode !== null && painted !== mode) {
    painted = mode
    paintAll()
  }

  const sb = getSongBeat()
  freeBeat += (dt * (sb?.bpm ?? DEFAULT_BPM)) / 60
  const beatPos = sb?.beat ?? freeBeat
  // Arms sway left and right once a bar; the whole crowd reaches higher as the music swells.
  const sway = def.sway * Math.sin((beatPos * Math.PI) / 2)
  lift += ((feel.heard ? 0.35 * feel.energy : 0.1) - lift) * Math.min(1, 1.5 * dt)

  flames.forEach((f, i) => {
    const want = mode !== null && i < def.count ? 1 : 0
    f.presence = want > f.presence ? Math.min(1, f.presence + dt / FADE_IN) : Math.max(0, f.presence - dt / FADE_OUT)
    if (f.presence === 0) {
      if (f.shown) {
        f.shown = false
        VisibilityComponent.getMutable(f.entity).visible = false
      }
      return
    }
    if (!f.shown) {
      f.shown = true
      VisibilityComponent.getMutable(f.entity).visible = true
    }
    const level = feel.heard ? feel.bands[f.band] : 0.3
    const flicker = comfort.on ? 0 : 0.12 * Math.sin(now * 9 + f.phase * 7) * Math.sin(now * 5.3 + f.phase * 3)
    const s = SIZE * def.size * (0.6 + 0.9 * level + flicker) * f.presence
    const tr = Transform.getMutable(f.entity)
    // Each arm a little out of step with its neighbours.
    tr.position = Vector3.create(f.home.x + sway * (0.8 + 0.4 * Math.sin(f.phase)) + 0.05 * Math.sin(now * 1.1 + f.phase), f.home.y + lift, f.home.z)
    tr.scale = Vector3.create(s, s * 1.5, 1)
  })
}

export function setupLighters() {
  const random = seededRandom(1977)
  for (let i = 0; i < COUNT; i++) {
    const home = Vector3.create(AREA.x0 + random() * (AREA.x1 - AREA.x0), HELD + random() * 0.4, AREA.z0 + random() * (AREA.z1 - AREA.z0))
    const entity = engine.addEntity()
    Transform.create(entity, { position: home, scale: Vector3.Zero() })
    MeshRenderer.setPlane(entity)
    Billboard.create(entity, { billboardMode: BillboardMode.BM_Y })
    VisibilityComponent.create(entity, { visible: false })
    flames.push({ entity, home, band: 2 + (i % 3), phase: random() * 6.28, presence: 0, shown: false })
  }
  engine.addSystem(update)
}
