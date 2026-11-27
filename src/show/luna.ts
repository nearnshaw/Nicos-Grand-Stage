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
import { comfort } from '../comfort'
import { flashSky, RGB, setSunBoost, setSunColor, setSunDirection, setSunVisible } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { getSongBeat, songRun } from './show'

// Luna Roja: a red moon rises over the sea behind the stage's right side.
// The sea around the raised pier only shows while the 'sea' effect is on (src/sea.ts).
//  - 'moon-light': the sun's disc is hidden (owner) and its light comes from the moon's direction,
//    low over the horizon and tinted the moon's red, so the water's own shine draws the moon's
//    reflection on the sea.
//  - 'moon': the red moon. It must look infinitely far away (owner: the crowd walks around and
//    must not notice it is close), so it follows the camera: every frame it is placed at a fixed
//    direction from the camera, as far out as the scene allows, and scaled with that distance, so
//    its size and place in the sky never change as you move. It is a camera-facing disc cut off at
//    the true horizon (eye level), so it rises from beyond the sea, not out of the water in front.
//    It clears the horizon RISE_TIME seconds after it comes on, then keeps climbing slowly.
//  - 'moon-pulse': the snare flares the moon's halo and its light on the water.
//  - 'moon-blaze': the intense riff. The moon burns hotter and flares on the riff's extra snare hits.
//  - 'moon-set': it sinks back below the horizon over SET_TIME seconds.
//  - 'moon-up' (How Deep Is Your Love, right after Luna Roja): the moon is already risen. If it
//    was down (Luna Roja ends with it set), it comes back up over a few seconds as the song is armed.
//  - 'moon-swell': a build-up. Halo, glow and moonlight grow until the next marker, where it lands
//    on a big flare and a flash of the sky.
//  - 'sea-lanterns' / 'sea-sparks': soft lights drifting up from the sea, or the same emitters
//    turned into a storm of fire sparks.

// Scene box (12×12 parcels, base 0,0) and the sea's surface.
const BOUNDS = { x0: -32, x1: 160, z0: 0, z1: 192 }
const SEA_Y = 0.4

const MOON_AZ = 50 // degrees from north (+Z) toward east (+X): to the right of the stage, far enough
// right that, from the middle of the crowd, its reflection clears the right speaker and the terrace
// behind the stage, and the open water starts just past the pier's edge
const MOON_RADIUS = 3 // degrees
const RISE_TIME = 68 // 0:24 → 1:32 (owner)
const RISEN = MOON_RADIUS * 1.15 // centre above the horizon once risen: the lower limb just clear
const CLIMB = 0.02 // degrees per second once risen
const CLIMB_MAX = 5
const SET_TIME = 40 // 6:20 → 7:00
const RETURN_EASE = 0.6 // per second: how fast 'moon-up' brings a set moon back up
const SWELL_TIME = 5 // seconds of a swell toggled by hand (in a song it runs to the next marker)
const LAND_FLASH = 0.35 // sky flash where a swell lands
const HIDDEN = -MOON_RADIUS * 1.3
const LIGHT_MIN_EL = 2 // degrees: the moonlight never comes from below the horizon
// The light's color: the moon's own red, deep enough that its shine on the water stays red
// instead of washing out to white (owner).
const MOONLIGHT: RGB = [1, 0.2, 0.09]
const LIGHT_GAIN = 2 // on top of the sky look's light, so the reflection on the water shows more (owner)
const HALO_RATIO = 1.2 // halo radius / moon radius (moon-halo.png puts the limb there)
const MIN_DISTANCE = 40
const MAX_DISTANCE = 170
const MOON_TEXTURE = 'assets/Images/moon-disc.png'
const HALO_TEXTURE = 'assets/Images/moon-halo.png'
const LIGHT_TEXTURE = 'assets/Images/soft-dot.png'

const PAINT_INTERVAL = 0.05 // while a flare is fading
const IDLE_PAINT_INTERVAL = 0.2
const AUDIENCE = { x: 64, z: 62 }
const PULSE_DECAY = 2.6 // per second

// Emitters for the lights rising from the sea around the venue: centre, size, share of the rate.
const SEA_PATCHES = [
  { x: 64, z: 125, w: 150, d: 50, share: 0.55 },
  { x: 125, z: 60, w: 40, d: 90, share: 0.25 },
  { x: 3, z: 60, w: 40, d: 90, share: 0.2 }
]

type SeaLights = 'off' | 'lanterns' | 'sparks'

let lightOn = false

let moonOn = false
let setOn = false
let pulseOn = false
let blazeOn = false
let upOn = false
let swellOn = false
let swellLocal = 0
let swellSong: number | null = null
let swellEnd: number | null = null // song time the swell lands on
let swell = 0 // 0..1, how far the current build-up has come
let riseLocal = 0 // local clock when 'moon' came on (hand-toggled)
let riseSong: number | null = null // song time it came on, when a song's markers turned it on
let setLocal = 0
let setSong: number | null = null
let moonEl = HIDDEN // degrees, centre above the horizon
let moonShown = false

let moon: Entity | null = null
let halo: Entity | null = null
const shownFraction = new Map<Entity, number>() // visible top fraction last written to each disc's UVs
const lights: Entity[] = []
let seaLights: SeaLights = 'off'
let seaLightsWritten: SeaLights | null = null

let now = 0
let level = 0 // music level, smoothed over seconds
let pulse = 0 // 0..1, drum-hit flare
let snareAvg = 0
let snarePeak = 0.01
let snareHeld = 0
let snareHeldAt = -10
let lastHit = -10
let lastHalfBeat: number | null = null
let crackAvg = 0
let crackPeak = 0.01
let sincePaint = 0

const rad = (deg: number) => (deg * Math.PI) / 180
export const MOON_DIR = { x: Math.sin(rad(MOON_AZ)), z: Math.cos(rad(MOON_AZ)) } // toward the moon, horizontal

// The moon is up: its centre above the horizon. Its glitter on the water (tossa.ts) follows it.
export function moonIsUp(): boolean {
  return moonShown && moonEl > 0
}

// Song time at which `id` came on: the first marker of the latest unbroken run of markers that
// include it. null when no song is playing (the effect was toggled by hand).
export function songSince(id: string): number | null {
  const song = songRun.song
  if (songRun.phase !== 'playing' || song === null) return null
  let start: number | null = null
  for (const mk of song.markers) {
    if (mk.at > songRun.time + 0.05) break
    if (mk.effects.includes(id)) start = start ?? mk.at
    else start = null
  }
  return start
}

// Seconds since an effect came on: on the song's clock when its markers turned it on.
function elapsed(song: number | null, local: number): number {
  const st = songRun.phase === 'playing' && songRun.song !== null ? songRun.time : null
  return song !== null && st !== null ? st - song : now - local
}

// Only on a change: an apply with the moonlight still off must not reset the sun another effect
// is placing (the sunrise, tossa.ts).
export function setMoonLight(on: boolean) {
  if (on === lightOn) return
  lightOn = on
  setSunVisible(!on)
  setSunColor(on ? MOONLIGHT : null)
  if (!on) {
    setSunDirection(null)
    setSunBoost(1)
  }
}

export function setMoon(on: boolean, sinking: boolean, pulsing: boolean, blazing: boolean, extra: { up: boolean; swell: boolean }) {
  if (on && !moonOn) riseLocal = now
  if (extra.up && !upOn) riseLocal = now // its slow climb starts over, not from the last song's rise
  if (extra.swell && !swellOn) swellLocal = now
  // The build-up lands: a big flare (the sky flashes with it).
  if (!extra.swell && swellOn && on) {
    hit(1)
    flashSky(LAND_FLASH)
  }
  if (!on && moonOn) {
    // Another song's look (or a stop) took over: the moon goes at once, it doesn't sink in view.
    moonEl = HIDDEN
    pulse = 0
    setMoonShown(false)
  }
  if (sinking && !setOn) setLocal = now
  moonOn = on
  setOn = sinking
  pulseOn = pulsing
  blazeOn = blazing
  upOn = extra.up
  swellOn = extra.swell
  // Re-read on every apply, so a jump in the test player lands the moon where it should be.
  riseSong = on ? songSince('moon') : null
  setSong = sinking ? songSince('moon-set') : null
  swellSong = extra.swell ? songSince('moon-swell') : null
  const landing = swellSong === null ? undefined : songRun.song?.markers.find((mk) => mk.at > (swellSong ?? 0) + 0.05)
  swellEnd = landing?.at ?? null
}

export function setSeaLights(lanterns: boolean, sparks: boolean) {
  seaLights = sparks ? 'sparks' : lanterns ? 'lanterns' : 'off'
}

// ── Moonlight ──

// The sun's light, from the moon's direction: it skims the water toward the crowd, and the water's
// shine lays the moon's path on the sea. Brighter on every flare.
function updateLight() {
  if (!lightOn) return
  const el = rad(Math.max(LIGHT_MIN_EL, moonEl))
  const az = rad(MOON_AZ)
  // The component takes the direction the light travels: from the moon toward the scene.
  setSunDirection(Vector3.create(-Math.cos(el) * Math.sin(az), -Math.sin(el), -Math.cos(el) * Math.cos(az)))
  setSunBoost(LIGHT_GAIN * (1 + (blazeOn ? 2 : 1.4) * pulse + swell))
}

// ── Moon ──

// Where the moon's centre should be right now, in degrees above the horizon.
function moonTarget(): number {
  if (!moonOn) return HIDDEN
  const t = elapsed(riseSong, riseLocal) + (upOn ? RISE_TIME : 0)
  let el: number
  if (t < RISE_TIME) {
    // Creeps at first, then a steady climb that settles as it clears the horizon.
    const k = Math.max(0, t / RISE_TIME)
    el = -MOON_RADIUS + (RISEN + MOON_RADIUS) * (0.5 * k + 0.5 * k * k * (3 - 2 * k))
  } else {
    el = RISEN + Math.min(CLIMB_MAX, CLIMB * (t - RISE_TIME))
  }
  if (setOn) {
    const s = Math.max(0, Math.min(1, elapsed(setSong, setLocal) / SET_TIME))
    el += (HIDDEN - el) * s * s * (3 - 2 * s)
  }
  return el
}

function viewpoint(): Vector3 {
  return (
    Transform.getOrNull(engine.CameraEntity)?.position ??
    Transform.getOrNull(engine.PlayerEntity)?.position ??
    Vector3.create(AUDIENCE.x, FLOOR_Y + 1.7, AUDIENCE.z)
  )
}

// Places one camera-facing disc (the moon or its halo) of angular radius `r` at distance `d`, with
// everything below the horizon cut off: the plane only spans the visible part, and its UVs show
// only the top of the texture.
function placeDisc(e: Entity, cam: Vector3, d: number, r: number) {
  const th = rad(moonEl)
  const top = th + r
  const bottom = Math.max(th - r, 0)
  const fraction = Math.max(0, Math.min(1, (top - bottom) / (2 * r)))
  const yTop = cam.y + d * Math.tan(top)
  const yBottom = cam.y + d * Math.tan(bottom)
  const t = Transform.getMutable(e)
  t.position = Vector3.create(cam.x + MOON_DIR.x * d, (yTop + yBottom) / 2, cam.z + MOON_DIR.z * d)
  t.scale = fraction > 0 ? Vector3.create(2 * d * Math.tan(r), yTop - yBottom, 1) : Vector3.Zero()
  if (Math.abs((shownFraction.get(e) ?? -1) - fraction) > 0.002) {
    shownFraction.set(e, fraction)
    // Plane UVs, as the Water Plane's sprites use them: bottom-left, top-left, top-right, bottom-right.
    MeshRenderer.setPlane(e, [0, 1 - fraction, 0, 1, 1, 1, 1, 1 - fraction])
  }
}

// Places the moon at its fixed direction from the camera, as far out as the scene allows.
function placeMoon(cam: Vector3) {
  if (moon === null || halo === null) return
  // Distance to the scene's edge along the moon's direction, minus room for the halo's width.
  const tx = MOON_DIR.x > 0 ? (BOUNDS.x1 - cam.x) / MOON_DIR.x : MOON_DIR.x < 0 ? (BOUNDS.x0 - cam.x) / MOON_DIR.x : Infinity
  const tz = MOON_DIR.z > 0 ? (BOUNDS.z1 - cam.z) / MOON_DIR.z : MOON_DIR.z < 0 ? (BOUNDS.z0 - cam.z) / MOON_DIR.z : Infinity
  const halfWidth = Math.tan(rad(MOON_RADIUS * HALO_RATIO)) * 1.15
  const d = Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, (Math.min(tx, tz) - 1) / (1 + halfWidth * 1.5)))
  placeDisc(moon, cam, d, rad(MOON_RADIUS))
  // The halo just behind the moon, growing a little on every flare.
  placeDisc(halo, cam, d * 1.003, rad(MOON_RADIUS * HALO_RATIO * (1 + 0.12 * pulse + 0.35 * swell)))
}

function hit(strength: number) {
  if (comfort.on) return // calm visuals: the moon and its light hold steady (swells still build, slowly)
  pulse = Math.max(pulse, Math.min(1, strength))
}

// The moon flares on the snare (owner), not the kick. With the song's beat known, it fires on the
// snare's measured places in the 8-beat bar (150 BPM): the backbeat on beats 3 and 7, plus the
// riff's extra hits. A song with `snare: 'live'` (How Deep Is Your Love) flares on the snare hits
// heard in the stream instead: sharp jumps in the crack bands (1.5–8 kHz), at most one per 0.45 s. Each flare is sized by how loud the snare band is right then, against its own
// recent peak. Without a beat (toggled by hand) it listens for snare-like jumps in the stream.
const SNARE_BEATS = [2, 6] // half-beats into the bar / 2, i.e. beats 3 and 7
const RIFF_SNARE_BEATS = [2, 3.5, 6, 7]
const SNARE_WINDOW = 0.1 // seconds the snare level is held, to catch the hit around the beat
// Live snare hits: the crack must jump this far over its recent average and reach this share of its
// recent peak. Tuned on How Deep Is Your Love's file: beats 2 and 4, almost nothing else.
const CRACK_JUMP = 1.8
const CRACK_PEAK = 0.7
const CRACK_GAP = 0.45 // seconds

function snareRaw(): number {
  return audio.bands[3] + audio.bands[4] + audio.bands[5]
}

function updateSnare(dt: number) {
  const crack = audio.bands[5] + audio.bands[6]
  crackAvg += (crack - crackAvg) * Math.min(1, 6 * dt)
  crackPeak = Math.max(crack, 0.01, crackPeak * (1 - 0.15 * dt))
  const raw = snareRaw()
  snareAvg += (raw - snareAvg) * Math.min(1, 3 * dt)
  snarePeak = Math.max(raw, 0.01, snarePeak * (1 - 0.15 * dt))
  snareHeld = raw > snareHeld || now - snareHeldAt > SNARE_WINDOW ? raw : snareHeld
  if (raw >= snareHeld) snareHeldAt = now
}

// 0..1, how hard the snare around now hit (0.7 when there is no analysis, e.g. mobile).
function snareStrength(): number {
  if (snarePeak <= 0.0101) return 0.7
  return Math.max(0, Math.min(1, snareHeld / snarePeak))
}

function snareHits() {
  if (!pulseOn) {
    lastHalfBeat = null
    return
  }
  if (songRun.song?.beat?.snare === 'live') {
    lastHalfBeat = null
    const crack = audio.bands[5] + audio.bands[6]
    if (crack > crackAvg * CRACK_JUMP && crack > crackPeak * CRACK_PEAK && now - lastHit > CRACK_GAP) {
      lastHit = now
      hit((blazeOn ? 0.6 : 0.45) + 0.5 * Math.min(1, crack / crackPeak))
    }
    return
  }
  const b = getSongBeat()
  if (b === null) {
    lastHalfBeat = null
    // No beat grid: snare-like jumps in the stream.
    const raw = snareRaw()
    if (raw > snareAvg * 1.45 && raw > snarePeak * 0.6 && now - lastHit > 0.25) {
      lastHit = now
      hit(0.5 + 0.5 * snareStrength())
    }
    return
  }
  // Decided a moment after the beat (60 ms at 150 BPM), once the hit is in the held level.
  const half = Math.floor((b.beat - 0.15) * 2)
  if (lastHalfBeat !== null && half > lastHalfBeat) {
    const place = (((half % 16) + 16) % 16) / 2
    if ((blazeOn ? RIFF_SNARE_BEATS : SNARE_BEATS).includes(place)) hit((blazeOn ? 0.6 : 0.4) + 0.5 * snareStrength())
  }
  lastHalfBeat = half
}

function texture(src: string) {
  return Material.Texture.Common({ src, wrapMode: TextureWrapMode.TWM_CLAMP })
}

function paintMoon() {
  if (moon === null || halo === null) return
  const sinking = setOn ? 0.55 : 1
  const glow = ((blazeOn ? 3 : 1.4) * (0.85 + 0.35 * level) * (1 + 1.2 * swell) + pulse * (blazeOn ? 2.4 : 1.5)) * sinking
  Material.setPbrMaterial(moon, {
    texture: texture(MOON_TEXTURE),
    alphaTexture: texture(MOON_TEXTURE),
    emissiveTexture: texture(MOON_TEXTURE),
    albedoColor: Color4.create(1, 0.75, 0.7, 1),
    emissiveColor: blazeOn ? Color3.create(1, 0.5, 0.3) : Color3.create(1, 0.42, 0.32),
    emissiveIntensity: glow,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
    alphaTest: 0.5
  })
  const haloAlpha = Math.min(1, (blazeOn ? 0.75 : 0.45) + 0.5 * pulse + 0.35 * swell) * sinking
  Material.setPbrMaterial(halo, {
    texture: texture(HALO_TEXTURE),
    alphaTexture: texture(HALO_TEXTURE),
    emissiveTexture: texture(HALO_TEXTURE),
    albedoColor: Color4.create(1, 0.3, 0.2, haloAlpha),
    emissiveColor: Color3.create(1, 0.28, 0.16),
    emissiveIntensity: (blazeOn ? 2.2 : 1.1) + pulse * 2.4 + swell * 2,
    roughness: 1,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

// How far the build-up has come: eased in, so most of the growth is in its last bar.
function updateSwell() {
  if (!swellOn) {
    swell = 0
    return
  }
  const st = songRun.phase === 'playing' && songRun.song !== null ? songRun.time : null
  const k =
    swellSong !== null && swellEnd !== null && st !== null
      ? (st - swellSong) / (swellEnd - swellSong)
      : (now - swellLocal) / SWELL_TIME
  const c = Math.max(0, Math.min(1, k))
  swell = c * c
}

function setMoonShown(show: boolean) {
  moonShown = show
  if (moon !== null) VisibilityComponent.getMutable(moon).visible = show
  if (halo !== null) VisibilityComponent.getMutable(halo).visible = show
}

function updateMoon(dt: number) {
  updateSnare(dt)
  snareHits()
  pulse = Math.max(0, pulse - PULSE_DECAY * dt)
  level += (audio.amplitude * 4 - level) * Math.min(1, 0.6 * dt)
  level = Math.min(1, level)

  updateSwell()
  const target = moonTarget()
  // Eased, so a jump in the test player glides there instead of teleporting; slower when 'moon-up'
  // brings a set moon back.
  const ease = upOn && moonEl < 0 ? RETURN_EASE : 3
  moonEl += (target - moonEl) * Math.min(1, ease * dt)
  if (moonEl > HIDDEN + 0.05 && !moonShown) setMoonShown(true)
  if (!moonShown) return
  if (!moonOn && moonEl <= HIDDEN + 0.05) {
    setMoonShown(false)
    return
  }
  placeMoon(viewpoint())

  sincePaint += dt
  if (sincePaint >= (pulse > 0.02 || swell > 0 ? PAINT_INTERVAL : IDLE_PAINT_INTERVAL)) {
    sincePaint = 0
    paintMoon()
  }
}

// ── Lights rising from the sea ──

function writeSeaLights() {
  if (seaLights === seaLightsWritten) return
  seaLightsWritten = seaLights
  lights.forEach((e, i) => {
    const ps = ParticleSystem.getMutable(e)
    ps.active = seaLights !== 'off'
    if (seaLights === 'off') return // the ones in the air finish their lives
    const share = SEA_PATCHES[i].share
    if (seaLights === 'lanterns') {
      // Soft warm lights drifting up toward the moon.
      ps.rate = 14 * share
      ps.lifetime = 18
      ps.initialSize = { start: 0.6, end: 1.1 }
      ps.sizeOverTime = { start: 1, end: 0.6 }
      ps.initialVelocitySpeed = { start: 0.5, end: 1.0 }
      ps.gravity = 0
      ps.initialColor = { start: Color4.create(1, 0.62, 0.32, 0.9), end: Color4.create(1, 0.34, 0.24, 0.8) }
      ps.colorOverTime = { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 0.6, 0.5, 0) }
      ps.additionalForce = Vector3.create(0.02, 0, 0)
    } else {
      // The same lights as a storm of fire sparks: many more, fast, burning out as they climb.
      ps.rate = 190 * share
      ps.lifetime = 3
      ps.initialSize = { start: 0.3, end: 0.65 }
      ps.sizeOverTime = { start: 1, end: 0.3 }
      ps.initialVelocitySpeed = { start: 5, end: 11 }
      ps.gravity = 0.25
      ps.initialColor = { start: Color4.create(1, 0.92, 0.6, 1), end: Color4.create(1, 0.5, 0.15, 1) }
      ps.colorOverTime = { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.9, 0.15, 0.05, 0) }
      ps.additionalForce = Vector3.create(0.3, 0, -0.15)
    }
  })
}

// ── Setup ──

function update(dt: number) {
  now += dt
  updateMoon(dt)
  updateLight()
  writeSeaLights()
}

function createDisc(): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position: Vector3.create(AUDIENCE.x, -20, AUDIENCE.z), scale: Vector3.Zero() })
  MeshRenderer.setPlane(e)
  // Turns only around the vertical, so the horizon cut stays level.
  Billboard.create(e, { billboardMode: BillboardMode.BM_Y })
  VisibilityComponent.create(e, { visible: false })
  return e
}

export function setupLuna() {
  halo = createDisc()
  moon = createDisc()
  paintMoon()

  // A box emits along the emitter's forward (+Z): point it up, so the box lies flat on the water.
  for (const p of SEA_PATCHES) {
    const e = engine.addEntity()
    Transform.create(e, {
      position: Vector3.create(p.x, SEA_Y + 0.2, p.z),
      rotation: Quaternion.lookRotation(Vector3.create(0, 1, 0), Vector3.create(0, 0, 1))
    })
    ParticleSystem.create(e, {
      active: false,
      rate: 5,
      maxParticles: Math.round(600 * p.share),
      lifetime: 18,
      initialSize: { start: 0.6, end: 1.1 },
      initialVelocitySpeed: { start: 0.5, end: 1 },
      texture: { src: LIGHT_TEXTURE },
      blendMode: PBParticleSystem_BlendMode.PSB_ADD,
      simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
      shape: ParticleSystem.Shape.Box({ size: Vector3.create(p.w, p.d, 0.2) })
    })
    lights.push(e)
  }

  engine.addSystem(update)
}
