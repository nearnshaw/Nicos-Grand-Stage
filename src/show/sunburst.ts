import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { calmRate, comfort } from '../comfort'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { ANOS } from './anosPalette'
import { feel } from './feel'
import { getSongBeat } from './show'

// 5 años después: a 70s sunburst behind the stage. Sixteen rays of light fan out from behind the
// screen, like the rays of a 70s poster. Each ray's length is one frequency band, mirrored left and
// right: the two upright rays in the middle are the sub-bass, the next pair the bass, and so on out
// to the treble in the two lowest rays. So the fan is the music's spectrum, redrawn every frame.
//  'groove'  the 70s fuzz groove: orange and mustard, swaying once a bar, a new color every bar
//  'heavy'   heavier and funkier: longer, hotter, a wider sway, a new color every two beats
//  'jazz'    the dissonant jazz: short, sickly, every ray leaning its own way
//  'clash'   the dissonant groove: acid green and magenta rays, swapping every bar, longer and
//            brighter as it builds
//  'gold'    the sad melody's return: long, slow rays of gold light breaking through the rain,
//            breathing with the music's swells more than with its hits
// Other songs, other palettes:
//  'frenzy'  Pause for a Little While's frenzy: long rays in every color, a new color every bar
//            (owner, 2026-12-19: it was a bit too much; it was every two beats, longer, brighter)
//  'frenzySoft'  its final section, tamer: shorter, dimmer, warm colors only, a new one every two bars
//  'desert'  Chan Chan's open road: the desert sun's own rays, pale gold, long and steady
//  'dread'   Resistiendo's drums: short blood-red rays, each leaning its own way
// With no analysis (mobile, Bevy, silence) the rays rest short and breathe slowly.
// Calm visuals: the rays swell slowly (feel.ts), colors drift, the sway is slower.

const TEXTURE = 'assets/Images/sun-ray.png' // the base at the bottom, the tip at the top
const RAYS = 16
const CENTER = Vector3.create(64, FLOOR_Y + 7.5, 88.5) // behind the middle of the screen
const INNER = 4 // metres from the centre to a ray's base (hidden behind the screen)
const FAN = 88 // degrees to each side of straight up
const HALF_WIDTH = 5.5 // degrees: half of a ray's angle
const ALPHA = 0.3
const FADE_IN = 1.2 // seconds
const FADE_OUT = 2.5
const DEFAULT_BPM = 90
const MAX_PAINTS = 6
const BUILD = 85 // seconds over which 'clash' grows

export type SunburstMode = 'groove' | 'heavy' | 'jazz' | 'clash' | 'gold' | 'frenzy' | 'frenzySoft' | 'desert' | 'dread'

type ModeDef = {
  min: number // a ray's length at rest, metres
  max: number // at full level
  glow: number
  palette: RGB[]
  colorEvery: number // beats; 0 = fixed
  colorRate: number // per second
  sway: number // degrees, the whole fan, once a bar
  lean: number // degrees, each ray on its own
  attack: number // per second: how fast a ray shoots out
  release: number // and falls back
  swell: number // 0..1: how much of the length follows the overall swell instead of the ray's band
}

const FRENZY: RGB[] = [
  [1, 0.1, 0.6],
  [1, 0.8, 0.1],
  [0.1, 0.9, 1],
  [0.6, 0.2, 1],
  [0.3, 1, 0.3],
  [1, 0.4, 0.05]
]
const FRENZY_WARM: RGB[] = [
  [1, 0.75, 0.25],
  [1, 0.4, 0.5],
  [1, 0.55, 0.2]
]
const DESERT: RGB[] = [
  [1, 0.93, 0.7],
  [1, 0.8, 0.42]
]
const DREAD: RGB[] = [
  [0.85, 0.04, 0.03],
  [0.5, 0.02, 0.05]
]

const MODES: Record<SunburstMode, ModeDef> = {
  frenzy: { min: 14, max: 54, glow: 1.25, palette: FRENZY, colorEvery: 4, colorRate: 3, sway: 6, lean: 0, attack: 30, release: 9, swell: 0 },
  frenzySoft: { min: 12, max: 42, glow: 0.9, palette: FRENZY_WARM, colorEvery: 8, colorRate: 1.5, sway: 4, lean: 0, attack: 22, release: 6, swell: 0.2 },
  desert: { min: 20, max: 52, glow: 1, palette: DESERT, colorEvery: 0, colorRate: 0.5, sway: 4, lean: 1, attack: 14, release: 4, swell: 0.25 },
  dread: { min: 8, max: 34, glow: 1, palette: DREAD, colorEvery: 0, colorRate: 0.5, sway: 3, lean: 3, attack: 30, release: 7, swell: 0 },
  groove: { min: 12, max: 46, glow: 1.1, palette: ANOS.seventies, colorEvery: 4, colorRate: 3, sway: 5, lean: 0, attack: 30, release: 9, swell: 0 },
  heavy: { min: 14, max: 58, glow: 1.5, palette: ANOS.hot, colorEvery: 2, colorRate: 5, sway: 8, lean: 0, attack: 30, release: 9, swell: 0 },
  jazz: { min: 6, max: 30, glow: 0.7, palette: ANOS.sickly, colorEvery: 0, colorRate: 1.5, sway: 0, lean: 8, attack: 30, release: 6, swell: 0 },
  clash: { min: 12, max: 48, glow: 0.8, palette: ANOS.duo, colorEvery: 4, colorRate: 4, sway: 9, lean: 2, attack: 30, release: 9, swell: 0 },
  gold: { min: 24, max: 60, glow: 0.9, palette: ANOS.gold, colorEvery: 0, colorRate: 1, sway: 3, lean: 1.5, attack: 5, release: 1.2, swell: 0.5 }
}

type Ray = {
  entity: Entity
  band: number
  angle: number // degrees from straight up, + toward +x
  phase: number
  rate: number
  length: number
  color: RGB
  target: RGB
  painted: { color: RGB; glow: number }
}

const rays: Ray[] = []
// Facing the crowd; a ray is then turned around this axis.
const FACE = Quaternion.lookRotation(Vector3.create(0, 0, -1))
let mode: SunburstMode | null = null
let def: ModeDef = MODES.groove
let modeTime = 0
let presence = 0
let shown = false
let now = 0
let freeBeat = 0
let lastBeat: number | null = null
let colorStep = 0
let sway = 0
let paintFrom = 0

export function setSunburst(next: SunburstMode | null) {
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
  // Neighbours alternate between two colors of the palette, as on a poster.
  rays.forEach((r, i) => {
    r.target = p[(colorStep + (i % 2)) % p.length]
  })
}

function paint(r: Ray, glow: number) {
  const tex = Material.Texture.Common({ src: TEXTURE })
  const c = r.color
  Material.setPbrMaterial(r.entity, {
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
  r.painted = { color: [c[0], c[1], c[2]], glow }
}

function setShown(value: boolean) {
  shown = value
  for (const r of rays) VisibilityComponent.getMutable(r.entity).visible = value
}

function update(dt: number) {
  now += dt
  // Pause for a Little While's frenzy starts and stops at once: the contrast with the calm is the point.
  const quick = def === MODES.frenzy || def === MODES.frenzySoft
  presence = mode !== null ? Math.min(1, presence + dt / (quick ? 0.25 : FADE_IN)) : Math.max(0, presence - dt / (quick ? 0.3 : FADE_OUT))
  if (presence === 0) {
    if (shown) setShown(false)
    lastBeat = null
    return
  }
  if (!shown) setShown(true)

  const calm = comfort.on
  const sb = getSongBeat()
  freeBeat += (dt * (sb?.bpm ?? DEFAULT_BPM)) / 60
  const beatPos = sb?.beat ?? freeBeat
  const beat = Math.floor(beatPos)
  if (beat !== lastBeat) {
    if (lastBeat !== null && mode !== null && def.colorEvery > 0 && beat % def.colorEvery === 0) recolor()
    lastBeat = beat
  }
  // The whole fan sways once a bar (slowly on its own in the return, where nothing is on the beat).
  const swayTarget = def.sway * (mode === 'gold' || calm ? Math.sin(now * 0.3) : Math.sin((beatPos * Math.PI) / 2))
  sway += (swayTarget - sway) * Math.min(1, 6 * dt)
  const build = mode === 'clash' ? Math.min(1, (now - modeTime) / BUILD) : 0
  const grow = presence * presence * (3 - 2 * presence)
  const colorK = Math.min(1, (calm ? calmRate(def.colorRate) * 0.8 : def.colorRate) * dt)

  let paints = 0
  paintFrom = (paintFrom + 1) % RAYS
  for (let step = 0; step < RAYS; step++) {
    const index = (paintFrom + step) % RAYS
    const r = rays[index]
    // Its band (and the overall swell, in the return); with no analysis, a slow breath of its own.
    const level = feel.heard
      ? (1 - def.swell) * feel.bands[r.band] + def.swell * feel.energy
      : 0.12 + 0.1 * Math.sin(now * 0.5 * r.rate + r.phase)
    const target = (def.min + (def.max - def.min) * level) * (1 + 0.4 * build)
    r.length += (target - r.length) * Math.min(1, calmRate(target > r.length ? def.attack : def.release) * dt)
    const length = Math.max(0.1, r.length * grow)

    const lean = def.lean * (Math.sin(now * 0.9 * r.rate + r.phase) + 0.5 * Math.sin(now * 2.3 * r.rate + r.phase * 2))
    const rotation = Quaternion.multiply(FACE, Quaternion.fromAngleAxis(r.angle + sway + lean, Vector3.Forward()))
    const along = Vector3.rotate(Vector3.Up(), rotation)
    const middle = INNER + length / 2
    const tr = Transform.getMutable(r.entity)
    // Each ray a little further back than the last, so no two share a depth.
    tr.position = Vector3.create(CENTER.x + along.x * middle, CENTER.y + along.y * middle, CENTER.z + along.z * middle + index * 0.03)
    tr.rotation = rotation
    // The texture's tip is as wide as the plane: the ray's angle at its full reach.
    tr.scale = Vector3.create(2 * Math.tan((HALF_WIDTH * Math.PI) / 180) * (INNER + length), length, 1)

    r.color = [
      r.color[0] + (r.target[0] - r.color[0]) * colorK,
      r.color[1] + (r.target[1] - r.color[1]) * colorK,
      r.color[2] + (r.target[2] - r.color[2]) * colorK
    ]
    const glow = (def.glow + 0.8 * build) * (0.5 + 0.9 * level)
    const p = r.painted
    const moved =
      Math.abs(glow - p.glow) > 0.12 * def.glow ||
      Math.abs(r.color[0] - p.color[0]) + Math.abs(r.color[1] - p.color[1]) + Math.abs(r.color[2] - p.color[2]) > 0.06
    if (moved && paints < MAX_PAINTS) {
      paints += 1
      paint(r, glow)
    }
  }
}

export function setupSunburst() {
  for (let i = 0; i < RAYS; i++) {
    const entity = engine.addEntity()
    Transform.create(entity, { position: CENTER, scale: Vector3.Zero() })
    MeshRenderer.setPlane(entity)
    VisibilityComponent.create(entity, { visible: false })
    const color = ANOS.seventies[i % 2]
    rays.push({
      entity,
      // 0 for the two middle rays, 7 for the two lowest.
      band: Math.min(7, Math.floor(Math.abs(i - (RAYS - 1) / 2))),
      angle: -FAN + (i * 2 * FAN) / (RAYS - 1),
      phase: i * 2.4,
      rate: 0.7 + ((i * 7) % 5) * 0.15,
      length: 0,
      color,
      target: color,
      painted: { color: [0, 0, 0], glow: -1 }
    })
  }
  engine.addSystem(update)
}
