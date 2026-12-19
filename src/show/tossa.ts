import {
  Billboard,
  BillboardMode,
  engine,
  Entity,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  ParticleSystem,
  PBParticleSystem_BlendMode,
  PBParticleSystem_SimulationSpace,
  TextureWrapMode,
  Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { RGB, setSunDirection, setSunVisible } from '../skyReactive'
import { FLOOR_Y, SCENE_BOUNDS } from '../venue'
import { MOON_DIR, moonIsUp, songSince } from './luna'
import { getSongBeat, songRun } from './show'
import { calmRate } from '../comfort'

// Tossa de Mar: a sweet, romantic afternoon on the Costa Brava, all on the open sea (src/sea.ts).
//  - 'sun-low': the sun hangs low over the sea behind stage left (the same place Luna Roja's sun
//    set) and sinks through the song, touching the horizon at the very end. Its disc shows.
//  - 'sunrise' (How Deep Is Your Love, owner 2026-11-27): the same sun in the same place, rising
//    instead: from below the horizon when the effect comes on, clearing it SUNRISE_PATH's 42.5 s
//    later, then climbing slowly. Its disc shows from the moment it clears the horizon.
//  - 'tossa-coast': the old walled town (Vila Vella) on its headland across the bay, with its round
//    towers and the lighthouse on the point. Like the red moon it is placed from the camera every
//    frame, so it stays on the horizon however you walk. 'lighthouse' lights its lamp at dusk.
//  - 'glitter-*': the sun's reflection, a path of glints twinkling on the water from you toward the
//    sun. It follows the camera too, so everyone sees their own path, like on a real sea. Its rate
//    follows the mids and highs (the guitars), so the lead's notes make the water sparkle. With no
//    sun up it lies toward the red moon instead, in rose-silver glints (How Deep Is Your Love's
//    night), and with neither up it rests.
//  - 'gulls-*': seagulls circling over the sea and the venue, gliding and flapping now and then.
//    Only while the sun is up (owner, 2026-11-27): they fly off and in with it.
//  - 'orbs-*': gentle lights floating around the crowd and over the water. They swell and glow with
//    the bass exactly like 5 años después's oil blobs (owner: reuse that response, on new
//    visuals; recipe in design/gdd.md → Audio reactivity). In the outro they drift away over the
//    sea toward the sunset.
//  - 'sun-dust': golden specks floating in the low sunlight over the crowd.
//  - 'dolphins': the sunny interlude. Two pods leap along the pier's sides, each dolphin once a
//    bar, one beat after the one ahead of it.
//  - 'sailboat': the outro. A small sailboat on the horizon sails off into the sun's path and is gone.
// The slow section (3:50) stretches time: gulls glide in slow motion, the lights barely drift, and
// everything gets slower still toward its end. Without a song (toggled by hand), the sun holds at
// SUN_HELD and the beat runs free at the song's 140 BPM.

const BOUNDS = SCENE_BOUNDS
const SEA_Y = 0.4
const AUDIENCE = { x: 64, z: 62 }
const DEFAULT_BPM = 140
const PAINT_INTERVAL = 0.1

const rad = (deg: number) => (deg * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

// A seeded random sequence, so every client sets everything up the same way.
let seed = 4242
function random() {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

let now = 0
let freeBeat = 0

function songTime(): number | null {
  return songRun.phase === 'playing' && songRun.song !== null ? songRun.time : null
}

// Seconds since an effect came on: on the song's clock when its markers turned it on.
function elapsedSince(id: string, local: number): number {
  const since = songSince(id)
  const t = songTime()
  return since !== null && t !== null ? t - since : now - local
}

// 0..1 through the section that turned `id` on, up to the song's next marker (or `fallback` seconds).
function sectionProgress(id: string, local: number, fallback: number): number {
  const since = songSince(id)
  const t = songTime()
  if (since === null || t === null) return Math.min(1, (now - local) / fallback)
  const next = songRun.song?.markers.find((mk) => mk.at > t + 0.05)?.at ?? since + fallback
  return Math.max(0, Math.min(1, (t - since) / Math.max(0.1, next - since)))
}

function beatNow(): { beat: number; bpm: number } {
  return getSongBeat() ?? { beat: freeBeat, bpm: DEFAULT_BPM }
}

function camera(): Vector3 {
  return (
    Transform.getOrNull(engine.CameraEntity)?.position ??
    Transform.getOrNull(engine.PlayerEntity)?.position ??
    Vector3.create(AUDIENCE.x, FLOOR_Y + 1.7, AUDIENCE.z)
  )
}

function texture(src: string) {
  return Material.Texture.Common({ src, wrapMode: TextureWrapMode.TWM_CLAMP })
}

// Plane UVs (bottom-left, top-left, top-right, bottom-right) for a cell of a sprite sheet, mirrored
// left-to-right when asked. v = 1 is the top of the image.
function cellUvs(col: number, row: number, cols: number, rows: number, mirror: boolean): number[] {
  const u0 = col / cols
  const u1 = (col + 1) / cols
  const v1 = 1 - row / rows
  const v0 = 1 - (row + 1) / rows
  return mirror ? [u1, v0, u1, v1, u0, v1, u0, v0] : [u0, v0, u0, v1, u1, v1, u1, v0]
}

// Faces a sprite plane to the camera, unmirrored (a plane reads correctly from its −Z side, so its
// +Z points away from the viewer), rolled by `roll` degrees counter-clockwise on screen.
function facing(p: Vector3, cam: Vector3, roll: number, upright: boolean): Quaternion {
  const away = Vector3.subtract(p, cam)
  const dir = upright ? Vector3.create(away.x, 0, away.z) : away
  const face = Quaternion.lookRotation(Vector3.normalize(dir), Vector3.Up())
  return roll === 0 ? face : Quaternion.multiply(face, Quaternion.fromAngleAxis(roll, Vector3.Forward()))
}

// ── The sun ──

const SUN_AZ = -60 // degrees from north (+Z) toward east (+X): behind stage left, over the open sea
const SUN_HELD = 12 // degrees above the horizon when toggled by hand
// Elevation along the song (file time, degrees): a long golden afternoon, lower through the slow
// section, touching the horizon as the song ends.
const SUN_PATH: [number, number][] = [
  [0, 15],
  [230.5, 7],
  [263.5, 3.5],
  [305, 0.4]
]
const SUN_DIR = { x: Math.sin(rad(SUN_AZ)), z: Math.cos(rad(SUN_AZ)) } // toward the sun, horizontal

// The sunrise (seconds since 'sunrise' came on, degrees): below the horizon at first, clearing it
// after 42.5 s (How Deep Is Your Love: from 2:42.75 to the first highlight at 3:25.3), then a slow
// climb to the end of the song.
const SUNRISE_PATH: [number, number][] = [
  [0, -5],
  [42.5, 0],
  [75, 3.5],
  [108, 6.5],
  [145, 9]
]
const DISC_MIN_EL = 0.3 // degrees: lowest the light (and the disc) comes from

export type SunMode = 'low' | 'rise'

let sunMode: SunMode | null = null
let sunEl = SUN_HELD
let riseLocal = 0
let discHidden = false // the sunrise hid the disc while below the horizon

export function setTossaSun(mode: SunMode | null) {
  if (mode === 'rise' && sunMode !== 'rise') {
    riseLocal = now
    sunEl = pathAt(SUNRISE_PATH, elapsedSince('sunrise', riseLocal)) // starts where it should be, no glide up
  }
  if (sunMode !== null && mode === null) setSunDirection(null)
  if (mode !== 'rise' && discHidden) {
    discHidden = false
    setSunVisible(true)
  }
  sunMode = mode
  // Placed at once, so the sky never shows a frame of the time-of-day sun in between.
  if (mode !== null) placeSun()
}

// Seagulls fly only while the sun is up (owner).
export function sunIsUp(): boolean {
  return sunMode !== null && sunEl >= 0
}

function pathAt(path: [number, number][], t: number): number {
  if (t <= path[0][0]) return path[0][1]
  for (let i = 1; i < path.length; i++) {
    const [t1, e1] = path[i]
    const [t0, e0] = path[i - 1]
    if (t <= t1) return e0 + ((e1 - e0) * (t - t0)) / (t1 - t0)
  }
  return path[path.length - 1][1]
}

function sunTarget(): number {
  if (sunMode === 'rise') return pathAt(SUNRISE_PATH, elapsedSince('sunrise', riseLocal))
  const t = songTime()
  if (t === null || songRun.song?.id !== 'tossa-de-mar') return SUN_HELD
  for (let i = 1; i < SUN_PATH.length; i++) {
    const [t1, e1] = SUN_PATH[i]
    const [t0, e0] = SUN_PATH[i - 1]
    if (t <= t1) return e0 + ((e1 - e0) * Math.max(0, t - t0)) / (t1 - t0)
  }
  return SUN_PATH[SUN_PATH.length - 1][1]
}

function updateSun(dt: number) {
  if (sunMode === null) return
  // Eased, so a jump in the test player glides there.
  sunEl += (sunTarget() - sunEl) * Math.min(1, 1.5 * dt)
  placeSun()
}

function placeSun() {
  // Below the horizon the disc is hidden and the light skims in from just above it, never from below.
  const below = sunMode === 'rise' && sunEl < 0
  if (below || discHidden) {
    discHidden = below
    setSunVisible(!below)
  }
  const el = rad(Math.max(DISC_MIN_EL, sunEl))
  // The component takes the direction the light travels: from the sun toward the scene.
  setSunDirection(Vector3.create(-Math.cos(el) * SUN_DIR.x, -Math.sin(el), -Math.cos(el) * SUN_DIR.z))
}

// ── Far things: the headland, its lighthouse, the sailboat ──

// Distance from the camera along a horizontal direction that keeps a plane `halfTan` wide (tan of
// its half angle) inside the scene, as the red moon does (luna.ts).
function farDistance(cam: Vector3, dx: number, dz: number, halfTan: number): number {
  const tx = dx > 0 ? (BOUNDS.x1 - cam.x) / dx : dx < 0 ? (BOUNDS.x0 - cam.x) / dx : Infinity
  const tz = dz > 0 ? (BOUNDS.z1 - cam.z) / dz : dz < 0 ? (BOUNDS.z0 - cam.z) / dz : Infinity
  return Math.max(30, Math.min(170, (Math.min(tx, tz) - 1) / (1 + halfTan * 1.5)))
}

// Places a camera-facing plane (Billboard BM_Y) spanning `width` degrees, from `bottom` to `top`
// degrees of elevation, at azimuth `az`, as far out as the scene allows; `shift` moves it sideways
// by that fraction of `shiftWidth` degrees (to put the lighthouse lamp on the headland's point).
function placeFar(e: Entity, cam: Vector3, az: number, bottom: number, top: number, width: number, shift = 0, shiftWidth = 0, nearer = 1) {
  const dx = Math.sin(rad(az))
  const dz = Math.cos(rad(az))
  const halfTan = Math.tan(rad(Math.max(width, shiftWidth) / 2))
  const d = farDistance(cam, dx, dz, halfTan) * nearer
  const side = shift * 2 * d * Math.tan(rad(shiftWidth / 2))
  const yTop = cam.y + d * Math.tan(rad(top))
  const yBottom = cam.y + d * Math.tan(rad(bottom))
  const t = Transform.getMutable(e)
  // Sideways is the camera's right when looking along (dx, dz).
  t.position = Vector3.create(cam.x + dx * d + dz * side, (yTop + yBottom) / 2, cam.z + dz * d - dx * side)
  t.scale = Vector3.create(2 * d * Math.tan(rad(width / 2)), Math.max(0.001, yTop - yBottom), 1)
}

const HEADLAND_TEXTURE = 'assets/Images/tossa-headland.png'
const HEADLAND_AZ = 44 // to the right of the stage, clear of the screen from the crowd
const HEADLAND_WIDTH = 34 // degrees
const HEADLAND_HEIGHT = HEADLAND_WIDTH / 8 // the texture is 8:1
const HEADLAND_BOTTOM = -0.3
const LAMP = { u: 0.872, v: 0.6 } // the lighthouse's top in the headland texture
const LAMP_SIZE = 0.35 // degrees, radius
const LAMP_PERIOD = 6 // seconds between flashes (one a 6 s turn of the light: far under 3/s)

const BOAT_TEXTURE = 'assets/Images/sailboat.png'
const BOAT_TIME = 42 // seconds to sail away (4:23.5 → 5:05)
const BOAT_FROM = { az: -36, size: 2.2 } // degrees
const BOAT_TO = { az: SUN_AZ + 2, size: 0.2 }

let coastOn = false
let lampOn = false
let boatOn = false
let boatLocal = 0
let headland: Entity | null = null
let lamp: Entity | null = null
let boat: Entity | null = null
let coastShown = false
let lampShown = false
let boatShown = false
let lampGlow = 0
let lampPainted = -1

export function setTossaCoast(coast: boolean, lighthouse: boolean, sailboat: boolean) {
  if (sailboat && !boatOn) boatLocal = now
  coastOn = coast
  lampOn = coast && lighthouse
  boatOn = sailboat
}

function show(e: Entity | null, visible: boolean) {
  if (e !== null) VisibilityComponent.getMutable(e).visible = visible
}

function updateFar(dt: number, cam: Vector3) {
  if (coastOn !== coastShown) {
    coastShown = coastOn
    show(headland, coastOn)
  }
  if (coastOn && headland !== null) placeFar(headland, cam, HEADLAND_AZ, HEADLAND_BOTTOM, HEADLAND_BOTTOM + HEADLAND_HEIGHT, HEADLAND_WIDTH)

  // The lighthouse lamp: a soft glow that swells into a flash as the light turns toward us.
  const want = lampOn ? 1 : 0
  lampGlow += (want - lampGlow) * Math.min(1, 0.4 * dt) // the lamp warms up over a few seconds
  if ((lampGlow > 0.01) !== lampShown) {
    lampShown = lampGlow > 0.01
    show(lamp, lampShown)
  }
  if (lampShown && lamp !== null) {
    const phase = (now % LAMP_PERIOD) / LAMP_PERIOD
    const flash = Math.exp(-(((phase - 0.5) / 0.05) ** 2))
    const r = LAMP_SIZE * (0.6 + 0.9 * flash)
    const elLamp = HEADLAND_BOTTOM + HEADLAND_HEIGHT * LAMP.v
    placeFar(lamp, cam, HEADLAND_AZ, elLamp - r, elLamp + r, 2 * r, LAMP.u - 0.5, HEADLAND_WIDTH, 0.99)
    const glow = lampGlow * (0.8 + 4 * flash)
    if (Math.abs(glow - lampPainted) > 0.05) {
      lampPainted = glow
      Material.setPbrMaterial(lamp, {
        texture: texture(SOFT_DOT),
        alphaTexture: texture(SOFT_DOT),
        emissiveTexture: texture(SOFT_DOT),
        albedoColor: Color4.create(1, 0.9, 0.7, Math.min(1, 0.4 + 0.6 * flash) * lampGlow),
        emissiveColor: Color3.create(1, 0.85, 0.6),
        emissiveIntensity: glow * 3,
        roughness: 1,
        castShadows: false,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
      })
    }
  }

  // The sailboat: from a little left of the stage toward the sun's path, shrinking into the distance.
  const p = boatOn ? Math.max(0, Math.min(1, elapsedSince('sailboat', boatLocal) / BOAT_TIME)) : 1
  const visible = boatOn && p < 1
  if (visible !== boatShown) {
    boatShown = visible
    show(boat, visible)
  }
  if (visible && boat !== null) {
    const k = p * p * (3 - 2 * p)
    const size = BOAT_FROM.size + (BOAT_TO.size - BOAT_FROM.size) * Math.sqrt(p)
    const az = BOAT_FROM.az + (BOAT_TO.az - BOAT_FROM.az) * k
    placeFar(boat, cam, az, -0.12 * size, 0.88 * size, size, 0, 0, 0.98)
  }
}

// ── The sun's glitter on the water ──

const GLINT_TEXTURE = 'assets/Images/sun-glint.png'
// Out of focus, for How Deep Is Your Love (owner, 2026-12-19: the crisp glints were too sharp there).
const SOFT_GLINT_TEXTURE = 'assets/Images/sun-glint-soft.png'
const SOFT_DOT = 'assets/Images/soft-dot.png'
const GLITTER_START = 6 // metres from the camera (under the pier the floor hides them anyway)
const GLITTER_MAX = 135
const GLITTER_WIDTH = 26
const GLINT_HDR = 4
const MOON_GLINT_HDR = 2.6
const MOON_GLINT_RATE = 0.6 // share of the sun's glints

export type GlitterMode = 'soft' | 'shine' | 'solo' | 'blaze'

// rate: glints a second; follow: how much of the rate rides on the guitars (mids and highs).
const GLITTER: Record<GlitterMode, { rate: number; size: number; follow: number; warmth: number }> = {
  soft: { rate: 260, size: 2.2, follow: 0.3, warmth: 0.1 },
  shine: { rate: 420, size: 2.6, follow: 0.45, warmth: 0.1 },
  solo: { rate: 460, size: 2.7, follow: 0.85, warmth: 0.2 },
  blaze: { rate: 600, size: 3, follow: 0.7, warmth: 0.5 }
}

let glitter: Entity | null = null
let glitterMode: GlitterMode | null = null
let glitterActive = false
let glitterSoft = false
let glitterLength = 0
let sparkle = 0
let sparklePeak = 0.01
let sinceGlitter = PAINT_INTERVAL

export function setGlitter(mode: GlitterMode | null, soft = false) {
  glitterMode = mode
  if (soft !== glitterSoft && glitter !== null) {
    glitterSoft = soft
    ParticleSystem.getMutable(glitter).texture = { src: soft ? SOFT_GLINT_TEXTURE : GLINT_TEXTURE }
  }
}

// Which light the glitter lies toward: the sun when it is up, else the moon, else none.
function glitterSource(): 'sun' | 'moon' | null {
  if (sunIsUp()) return 'sun'
  return moonIsUp() ? 'moon' : null
}

function updateGlitter(dt: number, cam: Vector3) {
  // The guitars: mids and highs, auto-gained, quick up and a little slower down.
  const raw = audio.bands[3] + audio.bands[4] + audio.bands[5] + audio.bands[6]
  sparklePeak = Math.max(raw, 0.01, sparklePeak * (1 - 0.15 * dt))
  const target = Math.min(1, raw / sparklePeak)
  sparkle += (target - sparkle) * Math.min(1, (target > sparkle ? 12 : 2.5) * dt)

  sinceGlitter += dt
  if (glitter === null || sinceGlitter < PAINT_INTERVAL) return
  sinceGlitter = 0
  const source = glitterMode === null ? null : glitterSource()
  if ((source !== null) !== glitterActive) {
    glitterActive = source !== null
    ParticleSystem.getMutable(glitter).active = glitterActive // the glints in the air finish their lives
  }
  if (glitterMode === null || source === null) return
  const look = GLITTER[glitterMode]
  const dir = source === 'sun' ? SUN_DIR : MOON_DIR
  const edge = farDistance(cam, dir.x, dir.z, 0) - 2
  const length = Math.max(10, Math.min(GLITTER_MAX, edge - GLITTER_START))
  const mid = GLITTER_START + length / 2
  const t = Transform.getMutable(glitter)
  t.position = Vector3.create(cam.x + dir.x * mid, SEA_Y + 0.3, cam.z + dir.z * mid) // just over the surface
  // A box emits along the emitter's forward (+Z): point it up, with its length toward the light.
  t.rotation = Quaternion.lookRotation(Vector3.Up(), Vector3.create(dir.x, 0, dir.z))
  const ps = ParticleSystem.getMutable(glitter)
  if (Math.abs(length - glitterLength) > 3) {
    glitterLength = length
    ps.shape = ParticleSystem.Shape.Box({ size: Vector3.create(GLITTER_WIDTH, length, 0.1) })
  }
  // Without analysis (mobile, Bevy, silence) the level stays 0: the rate rests at its lower end.
  ps.rate = look.rate * (1 - look.follow + look.follow * 1.6 * sparkle) * (length / GLITTER_MAX + 0.3)
  // Whiter with the sun high, golden as it sinks; hotter in the distorted sections. Under the red
  // moon, fewer and dimmer rose-silver glints.
  const low = Math.max(0, Math.min(1, 1 - sunEl / 15)) * 0.7 + look.warmth
  // Above 1 (HDR) so they outshine the silver water toward the sun and bloom.
  const c: RGB =
    source === 'sun'
      ? [GLINT_HDR, GLINT_HDR * (0.95 - 0.35 * low), GLINT_HDR * (0.82 - 0.55 * low)]
      : [MOON_GLINT_HDR, MOON_GLINT_HDR * (0.6 - 0.2 * look.warmth), MOON_GLINT_HDR * (0.55 - 0.3 * look.warmth)]
  if (source === 'moon') ps.rate *= MOON_GLINT_RATE
  ps.initialColor = { start: Color4.create(c[0], c[1], c[2], 1), end: Color4.create(c[0], c[1] * 0.92, c[2] * 0.85, 0.85) }
  ps.initialSize = { start: look.size * 0.45, end: look.size }
}

// ── Seagulls ──

const GULL_TEXTURE = 'assets/Images/gull-flap.png' // 4 × 2 frames, one wingbeat
const GULL_SIZE = 2.1 // metres, the plane's width (wingspan ~1.6 m)
const GULL_SPEED = 9 // m/s
const GLIDE_FRAME = 2
const FLAP_FPS = 24 // three wingbeats a second

export type GullMode = 'few' | 'many' | 'slow' | 'away'

type Gull = {
  entity: Entity
  center: Vector3
  radius: number
  height: number
  angle: number
  dir: number // +1 / −1, which way round it circles
  bob: number
  flapFor: number // seconds of flapping left
  glideFor: number // seconds of gliding left
  frameClock: number
  frame: number
  presence: number
  away: Vector3 | null // position once it heads off toward the sun
  shown: boolean
}

const gulls: Gull[] = []
let gullMode: GullMode | null = null
let pace = 1 // 1 = normal speed; the slow section stretches time
let slowLocal = 0

export function setGulls(mode: GullMode | null) {
  if (mode === 'slow' && gullMode !== 'slow') slowLocal = now
  if (mode === 'away' && gullMode !== 'away') {
    for (const g of gulls) g.away = null // set from where each one is on the next frame
  }
  gullMode = mode
}

function gullCount(): number {
  return gullMode === 'many' ? 8 : gullMode === null ? 0 : gullMode === 'slow' ? 4 : 6
}

function circlePoint(g: Gull): Vector3 {
  return Vector3.create(
    g.center.x + Math.cos(g.angle) * g.radius,
    g.height + 2 * Math.sin(g.bob),
    g.center.z + Math.sin(g.angle) * g.radius
  )
}

function updateGulls(dt: number, cam: Vector3) {
  const count = sunIsUp() ? gullCount() : 0
  gulls.forEach((g, i) => {
    const want = i < count ? 1 : 0
    g.presence = want > g.presence ? Math.min(1, g.presence + dt / 2.5) : Math.max(0, g.presence - dt / 2.5)
    if (g.presence === 0 && (gullMode !== 'away' || g.away === null)) {
      if (g.shown) {
        g.shown = false
        show(g.entity, false)
      }
      g.away = null
      return
    }
    const speed = GULL_SPEED * pace
    g.angle += (g.dir * speed * dt) / g.radius
    g.bob += dt * 0.35 * pace

    let p: Vector3
    let roll: number
    if (gullMode === 'away' && i < count) {
      // Off toward the sunset, climbing slowly, gone as it nears the scene's edge.
      if (g.away === null) g.away = circlePoint(g)
      g.away = Vector3.create(g.away.x + SUN_DIR.x * speed * dt, g.away.y + 0.6 * dt, g.away.z + SUN_DIR.z * speed * dt)
      p = g.away
      const margin = Math.min(p.x - BOUNDS.x0, BOUNDS.x1 - p.x, p.z - BOUNDS.z0, BOUNDS.z1 - p.z)
      g.presence = Math.min(g.presence, Math.max(0, (margin - 3) / 15))
      roll = 4 * Math.sin(now * 0.7 + i)
    } else {
      p = circlePoint(g)
      roll = g.dir * 14 + 4 * Math.sin(now * 0.6 + i) // banking into the turn
    }

    // Glide, then a burst of wingbeats; in the slow section they only glide.
    if (g.flapFor > 0) {
      g.flapFor -= dt
      g.frameClock += dt * FLAP_FPS
    } else {
      g.glideFor -= dt
      g.frameClock = GLIDE_FRAME
      if (g.glideFor <= 0 && gullMode !== 'slow') {
        g.flapFor = 0.66 + random() * 1.3
        g.glideFor = 2.5 + random() * 5
        g.frameClock = GLIDE_FRAME
      }
    }
    const frame = Math.floor(g.frameClock) % 8
    if (frame !== g.frame) {
      g.frame = frame
      MeshRenderer.setPlane(g.entity, cellUvs(frame % 4, Math.floor(frame / 4), 4, 2, false))
    }
    if (!g.shown) {
      g.shown = true
      show(g.entity, true)
    }
    const s = GULL_SIZE * (0.3 + 0.7 * g.presence)
    const tr = Transform.getMutable(g.entity)
    tr.position = p
    tr.rotation = facing(p, cam, roll, false)
    tr.scale = Vector3.create(s, s / 2, 1)
  })
}

// ── Gentle lights ──

export type OrbMode = 'soft' | 'warm' | 'blaze' | 'slow' | 'away'

type OrbDef = {
  count: number
  size: number // metres
  glow: number
  swell: number // growth with the bass (the oil-blob recipe)
  palette: RGB[]
  drift: number
  rise: number // per second, the bass level following up (recipe: 16)
  fall: number // per second, falling (recipe: 3)
}

const PEARL: RGB[] = [
  [1, 0.92, 0.78],
  [1, 0.82, 0.7],
  [0.95, 0.9, 0.85]
]
const WARM: RGB[] = [
  [1, 0.78, 0.5],
  [1, 0.66, 0.55],
  [1, 0.88, 0.62],
  [0.95, 0.7, 0.75]
]
const BLAZE: RGB[] = [
  [1, 0.55, 0.2],
  [1, 0.4, 0.35],
  [1, 0.75, 0.3],
  [1, 0.45, 0.55]
]
const DUSK: RGB[] = [
  [1, 0.62, 0.45],
  [0.95, 0.55, 0.6],
  [1, 0.75, 0.55]
]

const ORBS: Record<OrbMode, OrbDef> = {
  soft: { count: 12, size: 0.55, glow: 1.6, swell: 0.25, palette: PEARL, drift: 1, rise: 16, fall: 3 },
  warm: { count: 20, size: 0.65, glow: 2, swell: 0.3, palette: WARM, drift: 1, rise: 16, fall: 3 },
  blaze: { count: 24, size: 0.8, glow: 2.8, swell: 0.45, palette: BLAZE, drift: 1.6, rise: 16, fall: 3 },
  slow: { count: 20, size: 0.65, glow: 1.4, swell: 0.15, palette: DUSK, drift: 0.4, rise: 4, fall: 0.8 },
  away: { count: 24, size: 0.65, glow: 2, swell: 0.25, palette: DUSK, drift: 0.6, rise: 16, fall: 3 }
}
const ORB_AWAY_TIME = 40 // seconds to drift out over the sea toward the sunset
const ORB_AWAY_DISTANCE = 90

type Orb = {
  entity: Entity
  anchor: Vector3
  phase: [number, number, number]
  rate: [number, number, number]
  presence: number
  color: RGB
  shown: boolean
}

const orbs: Orb[] = []
let orbMode: OrbMode | null = null
let orbDef: OrbDef = ORBS.soft
let orbLocal = 0
let wanderClock = 0
let bass = 0 // 0..1
let bassPeak = 0.01
let sinceOrbPaint = PAINT_INTERVAL

export function setOrbs(mode: OrbMode | null) {
  if (mode === orbMode) return
  if (mode === 'away') orbLocal = now
  orbMode = mode
  if (mode !== null) orbDef = ORBS[mode]
}

function updateOrbs(dt: number) {
  // The oil blobs' bass pulse (design/gdd.md): bands 0-1, auto-gained by its decaying peak, squared,
  // followed at 16/s up and 3/s down.
  const raw = audio.bands[0] + audio.bands[1]
  bassPeak = Math.max(raw, 0.01, bassPeak * (1 - 0.15 * dt))
  const target = Math.min(1, raw / bassPeak) ** 2
  bass += (target - bass) * Math.min(1, calmRate(target > bass ? orbDef.rise : orbDef.fall) * dt)

  const anyShown = orbs.some((o) => o.shown)
  if (orbMode === null && !anyShown) return
  wanderClock += dt * orbDef.drift * pace
  sinceOrbPaint += dt
  const repaint = sinceOrbPaint >= PAINT_INTERVAL
  if (repaint) sinceOrbPaint = 0

  const awayK = orbMode === 'away' ? Math.min(1, elapsedSince('orbs-away', orbLocal) / ORB_AWAY_TIME) : 0
  orbs.forEach((o, i) => {
    const want = orbMode !== null && i < orbDef.count ? 1 - Math.max(0, (awayK - 0.75) / 0.25) : 0
    o.presence = want > o.presence ? Math.min(1, o.presence + dt / 2) : Math.max(0, o.presence - dt / 2.5)
    if (o.presence === 0) {
      if (o.shown) {
        o.shown = false
        show(o.entity, false)
      }
      return
    }
    if (!o.shown) {
      o.shown = true
      show(o.entity, true)
    }
    const t = wanderClock
    let p = Vector3.create(
      o.anchor.x + 1.8 * Math.sin(t * 0.21 * o.rate[0] + o.phase[0]),
      o.anchor.y + 1.2 * Math.sin(t * 0.17 * o.rate[1] + o.phase[1]),
      o.anchor.z + 1.8 * Math.sin(t * 0.19 * o.rate[2] + o.phase[2])
    )
    let far = 1
    if (awayK > 0) {
      // Out over the sea toward the sunset, rising: going off into the distance.
      const k = awayK * awayK
      p = Vector3.create(p.x + SUN_DIR.x * ORB_AWAY_DISTANCE * k, p.y + 12 * awayK, p.z + SUN_DIR.z * ORB_AWAY_DISTANCE * k)
      const margin = Math.min(p.x - BOUNDS.x0, BOUNDS.x1 - p.x, p.z - BOUNDS.z0, BOUNDS.z1 - p.z)
      if (margin < 4) p = Vector3.create(Math.max(BOUNDS.x0 + 4, Math.min(BOUNDS.x1 - 4, p.x)), p.y, Math.max(BOUNDS.z0 + 4, Math.min(BOUNDS.z1 - 4, p.z)))
      far = 1 - 0.5 * awayK
    }
    const s = orbDef.size * (1 + orbDef.swell * bass) * (0.4 + 0.6 * o.presence) * far
    const tr = Transform.getMutable(o.entity)
    tr.position = p
    tr.scale = Vector3.create(s, s, s)
    if (repaint) {
      const target = orbDef.palette[i % orbDef.palette.length]
      o.color = [o.color[0] + (target[0] - o.color[0]) * 0.1, o.color[1] + (target[1] - o.color[1]) * 0.1, o.color[2] + (target[2] - o.color[2]) * 0.1]
      const c = o.color
      Material.setPbrMaterial(o.entity, {
        texture: texture(SOFT_DOT),
        alphaTexture: texture(SOFT_DOT),
        emissiveTexture: texture(SOFT_DOT),
        albedoColor: Color4.create(c[0], c[1], c[2], 0.9 * o.presence),
        emissiveColor: Color3.create(c[0], c[1], c[2]),
        emissiveIntensity: orbDef.glow * (0.55 + 0.9 * bass) * o.presence,
        roughness: 1,
        metallic: 0,
        castShadows: false,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
      })
    }
  })
}

// ── Golden dust in the sunlight ──

export type DustMode = 'float' | 'slow'

let dust: Entity | null = null
let dustMode: DustMode | null = null

export function setSunDust(mode: DustMode | null) {
  if (mode === dustMode || dust === null) return
  dustMode = mode
  const ps = ParticleSystem.getMutable(dust)
  ps.active = mode !== null // the ones in the air finish their lives
  if (mode === null) return
  const slow = mode === 'slow'
  ps.rate = slow ? 12 : 22
  ps.lifetime = slow ? 20 : 13
  ps.initialVelocitySpeed = slow ? { start: 0.01, end: 0.05 } : { start: 0.05, end: 0.2 }
  ps.additionalForce = slow ? Vector3.create(0.005, 0.002, -0.004) : Vector3.create(0.03, 0.008, -0.02)
}

// ── Dolphins ──

const DOLPHIN_TEXTURE = 'assets/Images/dolphin.png'
const DOLPHIN_LENGTH = 2.6 // metres, the plane (2:1)
const LEAP_TIME = 1.1 // seconds in the air
const LEAP_HEIGHT = 2.6
const POD_SPEED = 8 // m/s
const POD_SIZE = 3
// Lanes along the pier's sides, out on the water: from (x, z0) to (x, z1). The second pod sets off
// four bars (6.86 s at 140 BPM) after the first.
const PODS = [
  { x: 30, z0: 22, z1: 172, delay: 0 },
  { x: 98, z0: 172, z1: 22, delay: (16 * 60) / DEFAULT_BPM }
]

type Dolphin = {
  entity: Entity
  pod: number
  slot: number // place in the pod: each leaps one beat after the one ahead
  leapAt: number | null // local clock when the current leap started
  from: Vector3
  heading: number // +1 / −1 along z
  shown: boolean
  mirrored: boolean | null
}

const dolphins: Dolphin[] = []
let dolphinsOn = false
let dolphinsLocal = 0
let splash: Entity | null = null
let splashUntil = 0
let lastPodBeat: number | null = null

export function setDolphins(on: boolean) {
  if (on && !dolphinsOn) dolphinsLocal = now
  dolphinsOn = on
}

// Where a dolphin is in its lane right now, or null when its pod is not out.
function laneSpot(d: Dolphin): Vector3 | null {
  if (!dolphinsOn) return null
  const pod = PODS[d.pod]
  const t = elapsedSince('dolphins', dolphinsLocal) - pod.delay
  const length = Math.abs(pod.z1 - pod.z0)
  const along = t * POD_SPEED - d.slot * 3.2
  if (along < 0 || along > length) return null
  const side = (d.slot - 1) * 1.6
  return Vector3.create(pod.x + side, SEA_Y, pod.z0 + Math.sign(pod.z1 - pod.z0) * along)
}

function makeSplash(p: Vector3) {
  if (splash === null) return
  Transform.getMutable(splash).position = Vector3.create(p.x, SEA_Y + 0.1, p.z)
  ParticleSystem.getMutable(splash).active = true
  splashUntil = now + 0.12
}

function updateDolphins(cam: Vector3) {
  // A leap starts on the beat: each dolphin once a bar, one beat after the one ahead of it.
  const beat = Math.floor(beatNow().beat)
  const newBeat = lastPodBeat !== null && beat !== lastPodBeat
  lastPodBeat = beat
  if (splash !== null && splashUntil > 0 && now > splashUntil) {
    splashUntil = 0
    ParticleSystem.getMutable(splash).active = false
  }

  for (const d of dolphins) {
    if (d.leapAt === null && newBeat && (((beat - d.slot) % 4) + 4) % 4 === 0) {
      const spot = laneSpot(d)
      if (spot !== null) {
        d.leapAt = now
        d.from = spot
        d.heading = Math.sign(PODS[d.pod].z1 - PODS[d.pod].z0)
        makeSplash(spot)
      }
    }
    if (d.leapAt === null) {
      if (d.shown) {
        d.shown = false
        show(d.entity, false)
      }
      continue
    }
    // A leap in progress always finishes, even when the effect has just ended.
    const u = (now - d.leapAt) / LEAP_TIME
    const along = POD_SPEED * LEAP_TIME
    const p = Vector3.create(d.from.x, SEA_Y + 4 * LEAP_HEIGHT * u * (1 - u), d.from.z + d.heading * along * u)
    if (u >= 1) {
      d.leapAt = null
      makeSplash(p)
      continue
    }
    if (!d.shown) {
      d.shown = true
      show(d.entity, true)
    }
    // Nose along its path: right or left on screen, depending on where you watch from.
    const right = Vector3.cross(Vector3.Up(), Vector3.subtract(p, cam)) // camera's right, unnormalised
    const mirrored = d.heading * right.z < 0
    if (mirrored !== d.mirrored) {
      d.mirrored = mirrored
      MeshRenderer.setPlane(d.entity, cellUvs(0, 0, 1, 1, mirrored))
    }
    const climb = deg(Math.atan2((4 * LEAP_HEIGHT * (1 - 2 * u)) / LEAP_TIME, POD_SPEED))
    const tr = Transform.getMutable(d.entity)
    tr.position = p
    tr.rotation = facing(p, cam, mirrored ? -climb : climb, true)
  }
}

// ── Setup ──

function updatePace(dt: number) {
  // The slow section: from half speed, slower still toward its end (owner: stretching the time).
  const slowing = gullMode === 'slow' || orbMode === 'slow'
  const k = slowing ? sectionProgress(gullMode === 'slow' ? 'gulls-slow' : 'orbs-slow', slowLocal, 33) : 0
  const target = slowing ? 0.5 - 0.32 * k * k : 1
  pace += (target - pace) * Math.min(1, 0.8 * dt)
}

function update(dt: number) {
  now += dt
  freeBeat += (dt * DEFAULT_BPM) / 60
  const cam = camera()
  updatePace(dt)
  updateSun(dt)
  updateFar(dt, cam)
  updateGlitter(dt, cam)
  updateGulls(dt, cam)
  updateOrbs(dt)
  updateDolphins(cam)
}

function hiddenPlane(billboard: boolean): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(AUDIENCE.x, -20, AUDIENCE.z), scale: Vector3.Zero() })
  MeshRenderer.setPlane(e)
  if (billboard) Billboard.create(e, { billboardMode: BillboardMode.BM_Y })
  VisibilityComponent.create(e, { visible: false })
  return e
}

function spriteMaterial(e: Entity, src: string, emissive: number, alphaBlend: boolean) {
  Material.setPbrMaterial(e, {
    texture: texture(src),
    alphaTexture: texture(src),
    emissiveTexture: emissive > 0 ? texture(src) : undefined,
    emissiveColor: emissive > 0 ? Color3.White() : undefined,
    emissiveIntensity: emissive,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: alphaBlend ? MaterialTransparencyMode.MTM_ALPHA_BLEND : MaterialTransparencyMode.MTM_ALPHA_TEST,
    alphaTest: alphaBlend ? undefined : 0.5
  })
}

export function setupTossa() {
  headland = hiddenPlane(true)
  spriteMaterial(headland, HEADLAND_TEXTURE, 0.15, true)
  lamp = hiddenPlane(true)
  boat = hiddenPlane(true)
  spriteMaterial(boat, BOAT_TEXTURE, 0.2, true)
  // The boat sails toward the sun (screen left from the crowd): its bow, drawn on the right, flips.
  MeshRenderer.setPlane(boat, cellUvs(0, 0, 1, 1, true))

  glitter = engine.addEntity()
  Transform.create(glitter, { position: Vector3.create(AUDIENCE.x, SEA_Y, AUDIENCE.z) })
  ParticleSystem.create(glitter, {
    active: false,
    rate: 90,
    maxParticles: 520,
    lifetime: 0.6,
    initialSize: { start: 0.4, end: 0.9 },
    sizeOverTime: { start: 1.2, end: 0 }, // a twinkle: pops and shrinks away
    initialVelocitySpeed: { start: 0, end: 0.05 },
    initialColor: { start: Color4.create(1, 0.95, 0.82, 1), end: Color4.create(1, 0.88, 0.7, 0.85) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0.2) },
    gravity: 0,
    texture: { src: GLINT_TEXTURE },
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(GLITTER_WIDTH, GLITTER_MAX, 0.1) })
  })

  for (let i = 0; i < 8; i++) {
    const e = hiddenPlane(false)
    spriteMaterial(e, GULL_TEXTURE, 0.3, false)
    MeshRenderer.setPlane(e, cellUvs(GLIDE_FRAME, 0, 4, 2, false))
    // Circles over the sea on both sides, behind the stage and now and then over the crowd.
    const a = random() * Math.PI * 2
    const r = 25 + random() * 55
    gulls.push({
      entity: e,
      center: Vector3.create(AUDIENCE.x + Math.cos(a) * r, 0, AUDIENCE.z + 20 + Math.sin(a) * r),
      radius: 16 + random() * 22,
      height: FLOOR_Y + 12 + random() * 16,
      angle: random() * Math.PI * 2,
      dir: random() < 0.5 ? -1 : 1,
      bob: random() * 6.28,
      flapFor: 0,
      glideFor: random() * 4,
      frameClock: GLIDE_FRAME,
      frame: GLIDE_FRAME,
      presence: 0,
      away: null,
      shown: false
    })
  }

  for (let i = 0; i < 24; i++) {
    // Around the crowd and over the water by the pier, clear of the stage and the screen.
    let anchor: Vector3
    do {
      const a = random() * Math.PI * 2
      const r = 16 + random() * 30
      anchor = Vector3.create(AUDIENCE.x + Math.cos(a) * r, FLOOR_Y + 2.5 + random() * 9, AUDIENCE.z + Math.sin(a) * r)
    } while (anchor.z > 74 && Math.abs(anchor.x - AUDIENCE.x) < 16)
    const e = engine.addEntity()
    Transform.create(e, { position: anchor, scale: Vector3.Zero() })
    MeshRenderer.setPlane(e)
    Billboard.create(e, { billboardMode: BillboardMode.BM_ALL })
    VisibilityComponent.create(e, { visible: false })
    orbs.push({
      entity: e,
      anchor,
      phase: [random() * 6.28, random() * 6.28, random() * 6.28],
      rate: [0.6 + random() * 0.8, 0.6 + random() * 0.8, 0.6 + random() * 0.8],
      presence: 0,
      color: PEARL[i % PEARL.length],
      shown: false
    })
  }

  dust = engine.addEntity()
  Transform.create(dust, { position: Vector3.create(AUDIENCE.x, FLOOR_Y + 6, 60) })
  ParticleSystem.create(dust, {
    active: false,
    rate: 22,
    maxParticles: 300,
    lifetime: 13,
    initialSize: { start: 0.05, end: 0.11 },
    initialVelocitySpeed: { start: 0.05, end: 0.2 },
    initialColor: { start: Color4.create(1, 0.88, 0.6, 0.9), end: Color4.create(1, 0.75, 0.45, 0.8) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    gravity: 0,
    additionalForce: Vector3.create(0.03, 0.008, -0.02),
    texture: { src: SOFT_DOT },
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(56, 9, 56) })
  })

  for (let pod = 0; pod < PODS.length; pod++) {
    for (let slot = 0; slot < POD_SIZE; slot++) {
      const e = engine.addEntity()
      Transform.create(e, { position: Vector3.create(AUDIENCE.x, -20, AUDIENCE.z), scale: Vector3.create(DOLPHIN_LENGTH, DOLPHIN_LENGTH / 2, 1) })
      MeshRenderer.setPlane(e)
      VisibilityComponent.create(e, { visible: false })
      spriteMaterial(e, DOLPHIN_TEXTURE, 0.1, false)
      dolphins.push({ entity: e, pod, slot, leapAt: null, from: Vector3.Zero(), heading: 1, shown: false, mirrored: null })
    }
  }
  splash = engine.addEntity()
  Transform.create(splash, { position: Vector3.create(AUDIENCE.x, SEA_Y, AUDIENCE.z) })
  ParticleSystem.create(splash, {
    active: false,
    rate: 160,
    maxParticles: 80,
    lifetime: 0.9,
    initialSize: { start: 0.12, end: 0.3 },
    sizeOverTime: { start: 1, end: 0.4 },
    initialVelocitySpeed: { start: 2, end: 4 },
    initialColor: { start: Color4.create(1, 1, 1, 0.9), end: Color4.create(0.85, 0.95, 1, 0.8) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    gravity: 1,
    texture: { src: SOFT_DOT },
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    shape: ParticleSystem.Shape.Sphere({ radius: 0.5 })
  })

  engine.addSystem(update)
}
