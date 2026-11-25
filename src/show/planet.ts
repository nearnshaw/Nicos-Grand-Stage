import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { audio } from '../audio'
import { FLOOR_Y } from '../venue'

// Demasiado's epic section: a gas giant with a tilted ring rises slowly out of the ground behind
// the stage, turning on its axis, and sets back into it when the effect ends. Its ring glows a
// little brighter with the music, smoothed over seconds so it never pulses on the beat.
// Kept inside the scene's box: centre 47 m up behind the screen, the ring reaching x 30–98,
// z 92–124 and 17–77 m up (tools/make-demasiado-textures.py draws both textures).

const CENTER = Vector3.create(64, FLOOR_Y + 45, 108)
const RADIUS = 18
const RING_RADIUS = 34
const LOW_Y = FLOOR_Y - 42 // fully below the ground, ring included
const RISE_TIME = 26 // seconds to climb all the way up
const SET_TIME = 12
const SPIN = (2 * Math.PI) / 90 // radians per second: one turn every 90 s
// The planet's axis (and the ring's normal) points mostly at the audience, 28° below level: from
// the crowd, looking up at it, the ring reads as a narrow tilted ellipse, Saturn-style, and stays
// within z 92–124. Any roll around the vertical would swing the ring past the scene's back edge.
const AXIS_TILT = Quaternion.fromEulerDegrees(118, 0, 0)
const RING_TEXTURE = 'assets/Images/planet-ring.png'
const BANDS_TEXTURE = 'assets/Images/planet-bands.png'
const RING_PAINT_INTERVAL = 0.1

let pivot: Entity | null = null
let globe: Entity | null = null
let ring: Entity | null = null
let on = false
let k = 0 // 0 = set (hidden), 1 = fully risen
let shown = false
let spin = 0
let level = 0
let sincePaint = 0

export function setPlanet(value: boolean) {
  on = value
}

function paintRing(glow: number) {
  if (ring === null) return
  Material.setPbrMaterial(ring, {
    texture: Material.Texture.Common({ src: RING_TEXTURE }),
    alphaTexture: Material.Texture.Common({ src: RING_TEXTURE }),
    emissiveTexture: Material.Texture.Common({ src: RING_TEXTURE }),
    albedoColor: Color4.create(1, 0.9, 0.75, 0.9),
    emissiveColor: Color3.create(1, 0.8, 0.5),
    emissiveIntensity: glow,
    roughness: 1,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

function setShown(show: boolean) {
  shown = show
  if (globe !== null) VisibilityComponent.getMutable(globe).visible = show
  if (ring !== null) VisibilityComponent.getMutable(ring).visible = show
}

function update(dt: number) {
  if (pivot === null || globe === null) return
  k = on ? Math.min(1, k + dt / RISE_TIME) : Math.max(0, k - dt / SET_TIME)
  if (k > 0 && !shown) setShown(true)
  if (!shown) return
  if (k === 0) {
    setShown(false)
    return
  }
  // Rising: slows as it nears the top. Setting: speeds up as it goes down.
  const e = on ? 1 - (1 - k) ** 2.5 : k * k
  Transform.getMutable(pivot).position = Vector3.create(CENTER.x, LOW_Y + (CENTER.y - LOW_Y) * e, CENTER.z)
  spin = (spin + SPIN * dt) % (2 * Math.PI)
  Transform.getMutable(globe).rotation = Quaternion.fromEulerDegrees(0, (spin * 180) / Math.PI, 0)

  level += (audio.amplitude - level) * Math.min(1, 0.6 * dt)
  sincePaint += dt
  if (sincePaint >= RING_PAINT_INTERVAL) {
    sincePaint = 0
    paintRing(0.5 + Math.min(1, level * 4) * 1.2)
  }
}

export function setupPlanet() {
  pivot = engine.addEntity()
  Transform.create(pivot, { position: Vector3.create(CENTER.x, LOW_Y, CENTER.z), rotation: AXIS_TILT })

  globe = engine.addEntity()
  Transform.create(globe, { parent: pivot, scale: Vector3.create(RADIUS * 2, RADIUS * 2, RADIUS * 2) })
  MeshRenderer.setSphere(globe)
  Material.setPbrMaterial(globe, {
    texture: Material.Texture.Common({ src: BANDS_TEXTURE }),
    emissiveTexture: Material.Texture.Common({ src: BANDS_TEXTURE }),
    emissiveColor: Color3.create(1, 0.85, 0.65),
    emissiveIntensity: 0.45,
    roughness: 0.9,
    metallic: 0
  })
  VisibilityComponent.create(globe, { visible: false })

  // A plane lies in its local XY; turned flat into the pivot's XZ it circles the equator, its far
  // half passing behind the globe.
  ring = engine.addEntity()
  Transform.create(ring, {
    parent: pivot,
    rotation: Quaternion.fromEulerDegrees(90, 0, 0),
    scale: Vector3.create(RING_RADIUS * 2, RING_RADIUS * 2, 1)
  })
  MeshRenderer.setPlane(ring)
  VisibilityComponent.create(ring, { visible: false })
  paintRing(0.5)

  engine.addSystem(update)
}
