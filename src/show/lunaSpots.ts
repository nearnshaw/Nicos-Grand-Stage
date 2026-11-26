import { engine, Entity, LightSource, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { calmRate } from '../comfort'
import { FLOOR_Y } from '../venue'
import { createFixtureHead, FixtureHead, setFixtureLens } from './fixtures'

// Luna Roja's upbeat ('luna-spots', owner): two yellow spotlights at the stage's front corners,
// beams raised into the night sky, pulsing with the low frequencies. They sway slowly in opposite
// directions, once every two bars. Spot lights have no visible beam in the air, so each carries a
// fake beam (three crossed planes with the soft wedge texture, as the dance spots in spots.ts).

// On the two yokes at the deck's front corners (see fixtures.ts).
const POSITIONS = [Vector3.create(52.8, FLOOR_Y + 1.62, 80.6), Vector3.create(75.2, FLOOR_Y + 1.62, 80.6)]
const YAW = 30 // degrees outward from straight back (+Z)
const ELEVATION = 58 // degrees above the horizon
const SWAY_YAW = 14
const SWAY_EL = 6
const SWAY_PERIOD = 6.4 // seconds: two bars at 150 BPM
const COLOR = Color3.create(1, 0.8, 0.22)
const LIGHT_INTENSITY = 160000
const BEAM_LENGTH = 34
const BEAM_WIDTH = 7
const BEAM_PLANES = 3
const BEAM_TEXTURE = 'assets/Images/beam-wedge.png'
const FADE_TIME = 1.2
const PAINT_INTERVAL = 0.05

type Spot = { pivot: Entity; beams: Entity[]; side: number; fixture: FixtureHead }

const spots: Spot[] = []
let on = false
let presence = 0
let shown = false
let level = 0 // 0..1, the bass, quick to rise and softer to fall
let peak = 0.01
let clock = 0
let sincePaint = PAINT_INTERVAL

export function setLunaSpots(value: boolean) {
  on = value
}

function direction(yawDeg: number, elDeg: number): Vector3 {
  const yaw = (yawDeg * Math.PI) / 180
  const el = (elDeg * Math.PI) / 180
  return Vector3.create(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el))
}

function setShown(show: boolean) {
  shown = show
  for (const s of spots) {
    for (const b of s.beams) VisibilityComponent.getMutable(b).visible = show
    LightSource.getMutable(s.pivot).active = show
    if (!show) setFixtureLens(s.fixture, null)
  }
}

function paint() {
  const alpha = presence * (0.1 + 0.38 * level)
  for (const s of spots) {
    if (shown) setFixtureLens(s.fixture, [COLOR.r, COLOR.g, COLOR.b], presence * (0.6 + 4 * level))
    for (const b of s.beams) {
      Material.setPbrMaterial(b, {
        texture: Material.Texture.Common({ src: BEAM_TEXTURE }),
        emissiveTexture: Material.Texture.Common({ src: BEAM_TEXTURE }),
        albedoColor: Color4.create(COLOR.r, COLOR.g, COLOR.b, alpha),
        emissiveColor: COLOR,
        emissiveIntensity: 0.6 + 2.4 * level,
        roughness: 1,
        metallic: 0,
        castShadows: false,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
      })
    }
  }
}

function update(dt: number) {
  presence = on ? Math.min(1, presence + dt / FADE_TIME) : Math.max(0, presence - dt / FADE_TIME)
  if (presence > 0 && !shown) setShown(true)
  if (!shown) return
  if (presence === 0) {
    setShown(false)
    return
  }

  const raw = audio.bands[0] + audio.bands[1]
  peak = Math.max(raw, 0.01, peak * (1 - 0.15 * dt))
  const target = Math.min(1, raw / peak) ** 2 // squared, so only the hits really light up
  level += (target - level) * Math.min(1, calmRate(target > level ? 20 : 4) * dt) // calm visuals: a slow swell

  clock += dt
  const wave = Math.sin((clock * 2 * Math.PI) / SWAY_PERIOD)
  for (const s of spots) {
    const yaw = s.side * (YAW + SWAY_YAW * wave)
    const el = ELEVATION + SWAY_EL * Math.cos((clock * 2 * Math.PI) / SWAY_PERIOD)
    Transform.getMutable(s.pivot).rotation = Quaternion.lookRotation(direction(yaw, el))
    LightSource.getMutable(s.pivot).intensity = LIGHT_INTENSITY * presence * (0.2 + 0.8 * level)
  }

  sincePaint += dt
  if (sincePaint >= PAINT_INTERVAL) {
    sincePaint = 0
    paint()
  }
}

export function setupLunaSpots() {
  POSITIONS.forEach((position, i) => {
    const side = i === 0 ? -1 : 1
    const pivot = engine.addEntity()
    Transform.create(pivot, { position, rotation: Quaternion.lookRotation(direction(side * YAW, ELEVATION)) })
    LightSource.create(pivot, {
      type: LightSource.Type.Spot({ innerAngle: 12, outerAngle: 20 }),
      color: COLOR,
      intensity: 0,
      shadow: false,
      active: false
    })
    // Three planes crossed around the beam axis (local +Z). A plane's texture top (the lamp end of
    // the wedge) is its +Y, turned to point back at the lamp.
    const beams: Entity[] = []
    for (let k = 0; k < BEAM_PLANES; k++) {
      const b = engine.addEntity()
      Transform.create(b, {
        parent: pivot,
        position: Vector3.create(0, 0, BEAM_LENGTH / 2),
        rotation: Quaternion.multiply(Quaternion.fromEulerDegrees(0, 0, (k * 180) / BEAM_PLANES), Quaternion.fromEulerDegrees(-90, 0, 0)),
        scale: Vector3.create(BEAM_WIDTH, BEAM_LENGTH, 1)
      })
      MeshRenderer.setPlane(b)
      VisibilityComponent.create(b, { visible: false })
      beams.push(b)
    }
    spots.push({ pivot, beams, side, fixture: createFixtureHead(pivot) })
  })
  paint()
  engine.addSystem(update)
}
