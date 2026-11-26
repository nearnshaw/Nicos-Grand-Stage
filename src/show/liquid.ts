import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, TextureWrapMode, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { calmRate, comfort } from '../comfort'
import { RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { getSongBeat, songRun } from './show'

// 5 años después: a 70s liquid light show in the sky behind the stage. Huge oil blobs (the
// projected oil of 70s concerts, tools/make-anos-textures.py) hang over and around the stage,
// drifting, wobbling and swelling with the bass.
//  'lone'     the funky bass break: one big blob alone in the dark, swelling with every note
//  'groove'   the 70s fuzz groove: the whole sky of blobs in warm 70s colors, a new color every bar
//  'heavy'    heavier and funkier: faster, hotter, squashed on the snare (beats 2 and 4)
//  'scatter'  the dissonant jazz: smaller, sickly colors, knocked about at random by the hits
//             heard in the stream (the drums are all over the place, so nothing is on the beat)
//  'clash'    the dissonant groove: back on the beat, clashing colors changing every beat; it grows
//             bigger and brighter until the next marker (the build into the sad melody's return)
// When the effect ends the blobs fade out, sinking.

const TEXTURE = 'assets/Images/oil-blobs.png' // 2 × 2 blobs
const DEFAULT_BPM = 90
const VIEWER = Vector3.create(64, FLOOR_Y + 1.7, 58) // the middle of the crowd: blobs face it
const FADE_IN = 1.5 // seconds
const FADE_OUT = 3
const SINK = 10 // metres a blob sinks as it fades out
const PAINT_INTERVAL = 0.1
const CLASH_BUILD = 85 // seconds, when toggled by hand (in the song: up to the next marker)

// Where each blob hangs, seen from the middle of the crowd: azimuth (degrees, + toward +x),
// elevation (degrees), distance and size (metres). Blob 0 is the lone one. The screen covers
// about ±22° of azimuth up to 26° of elevation, so most blobs sit above or beside it.
const PLACES: [number, number, number, number][] = [
  [0, 33, 75, 19],
  [-22, 28, 70, 15],
  [22, 30, 72, 16],
  [-40, 34, 80, 17],
  [40, 36, 78, 15],
  [-10, 48, 85, 18],
  [12, 52, 88, 16],
  [-55, 22, 72, 13],
  [55, 20, 74, 13],
  [-30, 50, 82, 14],
  [32, 44, 84, 14],
  [0, 64, 70, 14]
]

export type LiquidMode = 'lone' | 'groove' | 'heavy' | 'scatter' | 'clash'

type ModeDef = {
  count: number // blobs shown
  size: number // × each blob's size
  drift: number // speed of the slow wandering
  swell: number // growth with the bass
  squish: number // wobble (one axis grows as the other shrinks)
  snare: number // squash on beats 2 and 4
  glow: number
  palette: RGB[]
  colorEvery: number // beats between color changes; 0 = only when hit (scatter)
  colorRate: number // per second, how fast a blob's color follows its target
}

const SEVENTIES: RGB[] = [
  [1, 0.42, 0.08],
  [0.95, 0.72, 0.1],
  [0.95, 0.1, 0.55],
  [0.05, 0.65, 0.6],
  [0.55, 0.12, 0.6],
  [0.55, 0.65, 0.1]
]
const HOT: RGB[] = [
  [1, 0.25, 0.05],
  [1, 0.12, 0.45],
  [1, 0.7, 0.05],
  [0.6, 0.1, 0.9],
  [1, 0.5, 0]
]
const SICKLY: RGB[] = [
  [0.35, 0.55, 0.25],
  [0.4, 0.3, 0.55],
  [0.25, 0.45, 0.5],
  [0.6, 0.55, 0.3],
  [0.5, 0.25, 0.35]
]
const CLASH: RGB[] = [
  [0.5, 1, 0.05],
  [1, 0.05, 0.75],
  [0.1, 0.35, 1],
  [1, 0.45, 0],
  [0, 1, 0.9]
]
const LONE: RGB[] = [
  [0.8, 0.08, 0.5],
  [1, 0.5, 0.1],
  [0.5, 0.1, 0.8]
]

const MODES: Record<LiquidMode, ModeDef> = {
  lone: { count: 1, size: 1.6, drift: 0.5, swell: 0.45, squish: 0.14, snare: 0, glow: 1.4, palette: LONE, colorEvery: 8, colorRate: 1.5 },
  groove: { count: 12, size: 1, drift: 1, swell: 0.2, squish: 0.1, snare: 0, glow: 1.5, palette: SEVENTIES, colorEvery: 4, colorRate: 3 },
  heavy: { count: 12, size: 1.1, drift: 1.7, swell: 0.3, squish: 0.14, snare: 0.12, glow: 2, palette: HOT, colorEvery: 2, colorRate: 5 },
  scatter: { count: 12, size: 0.6, drift: 0.4, swell: 0.1, squish: 0.22, snare: 0, glow: 0.9, palette: SICKLY, colorEvery: 0, colorRate: 2 },
  clash: { count: 12, size: 0.85, drift: 1.3, swell: 0.25, squish: 0.12, snare: 0.1, glow: 1.1, palette: CLASH, colorEvery: 1, colorRate: 14 }
}

type Blob = {
  entity: Entity
  variant: number // which of the 4 blobs in the texture
  anchor: Vector3
  size: number
  phase: [number, number, number]
  rate: [number, number, number]
  presence: number
  color: RGB
  target: RGB
  offset: Vector3 // scatter: knocked away from the anchor, springs back
  vel: Vector3
  roll: number
  spin: number // radians per second
  flash: number
  shown: boolean
}

const blobs: Blob[] = []
let mode: LiquidMode | null = null
let def: ModeDef = MODES.groove
let modeTime = 0
let buildEnd = 0
let now = 0
let freeBeat = 0
let lastBeat: number | null = null
let colorStep = 0
let level = 0 // the bass, 0..1
let peak = 0.01
let hitAvg = 0
let hitPeak = 0.01
let lastHit = 0
let sincePaint = PAINT_INTERVAL

// A seeded random sequence, so every client sets the blobs up the same way.
let seed = 71
function random() {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

function clock(): number {
  return songRun.phase === 'playing' && songRun.song !== null ? songRun.time : now
}

export function setLiquid(next: LiquidMode | null) {
  if (next === mode) return
  mode = next
  if (next === null) return
  def = MODES[next]
  modeTime = clock()
  buildEnd = modeTime + CLASH_BUILD
  // In a song, the clash builds exactly up to the next marker.
  const nextMarker = songRun.song?.markers.find((mk) => mk.at > modeTime + 0.05)
  if (songRun.phase === 'playing' && nextMarker) buildEnd = nextMarker.at
  recolor(true)
}

// Picks every blob's next color from the mode's palette.
function recolor(all: boolean) {
  colorStep += 1
  const p = def.palette
  blobs.forEach((b, i) => {
    if (!all && def.colorEvery === 0) return
    // Clash: neighbours two apart in the palette, so side by side they never agree.
    b.target = p[(colorStep + i * (mode === 'clash' ? 2 : 1)) % p.length]
  })
}

function paint(b: Blob) {
  const col = b.variant % 2
  const row = Math.floor(b.variant / 2)
  const tex = Material.Texture.Common({
    src: TEXTURE,
    wrapMode: TextureWrapMode.TWM_CLAMP,
    tiling: { x: 0.5, y: 0.5 },
    offset: { x: col * 0.5, y: row * 0.5 }
  })
  const build = mode === 'clash' ? progress() : 0
  const glow = (def.glow + 1.3 * build) * (0.55 + 0.9 * level) + 2.5 * b.flash
  const c = b.color
  Material.setPbrMaterial(b.entity, {
    texture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 0.85 * b.presence),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: glow * b.presence,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

function progress(): number {
  return Math.max(0, Math.min(1, (clock() - modeTime) / Math.max(0.1, buildEnd - modeTime)))
}

// A knock heard in the stream (mids and highs jumping): the jazz's drums and stabs.
function hitHeard(dt: number): number | null {
  const x = audio.bands[3] + audio.bands[4] + audio.bands[5]
  const hit = x > hitAvg * 1.6 && x > hitPeak * 0.6 && now - lastHit > 0.18
  hitAvg += (x - hitAvg) * Math.min(1, 6 * dt)
  hitPeak = Math.max(x, 0.01, hitPeak * (1 - 0.15 * dt))
  if (!hit) return null
  lastHit = now
  return Math.min(1, x / hitPeak)
}

function knock(strength: number) {
  const b = blobs[Math.floor(random() * blobs.length)]
  const a = random() * Math.PI * 2
  const s = 3 + 5 * strength
  b.vel = Vector3.create(b.vel.x + Math.cos(a) * s, b.vel.y + Math.sin(a) * s, b.vel.z)
  b.spin += (random() - 0.5) * 2.5
  if (!comfort.on) b.flash = Math.max(b.flash, 0.4 + 0.6 * strength)
  const p = def.palette
  b.target = p[Math.floor(random() * p.length)]
}

function update(dt: number) {
  now += dt
  const sb = getSongBeat()
  freeBeat += (dt * (sb?.bpm ?? DEFAULT_BPM)) / 60
  const beatPos = sb?.beat ?? freeBeat
  const beat = Math.floor(beatPos)

  const anyShown = blobs.some((b) => b.shown)
  if (mode === null && !anyShown) {
    lastBeat = null
    return
  }

  // The bass: quick to rise, softer to fall, squared so only the hits really swell.
  const raw = audio.bands[0] + audio.bands[1]
  peak = Math.max(raw, 0.01, peak * (1 - 0.15 * dt))
  const target = Math.min(1, raw / peak) ** 2
  level += (target - level) * Math.min(1, calmRate(target > level ? 16 : 3) * dt)

  if (beat !== lastBeat) {
    if (lastBeat !== null && mode !== null && def.colorEvery > 0 && beat % def.colorEvery === 0) recolor(false)
    lastBeat = beat
  }
  if (mode === 'scatter') {
    const hit = hitHeard(dt)
    if (hit !== null) knock(hit)
  }

  // Squash on beats 2 and 4 (the snare), fading over the beat.
  const frac = beatPos - beat
  const snare = beat % 2 === 1 ? Math.exp(-frac * 5) : 0
  const build = mode === 'clash' ? progress() : 0
  const sizeK = def.size * (1 + 0.35 * build)
  const t = now * def.drift

  sincePaint += dt
  const repaint = sincePaint >= PAINT_INTERVAL
  if (repaint) sincePaint = 0

  // Calm visuals: colors drift to their next one instead of snapping on the beat.
  const colorK = Math.min(1, calmRate(def.colorRate) * 0.8 * dt)
  blobs.forEach((b, i) => {
    const want = mode !== null && i < def.count ? 1 : 0
    b.presence = want > b.presence ? Math.min(1, b.presence + dt / FADE_IN) : Math.max(0, b.presence - dt / FADE_OUT)
    if (b.presence === 0) {
      if (b.shown) {
        b.shown = false
        VisibilityComponent.getMutable(b.entity).visible = false
      }
      return
    }
    if (!b.shown) {
      b.shown = true
      VisibilityComponent.getMutable(b.entity).visible = true
    }

    // Scatter: knocked away, dragged back slowly by a weak spring.
    const k = mode === 'scatter' ? 0.25 : 1.5
    b.vel = Vector3.create(
      b.vel.x + (-b.offset.x * k - b.vel.x * 0.8) * dt,
      b.vel.y + (-b.offset.y * k - b.vel.y * 0.8) * dt,
      0
    )
    b.offset = Vector3.create(b.offset.x + b.vel.x * dt, b.offset.y + b.vel.y * dt, 0)
    b.spin += (0.06 * Math.sign(b.rate[2] - 1) - b.spin) * Math.min(1, 0.4 * dt)
    b.roll += b.spin * dt * (mode === 'heavy' || mode === 'clash' ? 2 : 1)
    b.flash = Math.max(0, b.flash - 2.5 * dt)
    b.color = [
      b.color[0] + (b.target[0] - b.color[0]) * (comfort.on ? colorK : Math.min(1, def.colorRate * dt)),
      b.color[1] + (b.target[1] - b.color[1]) * (comfort.on ? colorK : Math.min(1, def.colorRate * dt)),
      b.color[2] + (b.target[2] - b.color[2]) * (comfort.on ? colorK : Math.min(1, def.colorRate * dt))
    ]

    const wander = Vector3.create(4 * Math.sin(t * 0.09 * b.rate[0] + b.phase[0]), 3 * Math.sin(t * 0.07 * b.rate[1] + b.phase[1]), 0)
    const p = Vector3.create(
      b.anchor.x + wander.x + b.offset.x,
      b.anchor.y + wander.y + b.offset.y - SINK * (1 - b.presence) * (mode === null ? 1 : 0),
      b.anchor.z
    )
    const wobble = def.squish * Math.sin(now * (0.7 + 0.4 * b.rate[2]) + b.phase[2])
    const swell = 1 + def.swell * level
    const squash = def.snare * snare
    const s = b.size * sizeK * swell * (0.6 + 0.4 * b.presence)
    const face = Quaternion.lookRotation(Vector3.normalize(Vector3.subtract(VIEWER, p)))
    const tr = Transform.getMutable(b.entity)
    tr.position = p
    tr.rotation = Quaternion.multiply(face, Quaternion.fromAngleAxis((b.roll * 180) / Math.PI, Vector3.Forward()))
    tr.scale = Vector3.create(s * (1 + wobble + squash), s * (1 - wobble - squash), 1)
    if (repaint) paint(b)
  })
}

export function setupLiquid() {
  for (let i = 0; i < PLACES.length; i++) {
    const [az, el, dist, size] = PLACES[i]
    const a = (az * Math.PI) / 180
    const e = (el * Math.PI) / 180
    const anchor = Vector3.create(VIEWER.x + dist * Math.cos(e) * Math.sin(a), VIEWER.y + dist * Math.sin(e), VIEWER.z + dist * Math.cos(e) * Math.cos(a))
    const entity = engine.addEntity()
    Transform.create(entity, { position: anchor, scale: Vector3.Zero() })
    MeshRenderer.setPlane(entity)
    VisibilityComponent.create(entity, { visible: false })
    blobs.push({
      entity,
      variant: i % 4,
      anchor,
      size,
      phase: [random() * 6.28, random() * 6.28, random() * 6.28],
      rate: [0.6 + random() * 0.8, 0.6 + random() * 0.8, 0.5 + random()],
      presence: 0,
      color: SEVENTIES[i % SEVENTIES.length],
      target: SEVENTIES[i % SEVENTIES.length],
      offset: Vector3.Zero(),
      vel: Vector3.Zero(),
      roll: random() * 6.28,
      spin: 0,
      flash: 0,
      shown: false
    })
  }
  engine.addSystem(update)
}
