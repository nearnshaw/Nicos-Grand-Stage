import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, TextureWrapMode, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { comfort } from '../comfort'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { feel } from './feel'
import { getSongBeat } from './show'

// Schadenfreude: the music writes itself on the venue floor in alien script. Every note heard
// (feel.ts) lights one sign of the alien alphabet (the 16 glyphs of alien-glyphs.png) somewhere on
// the floor among the crowd; it glows and fades over a couple of seconds. Which sign depends on
// the note's pitch, so the same note always writes the same sign, and a louder note writes it
// bigger. A kick writes one of four signs kept for it.
//  'acid'   the swung beat: acid green and cyan
//  'candy'  the cheeky piano: pink, mint, yellow
//  'weird'  the synth solo: the full bizarre palette
//  'blaze'  the guitar solo: magenta, gold, cyan, white
// With no analysis (mobile, Bevy, silence) a sign is written on every beat.
// Calm visuals: at most one sign a second, half as bright.

const TEXTURE = 'assets/Images/alien-glyphs.png' // 4 × 4
const POOL = 12
const AREA = { x0: 43, x1: 85, z0: 16, z1: 77 } // the audience pier
const HEIGHT = FLOOR_Y + 0.06
const LIFE = 2.2 // seconds
const GAP = 0.14
const PAINT_INTERVAL = 0.1

export type FloorGlyphMode = 'acid' | 'candy' | 'weird' | 'blaze'

const PALETTES: Record<FloorGlyphMode, RGB[]> = {
  acid: [[0.35, 1, 0.2], [0.1, 1, 0.8]],
  candy: [[1, 0.45, 0.75], [0.45, 1, 0.8], [1, 0.9, 0.4]],
  weird: [[1, 0.1, 0.7], [0.2, 1, 0.1], [0.2, 0.4, 1], [1, 0.5, 0], [0, 1, 0.9], [0.7, 0.2, 1]],
  blaze: [[1, 0.3, 0.8], [1, 0.75, 0.2], [0.3, 1, 0.9], [1, 1, 1]]
}

type Glyph = { entity: Entity; age: number; live: boolean; sign: number; size: number; color: RGB }

const glyphs: Glyph[] = []
let mode: FloorGlyphMode | null = null
let now = 0
let lastWrite = -10
let lastBeat: number | null = null
let colorStep = 0
let sincePaint = 0

export function setFloorGlyphs(next: FloorGlyphMode | null) {
  mode = next
}

function paint(g: Glyph) {
  const t = g.age / LIFE
  const fade = (1 - t) * (1 - t)
  const tex = Material.Texture.Common({
    src: TEXTURE,
    wrapMode: TextureWrapMode.TWM_CLAMP,
    tiling: { x: 0.25, y: 0.25 },
    offset: { x: (g.sign % 4) * 0.25, y: Math.floor(g.sign / 4) * 0.25 }
  })
  const c = g.color
  Material.setPbrMaterial(g.entity, {
    texture: tex,
    alphaTexture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 0.9 * fade),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: (comfort.on ? 1.2 : 2.4) * fade,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

function write(sign: number, strength: number) {
  if (mode === null || now - lastWrite < (comfort.on ? 1 : GAP)) return
  lastWrite = now
  let g = glyphs[0]
  for (const candidate of glyphs) {
    if (!candidate.live) {
      g = candidate
      break
    }
    if (candidate.age > g.age) g = candidate
  }
  colorStep += 1
  const palette = PALETTES[mode]
  g.age = 0
  g.live = true
  g.sign = sign
  g.size = 3 + 3.5 * strength
  g.color = palette[colorStep % palette.length]
  const tr = Transform.getMutable(g.entity)
  tr.position = Vector3.create(AREA.x0 + Math.random() * (AREA.x1 - AREA.x0), HEIGHT, AREA.z0 + Math.random() * (AREA.z1 - AREA.z0))
  // Lying on the floor, turned any way round.
  tr.rotation = Quaternion.multiply(Quaternion.fromEulerDegrees(0, Math.random() * 360, 0), Quaternion.fromEulerDegrees(90, 0, 0))
  tr.scale = Vector3.Zero()
  paint(g)
  VisibilityComponent.getMutable(g.entity).visible = true
}

function update(dt: number) {
  now += dt
  if (mode !== null) {
    if (feel.heard) {
      // Twelve signs for the notes, by pitch; the last four for the kick, by its strength.
      if (feel.note > 0) write(Math.min(11, Math.floor(feel.pitch * 12)), feel.note)
      else if (feel.kick > 0) write(12 + Math.min(3, Math.floor(feel.kick * 4)), feel.kick)
    } else {
      const sb = getSongBeat()
      const beat = sb === null ? null : Math.floor(sb.beat)
      if (beat !== null && lastBeat !== null && beat !== lastBeat) write(((beat * 5) % 16 + 16) % 16, 0.6)
      lastBeat = beat
    }
  }

  sincePaint += dt
  const repaint = sincePaint >= PAINT_INTERVAL
  if (repaint) sincePaint = 0
  for (const g of glyphs) {
    if (!g.live) continue
    g.age += dt
    if (g.age >= LIFE) {
      g.live = false
      VisibilityComponent.getMutable(g.entity).visible = false
      continue
    }
    // Written in a blink, a little too big, settling to its size.
    const pop = Math.min(1, g.age / 0.1)
    const s = g.size * pop * (1 + 0.15 * Math.exp(-g.age * 6))
    Transform.getMutable(g.entity).scale = Vector3.create(s, s, 1)
    if (repaint) paint(g)
  }
}

export function setupFloorGlyphs() {
  for (let i = 0; i < POOL; i++) {
    const entity = engine.addEntity()
    Transform.create(entity, { position: Vector3.create(64, FLOOR_Y - 10, 50), rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: Vector3.Zero() })
    MeshRenderer.setPlane(entity)
    VisibilityComponent.create(entity, { visible: false })
    glyphs.push({ entity, age: 0, live: false, sign: 0, size: 4, color: [1, 1, 1] })
  }
  engine.addSystem(update)
}
