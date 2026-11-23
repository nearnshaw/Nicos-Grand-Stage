import {
  engine,
  Entity,
  LightSource,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { RGB } from '../skyReactive'
import { getSongBeat } from './show'

// 'spots-dance': the stage spotlights go wild. The three truss spots (Smart Items placed in the
// editor) are taken over while the effect is on, and four more heads join them: two at the top
// corners of the screen and two uplights on the stage floor. Every head sweeps on its own path,
// switching between unison, mirrored and free-for-all patterns every two bars, and every head
// changes color on the beat. Spot lights have no visible beam in the air, so each head also carries
// a fake beam: three crossed planes with a soft wedge texture. When the effect stops, the truss
// spots ease back to their own aim and color.

const DEFAULT_BPM = 128 // when no song with a known tempo is running (effect toggled by hand)
const FADE_TIME = 1.2 // seconds for beams to grow in / shrink away
const AIM_RATE = 7 // per second: how quickly a head swings toward its moving target
const PATTERN_BEATS = 8 // a new movement pattern every two bars
const BEAM_LENGTH = 38
const BEAM_PLANES = 3
const BEAM_ALPHA = 0.32
const BEAM_GLOW = 1.6
const BEAM_TEXTURE = 'assets/Images/beam-wedge.png'
const LIGHT_INTENSITY = 180000 // matches the truss spots

// Saturated, high-contrast palette. Kept off pure red: every head changes color on the beat.
const PALETTE: RGB[] = [
  [1, 0.1, 0.75],
  [0.15, 0.6, 1],
  [1, 0.85, 0.1],
  [0.2, 1, 0.45],
  [0.65, 0.2, 1],
  [1, 0.45, 0.1],
  [0.1, 1, 1]
]

type HeadDef = {
  name?: string // editor spot to take over; unset = a head created here
  position: Vector3 // world position (the truss spots' own position is kept)
  light: boolean // created heads: carry a real spot light too
  yaw: [number, number] // centre and swing, degrees; 0 = toward the audience, + = toward +x
  elevation: [number, number] // centre and swing, degrees; negative = down
  beamWidth: number // metres across at the far end
}

// Stage group origin (56, 0, 71); the screen spans x 53-75, its frame sits at z 85.6.
const HEAD_DEFS: HeadDef[] = [
  { name: 'Stage Spot Left', position: Vector3.create(58, 14, 85), light: true, yaw: [-15, 50], elevation: [-35, 28], beamWidth: 10 },
  { name: 'Stage Spot Center', position: Vector3.create(64, 14, 85), light: true, yaw: [0, 55], elevation: [-35, 28], beamWidth: 10 },
  { name: 'Stage Spot Right', position: Vector3.create(70, 14, 85), light: true, yaw: [15, 50], elevation: [-35, 28], beamWidth: 10 },
  { position: Vector3.create(53.2, 14.3, 85), light: true, yaw: [-30, 45], elevation: [-10, 35], beamWidth: 9 },
  { position: Vector3.create(74.8, 14.3, 85), light: true, yaw: [30, 45], elevation: [-10, 35], beamWidth: 9 },
  { position: Vector3.create(54.5, 1.2, 84), light: false, yaw: [-20, 40], elevation: [58, 18], beamWidth: 8 },
  { position: Vector3.create(73.5, 1.2, 84), light: false, yaw: [20, 40], elevation: [58, 18], beamWidth: 8 }
]

type Head = {
  def: HeadDef
  pivot: Entity // carries the beams (and the light, for created heads)
  light: Entity | null // the entity whose LightSource follows the dance
  home: { rotation: Quaternion; color: Color3 } | null // a taken-over spot's own aim and color
  beams: Entity[]
  aim: Quaternion
  phase: [number, number] // per-axis phase offsets for the free pattern
  rate: [number, number] // per-axis speed multipliers for the free pattern
  color: number // palette index shown
}

const heads: Head[] = []
let on = false
let presence = 0
let shown = false
let freeBeat = 0
let lastBeat: number | null = null
let pattern = 0
let kick = 0
let kickAvg = 0
let swing = 0 // radians; the dance's own clock, pushed forward by bass hits

function rand(a: number, b: number) {
  return a + Math.random() * (b - a)
}

function direction(yawDeg: number, elevationDeg: number): Vector3 {
  const yaw = (yawDeg * Math.PI) / 180
  const el = (elevationDeg * Math.PI) / 180
  return Vector3.create(Math.sin(yaw) * Math.cos(el), Math.sin(el), -Math.cos(yaw) * Math.cos(el))
}

function paintBeams(h: Head) {
  const c = PALETTE[h.color]
  for (const b of h.beams) {
    Material.setPbrMaterial(b, {
      texture: Material.Texture.Common({ src: BEAM_TEXTURE }),
      albedoColor: Color4.create(c[0], c[1], c[2], BEAM_ALPHA),
      emissiveColor: Color3.create(c[0], c[1], c[2]),
      emissiveIntensity: BEAM_GLOW,
      emissiveTexture: Material.Texture.Common({ src: BEAM_TEXTURE }),
      roughness: 1,
      metallic: 0,
      castShadows: false,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
    })
  }
  if (h.light !== null && LightSource.has(h.light)) LightSource.getMutable(h.light).color = Color3.create(c[0], c[1], c[2])
}

function createHead(def: HeadDef, i: number) {
  const pivot = engine.addEntity()
  const aim = Quaternion.lookRotation(direction(def.yaw[0], def.elevation[0]))
  Transform.create(pivot, { position: def.position, rotation: aim })
  // Three planes crossed around the beam axis (local +Z). A plane's texture top (the lamp end of
  // the wedge) is its +Y, turned to point back at the lamp.
  const beams: Entity[] = []
  for (let k = 0; k < BEAM_PLANES; k++) {
    const b = engine.addEntity()
    const roll = Quaternion.fromEulerDegrees(0, 0, (k * 180) / BEAM_PLANES)
    Transform.create(b, {
      parent: pivot,
      position: Vector3.create(0, 0, BEAM_LENGTH / 2),
      rotation: Quaternion.multiply(roll, Quaternion.fromEulerDegrees(-90, 0, 0)),
      scale: Vector3.Zero()
    })
    MeshRenderer.setPlane(b)
    VisibilityComponent.create(b, { visible: false })
    beams.push(b)
  }
  let light: Entity | null = null
  if (def.light && def.name === undefined) {
    light = pivot
    LightSource.create(pivot, {
      type: LightSource.Type.Spot({ innerAngle: 14, outerAngle: 22 }),
      intensity: LIGHT_INTENSITY,
      shadow: false,
      active: false
    })
  }
  const h: Head = {
    def,
    pivot,
    light,
    home: null,
    beams,
    aim,
    phase: [rand(0, Math.PI * 2), rand(0, Math.PI * 2)],
    rate: [rand(0.6, 1.4), rand(0.7, 1.6)],
    color: i % PALETTE.length
  }
  paintBeams(h)
  heads.push(h)
}

// The editor's truss spots exist once the scene has loaded; take them over the first time the
// dance starts and remember how they were set up.
function takeOverSpots() {
  for (const h of heads) {
    if (h.def.name === undefined || h.light !== null) continue
    const e = engine.getEntityOrNullByName(h.def.name)
    if (e === null || !LightSource.has(e) || !Transform.has(e)) continue
    h.light = e
    h.home = { rotation: { ...Transform.get(e).rotation }, color: { ...(LightSource.get(e).color ?? Color3.White()) } }
  }
}

// Where head `i` should point right now, under the current pattern.
function target(h: Head, i: number): Quaternion {
  const [yc, ys] = h.def.yaw
  const [ec, es] = h.def.elevation
  let a = swing
  let b = swing * 1.5
  if (pattern === 1) {
    // Mirrored: the left half sweeps opposite to the right half.
    if (h.def.position.x < 64) a = -a
  } else if (pattern === 2) {
    // Free for all: every head on its own Lissajous path.
    a = swing * h.rate[0] + h.phase[0]
    b = swing * h.rate[1] * 1.5 + h.phase[1]
  } else if (pattern === 3) {
    // Fan: a wave rolling across the heads.
    a = swing + i * 0.9
    b = swing * 2 + i * 0.9
  }
  return Quaternion.lookRotation(direction(yc + ys * Math.sin(a), ec + es * Math.sin(b)))
}

function onBeat(beat: number) {
  if (beat % PATTERN_BEATS === 0) pattern = (pattern + 1 + Math.floor(Math.random() * 3)) % 4
  const step = pattern === 2 ? -1 : 1 + Math.floor(Math.random() * 2)
  heads.forEach((h, i) => {
    h.color = step < 0 ? Math.floor(Math.random() * PALETTE.length) : (beat * step + i * 2) % PALETTE.length
    paintBeams(h)
  })
}

function updateKick(dt: number) {
  const raw = audio.bands[0] + audio.bands[1]
  kickAvg += (raw - kickAvg) * Math.min(1, 1.5 * dt)
  const hit = kickAvg > 1e-4 ? Math.min(1, Math.max(0, raw / kickAvg - 1.15)) : 0
  kick = hit > kick ? hit : Math.max(0, kick - 4 * dt)
}

function setShown(show: boolean) {
  shown = show
  for (const h of heads) {
    for (const b of h.beams) VisibilityComponent.getMutable(b).visible = show
    if (h.light !== null && h.home === null) LightSource.getMutable(h.light).active = show
  }
  if (show) return
  // Fully faded: hand the truss spots back exactly as they were.
  for (const h of heads) {
    if (h.light === null || h.home === null) continue
    Transform.getMutable(h.light).rotation = { ...h.home.rotation }
    LightSource.getMutable(h.light).color = { ...h.home.color }
  }
}

export function setSpotsDance(value: boolean) {
  on = value
}

function update(dt: number) {
  presence = on ? Math.min(1, presence + dt / FADE_TIME) : Math.max(0, presence - dt / FADE_TIME)
  if (presence > 0 && !shown) {
    takeOverSpots()
    setShown(true)
  }
  if (!shown) return
  if (presence === 0) {
    setShown(false)
    return
  }

  updateKick(dt)
  const sb = getSongBeat()
  const bpm = sb?.bpm ?? DEFAULT_BPM
  freeBeat += (dt * bpm) / 60
  const beat = Math.floor(sb?.beat ?? freeBeat)
  if (beat !== lastBeat) {
    if (lastBeat !== null && on) onBeat(beat)
    lastBeat = beat
  }
  // One full sweep every four beats; bass hits shove it forward.
  swing += ((dt * bpm) / 60) * (Math.PI / 2) * (1 + kick * 1.5)

  const grow = presence * presence * (3 - 2 * presence)
  const k = Math.min(1, AIM_RATE * dt)
  heads.forEach((h, i) => {
    h.aim = Quaternion.slerp(h.aim, target(h, i), k)
    Transform.getMutable(h.pivot).rotation = h.aim
    if (h.light !== null && h.home !== null) {
      // Truss spots: dance while on, then swing back to their own aim as the beams fade.
      Transform.getMutable(h.light).rotation = on ? h.aim : Quaternion.slerp(h.home.rotation, h.aim, grow)
    }
    const w = h.def.beamWidth * (1 + kick * 0.15)
    // Beams grow out of the lamp: the plane's centre stays halfway along its current length.
    for (const b of h.beams) {
      const t = Transform.getMutable(b)
      t.position = Vector3.create(0, 0, (BEAM_LENGTH * grow) / 2)
      t.scale = Vector3.create(w * grow, BEAM_LENGTH * grow, 1)
    }
  })
}

export function setupSpots() {
  HEAD_DEFS.forEach((def, i) => createHead(def, i))
  engine.addSystem(update)
}
