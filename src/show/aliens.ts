import {
  AvatarShape,
  Billboard,
  BillboardMode,
  engine,
  Entity,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  TextureWrapMode,
  Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { calmRate, comfort } from '../comfort'
import { flashSky, RGB } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { feel } from './feel'
import { getSongBeat, songRun } from './show'

// Schadenfreude: a bizarre, over-the-top alien visitation.
//  beacon      the chill opening: one far light blinking the drum's 3-3-2 pattern
//  saucers     eight flying saucers, one for each frequency band (its belly light and its beam
//              brighten and widen while its band sounds, feel.ts): far lights on the horizon ('far'), wobbling over the venue
//              ('hover'), hopping on the swung beat ('cheeky'), tumbling all over the sky with their
//              beams on ('bizarre'), racing round the mothership ('frenzy'), leaving ('leave')
//  aliens      eight Nasca Aliens (the wearable, on AvatarShapes) beamed down under the saucers to
//              dance: six on glowing pads along the pier, two on the stage's ends. They always
//              dance, all of them the same dance at the same moment (dances from the Marketplace);
//              the mode picks which dances. 'leave' beams them back up one by one
//  signal      the song's four notes: four colossal pillars of light behind the stage, lit one per
//              note and left on (never flashed)
//  glyphs      rings of glowing alien writing circling overhead
//  wormhole    nested rings turning behind the stage, rippling outward
//  mothership  a 76 m ship lowering itself over the back of the stage, with its beam on
//  giants      two 18 m aliens growing up beside the stage to dance
//  max         everything faster, bigger, weirder
// An AvatarShape that is moved walks there and drops its emote, so the aliens never move. Their
// size never changes either (owner, 2026-11-25: stretching and shrinking them reads badly): the
// scale only hides them (0.001) or shows them at full size.

const ALIEN = 'urn:decentraland:matic:collections-v2:0xb9397d2916f4857f16c79e9cd79f44149f0d0008:0' // Nasca Alien (skin)
const GLYPHS = 'assets/Images/alien-glyphs.png' // 4 × 4
const SHIP = 'assets/Images/mothership.png'
const RING = 'assets/Images/shock-ring.png'
const DOT = 'assets/Images/soft-dot.png'
const DEFAULT_BPM = 120
const SWING = 2 / 3 // the swung off-beat falls two thirds of the way through the beat (measured)
const VIEWER = Vector3.create(64, FLOOR_Y + 1.7, 58) // the middle of the crowd
const HIDDEN = 0.001 // an AvatarShape is hidden by its scale
const PAINT_INTERVAL = 0.1
const PAD_H = 1.4
const HOVER = 9 // metres a saucer hangs above its alien's feet

export type AlienMode = 'groove' | 'cheeky' | 'bizarre' | 'stare' | 'frenzy' | 'leave'
export type SaucerMode = 'far' | 'hover' | 'cheeky' | 'bizarre' | 'frenzy' | 'leave'
export type GlyphMode = 'ring' | 'scramble' | 'halo'

// The four-note hook: seconds from the bar line of the last bar of a 16-bar sequence at which each
// note sounds. Two D on swung off-beats (the one before the bar line and the one after it), then
// two F on beats 3 and 4. Measured from note onsets (D4 and F3) at all four places it is played:
// bar lines at 1:02.03, 1:34.03, 2:06.03 and 3:42.03, notes at -0.17, +0.31, +1.00 and +1.50 s.
// Owner, 2026-12-19, on two earlier tries: lighting 1:03.03 and 1:03.53 first put the first two
// pillars on the last two notes; lighting 1:02.34 and 1:02.89 first was out of sync (the D at
// 1:02.88 is a pickup into the F, not one of the four). The marker sits half a second before the
// bar, so the sky is dark by the first note.
const NOTE_TIMES = [-0.17, 0.31, 1.0, 1.5]
const BAR_FIRST = 0.03 // Schadenfreude's bar grid: a bar line every 2 s from 0.03 s
const BAR_LEN = 2

const ACID: RGB[] = [
  [0.35, 1, 0.2],
  [0.1, 1, 0.8],
  [0.9, 0.2, 1],
  [1, 0.85, 0.15]
]
const CANDY: RGB[] = [
  [1, 0.45, 0.75],
  [0.45, 1, 0.8],
  [1, 0.9, 0.4],
  [0.6, 0.6, 1]
]
const WEIRD: RGB[] = [
  [1, 0.1, 0.7],
  [0.2, 1, 0.1],
  [0.2, 0.4, 1],
  [1, 0.5, 0],
  [0, 1, 0.9],
  [0.7, 0.2, 1]
]
const BLAZE: RGB[] = [
  [1, 0.3, 0.8],
  [1, 0.75, 0.2],
  [0.3, 1, 0.9],
  [1, 1, 1],
  [0.6, 0.3, 1]
]
// The pillars' colours, in the order the notes light them.
const PILLARS: RGB[] = [
  [0.2, 1, 0.9],
  [0.2, 1, 0.9],
  [1, 0.25, 0.9],
  [1, 0.25, 0.9]
]

// The dances: looping dance emotes from the Marketplace (an AvatarShape can play any published
// emote by its urn). Every alien dances the same one; it changes every eight bars, in step with
// the song's sections. All were checked to exist on the content server with loop: true.
const E = (collection: string, item: number) => `urn:decentraland:matic:collections-v2:${collection}:${item}`
const SHUFFLIN = E('0xdb7fde75194c2f7b95aeb16d5d72ef902e339def', 8)
const MILLY_ROCK = E('0x23b9eb75d1fddcdaf32185ea2f0178cf6ff07ad9', 5)
const MACARENA = E('0xb53081d7db78456eb436702c2f50a90436c8633f', 0)
const CARLTON = E('0x67e0f7c551f6cae3377b97339f0041917453394c', 0)
const FLOSSING = E('0xa6c722476bdd17bf2adb65e96388345d83259f3b', 0)
const SPAGHETTI = E('0x50a648e90cf2fa68f89953b800d05d859764c633', 1)
const POPPING = E('0x4f17192181a29aaf5f79d0ef000b34f3676dfd56', 2)
const WORM = E('0xdb7fde75194c2f7b95aeb16d5d72ef902e339def', 0)
const DAB_GLITCH = E('0xdb7fde75194c2f7b95aeb16d5d72ef902e339def', 4)
const MATRIX = E('0x792d15fcc5c895329585766e3ab220f927c86a35', 0)
const RAVE = E('0x897a2ee48eda9dbf26346f25e826d5b9033d6e52', 0)
const GABBER = E('0xffdfd5d255309d80490bd843322f0901aa304938', 0)
const TECHNO_RAGE = E('0x5b7bd3e12f7d1461fc0ad370cd12402049b4b0d9', 1)
const JUMP_JUMP = E('0x2eacd09438b1c547329f357bf8ce067dd3fdf61d', 0)
// Not Rhythm Explosion (0x9172…0b83:1), which opened the guitar solo: the avatar folds out of
// existence in it, too jarring (owner, 2026-12-19). Never give it to the aliens.
const SLOW_DANCE = E('0x4a39657782abd8bf94c402b183bec0714c18c396', 0)

const DANCES: Record<AlienMode, string[]> = {
  groove: [SHUFFLIN, MILLY_ROCK],
  cheeky: [MACARENA, CARLTON, FLOSSING],
  bizarre: [SPAGHETTI, POPPING, WORM, DAB_GLITCH, MATRIX],
  stare: [SLOW_DANCE],
  frenzy: [RAVE, GABBER, TECHNO_RAGE, JUMP_JUMP],
  leave: [MILLY_ROCK, SHUFFLIN]
}
const ALL_DANCES = [...new Set(Object.values(DANCES).flat())]
const DANCE_BEATS = 32 // eight bars per dance

// ── Shared clocks and the bass ──

let now = 0
let freeBeat = 0
let beatPos = 0
let lastBeat: number | null = null
let level = 0 // the bass, 0..1 (the oil blobs' response, see design/gdd.md → Audio reactivity)
let peak = 0.01
let sincePaint = PAINT_INTERVAL
let repaint = false
let max = false
let colorStep = 0

// A seeded random sequence, so every client sets things up the same way.
let seed = 4242
function random() {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

// Song time while a song plays, the local clock otherwise (so hand-toggled effects still run).
function clock(): number {
  return songRun.phase === 'playing' && songRun.song !== null ? songRun.time : now
}

function approach(value: number, target: number, rate: number, dt: number) {
  return value + (target - value) * Math.min(1, rate * dt)
}

function toward(value: number, target: number, step: number) {
  return target > value ? Math.min(target, value + step) : Math.max(target, value - step)
}

function glow(entity: Entity, c: RGB, intensity: number, alpha = 1) {
  Material.setPbrMaterial(entity, {
    albedoColor: Color4.create(c[0] * 0.4, c[1] * 0.4, c[2] * 0.4, alpha),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: intensity,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: alpha < 1 ? MaterialTransparencyMode.MTM_ALPHA_BLEND : MaterialTransparencyMode.MTM_OPAQUE
  })
}

function sprite(entity: Entity, src: string, c: RGB, intensity: number, alpha: number, tiling = 1, col = 0, row = 0) {
  const tex = Material.Texture.Common({
    src,
    wrapMode: TextureWrapMode.TWM_CLAMP,
    tiling: { x: tiling, y: tiling },
    offset: { x: col * tiling, y: row * tiling }
  })
  Material.setPbrMaterial(entity, {
    texture: tex,
    alphaTexture: tex,
    emissiveTexture: tex,
    albedoColor: Color4.create(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, alpha),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: intensity,
    roughness: 1,
    metallic: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

function show(entity: Entity, visible: boolean) {
  const v = VisibilityComponent.getMutable(entity)
  if (v.visible !== visible) v.visible = visible
}

function hidden(position: Vector3, parent?: Entity): Entity {
  const entity = engine.addEntity()
  Transform.create(entity, { position, scale: Vector3.Zero(), parent })
  VisibilityComponent.create(entity, { visible: false, propagateToChildren: true })
  return entity
}

// ── The aliens ──

type Alien = {
  entity: Entity
  pad: Entity | null
  feet: Vector3
  giant: boolean
  presence: number // 0 hidden .. 1 fully there
  arriveAt: number // local time it starts to appear / leave
  shown: boolean
}

// Where each alien stands (x, z) and whether it is on a pad or on the stage (1 m high).
const SPOTS: [number, number, boolean][] = [
  [43.5, 74, true],
  [84.5, 74, true],
  [43.5, 62, true],
  [84.5, 62, true],
  [45, 49, true],
  [83, 49, true],
  [54.5, 82.5, false],
  [73.5, 82.5, false]
]
const GIANT_SPOTS: [number, number][] = [
  [22, 88],
  [106, 88]
]
const GIANT_SIZE = 10

const aliens: Alien[] = []
const giants: Alien[] = []
let alienMode: AlienMode | null = null
let giantsOn = false
let emoteStamp = 0
let playing: string | null = null // the dance every alien is doing
let danceSlot = -1
let dancers = 0
let warmStep = 0
let warmAt = 0

function facing(from: Vector3): Quaternion {
  return Quaternion.fromEulerDegrees(0, (Math.atan2(VIEWER.x - from.x, VIEWER.z - from.z) * 180) / Math.PI, 0)
}

function makeAlien(id: string, feet: Vector3, giant: boolean, onPad: boolean): Alien {
  const entity = engine.addEntity()
  Transform.create(entity, { position: feet, rotation: facing(feet), scale: Vector3.create(HIDDEN, HIDDEN, HIDDEN) })
  AvatarShape.create(entity, {
    id,
    name: '', // no name tag
    bodyShape: 'urn:decentraland:off-chain:base-avatars:BaseMale',
    wearables: [ALIEN],
    emotes: ALL_DANCES
  })
  let pad: Entity | null = null
  if (onPad) {
    pad = hidden(Vector3.create(feet.x, feet.y - PAD_H / 2, feet.z))
    MeshRenderer.setCylinder(pad)
    glow(pad, ACID[0], 1.5)
  }
  return { entity, pad, feet, giant, presence: 0, arriveAt: 0, shown: false }
}

function emote(a: Alien, id: string) {
  emoteStamp += 1
  const shape = AvatarShape.getMutable(a.entity)
  shape.expressionTriggerId = id
  shape.expressionTriggerTimestamp = emoteStamp
}

// Everyone present starts the same dance in the same frame, so they stay in step. Called again
// with the same dance to bring late arrivals into step and at every eight bars.
function startDance(id: string) {
  playing = id
  aliens.forEach((a) => a.presence > 0.5 && emote(a, id))
  giants.forEach((g) => g.presence > 0.5 && emote(g, id))
}

function updateDance() {
  const arriving = alienMode !== null && alienMode !== 'leave'
  const pending =
    (arriving && aliens.some((a) => a.presence <= 0.5)) || (giantsOn && giants.some((g) => g.presence <= 0.5))
  const present = aliens.filter((a) => a.presence > 0.5).length + giants.filter((g) => g.presence > 0.5).length
  const joined = present > dancers
  dancers = present
  if (alienMode === null) {
    playing = null
    // Before they land, the hidden aliens run through the dances so every clip is already loaded.
    if (saucerMode !== null && now >= warmAt && warmStep < ALL_DANCES.length + aliens.length) {
      warmAt = now + 1.5
      aliens.forEach((a, i) => emote(a, ALL_DANCES[(warmStep + i) % ALL_DANCES.length]))
      warmStep += aliens.length
    }
    return
  }
  if (present === 0) return
  // They land one by one and stand; the dance starts when the last one is down.
  if (pending) return
  const set = DANCES[alienMode]
  const slot = Math.floor(beatPos / DANCE_BEATS)
  const id = set[((slot % set.length) + set.length) % set.length]
  if (id !== playing || slot !== danceSlot || joined) {
    danceSlot = slot
    startDance(id)
  }
}

export function setAliens(next: AlienMode | null) {
  if (next === alienMode) return
  const was = alienMode
  alienMode = next
  if (next === null) return
  if (was === null || was === 'leave') {
    // Beamed down one per beat, once the saucers have had time to glide in over them.
    aliens.forEach((a, i) => (a.arriveAt = now + 2 + i * 0.5))
  }
  if (next === 'leave') aliens.forEach((a, i) => (a.arriveAt = now + 1 + i * 1.5)) // beamed up one by one
}

export function setGiants(on: boolean) {
  if (on === giantsOn) return
  giantsOn = on
  giants.forEach((g) => (g.arriveAt = now))
}

function updateAlien(a: Alien, wanted: boolean, leaving: boolean, dt: number) {
  const due = now >= a.arriveAt
  a.presence = wanted && (leaving ? !due : due) ? 1 : 0
  if (a.pad !== null) {
    const k = a.presence > 0 || (wanted && !leaving) ? 1 : 0
    const tr = Transform.getMutable(a.pad)
    const s = approach(tr.scale.x / 2.4, k, 3, dt)
    tr.scale = Vector3.create(2.4 * s, PAD_H, 2.4 * s)
    show(a.pad, s > 0.01)
  }
  // Full size or hidden, nothing in between.
  const shown = a.presence > 0.5
  if (shown === a.shown) return
  a.shown = shown
  const k = shown ? (a.giant ? GIANT_SIZE : 1) : HIDDEN
  Transform.getMutable(a.entity).scale = Vector3.create(k, k, k)
}

// ── Saucers ──

type Saucer = {
  root: Entity
  belly: Entity
  dome: Entity
  beam: Entity
  lamps: Entity[]
  pos: Vector3
  band: number // the frequency band it glows with
  presence: number
  beamK: number
  lamp: number
  phase: [number, number, number]
  rate: number
  roll: number
  spin: number
  color: RGB
}

const saucers: Saucer[] = []
let saucerMode: SaucerMode | null = null
let beamsUntil = 0
const LAMPS = 6

export function setSaucers(next: SaucerMode | null) {
  if (next === saucerMode) return
  // Arriving over the venue: the beams stay on while the aliens come down them.
  if (next === 'hover' && (saucerMode === null || saucerMode === 'far')) beamsUntil = now + 8
  saucerMode = next
}

function makeSaucer(i: number): Saucer {
  const root = hidden(Vector3.create(64, FLOOR_Y + 40, 150))
  const hull = engine.addEntity()
  Transform.create(hull, { parent: root, scale: Vector3.create(6, 1.1, 6) })
  MeshRenderer.setSphere(hull)
  Material.setPbrMaterial(hull, {
    albedoColor: Color4.create(0.4, 0.43, 0.48, 1),
    emissiveColor: Color3.create(0.15, 0.3, 0.25),
    emissiveIntensity: 0.25,
    metallic: 0.85,
    roughness: 0.3,
    castShadows: false
  })
  const dome = engine.addEntity()
  Transform.create(dome, { parent: root, position: Vector3.create(0, 0.45, 0), scale: Vector3.create(2.6, 1.9, 2.6) })
  MeshRenderer.setSphere(dome)
  const belly = engine.addEntity()
  Transform.create(belly, { parent: root, position: Vector3.create(0, -0.5, 0), scale: Vector3.create(2.6, 0.16, 2.6) })
  MeshRenderer.setCylinder(belly)
  const lamps: Entity[] = []
  for (let k = 0; k < LAMPS; k++) {
    const a = (k / LAMPS) * 2 * Math.PI
    const lamp = engine.addEntity()
    Transform.create(lamp, { parent: root, position: Vector3.create(2.8 * Math.cos(a), -0.05, 2.8 * Math.sin(a)), scale: Vector3.create(0.5, 0.5, 0.5) })
    MeshRenderer.setSphere(lamp)
    lamps.push(lamp)
  }
  // The beam: a cone opening downward from the belly, as long as the saucer hovers high.
  const beam = engine.addEntity()
  Transform.create(beam, { parent: root, position: Vector3.create(0, -0.5 - HOVER / 2, 0), scale: Vector3.Zero() })
  MeshRenderer.setCylinder(beam, 0.5, 0.18)
  const color = ACID[i % ACID.length]
  const s: Saucer = {
    root,
    belly,
    dome,
    beam,
    lamps,
    pos: Vector3.create(64, FLOOR_Y + 40, 150),
    band: i % 8,
    presence: 0,
    beamK: 0,
    lamp: 0,
    phase: [random() * 6.28, random() * 6.28, random() * 6.28],
    rate: 0.7 + random() * 0.6,
    roll: 0,
    spin: random() * 360,
    color
  }
  paintSaucer(s, true)
  return s
}

function paintSaucer(s: Saucer, all: boolean) {
  const c = s.color
  const level = saucerLevel(s)
  glow(s.belly, c, 1.2 + 2.2 * level)
  if (all) {
    glow(s.dome, [c[0] * 0.5 + 0.2, c[1] * 0.5 + 0.4, c[2] * 0.5 + 0.4], 0.9, 0.55)
    s.lamps.forEach((lamp, k) => glow(lamp, k === s.lamp ? [1, 1, 0.8] : c, k === s.lamp ? 5 : 0.8))
  }
  if (s.beamK > 0.02) glow(s.beam, c, 1.6 + 1.5 * level, 0.16 * s.beamK)
}

// A saucer's own band; with no analysis, the shared bass level (0 in silence).
function saucerLevel(s: Saucer): number {
  return feel.heard ? feel.bands[s.band] : level
}

function saucerPalette(): RGB[] {
  return saucerMode === 'cheeky' ? CANDY : saucerMode === 'bizarre' ? WEIRD : saucerMode === 'frenzy' ? BLAZE : ACID
}

// A bounce that peaks once on the beat and once, smaller, on the swung off-beat.
function swingBounce(frac: number): number {
  return frac < SWING ? Math.sin((Math.PI * frac) / SWING) : 0.45 * Math.sin((Math.PI * (frac - SWING)) / (1 - SWING))
}

function updateSaucer(s: Saucer, i: number, dt: number, beat: number, frac: number) {
  const mode = saucerMode
  const alien = aliens[i]
  const leaving = mode === 'leave' && now > alien.arriveAt + 2.5
  s.presence = toward(s.presence, mode === null || (leaving && now > alien.arriveAt + 8) ? 0 : 1, dt / 1.5)
  if (s.presence === 0 && mode === null) {
    show(s.root, false)
    return
  }
  show(s.root, true)

  const t = now * s.rate
  const home = Vector3.create(alien.feet.x, alien.feet.y + HOVER, alien.feet.z)
  let target = home
  let pitch = 0
  let roll = 0
  let size = 1
  let rate = 1.2
  let beam = 0
  const speed = max ? 1.5 : 1
  if (mode === 'far') {
    // Lights wandering low over the horizon behind the stage.
    const az = ((-42 + i * 12 + 5 * Math.sin(t * 0.11 + s.phase[0])) * Math.PI) / 180
    const el = ((9 + (i % 3) * 3 + 2 * Math.sin(t * 0.17 + s.phase[1])) * Math.PI) / 180
    target = Vector3.create(VIEWER.x + 115 * Math.cos(el) * Math.sin(az), VIEWER.y + 115 * Math.sin(el), VIEWER.z + 115 * Math.cos(el) * Math.cos(az))
    size = 0.7
    rate = 0.5
  } else if (mode === 'hover' || mode === null) {
    // The wobbling drones: each saucer rocks slowly on two axes and dips with the bass.
    target = Vector3.create(home.x, home.y + 0.5 * Math.sin(t * 0.9 + s.phase[0]) - 0.6 * level, home.z)
    pitch = 11 * Math.sin(t * 1.1 + s.phase[1])
    roll = 11 * Math.cos(t * 1.37 + s.phase[2])
    beam = now < beamsUntil || alien.presence % 1 !== 0 ? 1 : 0
  } else if (mode === 'cheeky') {
    target = Vector3.create(home.x, home.y + 1.3 * swingBounce(frac) * (i % 2 === beat % 2 ? 1 : 0.35), home.z)
    roll = (beat + i) % 2 === 0 ? 14 : -14
    rate = 9
  } else if (mode === 'bizarre') {
    // All over the sky, tumbling end over end with the beams on.
    target = Vector3.create(
      64 + 34 * Math.sin(t * 0.5 * speed + s.phase[0]),
      FLOOR_Y + 21 + 9 * Math.sin(t * 0.83 * speed + s.phase[1]),
      62 + 30 * Math.sin(t * 0.37 * speed + s.phase[2])
    )
    s.roll += dt * 70 * s.rate * speed * (i % 2 === 0 ? 1 : -1)
    pitch = s.roll
    roll = 25 * Math.sin(t * 0.7 + s.phase[1])
    size = (0.75 + 0.9 * level) * (max ? 1.3 : 1)
    rate = 2.5
    beam = 1
  } else if (mode === 'frenzy') {
    // Racing in a ring round the mothership's beam, banking into the turn. No beams of their own
    // (owner, 2026-12-19: the guitar solo was too busy).
    const a = now * 0.9 * speed + (i / saucers.length) * 2 * Math.PI
    const r = 40 + (max ? 6 * Math.sin(now * 1.3) : 0)
    target = Vector3.create(64 + r * Math.cos(a), FLOOR_Y + 27 + 6 * Math.sin(a * 2 + now), 98 + r * Math.sin(a))
    roll = -28
    pitch = 8 * Math.sin(now * 2 + s.phase[0])
    s.spin = (-a * 180) / Math.PI
    size = 1.15 + 0.35 * level
    rate = 3
    beam = 0
  } else if (mode === 'leave') {
    beam = alien.presence > 0 && now > alien.arriveAt - 0.5 ? 1 : 0
    if (leaving) {
      target = Vector3.create(home.x + (i % 2 === 0 ? -30 : 30), home.y + 110, home.z + 60)
      size = 0.3
      rate = 0.35
    } else {
      target = Vector3.create(home.x, home.y + 0.4 * Math.sin(t + s.phase[0]), home.z)
    }
  }
  if (mode !== 'bizarre') s.roll = approach(s.roll, 0, 2, dt)
  if (mode !== 'frenzy') s.spin += dt * 40 * s.rate
  s.pos = Vector3.create(approach(s.pos.x, target.x, rate, dt), approach(s.pos.y, target.y, rate, dt), approach(s.pos.z, target.z, rate, dt))
  s.beamK = toward(s.beamK, beam, dt / 0.6)
  // A saucer with its beam on an alien holds level, so the beam stays on it.
  const steady = mode === 'hover' || mode === 'leave' || mode === null ? 1 - s.beamK : 1
  const tr = Transform.getMutable(s.root)
  tr.position = s.pos
  tr.rotation = Quaternion.fromEulerDegrees(pitch * steady, s.spin, roll * steady)
  const k = size * s.presence
  tr.scale = Vector3.create(k, k, k)
  const beamTr = Transform.getMutable(s.beam)
  const w = 5.5 * s.beamK * (0.8 + 0.5 * saucerLevel(s))
  beamTr.scale = Vector3.create(w, HOVER, w)
  if (repaint) paintSaucer(s, false)
}

// One lamp runs round each saucer's rim, a step a beat; the saucers change color every two bars.
function stepSaucers(beat: number) {
  const recolor = beat % 8 === 0
  if (recolor) colorStep += 1
  const palette = saucerPalette()
  saucers.forEach((s, i) => {
    if (s.presence === 0) return
    s.lamp = (s.lamp + 1) % LAMPS
    if (recolor) s.color = palette[(colorStep + i) % palette.length]
    paintSaucer(s, true)
  })
  aliens.forEach((a, i) => {
    // Calm visuals: the pads change color with the saucers (every two bars), not every beat.
    if (a.pad !== null && a.presence > 0) glow(a.pad, palette[((comfort.on ? colorStep : beat) + i) % palette.length], 1.4)
  })
}

// ── The beacon ──

let beacon: Entity | null = null
let beaconOn = false
let beaconK = 0
const TRESILLO = [0.11, 1.61, 3.11] // beats in the bar where the opening drum hits (3-3-2)

export function setBeacon(on: boolean) {
  beaconOn = on
}

function updateBeacon(dt: number) {
  if (beacon === null) return
  beaconK = toward(beaconK, beaconOn ? 1 : 0, dt / 2)
  if (beaconK === 0) {
    show(beacon, false)
    return
  }
  show(beacon, true)
  const inBar = ((beatPos % 4) + 4) % 4
  let hit = 0
  for (const b of TRESILLO) {
    const since = (((inBar - b) % 4) + 4) % 4
    hit = Math.max(hit, Math.exp(-since * 3.2))
  }
  if (comfort.on) hit = 0.4 // calm visuals: a steady light, no blinking
  const s = 3.2 * beaconK * (0.6 + 0.9 * hit)
  Transform.getMutable(beacon).scale = Vector3.create(s, s, s)
  if (repaint) sprite(beacon, DOT, [0.6, 1, 0.75], (1 + 4 * hit) * beaconK, 0.95)
}

// ── The four notes ──

type Pillar = { entity: Entity; core: Entity; k: number; lit: boolean }
const pillars: Pillar[] = []
let signalOn = false
let notes: number[] = [] // song / local times still to sound
let signalEnd = 0

export function setSignal(on: boolean) {
  if (on === signalOn) return
  signalOn = on
  if (!on) return // notes still due sound on time; the pillars fade after the last
  // In the song the notes hang on its bar grid, not on the frame the marker was reached in.
  const inSong = songRun.phase === 'playing' && songRun.song !== null
  const t = clock()
  const start = inSong ? BAR_FIRST + BAR_LEN * Math.floor((t - BAR_FIRST + 0.6) / BAR_LEN) : t - (NOTE_TIMES[0] - 0.3)
  notes = NOTE_TIMES.map((n) => start + n).filter((n) => n >= t)
  signalEnd = start + NOTE_TIMES[NOTE_TIMES.length - 1] + 2
  pillars.forEach((p) => (p.lit = false))
}

function updateSignal(dt: number) {
  const t = clock()
  // A jump in the song's clock (the test player's "From here") drops what is left.
  if (notes.length > 0 && (t < notes[0] - 4 || t > signalEnd + 4)) notes = []
  while (notes.length > 0 && t >= notes[0]) {
    notes.shift()
    const p = pillars[pillars.length - 1 - notes.length]
    if (p) p.lit = true
    if (notes.length === 0) flashSky(0.45) // the fourth note: the only flash
  }
  const fading = !signalOn && notes.length === 0
  if (fading && (t > signalEnd || t < signalEnd - 8)) pillars.forEach((p) => (p.lit = false))
  pillars.forEach((p, i) => {
    const before = p.k
    // Calm visuals: each pillar grows in over a couple of seconds instead of snapping on.
    p.k = p.lit ? approach(p.k, 1, comfort.on ? 1.5 : 40, dt) : toward(p.k, 0, dt / 2.5)
    if (p.k === 0) {
      if (before > 0) show(p.entity, false)
      return
    }
    show(p.entity, true)
    const w = 5 * (0.25 + 0.75 * p.k) * (1 + 0.12 * level)
    Transform.getMutable(p.entity).scale = Vector3.create(w, 120, w)
    if (repaint || before === 0) {
      glow(p.entity, PILLARS[i], 2.2 * p.k, 0.3 * p.k)
      glow(p.core, [1, 1, 1], 4 * p.k, 0.75 * p.k)
    }
  })
}

// ── Glyph rings ──

type GlyphRing = { pivot: Entity; glyphs: Entity[]; symbol: number[]; k: number; angle: number; tilt: number }
const rings: GlyphRing[] = []
let glyphMode: GlyphMode | null = null

export function setGlyphs(next: GlyphMode | null) {
  if (next === glyphMode) return
  glyphMode = next
  if (next !== null) rings.forEach((r) => r.glyphs.forEach((_, g) => paintGlyph(r, g)))
}

function glyphPalette(): RGB[] {
  return glyphMode === 'ring' ? CANDY : glyphMode === 'halo' ? BLAZE : WEIRD
}

function paintGlyph(r: GlyphRing, g: number) {
  const p = glyphPalette()
  const s = r.symbol[g]
  sprite(r.glyphs[g], GLYPHS, p[(g + colorStep) % p.length], glyphMode === 'ring' ? 1.6 : 2.6, 1, 0.25, s % 4, Math.floor(s / 4))
}

function makeRing(count: number, radius: number, size: number, y: number, tilt: number): GlyphRing {
  const pivot = hidden(Vector3.create(64, FLOOR_Y + y, 62))
  const glyphs: Entity[] = []
  const symbol: number[] = []
  for (let g = 0; g < count; g++) {
    const a = (g / count) * 2 * Math.PI
    const entity = engine.addEntity()
    Transform.create(entity, {
      parent: pivot,
      position: Vector3.create(radius * Math.sin(a), 0, radius * Math.cos(a)),
      rotation: Quaternion.fromEulerDegrees(0, (a * 180) / Math.PI + 180, 0), // facing in, read from inside the ring
      scale: Vector3.create(size, size, 1)
    })
    MeshRenderer.setPlane(entity)
    glyphs.push(entity)
    symbol.push(Math.floor(random() * 16))
  }
  return { pivot, glyphs, symbol, k: 0, angle: random() * 360, tilt }
}

function updateRings(dt: number) {
  rings.forEach((r, i) => {
    const wanted = glyphMode !== null && (i === 0 || glyphMode !== 'ring')
    r.k = toward(r.k, wanted ? 1 : 0, dt / 1.5)
    if (r.k === 0) {
      show(r.pivot, false)
      return
    }
    show(r.pivot, true)
    const speed = (glyphMode === 'ring' ? 8 : glyphMode === 'halo' ? 25 : 30) * (max ? 1.6 : 1) * (i === 0 ? 1 : -1.5)
    r.angle += dt * speed
    const tr = Transform.getMutable(r.pivot)
    // The tilted ring's lean swings slowly round, so it never crosses the sky the same way twice.
    tr.rotation = Quaternion.multiply(
      Quaternion.fromEulerDegrees(r.tilt * Math.sin(now * 0.23 + i), 0, r.tilt * Math.cos(now * 0.23 + i)),
      Quaternion.fromEulerDegrees(0, r.angle, 0)
    )
    const s = r.k * (1 + (glyphMode === 'halo' ? 0.12 : 0.04) * level)
    tr.scale = Vector3.create(s, s, s)
  })
}

// On the beat: a few glyphs turn into other glyphs (every beat when scrambled, every bar otherwise).
function stepGlyphs(beat: number) {
  if (glyphMode === null || (glyphMode !== 'scramble' && beat % 4 !== 0)) return
  rings.forEach((r) => {
    if (r.k === 0) return
    for (let n = 0; n < (glyphMode === 'ring' ? 3 : 5); n++) {
      const g = Math.floor(random() * r.glyphs.length)
      r.symbol[g] = Math.floor(random() * 16)
      paintGlyph(r, g)
    }
  })
}

// ── The wormhole ──

const HOLE = Vector3.create(64, FLOOR_Y + 47, 126)
const HOLE_RADII = [7, 13, 19, 26, 33, 41]
type HoleRing = { entity: Entity; radius: number; roll: number }
const hole: HoleRing[] = []
let holeOn = false
let holeK = 0
let holeHue = 0

export function setWormhole(on: boolean) {
  holeOn = on
}

function updateWormhole(dt: number) {
  holeK = toward(holeK, holeOn ? 1 : 0, dt / (holeOn ? 3 : 2))
  holeHue += dt
  const face = Quaternion.lookRotation(Vector3.normalize(Vector3.subtract(VIEWER, HOLE)))
  hole.forEach((h, i) => {
    if (holeK === 0) {
      show(h.entity, false)
      return
    }
    show(h.entity, true)
    h.roll += dt * (i % 2 === 0 ? 1 : -1) * (14 + 5 * i) * (max ? 2 : 1)
    // A ripple runs outward through the rings, and the whole mouth swells with the bass.
    const ripple = Math.sin(now * (max ? 4 : 2.2) - i * 0.9)
    const d = 2 * h.radius * holeK * (1 + 0.1 * ripple + 0.14 * level)
    const tr = Transform.getMutable(h.entity)
    tr.rotation = Quaternion.multiply(face, Quaternion.fromEulerDegrees(0, 0, h.roll))
    tr.scale = Vector3.create(d, d, 1)
    if (repaint) {
      const c = WEIRD[(i + Math.floor(holeHue / 2)) % WEIRD.length]
      sprite(h.entity, RING, c, (1.3 + 0.9 * ripple + 2 * level) * holeK, 0.9 * holeK)
    }
  })
}

// ── The mothership ──

const SHIP_AT = Vector3.create(64, FLOOR_Y + 52, 112)
const SHIP_RISE = 72 // metres above its place where it comes from and leaves to
let ship: Entity | null = null
let shipPlate: Entity | null = null
let shipBeam: Entity | null = null
let shipOn = false
let shipK = 0 // 0 away .. 1 in place
let plateSpin = 0

export function setMothership(on: boolean) {
  shipOn = on
}

function updateMothership(dt: number) {
  if (ship === null || shipPlate === null || shipBeam === null) return
  shipK = toward(shipK, shipOn ? 1 : 0, dt / (shipOn ? 7 : 9))
  if (shipK === 0) {
    show(ship, false)
    return
  }
  show(ship, true)
  const ease = 1 - (1 - shipK) ** 3 // arrives fast, settles slowly
  const tr = Transform.getMutable(ship)
  tr.position = Vector3.create(SHIP_AT.x, SHIP_AT.y + SHIP_RISE * (1 - ease) + 0.8 * Math.sin(now * 0.6), SHIP_AT.z)
  tr.rotation = Quaternion.fromEulerDegrees(3 * Math.sin(now * 0.31), 0, 3 * Math.cos(now * 0.27))
  const s = 0.15 + 0.85 * ease
  tr.scale = Vector3.create(s, s, s)
  plateSpin += dt * (max ? 26 : 12)
  Transform.getMutable(shipPlate).rotation = Quaternion.multiply(Quaternion.fromEulerDegrees(0, plateSpin, 0), Quaternion.fromEulerDegrees(90, 0, 0)) // facing down
  // The beam comes on once the ship is nearly in place.
  const beam = Math.max(0, (shipK - 0.8) / 0.2)
  const w = 1 + 0.15 * level
  Transform.getMutable(shipBeam).scale = Vector3.create(22 * w * beam, 50, 22 * w * beam)
  if (repaint) {
    sprite(shipPlate, SHIP, [1, 1, 1], 1.1 + 2.2 * level, 1)
    if (beam > 0) glow(shipBeam, BLAZE[colorStep % BLAZE.length], 1.4 + 1.6 * level, 0.13 * beam)
  }
}

// ── Setup and the frame ──

export function setSchadenMax(on: boolean) {
  max = on
}

function update(dt: number) {
  now += dt
  const sb = getSongBeat()
  freeBeat += (dt * (sb?.bpm ?? DEFAULT_BPM)) / 60
  beatPos = sb?.beat ?? freeBeat
  const beat = Math.floor(beatPos)
  const frac = beatPos - beat

  const busy =
    beaconOn || beaconK > 0 || saucerMode !== null || alienMode !== null || giantsOn || signalOn || glyphMode !== null || holeOn || shipOn
  const lingering =
    saucers.some((s) => s.presence > 0) ||
    aliens.some((a) => a.presence > 0) ||
    giants.some((g) => g.presence > 0) ||
    pillars.some((p) => p.k > 0) ||
    rings.some((r) => r.k > 0) ||
    notes.length > 0 ||
    holeK > 0 ||
    shipK > 0
  if (!busy && !lingering) {
    lastBeat = null
    return
  }

  // The bass: quick to rise, softer to fall, squared so only the hits really swell.
  const raw = audio.bands[0] + audio.bands[1]
  peak = Math.max(raw, 0.01, peak * (1 - 0.15 * dt))
  const target = Math.min(1, raw / peak) ** 2
  level += (target - level) * Math.min(1, calmRate(target > level ? 16 : 3) * dt)

  sincePaint += dt
  repaint = sincePaint >= PAINT_INTERVAL
  if (repaint) sincePaint = 0

  if (beat !== lastBeat) {
    if (lastBeat !== null) {
      stepSaucers(beat)
      stepGlyphs(beat)
    }
    lastBeat = beat
  }

  aliens.forEach((a) => updateAlien(a, alienMode !== null, alienMode === 'leave', dt))
  giants.forEach((g) => updateAlien(g, giantsOn, false, dt))
  updateDance()
  saucers.forEach((s, i) => updateSaucer(s, i, dt, beat, frac))
  updateBeacon(dt)
  updateSignal(dt)
  updateRings(dt)
  updateWormhole(dt)
  updateMothership(dt)
}

export function setupAliens() {
  SPOTS.forEach(([x, z, onPad], i) => {
    const feet = Vector3.create(x, FLOOR_Y + (onPad ? PAD_H : 1), z)
    aliens.push(makeAlien(`nasca-000${i + 1}`, feet, false, onPad))
    saucers.push(makeSaucer(i))
  })
  GIANT_SPOTS.forEach(([x, z], i) => giants.push(makeAlien(`nasca-giant-000${i + 1}`, Vector3.create(x, FLOOR_Y, z), true, false)))

  // The beacon: far beyond the stage, low over the horizon.
  beacon = hidden(Vector3.create(64, FLOOR_Y + 28, 182))
  MeshRenderer.setPlane(beacon)
  Billboard.create(beacon, { billboardMode: BillboardMode.BM_ALL })
  sprite(beacon, DOT, [0.6, 1, 0.75], 1, 0.95)

  // Four pillars of light behind the stage, each with a white core.
  ;[37, 55, 73, 91].forEach((x, i) => {
    const entity = hidden(Vector3.create(x, FLOOR_Y + 60, 104))
    MeshRenderer.setCylinder(entity)
    const core = engine.addEntity()
    Transform.create(core, { parent: entity, scale: Vector3.create(0.3, 1, 0.3) })
    MeshRenderer.setCylinder(core)
    glow(entity, PILLARS[i], 0, 0)
    glow(core, [1, 1, 1], 0, 0)
    pillars.push({ entity, core, k: 0, lit: false })
  })

  rings.push(makeRing(24, 44, 6, 24, 0))
  rings.push(makeRing(16, 36, 5, 26, 28))

  HOLE_RADII.forEach((radius) => {
    const entity = hidden(HOLE)
    MeshRenderer.setPlane(entity)
    hole.push({ entity, radius, roll: random() * 360 })
  })

  // The mothership: a dark hull, a glowing dome, the lit plate underneath and its beam.
  ship = hidden(Vector3.create(SHIP_AT.x, SHIP_AT.y + SHIP_RISE, SHIP_AT.z))
  const hull = engine.addEntity()
  Transform.create(hull, { parent: ship, scale: Vector3.create(76, 9, 76) })
  MeshRenderer.setSphere(hull)
  Material.setPbrMaterial(hull, {
    albedoColor: Color4.create(0.2, 0.22, 0.26, 1),
    emissiveColor: Color3.create(0.3, 0.1, 0.4),
    emissiveIntensity: 0.35,
    metallic: 0.9,
    roughness: 0.35,
    castShadows: false
  })
  const dome = engine.addEntity()
  Transform.create(dome, { parent: ship, position: Vector3.create(0, 3.5, 0), scale: Vector3.create(26, 15, 26) })
  MeshRenderer.setSphere(dome)
  glow(dome, [1, 0.3, 0.9], 1.2, 0.6)
  shipPlate = engine.addEntity()
  Transform.create(shipPlate, { parent: ship, position: Vector3.create(0, -4.7, 0), rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: Vector3.create(72, 72, 1) })
  MeshRenderer.setPlane(shipPlate)
  sprite(shipPlate, SHIP, [1, 1, 1], 1.2, 1)
  shipBeam = engine.addEntity()
  Transform.create(shipBeam, { parent: ship, position: Vector3.create(0, -4.7 - 25, 0), scale: Vector3.Zero() })
  MeshRenderer.setCylinder(shipBeam, 0.5, 0.14)
  glow(shipBeam, BLAZE[0], 1.4, 0)

  engine.addSystem(update)
}
