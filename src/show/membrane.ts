import {
  engine,
  Entity,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  ParticleSystem,
  PBParticleSystem_BlendMode,
  Transform,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { RGB, rotateHue } from '../skyReactive'
import { FLOOR_Y } from '../venue'
import { getSongBeat } from './show'
import { comfort } from '../comfort'

// Eucalidian Membrane's visuals. Everything is created once at scene start, hidden, and shown by the
// show effects (effects.ts):
//  'tunnel'      a corkscrew corridor of glowing square frames around the stage and the audience
//  'forward'     warp particles stream toward the audience; the corridor, when shown, flows with
//                them at one frame per beat
//  'hypercubes'  a tesseract (4D cube) above the stage, rotating through the 4th dimension and
//                projected into 3D, so it keeps turning itself inside out
//  'polyhedra'   floating geometric shapes, two 4D simplexes, and hyperspheres crossing our space
//                (spheres that grow and shrink as they pass through). The shapes pop, snap-turn and
//                step their colors on the accents of the 5/4 riff
//  'motes'       particles hanging in the air
//  'climax'      everything faster, bigger, twisting harder
//  'suspend'     everything hangs in the air: no flow, no pops, shapes keep turning very slowly
//  'dissolve'    everything slowly shrinks away
// Colors follow a mood chosen from the active sky preset (effects.ts → setMembraneMood). Recoloring
// is spread over time (a few entities every PAINT_INTERVAL), so a mood change washes through the
// corridor from the far end instead of flipping all at once.

const CX = 64 // scene centre line; the stage is x 52-76, front edge z 80
const DEFAULT_BPM = 100 // when no song with a known tempo is running (e.g. effects toggled by hand)
// The 5/4 riff (2:42-3:44 and 3:55-4:30) accents every 2.5 beats, landing on beats 2 and 4½ of the
// song's 5-beat grid (measured on the file: kick onsets folded onto the 100 BPM grid).
const ACCENT_EVERY = 2.5
const ACCENT_OFFSET = 2
const GROW_TIME = 2.5 // seconds to appear
const HIDE_TIME = 1.5 // seconds to disappear when turned off
const DISSOLVE_TIME = 24 // seconds to fade away under 'dissolve'
const MOTES_DISSOLVE_DELAY = 10 // motes stop being emitted this long into a dissolve
const PAINT_INTERVAL = 0.1
const SUSPEND_SCALE = 0.12 // motion speed while suspended: a slow idle turn
const SUSPEND_EASE = 1.5 // per second: how quickly motion slows into / out of the suspension

type Mood = {
  frames: RGB[] // corridor frames cycle through these
  edges: RGB // 4D shape edges
  verts: RGB // 4D shape vertices
  glow: number // emissive intensity
  hueSpeed: number // turns per second every color slides around the hue wheel (0 = fixed)
  jolt: number // how hard the bass kicks the shapes
  spin: number // corridor twist, degrees per second
  particles: RGB
  flow: number // warp particles: speed and density, 1 = full
}

export const MOODS = {
  calm: {
    frames: [[0.25, 0.85, 1], [0.6, 0.45, 1], [0.35, 0.65, 1]],
    edges: [1, 0.85, 0.6],
    verts: [0.5, 0.95, 1],
    glow: 2.4,
    hueSpeed: 0,
    jolt: 0.2,
    spin: 3,
    particles: [0.75, 0.9, 1],
    flow: 0.55
  },
  mist: {
    frames: [[0.15, 0.45, 0.5], [0.25, 0.32, 0.5]],
    edges: [0.65, 0.75, 0.85],
    verts: [0.85, 0.95, 1],
    glow: 1.8,
    hueSpeed: 0,
    jolt: 0, // owner: the corridor pulsing with the bass didn't fit the mist
    spin: 1.5,
    particles: [0.8, 0.88, 0.95],
    flow: 1
  },
  threat: {
    frames: [[1, 0.06, 0.02], [0.55, 0.02, 0.02], [1, 0.25, 0.02]],
    edges: [1, 0.3, 0.05],
    verts: [1, 0.85, 0.6],
    glow: 4,
    hueSpeed: 0,
    jolt: 1,
    spin: 9,
    particles: [1, 0.35, 0.2],
    flow: 1.2
  },
  prism: {
    frames: [[1, 0.2, 0.8], [0.2, 1, 0.9], [1, 0.8, 0.1]],
    edges: [1, 0.3, 0.6],
    verts: [0.3, 1, 0.9],
    glow: 4,
    hueSpeed: 1 / 6,
    jolt: 0.8,
    spin: 12,
    particles: [1, 0.6, 1],
    flow: 1
  },
  stillness: {
    frames: [[0.35, 0.4, 1], [0.55, 0.5, 1]],
    edges: [0.8, 0.85, 1],
    verts: [1, 1, 1],
    glow: 2.2,
    hueSpeed: 0,
    jolt: 0,
    spin: 0,
    particles: [0.8, 0.85, 1],
    flow: 0.5
  },
  void: {
    frames: [[0.14, 0.1, 0.38], [0.09, 0.07, 0.24]],
    edges: [0.35, 0.3, 0.7],
    verts: [0.55, 0.5, 0.95],
    glow: 1.2,
    hueSpeed: 0,
    jolt: 0.1,
    spin: 1,
    particles: [0.5, 0.5, 0.8],
    flow: 0.5
  }
} satisfies Record<string, Mood>

export type MoodName = keyof typeof MOODS

let mood: Mood = MOODS.calm
let forwardOn = false
let climaxOn = false
let suspended = false
let timeScale = 1 // motion speed: eases down to SUSPEND_SCALE while suspended
let dissolving = false
let dissolveClock = 0
let motesOn = false
let clock = 0 // motion clock: slows down while suspended
let idleClock = 0 // real time, for the gentle bobbing that never stops
let freeBeat = 0
let bubbleBeat = 0
let lastAccent: number | null = null
let accentCount = 0
let kick = 0
let kickAvg = 0
let sincePaint = 0

function rand(a: number, b: number) {
  return a + Math.random() * (b - a)
}

function ease(p: number) {
  return p * p * (3 - 2 * p)
}

// ── Show/hide with a grow-in and fade-out ──

type Group = { on: boolean; presence: number; shown: boolean; entities: Entity[] }

function group(): Group {
  return { on: false, presence: 0, shown: false, entities: [] }
}

const tunnelGroup = group()
const hyperGroup = group()
const polyGroup = group()
const groups = [tunnelGroup, hyperGroup, polyGroup]

function updatePresence(g: Group, dt: number) {
  const target = g.on && !dissolving ? 1 : 0
  const time = target === 1 ? GROW_TIME : dissolving ? DISSOLVE_TIME : HIDE_TIME
  g.presence = target > g.presence ? Math.min(1, g.presence + dt / time) : Math.max(0, g.presence - dt / time)
  const show = g.presence > 0
  if (show === g.shown) return
  g.shown = show
  for (const e of g.entities) VisibilityComponent.createOrReplace(e, { visible: show })
}

// ── Materials: only written when the color actually changes ──

const painted = new Map<Entity, string>()

function paint(e: Entity, c: RGB, glow: number, alpha = 1): boolean {
  const key = `${c[0].toFixed(2)},${c[1].toFixed(2)},${c[2].toFixed(2)},${glow.toFixed(1)}`
  if (painted.get(e) === key) return false
  painted.set(e, key)
  Material.setPbrMaterial(e, {
    albedoColor: Color4.create(c[0] * 0.2, c[1] * 0.2, c[2] * 0.2, alpha),
    emissiveColor: Color3.create(c[0], c[1], c[2]),
    emissiveIntensity: glow,
    roughness: 1,
    metallic: 0,
    transparencyMode: alpha < 1 ? MaterialTransparencyMode.MTM_ALPHA_BLEND : undefined
  })
  return true
}

function hued(c: RGB, offset: number): RGB {
  const turns = clock * mood.hueSpeed + offset
  return mood.hueSpeed === 0 && offset === 0 ? c : rotateHue(c, turns)
}

// Walks a list round-robin (downward), painting until `budget` entities were actually rewritten.
function paintSome(count: number, budget: number, cursor: { i: number }, paintAt: (i: number) => boolean) {
  let writes = 0
  for (let n = 0; n < count && writes < budget; n++) {
    cursor.i = (cursor.i + count - 1) % count
    if (paintAt(cursor.i)) writes++
  }
}

function beam(e: Entity, a: Vector3, b: Vector3, thickness: number) {
  const dir = Vector3.subtract(b, a)
  const len = Vector3.length(dir)
  Transform.createOrReplace(e, {
    position: Vector3.lerp(a, b, 0.5),
    rotation: len > 1e-4 ? Quaternion.fromToRotation(Vector3.Up(), Vector3.scale(dir, 1 / len)) : Quaternion.Identity(),
    scale: Vector3.create(thickness, len, thickness)
  })
}

// ── The corridor ──

const FRAMES = 16
const T_NEAR = 2 // frames travel between these, inside the scene bounds
const T_FAR = 126
const SPACING = (T_FAR - T_NEAR) / FRAMES // one frame passes per beat: 7.75 m, 12.9 m/s at 100 BPM
const T_Y = FLOOR_Y + 16 // frame centre height
const T_HALF = 20 // half the frame's side
const T_EDGE = 0.35
const T_END_FADE = 12 // metres over which frames grow in / shrink out at the ends
const TWIST_PER_M = 3 // degrees of corkscrew per metre of corridor
const SPEED_EASE = 0.6 // per second

type Frame = { root: Entity; edges: Entity[]; z: number; serial: number }
const frames: Frame[] = []
let frameSerial = 0
let tunnelSpeed = 0
let twist = 0
const frameCursor = { i: 0 }

function frameColor(f: Frame): RGB {
  return hued(mood.frames[f.serial % mood.frames.length], mood.hueSpeed === 0 ? 0 : f.serial * 0.06)
}

function paintFrame(f: Frame): boolean {
  const c = frameColor(f)
  let wrote = false
  for (const e of f.edges) wrote = paint(e, c, mood.glow) || wrote
  return wrote
}

function createTunnel() {
  const sides: Array<[number, number, number, number]> = [
    [0, T_HALF, 2 * T_HALF + T_EDGE, T_EDGE],
    [0, -T_HALF, 2 * T_HALF + T_EDGE, T_EDGE],
    [T_HALF, 0, T_EDGE, 2 * T_HALF + T_EDGE],
    [-T_HALF, 0, T_EDGE, 2 * T_HALF + T_EDGE]
  ]
  for (let i = 0; i < FRAMES; i++) {
    const root = engine.addEntity()
    const z = T_NEAR + (i + 0.5) * SPACING
    Transform.create(root, { position: Vector3.create(CX, T_Y, z), scale: Vector3.Zero() })
    const edges: Entity[] = []
    for (const [x, y, sx, sy] of sides) {
      const e = engine.addEntity()
      Transform.create(e, { parent: root, position: Vector3.create(x, y, 0), scale: Vector3.create(sx, sy, T_EDGE) })
      MeshRenderer.setBox(e)
      edges.push(e)
    }
    const f: Frame = { root, edges, z, serial: frameSerial++ }
    paintFrame(f)
    frames.push(f)
    tunnelGroup.entities.push(root, ...edges)
  }
}

function updateTunnel(dt: number, mdt: number) {
  twist += mood.spin * (climaxOn ? 4 : 1) * mdt
  const p = ease(tunnelGroup.presence)
  for (const f of frames) {
    f.z -= tunnelSpeed * dt
    if (f.z < T_NEAR) {
      // Back to the far end as a fresh frame, in the next palette color.
      f.z += FRAMES * SPACING
      f.serial = frameSerial++
      paintFrame(f)
    }
    const ends = Math.max(0, Math.min(1, (f.z - T_NEAR) / T_END_FADE, (T_FAR - f.z) / T_END_FADE))
    const s = p * ends * (1 + 0.06 * kick * mood.jolt)
    Transform.createOrReplace(f.root, {
      position: Vector3.create(CX, T_Y, f.z),
      rotation: Quaternion.fromEulerDegrees(0, 0, twist + f.z * TWIST_PER_M),
      scale: Vector3.create(s, s, 1)
    })
  }
}

// ── 4D shapes: rotated in 4D, then projected into 3D with perspective along w ──

const PLANES: Array<[number, number]> = [
  [0, 3], // XW
  [1, 3], // YW
  [2, 3], // ZW
  [0, 1], // XY
  [1, 2], // YZ
  [0, 2] // XZ
]
const W_EYE = 2.2 // 4D camera distance: vertices nearer in w project larger
const EDGE_THICK = 0.28
const VERT_SIZE = 0.75

type Shape4 = {
  verts: number[][] // unit-radius 4D vertices
  edges: Array<[number, number]>
  center: Vector3
  size: number
  rates: number[] // radians per second, per rotation plane
  angles: number[]
  edgeEnts: Entity[]
  vertEnts: Entity[]
  group: Group
  hue: number // palette offset under hue-cycling moods
  cursor: { i: number }
}

const shapes: Shape4[] = []

function tesseract(): { verts: number[][]; edges: Array<[number, number]> } {
  const verts: number[][] = []
  for (let i = 0; i < 16; i++) verts.push([0, 1, 2, 3].map((b) => ((i >> b) & 1 ? 0.5 : -0.5)))
  const edges: Array<[number, number]> = []
  for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) if (!((i >> b) & 1)) edges.push([i, i | (1 << b)])
  return { verts, edges }
}

// The 5-cell (4-simplex): five vertices, every pair joined. Fits the 5/4.
function pentachoron(): { verts: number[][]; edges: Array<[number, number]> } {
  const r5 = Math.sqrt(5)
  const n = Math.sqrt(3.2)
  const raw = [
    [1, 1, 1, -1 / r5],
    [1, -1, -1, -1 / r5],
    [-1, 1, -1, -1 / r5],
    [-1, -1, 1, -1 / r5],
    [0, 0, 0, 4 / r5]
  ]
  const edges: Array<[number, number]> = []
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) edges.push([i, j])
  return { verts: raw.map((v) => v.map((x) => x / n)), edges }
}

function createShape(def: { verts: number[][]; edges: Array<[number, number]> }, center: Vector3, size: number, rates: number[], g: Group) {
  const s: Shape4 = {
    ...def,
    center,
    size,
    rates,
    angles: rates.map(() => rand(0, Math.PI * 2)),
    edgeEnts: [],
    vertEnts: [],
    group: g,
    hue: rand(0, 1),
    cursor: { i: 0 }
  }
  for (let i = 0; i < def.edges.length; i++) {
    const e = engine.addEntity()
    Transform.create(e, { scale: Vector3.Zero() })
    MeshRenderer.setCylinder(e)
    s.edgeEnts.push(e)
  }
  for (let i = 0; i < def.verts.length; i++) {
    const e = engine.addEntity()
    Transform.create(e, { scale: Vector3.Zero() })
    MeshRenderer.setSphere(e)
    s.vertEnts.push(e)
  }
  paintShape(s, s.edgeEnts.length + s.vertEnts.length)
  g.entities.push(...s.edgeEnts, ...s.vertEnts)
  shapes.push(s)
}

function paintShape(s: Shape4, budget: number) {
  const nEdges = s.edgeEnts.length
  paintSome(nEdges + s.vertEnts.length, budget, s.cursor, (i) =>
    i < nEdges
      ? paint(s.edgeEnts[i], hued(mood.edges, mood.hueSpeed === 0 ? 0 : s.hue + (i / nEdges) * 0.5), mood.glow * 1.2)
      : paint(s.vertEnts[i - nEdges], hued(mood.verts, mood.hueSpeed === 0 ? 0 : s.hue + 0.5), mood.glow * 1.5)
  )
}

function updateShape(s: Shape4, mdt: number, spinMul: number, sizeMul: number) {
  const push = 1 + kick * mood.jolt * 2
  for (let i = 0; i < s.angles.length; i++) s.angles[i] += s.rates[i] * spinMul * push * mdt
  const scale = ease(s.group.presence) * sizeMul * (1 + 0.12 * kick * mood.jolt)
  const pts: Vector3[] = []
  const ks: number[] = []
  for (const v0 of s.verts) {
    const v = [...v0]
    for (let i = 0; i < PLANES.length; i++) {
      const [a, b] = PLANES[i]
      const c = Math.cos(s.angles[i])
      const sn = Math.sin(s.angles[i])
      const va = v[a]
      v[a] = va * c - v[b] * sn
      v[b] = va * sn + v[b] * c
    }
    const k = W_EYE / (W_EYE - v[3])
    ks.push(k)
    const f = k * s.size * scale
    pts.push(Vector3.create(s.center.x + v[0] * f, s.center.y + v[1] * f, s.center.z + v[2] * f))
  }
  for (let i = 0; i < s.edges.length; i++) {
    const [a, b] = s.edges[i]
    beam(s.edgeEnts[i], pts[a], pts[b], EDGE_THICK * scale * (ks[a] + ks[b]) * 0.5 * (s.size / 6))
  }
  for (let i = 0; i < pts.length; i++) {
    const d = VERT_SIZE * scale * ks[i] * (s.size / 6)
    Transform.createOrReplace(s.vertEnts[i], { position: pts[i], scale: Vector3.create(d, d, d) })
  }
}

// ── Floating shapes and hyperspheres (the 5/4 breakdown) ──

const POLY_COUNT = 16
const POLY_CENTER = Vector3.create(CX, 0, 76)
const POP_TIME = 0.35

type PolyKind = { mesh: 'box' | 'sphere' | 'cone' | 'cylinder'; scale: [number, number, number] }
const POLY_KINDS: PolyKind[] = [
  { mesh: 'box', scale: [1, 1, 1] }, // cube
  { mesh: 'box', scale: [0.25, 3, 0.25] }, // rod
  { mesh: 'box', scale: [1.8, 0.15, 1.8] }, // slab
  { mesh: 'cone', scale: [1.2, 1.8, 1.2] }, // cone
  { mesh: 'cone', scale: [0.5, 3, 0.5] }, // spike
  { mesh: 'sphere', scale: [1.6, 0.35, 1.6] }, // lens
  { mesh: 'cylinder', scale: [1.4, 0.3, 1.4] } // disc
]

type Poly = {
  entity: Entity
  scale: Vector3
  orbitR: number
  y: number
  angle: number
  angSpeed: number // radians per second
  bob: number
  spin: Vector3 // degrees per second per axis
  rot: Vector3 // current spin, degrees
  snap: Vector3 // accumulated snap-turns (multiples of 90°)
  snapShown: Vector3 // eases toward snap
  hue: number
  born: number // motion-clock time of the last pop
}

const polys: Poly[] = []
const polyCursor = { i: 0 }

function polyColor(q: Poly): RGB {
  return rotateHue(mood.frames[0], q.hue + accentCount * 0.1 + clock * mood.hueSpeed)
}

function createPolys() {
  for (let i = 0; i < POLY_COUNT; i++) {
    const kind = POLY_KINDS[i % POLY_KINDS.length]
    const e = engine.addEntity()
    if (kind.mesh === 'box') MeshRenderer.setBox(e)
    else if (kind.mesh === 'sphere') MeshRenderer.setSphere(e)
    else if (kind.mesh === 'cone') MeshRenderer.setCylinder(e, 0.5, 0)
    else MeshRenderer.setCylinder(e)
    const s = rand(1.5, 3.5)
    const q: Poly = {
      entity: e,
      scale: Vector3.create(kind.scale[0] * s, kind.scale[1] * s, kind.scale[2] * s),
      orbitR: rand(16, 46),
      y: FLOOR_Y + rand(7, 30),
      angle: rand(0, Math.PI * 2),
      angSpeed: rand(0.03, 0.07) * (Math.random() < 0.5 ? -1 : 1),
      bob: rand(0, Math.PI * 2),
      spin: Vector3.create(rand(-40, 40), rand(-60, 60), rand(-40, 40)),
      rot: Vector3.create(rand(0, 360), rand(0, 360), rand(0, 360)),
      snap: Vector3.Zero(),
      snapShown: Vector3.Zero(),
      hue: rand(0, 1),
      born: -1
    }
    Transform.create(e, { scale: Vector3.Zero() })
    paint(e, polyColor(q), mood.glow * 0.8)
    polys.push(q)
    polyGroup.entities.push(e)
  }
}

// 0 → overshoot → 1 over POP_TIME.
function popScale(age: number): number {
  if (age < 0) return 1
  const t = Math.min(1, age / POP_TIME)
  return t < 0.45 ? 0.7 + (0.55 * t) / 0.45 : 1.25 - 0.25 * ((t - 0.45) / 0.55)
}

function accent() {
  accentCount += 1
  for (const q of polys) {
    q.born = clock
    const axis = Math.floor(Math.random() * 3)
    q.snap = Vector3.add(q.snap, Vector3.create(axis === 0 ? 90 : 0, axis === 1 ? 90 : 0, axis === 2 ? 90 : 0))
    // Calm visuals: the new colors wash in a few shapes at a time (the painter in update), not all at once.
    if (!comfort.on) paint(q.entity, polyColor(q), mood.glow * 0.8)
  }
}

function updatePolys(mdt: number) {
  const p = ease(polyGroup.presence)
  const speed = climaxOn ? 3 : 1
  const snapRate = Math.min(1, 12 * mdt)
  for (const q of polys) {
    q.angle += q.angSpeed * speed * mdt
    q.rot = Vector3.add(q.rot, Vector3.scale(q.spin, speed * mdt))
    q.snapShown = Vector3.add(q.snapShown, Vector3.scale(Vector3.subtract(q.snap, q.snapShown), snapRate))
    const r = Vector3.add(q.rot, q.snapShown)
    const k = p * (q.born >= 0 ? popScale(clock - q.born) : 1)
    Transform.createOrReplace(q.entity, {
      position: Vector3.create(
        POLY_CENTER.x + q.orbitR * Math.cos(q.angle),
        q.y + Math.sin(idleClock * 0.4 + q.bob) * 1.5,
        POLY_CENTER.z + q.orbitR * 0.85 * Math.sin(q.angle)
      ),
      rotation: Quaternion.fromEulerDegrees(r.x, r.y, r.z),
      scale: Vector3.scale(q.scale, k)
    })
  }
}

// Hyperspheres crossing our 3D space: each one's slice grows from a point, swells and shrinks back,
// one pass per 5/4 bar, then reappears somewhere else.
const BUBBLES = 4
const BUBBLE_BEATS = 5

type Bubble = { entity: Entity; center: Vector3; radius: number; phase: number; cycle: number }
const bubbles: Bubble[] = []

function placeBubble(b: Bubble) {
  b.center = Vector3.create(rand(30, 98), FLOOR_Y + rand(12, 30), rand(60, 115))
  b.radius = rand(3, 7)
}

function createBubbles() {
  for (let i = 0; i < BUBBLES; i++) {
    const e = engine.addEntity()
    Transform.create(e, { scale: Vector3.Zero() })
    MeshRenderer.setSphere(e)
    const b: Bubble = { entity: e, center: Vector3.Zero(), radius: 0, phase: (i * BUBBLE_BEATS) / BUBBLES, cycle: -1 }
    placeBubble(b)
    paint(e, mood.verts, mood.glow * 0.6, 0.22)
    bubbles.push(b)
    polyGroup.entities.push(e)
  }
}

function updateBubbles() {
  const p = ease(polyGroup.presence)
  for (const b of bubbles) {
    const local = (bubbleBeat + b.phase) / BUBBLE_BEATS
    const cycle = Math.floor(local)
    if (cycle !== b.cycle) {
      b.cycle = cycle
      placeBubble(b)
    }
    const w = 2 * (local - cycle) - 1
    const d = 2 * b.radius * Math.sqrt(Math.max(0, 1 - w * w)) * p
    Transform.createOrReplace(b.entity, { position: b.center, scale: Vector3.create(d, d, d) })
  }
}

// ── Particles: warp streaks flowing at the audience, and motes hanging in the air ──
// Two systems, 320 + 650 live particles at most, inside the 1,000-per-scene budget. The warp
// particles follow 'forward' even without the corridor (the opening has no corridor, owner).

const STREAK_SPEED = 30 // m/s at one corridor frame per beat
let streaks: Entity | null = null
let motes: Entity | null = null
let particleKey = ''
const STREAK_RATE = 70
const MOTES_RATE = 40
const MOTES_FILL_RATE = 160 // for the first MOTES_FILL seconds, so the air fills up quickly
const MOTES_FILL = 4
let motesClock = 0 // seconds since the motes were turned on

function particleColor(c: RGB, a: number) {
  return Color4.create(c[0], c[1], c[2], a)
}

function createParticles() {
  streaks = engine.addEntity()
  Transform.create(streaks, { position: Vector3.create(CX, T_Y, 124), rotation: Quaternion.fromEulerDegrees(0, 180, 0) })
  ParticleSystem.create(streaks, {
    active: false,
    rate: STREAK_RATE,
    maxParticles: 320,
    lifetime: 4.5,
    initialSize: { start: 0.08, end: 0.22 },
    sizeOverTime: { start: 1, end: 1.6 },
    initialVelocitySpeed: { start: STREAK_SPEED * 0.85, end: STREAK_SPEED * 1.15 },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    shape: ParticleSystem.Shape.Cone({ angle: 12, radius: 18 })
  })
  motes = engine.addEntity()
  Transform.create(motes, { position: Vector3.create(CX, FLOOR_Y + 15, 66) })
  ParticleSystem.create(motes, {
    active: false,
    rate: MOTES_RATE,
    maxParticles: 650,
    lifetime: 16,
    loop: true,
    prewarm: true,
    initialSize: { start: 0.06, end: 0.24 },
    initialVelocitySpeed: { start: 0.02, end: 0.25 },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.9), end: Color4.create(1, 1, 1, 0) },
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    shape: ParticleSystem.Shape.Box({ size: Vector3.create(100, 28, 110) })
  })
}

// Rewrites the particle systems only when what they should do changes.
function updateParticles(bpm: number, dt: number) {
  if (streaks === null || motes === null) return
  const cruise = (SPACING * bpm) / 60
  const flow = tunnelSpeed / cruise // 1 = one frame per beat
  const streaming = forwardOn && !dissolving && flow > 0.2
  const speedStep = Math.round(flow * mood.flow * 4) / 4 // quantized so the speed is rewritten rarely
  const motesActive = motesOn && !(dissolving && dissolveClock > MOTES_DISSOLVE_DELAY)
  motesClock = motesActive ? motesClock + dt : 0
  const filling = motesActive && motesClock < MOTES_FILL
  const key = `${streaming}|${speedStep}|${motesActive}|${filling}|${mood.particles.join()}|${mood.flow}`
  if (key === particleKey) return
  particleKey = key
  const c = mood.particles
  const s = ParticleSystem.getMutable(streaks)
  s.active = streaming
  s.rate = STREAK_RATE * mood.flow
  s.initialVelocitySpeed = { start: STREAK_SPEED * 0.85 * speedStep, end: STREAK_SPEED * 1.15 * speedStep }
  s.initialColor = { start: particleColor(c, 1), end: particleColor([1, 1, 1], 1) }
  const m = ParticleSystem.getMutable(motes)
  m.active = motesActive
  m.rate = filling ? MOTES_FILL_RATE : MOTES_RATE
  m.initialColor = { start: particleColor(c, 0.9), end: particleColor(rotateHue(c, 0.08), 0.6) }
}

// ── Audio: a bass "kick" envelope, relative to its own recent average ──

function updateKick(dt: number) {
  if (comfort.on) {
    kick = 0 // calm visuals: nothing jolts with the bass
    return
  }
  const raw = audio.bands[0] + audio.bands[1]
  kickAvg += (raw - kickAvg) * Math.min(1, 1.5 * dt)
  const hit = kickAvg > 1e-4 ? Math.min(1, Math.max(0, raw / kickAvg - 1.15)) : 0
  kick = hit > kick ? hit : Math.max(0, kick - 4 * dt)
}

// ── Effect switches (effects.ts) ──

export function setTunnel(on: boolean) {
  tunnelGroup.on = on
}

export function setForward(on: boolean) {
  forwardOn = on
}

export function setHypercubes(on: boolean) {
  hyperGroup.on = on
}

export function setPolyhedra(on: boolean) {
  polyGroup.on = on
}

export function setMotes(on: boolean) {
  motesOn = on
}

export function setClimax(on: boolean) {
  climaxOn = on
}

export function setSuspend(on: boolean) {
  suspended = on
  if (on) kick = 0
}

export function setDissolve(on: boolean) {
  if (on && !dissolving) dissolveClock = 0
  dissolving = on
}

export function setMembraneMood(name: MoodName) {
  mood = MOODS[name]
}

function update(dt: number) {
  for (const g of groups) updatePresence(g, dt)
  const sb = getSongBeat()
  const bpm = sb?.bpm ?? DEFAULT_BPM
  // Forward speed: one corridor frame per beat (two in the climax), none while suspended.
  const target = forwardOn && !suspended ? ((SPACING * bpm) / 60) * (climaxOn ? 2 : 1) : 0
  tunnelSpeed += (target - tunnelSpeed) * Math.min(1, SPEED_EASE * dt)
  if (target === 0 && tunnelSpeed < 0.05) tunnelSpeed = 0
  updateParticles(bpm, dt)
  if (!groups.some((g) => g.shown)) return

  timeScale += ((suspended ? SUSPEND_SCALE : 1) - timeScale) * Math.min(1, SUSPEND_EASE * dt)
  const mdt = dt * timeScale
  clock += mdt
  idleClock += dt
  if (dissolving) dissolveClock += dt
  if (!suspended) updateKick(dt)
  freeBeat += (mdt * bpm) / 60
  bubbleBeat += (mdt * bpm) / 60

  // The 5/4 accents: every 2.5 beats of the song's grid.
  const accentIndex = Math.floor(((sb?.beat ?? freeBeat) - ACCENT_OFFSET) / ACCENT_EVERY)
  if (accentIndex !== lastAccent) {
    if (lastAccent !== null && !suspended && polyGroup.shown) accent()
    lastAccent = accentIndex
  }

  if (tunnelGroup.shown) updateTunnel(dt, mdt)
  const spinMul = climaxOn ? 2.5 : 1
  const sizeMul = climaxOn ? 1.35 : 1
  for (const s of shapes) if (s.group.shown) updateShape(s, mdt, spinMul, sizeMul)
  if (polyGroup.shown) {
    updatePolys(mdt)
    updateBubbles()
  }

  // Recolor a few entities at a time toward the current mood.
  sincePaint += dt
  if (sincePaint < PAINT_INTERVAL) return
  sincePaint = 0
  if (tunnelGroup.shown) paintSome(frames.length, 2, frameCursor, (i) => paintFrame(frames[i]))
  for (const s of shapes) if (s.group.shown) paintShape(s, 10)
  if (polyGroup.shown) {
    paintSome(polys.length, 4, polyCursor, (i) => paint(polys[i].entity, polyColor(polys[i]), mood.glow * 0.8))
    for (const b of bubbles) paint(b.entity, mood.verts, mood.glow * 0.6, 0.22)
  }
}

export function setupMembrane() {
  createTunnel()
  // The tesseract floats above the stage, inside the corridor; two 5-cells flank it in the breakdown.
  createShape(tesseract(), Vector3.create(CX, FLOOR_Y + 23, 98), 7, [0.21, 0.13, 0.17, 0.05, 0, 0.09], hyperGroup)
  createShape(pentachoron(), Vector3.create(34, FLOOR_Y + 17, 90), 5, [0.3, 0.1, 0.22, 0, 0.12, 0.07], polyGroup)
  createShape(pentachoron(), Vector3.create(94, FLOOR_Y + 17, 90), 5, [0.12, 0.27, 0.15, 0.08, 0, 0.1], polyGroup)
  createPolys()
  createBubbles()
  createParticles()
  for (const g of groups) for (const e of g.entities) VisibilityComponent.create(e, { visible: false })
  engine.addSystem(update)
}
