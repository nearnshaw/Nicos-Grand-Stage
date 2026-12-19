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
import { calmRate, comfort } from '../comfort'
import { RGB } from '../skyReactive'
import { FLOOR_Y, SCENE_BOUNDS } from '../venue'
import { ANOS, seededRandom } from './anosPalette'
import { feel } from './feel'
import { getSongBeat } from './show'

// 5 años después: the lights of a city seen out of focus through the rain. Soft discs of light
// hang low all around the venue, most of them beyond the stage. Each one belongs to one of the
// eight frequency bands and swells and brightens while that band sounds, so the whole horizon is
// the music's spectrum: a piano note lights a few of them, a full band lights them all.
//  'night'      the sad opening: sodium lamps, cool windows, a tail light
//  'warm'       the build: more of them, warmer
//  'dark'       the funky bass break: a handful left, in the lone blob's colors
//  'seventies'  the 70s groove: all of them in the blobs' colors, a new color every bar,
//               hopping a little on the beat
//  'hot'        heavier: bigger, brighter, a new color every two beats
//  'sickly'     the dissonant jazz: fewer, smaller, sickly, each wandering off on its own
//  'acid'       the dissonant groove: acid green and magenta only, swapping every bar,
//               brightening as it builds
//  'gold'       the sad melody's return: all of them, gold and warm white
//  'dawn'       the fade: a few pale ones left
//  'alien'      Schadenfreude's chill opening and fade (another song, another palette): a few
//               teal, green and violet lights, as if something out there were listening
//  'lanterns'   Luna Roja's soft interlude (another song, another palette): twenty soft rose and
//               amber lights over the sea, each swelling gently with its band
//  'frenzy'     Pause for a Little While's frenzy (another song): all of them, every color, big,
//               hopping on the beat, a new color every two beats
// With no analysis (mobile, Bevy, silence) they rest small and twinkle slowly.
// Calm visuals: they swell slowly (feel.ts), colors drift instead of stepping, no hop.

const TEXTURE = 'assets/Images/bokeh.png'
const COUNT = 44
const VIEWER = Vector3.create(64, FLOOR_Y + 1.7, 58) // the middle of the crowd
const FADE_IN = 2.5 // seconds
const FADE_OUT = 3
const DEFAULT_BPM = 90
const MAX_PAINTS = 8 // lights repainted in one frame, at most
const BUILD = 85 // seconds over which 'acid' brightens
// More lights on the bands a piano and a guitar live in, so the quiet parts still move.
const BANDS = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6, 7]

export type CityMode = 'frenzy' | 'lanterns' | 'alien' | 'night' | 'warm' | 'dark' | 'seventies' | 'hot' | 'sickly' | 'acid' | 'gold' | 'dawn'

type ModeDef = {
  count: number
  size: number // × each light's size
  gain: number // how much of its size rides on its band
  glow: number
  palette: RGB[]
  colorEvery: number // beats between color changes; 0 = fixed
  colorRate: number // per second
  hop: number // metres, on the beat
  wander: number // metres, each light on its own
}

const ALIEN: RGB[] = [
  [0.15, 0.9, 0.75],
  [0.3, 1, 0.3],
  [0.55, 0.3, 1],
  [0.1, 0.6, 1]
]

const LANTERNS: RGB[] = [
  [1, 0.55, 0.4],
  [1, 0.72, 0.45],
  [1, 0.45, 0.5]
]

const FRENZY: RGB[] = [
  [1, 0.1, 0.6],
  [1, 0.8, 0.1],
  [0.1, 0.9, 1],
  [0.6, 0.2, 1],
  [0.3, 1, 0.3],
  [1, 0.4, 0.05]
]

const MODES: Record<CityMode, ModeDef> = {
  frenzy: { count: 44, size: 1.3, gain: 1.5, glow: 2, palette: FRENZY, colorEvery: 2, colorRate: 6, hop: 1.8, wander: 3 },
  lanterns: { count: 20, size: 0.75, gain: 0.9, glow: 0.7, palette: LANTERNS, colorEvery: 0, colorRate: 0.3, hop: 0, wander: 2.5 },
  alien: { count: 22, size: 0.8, gain: 1.2, glow: 0.9, palette: ALIEN, colorEvery: 0, colorRate: 0.5, hop: 0, wander: 3 },
  night: { count: 26, size: 1, gain: 1, glow: 0.9, palette: ANOS.city, colorEvery: 0, colorRate: 0.6, hop: 0, wander: 1.5 },
  warm: { count: 34, size: 1.05, gain: 1.1, glow: 1.1, palette: ANOS.warm, colorEvery: 0, colorRate: 0.3, hop: 0, wander: 1.5 },
  dark: { count: 12, size: 0.8, gain: 1.3, glow: 0.8, palette: ANOS.dark, colorEvery: 0, colorRate: 2, hop: 0, wander: 1 },
  seventies: { count: 44, size: 1.1, gain: 1.2, glow: 1.4, palette: ANOS.seventies, colorEvery: 4, colorRate: 3, hop: 0.8, wander: 2 },
  hot: { count: 44, size: 1.2, gain: 1.4, glow: 1.8, palette: ANOS.hot, colorEvery: 2, colorRate: 5, hop: 1.4, wander: 2.5 },
  sickly: { count: 30, size: 0.8, gain: 1.3, glow: 0.9, palette: ANOS.sickly, colorEvery: 0, colorRate: 1.5, hop: 0, wander: 7 },
  acid: { count: 36, size: 1, gain: 1.3, glow: 0.9, palette: ANOS.duo, colorEvery: 4, colorRate: 4, hop: 1.2, wander: 2.5 },
  gold: { count: 44, size: 1.2, gain: 1.2, glow: 1.5, palette: ANOS.gold, colorEvery: 0, colorRate: 1, hop: 0, wander: 2 },
  dawn: { count: 18, size: 0.9, gain: 0.6, glow: 0.5, palette: ANOS.dawn, colorEvery: 0, colorRate: 0.3, hop: 0, wander: 1.5 }
}

type Light = {
  entity: Entity
  home: Vector3
  size: number
  band: number
  phase: [number, number, number]
  rate: number
  presence: number
  color: RGB
  target: RGB
  painted: { color: RGB; glow: number }
  shown: boolean
}

const lights: Light[] = []
let mode: CityMode | null = null
let def: ModeDef = MODES.night
let modeTime = 0
let now = 0
let freeBeat = 0
let lastBeat: number | null = null
let colorStep = 0
let paintFrom = 0

export function setCityLights(next: CityMode | null) {
  if (next === mode) return
  mode = next
  if (next === null) return
  def = MODES[next]
  modeTime = now
  recolor()
}

function recolor() {
  colorStep += 1
  const p = def.palette
  lights.forEach((l, i) => {
    l.target = p[(colorStep + i) % p.length]
  })
}

function paint(l: Light, glow: number) {
  const tex = Material.Texture.Common({ src: TEXTURE })
  const c = l.color
  Material.setPbrMaterial(l.entity, {
    texture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 0.7),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: glow,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
  l.painted = { color: [c[0], c[1], c[2]], glow }
}

function update(dt: number) {
  now += dt
  const anyShown = lights.some((l) => l.shown)
  if (mode === null && !anyShown) {
    lastBeat = null
    return
  }

  const sb = getSongBeat()
  freeBeat += (dt * (sb?.bpm ?? DEFAULT_BPM)) / 60
  const beatPos = sb?.beat ?? freeBeat
  const beat = Math.floor(beatPos)
  if (beat !== lastBeat) {
    if (lastBeat !== null && mode !== null && def.colorEvery > 0 && beat % def.colorEvery === 0) recolor()
    lastBeat = beat
  }
  const calm = comfort.on
  const hop = calm ? 0 : def.hop * Math.exp(-(beatPos - beat) * 4)
  const build = mode === 'acid' ? Math.min(1, (now - modeTime) / BUILD) : 0
  const colorK = Math.min(1, (calm ? calmRate(def.colorRate) * 0.8 : def.colorRate) * dt)

  let paints = 0
  const n = lights.length
  paintFrom = (paintFrom + 1) % n
  for (let step = 0; step < n; step++) {
    const i = (paintFrom + step) % n
    const l = lights[i]
    const want = mode !== null && i < def.count ? 1 : 0
    // Pause for a Little While's frenzy starts and stops at once: the contrast with the calm is the point.
    const quick = def === MODES.frenzy
    l.presence = want > l.presence ? Math.min(1, l.presence + dt / (quick ? 0.3 : FADE_IN)) : Math.max(0, l.presence - dt / (quick ? 0.3 : FADE_OUT))
    if (l.presence === 0) {
      if (l.shown) {
        l.shown = false
        VisibilityComponent.getMutable(l.entity).visible = false
      }
      continue
    }
    if (!l.shown) {
      l.shown = true
      VisibilityComponent.getMutable(l.entity).visible = true
    }

    // Its band; with no analysis, a slow twinkle of its own.
    const level = feel.heard ? feel.bands[l.band] : 0.22 + 0.18 * Math.sin(now * 0.6 * l.rate + l.phase[2])
    const shimmer = 0.05 * Math.sin(now * 1.7 * l.rate + l.phase[0])
    const grow = l.presence * l.presence * (3 - 2 * l.presence)
    const s = l.size * def.size * (0.4 + def.gain * level + shimmer) * (1 + 0.25 * build) * grow

    const w = def.wander
    const tr = Transform.getMutable(l.entity)
    tr.position = Vector3.create(
      l.home.x + w * Math.sin(now * 0.11 * l.rate + l.phase[0]),
      l.home.y + 0.6 * w * Math.sin(now * 0.13 * l.rate + l.phase[1]) + ((i + beat) % 2 === 0 ? hop : 0),
      l.home.z + w * Math.sin(now * 0.09 * l.rate + l.phase[2])
    )
    tr.scale = Vector3.create(s, s, 1)

    l.color = [
      l.color[0] + (l.target[0] - l.color[0]) * colorK,
      l.color[1] + (l.target[1] - l.color[1]) * colorK,
      l.color[2] + (l.target[2] - l.color[2]) * colorK
    ]
    // Repaint only when it would show: the glow or the color has moved enough.
    const glow = (def.glow + build) * (0.35 + 1.5 * level)
    const p = l.painted
    const moved =
      Math.abs(glow - p.glow) > 0.12 * def.glow ||
      Math.abs(l.color[0] - p.color[0]) + Math.abs(l.color[1] - p.color[1]) + Math.abs(l.color[2] - p.color[2]) > 0.06
    if (moved && paints < MAX_PAINTS) {
      paints += 1
      paint(l, glow)
    }
  }
}

export function setupCityLights() {
  const random = seededRandom(1975)
  const b = SCENE_BOUNDS
  for (let i = 0; i < COUNT; i++) {
    // Seen from the middle of the crowd: most of them ahead, around and beyond the stage, low over
    // the horizon; one in five higher up.
    const ahead = random() < 0.72
    const azimuth = ((ahead ? (random() - 0.5) * 200 : 100 + random() * 160) * Math.PI) / 180
    const elevation = ((random() < 0.2 ? 15 + random() * 10 : 1.5 + random() * 12) * Math.PI) / 180
    const distance = 55 + random() * 70
    const home = Vector3.create(
      Math.max(b.x0 + 6, Math.min(b.x1 - 6, VIEWER.x + distance * Math.sin(azimuth))),
      Math.max(FLOOR_Y + 3, VIEWER.y + distance * Math.tan(elevation)),
      Math.max(b.z0 + 6, Math.min(b.z1 - 6, VIEWER.z + distance * Math.cos(azimuth)))
    )
    const entity = engine.addEntity()
    Transform.create(entity, { position: home, scale: Vector3.Zero() })
    MeshRenderer.setPlane(entity)
    Billboard.create(entity, { billboardMode: BillboardMode.BM_ALL })
    VisibilityComponent.create(entity, { visible: false })
    const color = ANOS.city[i % ANOS.city.length]
    const light: Light = {
      entity,
      home,
      size: (2.4 + random() * 4) * (distance / 90),
      band: BANDS[i % BANDS.length],
      phase: [random() * 6.28, random() * 6.28, random() * 6.28],
      rate: 0.6 + random() * 0.8,
      presence: 0,
      color,
      target: color,
      painted: { color: [0, 0, 0], glow: -1 },
      shown: false
    }
    lights.push(light)
  }
  engine.addSystem(update)
}
