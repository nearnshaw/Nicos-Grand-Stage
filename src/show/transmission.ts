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
import { feel } from './feel'
import { getSongBeat } from './show'

// Schadenfreude: the transmission. A line of lights drawn across the sky beyond the stage, like
// the trace of a seismograph picking up a signal from space. The music is written at its middle
// and travels out to both ends: the bass (kick, bass notes) deflects the trace upward, the top
// bands (snare, cymbals, the synth's edge) downward, and each light swells where the trace is far
// from rest. So the last two and a half seconds of the song hang in the sky as a waveform.
//  'calm'    the opening and the fade: a thin teal trace, small deflections
//  'groove'  the swung beat: acid green
//  'candy'   the cheeky piano: pink and mint, alternating
//  'weird'   the synth solo: the full bizarre palette, sliding along the trace every beat, big
//  'blaze'   the guitar solo: magenta, gold, cyan and white, big but with steady colors
// With no analysis (mobile, Bevy, silence) a slow wave travels along it.
// Calm visuals: the trace follows the slowed levels (feel.ts) and its colors do not slide.

const TEXTURE = 'assets/Images/soft-dot.png'
const HALF = 26 // lights on each side of the middle
const VIEWER = Vector3.create(64, FLOOR_Y + 1.7, 58) // the middle of the crowd
const RADIUS = 92 // metres from the crowd
const ELEVATION = 19 // degrees above the horizon, at rest
const SPAN = 78 // degrees of azimuth to each side
const STEP = 0.05 // seconds between samples of the music
const STEPS_PER_LIGHT = 2 // so the trace takes HALF × 0.1 s to reach an end
const FADE = 1.5 // seconds

export type TransmissionMode = 'calm' | 'groove' | 'candy' | 'weird' | 'blaze'

type ModeDef = { swing: number; size: number; glow: number; palette: RGB[]; slide: boolean }

const MODES: Record<TransmissionMode, ModeDef> = {
  calm: { swing: 4, size: 1.1, glow: 1.2, palette: [[0.2, 0.9, 0.8]], slide: false },
  groove: { swing: 8, size: 1.4, glow: 1.8, palette: [[0.35, 1, 0.2], [0.1, 1, 0.8]], slide: false },
  candy: { swing: 8, size: 1.4, glow: 1.8, palette: [[1, 0.45, 0.75], [0.45, 1, 0.8]], slide: false },
  weird: {
    swing: 14,
    size: 1.7,
    glow: 2.4,
    palette: [[1, 0.1, 0.7], [0.2, 1, 0.1], [0.2, 0.4, 1], [1, 0.5, 0], [0, 1, 0.9], [0.7, 0.2, 1]],
    slide: true
  },
  blaze: { swing: 10, size: 1.6, glow: 2.3, palette: [[1, 0.3, 0.8], [1, 0.75, 0.2], [0.3, 1, 0.9], [1, 1, 1]], slide: false }
}

type Light = { entity: Entity; delay: number; azimuth: number }

const lights: Light[] = []
const samples = new Array<number>(HALF * STEPS_PER_LIGHT + 1).fill(0) // newest first, −1..1
let mode: TransmissionMode | null = null
let def: ModeDef = MODES.calm
let painted = ''
let presence = 0
let shown = false
let now = 0
let sinceSample = 0
let lastBeat: number | null = null
let slide = 0

export function setTransmission(next: TransmissionMode | null) {
  if (next === mode) return
  mode = next
  if (next !== null) def = MODES[next]
}

function paintAll() {
  const tex = Material.Texture.Common({ src: TEXTURE })
  lights.forEach((l) => {
    const c = def.palette[(l.delay + slide) % def.palette.length]
    Material.setPbrMaterial(l.entity, {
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
  })
}

function update(dt: number) {
  now += dt
  presence = mode !== null ? Math.min(1, presence + dt / FADE) : Math.max(0, presence - dt / FADE)
  if (presence === 0) {
    if (shown) {
      shown = false
      for (const l of lights) VisibilityComponent.getMutable(l.entity).visible = false
    }
    return
  }
  if (!shown) {
    shown = true
    for (const l of lights) VisibilityComponent.getMutable(l.entity).visible = true
  }

  // Write the music at the head of the trace: bass up, top bands down.
  sinceSample += dt
  while (sinceSample >= STEP) {
    sinceSample -= STEP
    const top = Math.max(feel.bands[5], feel.bands[6], feel.bands[7])
    const value = feel.heard ? feel.bass - 0.8 * top : 0.35 * Math.sin(now * 1.6)
    samples.pop()
    samples.unshift(Math.max(-1, Math.min(1, value)))
  }

  // The colors slide one light outward on every beat (the bizarre sections only).
  const sb = getSongBeat()
  const beat = sb === null ? Math.floor(now * 2) : Math.floor(sb.beat)
  if (beat !== lastBeat) {
    lastBeat = beat
    if (def.slide && !comfort.on) slide += 1
  }
  const key = `${mode}|${def.slide ? slide : 0}`
  if (mode !== null && key !== painted) {
    painted = key
    paintAll()
  }

  const base = (ELEVATION * Math.PI) / 180
  for (const l of lights) {
    const v = samples[l.delay * STEPS_PER_LIGHT]
    // The deflection dies away toward the ends, as a signal fading out.
    const fade = 1 - 0.6 * (l.delay / HALF)
    const y = VIEWER.y + RADIUS * Math.tan(base) + def.swing * v * fade
    const s = def.size * (0.7 + 1.6 * Math.abs(v) * fade) * presence
    const tr = Transform.getMutable(l.entity)
    tr.position = Vector3.create(VIEWER.x + RADIUS * Math.sin(l.azimuth), y, VIEWER.z + RADIUS * Math.cos(l.azimuth))
    tr.scale = Vector3.create(s, s, 1)
  }
}

export function setupTransmission() {
  for (const side of [-1, 1]) {
    for (let delay = side < 0 ? 1 : 0; delay < HALF; delay++) {
      const entity = engine.addEntity()
      Transform.create(entity, { position: Vector3.create(VIEWER.x, FLOOR_Y + 30, VIEWER.z + RADIUS), scale: Vector3.Zero() })
      MeshRenderer.setPlane(entity)
      Billboard.create(entity, { billboardMode: BillboardMode.BM_ALL })
      VisibilityComponent.create(entity, { visible: false })
      lights.push({ entity, delay, azimuth: (side * (delay / (HALF - 1)) * SPAN * Math.PI) / 180 })
    }
  }
  engine.addSystem(update)
}
