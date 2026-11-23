import { setSkyPreset, SkyPresetName } from '../skyReactive'
import { setDesert, setRoadMoving, setWind } from './desert'
import { setDistantThunder, setLightning } from './lightning'
import { setEmbers } from './embers'
import { setSpotsDance } from './spots'
import {
  MoodName,
  setClimax,
  setDissolve,
  setForward,
  setSuspend,
  setHypercubes,
  setMembraneMood,
  setMotes,
  setPolyhedra,
  setTunnel
} from './membrane'

// Effect presets the admin panel can toggle and song markers can switch to.
// Effects in the same `group` are exclusive: turning one on turns the others off.
// `set` only groups them in the admin panel (the list is too long for one page).
// All effects are visual only: the music stream is the only sound in the scene.

export type Effect = {
  id: string
  label: string
  set: string
  group?: string
  placeholder?: boolean // listed in the panel, does nothing yet
}

export const EFFECTS: Effect[] = [
  { id: 'sky-intense', label: 'Sky · Intense', set: 'General', group: 'sky' },
  { id: 'sky-sunset', label: 'Sky · Sunset', set: 'General', group: 'sky' },
  { id: 'particles-fall', label: 'Falling particles', set: 'General', placeholder: true },
  { id: 'spots-pulse', label: 'Spotlight pulse', set: 'General', placeholder: true },
  { id: 'spots-dance', label: 'Spotlights · Dance', set: 'General' },
  { id: 'screen-glow-pulse', label: 'Screen glow pulse', set: 'General', placeholder: true },
  { id: 'sky-desert', label: 'Sky · Desert sun', set: 'Chan Chan', group: 'sky' },
  { id: 'sky-clouds', label: 'Sky · Clouds', set: 'Chan Chan', group: 'sky' },
  { id: 'sky-storm', label: 'Sky · Storm', set: 'Chan Chan', group: 'sky' },
  { id: 'desert', label: 'Desert road', set: 'Chan Chan' },
  { id: 'road-moving', label: 'Road moving', set: 'Chan Chan' },
  { id: 'wind', label: 'Wind (flying debris)', set: 'Chan Chan' },
  { id: 'lightning', label: 'Lightning (high-band hits)', set: 'Chan Chan' },
  { id: 'distant-thunder', label: 'Distant thunder (flickers)', set: 'Chan Chan' },
  { id: 'sky-membrane', label: 'Sky · Twilight', set: 'Membrane', group: 'sky' },
  { id: 'sky-mist', label: 'Sky · Heavy mist', set: 'Membrane', group: 'sky' },
  { id: 'sky-threat', label: 'Sky · Threat (red)', set: 'Membrane', group: 'sky' },
  { id: 'sky-prism', label: 'Sky · Prism (hue shift)', set: 'Membrane', group: 'sky' },
  { id: 'sky-tessellate', label: 'Sky · Lattice image', set: 'Membrane', group: 'sky' },
  { id: 'sky-stillness', label: 'Sky · Stillness', set: 'Membrane', group: 'sky' },
  { id: 'sky-void', label: 'Sky · Void', set: 'Membrane', group: 'sky' },
  { id: 'tunnel', label: 'Corridor of frames', set: 'Membrane' },
  { id: 'forward', label: 'Moving forward (warp)', set: 'Membrane' },
  { id: 'hypercubes', label: 'Tesseract (4D cube)', set: 'Membrane' },
  { id: 'polyhedra', label: 'Floating shapes (5/4)', set: 'Membrane' },
  { id: 'motes', label: 'Suspended motes', set: 'Membrane' },
  { id: 'climax', label: 'Climax (faster, bigger)', set: 'Membrane' },
  { id: 'suspend', label: 'Suspend (slow idle)', set: 'Membrane' },
  { id: 'dissolve', label: 'Dissolve (fade away)', set: 'Membrane' },
  { id: 'sky-frenzy', label: 'Sky · Frenzy (color storm)', set: 'Pause', group: 'sky' },
  { id: 'sky-dusk', label: 'Sky · Dusk (soft pulse)', set: 'Pause', group: 'sky' },
  { id: 'sky-dusk-flow', label: 'Sky · Dusk, flowing', set: 'Pause', group: 'sky' },
  { id: 'sky-dusk-rise', label: 'Sky · Dusk, building', set: 'Pause', group: 'sky' },
  { id: 'embers-fall', label: 'Red snow, falling', set: 'Pause', group: 'embers' },
  { id: 'embers-rise', label: 'Red snow, rising', set: 'Pause', group: 'embers' },
  { id: 'embers-drift', label: 'Red snow drifts forward', set: 'Pause' }
]

export const EFFECT_SETS: string[] = EFFECTS.map((e) => e.set).filter((s, i, all) => all.indexOf(s) === i)

export const DEFAULT_EFFECTS: string[] = ['sky-sunset']

const SKY_BY_EFFECT: Record<string, SkyPresetName> = {
  'sky-intense': 'intense',
  'sky-sunset': 'sunset',
  'sky-desert': 'desert',
  'sky-clouds': 'clouds',
  'sky-storm': 'storm',
  'sky-membrane': 'membrane',
  'sky-mist': 'mist',
  'sky-threat': 'threat',
  'sky-prism': 'prism',
  'sky-tessellate': 'tessellate',
  'sky-stillness': 'stillness',
  'sky-void': 'void',
  'sky-frenzy': 'frenzy',
  'sky-dusk': 'dusk',
  'sky-dusk-flow': 'duskFlow',
  'sky-dusk-rise': 'duskRise'
}

// The Membrane visuals take their colors from the sky they are under; any other sky gets 'calm'.
const MOOD_BY_SKY: Partial<Record<SkyPresetName, MoodName>> = {
  mist: 'mist',
  threat: 'threat',
  prism: 'prism',
  tessellate: 'prism',
  stillness: 'stillness',
  void: 'void'
}

// Returns the active list with `id` toggled, dropping other effects of the same group when turning on.
export function toggledEffects(active: readonly string[], id: string): string[] {
  if (active.includes(id)) return active.filter((e) => e !== id)
  const group = EFFECTS.find((e) => e.id === id)?.group
  const kept = group ? active.filter((e) => EFFECTS.find((x) => x.id === e)?.group !== group) : [...active]
  return [...kept, id]
}

let applied: string[] = []

export function getAppliedEffects(): readonly string[] {
  return applied
}

// Applies a full set of active effects on this client.
export function applyEffects(active: readonly string[]) {
  applied = [...active]
  const skyEffect = active.find((id) => SKY_BY_EFFECT[id] !== undefined)
  const sky = skyEffect === undefined ? null : SKY_BY_EFFECT[skyEffect]
  setSkyPreset(sky)
  setDesert(active.includes('desert'))
  setRoadMoving(active.includes('road-moving'))
  setWind(active.includes('wind'))
  setLightning(active.includes('lightning'))
  setDistantThunder(active.includes('distant-thunder'))
  setMembraneMood((sky && MOOD_BY_SKY[sky]) ?? 'calm')
  setTunnel(active.includes('tunnel'))
  setForward(active.includes('forward'))
  setHypercubes(active.includes('hypercubes'))
  setPolyhedra(active.includes('polyhedra'))
  setMotes(active.includes('motes'))
  setClimax(active.includes('climax'))
  setSuspend(active.includes('suspend'))
  setDissolve(active.includes('dissolve'))
  setSpotsDance(active.includes('spots-dance'))
  setEmbers(active.includes('embers-fall'), active.includes('embers-rise'), active.includes('embers-drift'))
  // Placeholder effects: wire their behaviour here when they exist.
}
