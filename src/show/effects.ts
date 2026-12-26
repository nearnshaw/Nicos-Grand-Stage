import { setSkyPreset, SkyPresetName } from '../skyReactive'
import { setDesert, setRoadMoving, setWind } from './desert'
import { setDistantThunder, setLightning } from './lightning'
import { setEmbers } from './embers'
import { AuroraMode, setAurora } from './aurora'
import { setConfetti } from './confetti'
import { setLeaves } from './leaves'
import { setPlanet } from './planet'
import { setMoon, setMoonLight, setSeaLights } from './luna'
import { setSea, setSeaDay, setVenueWalls } from '../sea'
import { setLunaSpots } from './lunaSpots'
import { setBeastEye, setFillLights, setLurkers, setPendulum, setTentacleLook, setTentacles, setVeins, TentacleMode } from './beast'
import { RockMode, setRockMode, setShake } from './rock'
import { RainMode, setRain } from './rain'
import { LiquidMode, setLiquid } from './liquid'
import { CityMode, setCityLights } from './cityLights'
import { setSunburst, SunburstMode } from './sunburst'
import { RippleMode, setRipples, setSkyRings, SkyRingMode } from './ripples'
import { setStrings, StringsMode } from './strings'
import { setWings, WingsMode } from './wings'
import { HeroMode, setHeroLight } from './heroLight'
import { LightersMode, setLighters } from './lighters'
import { NoteStarsMode, setNoteStars } from './noteStars'
import { SeaDropsMode, setSeaDrops } from './seaDrops'
import { setTransmission, TransmissionMode } from './transmission'
import { FloorGlyphMode, setFloorGlyphs } from './floorGlyphs'
import { setSongSpots, setSpotsDance, SongSpotStyle } from './spots'
import { DustMode, GlitterMode, GullMode, OrbMode, setDolphins, setGlitter, setGulls, setOrbs, setSunDust, setTossaCoast, setTossaSun } from './tossa'
import {
  AlienMode,
  GlyphMode,
  SaucerMode,
  setAliens,
  setBeacon,
  setGiants,
  setGlyphs,
  setMothership,
  setSaucers,
  setSchadenMax,
  setSignal,
  setWormhole
} from './aliens'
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
  // Part of the place itself (the road, the sea, a moon already up), with nothing happening in it.
  // Shown while a song is armed; everything else waits for the song to start.
  scenery?: boolean
}

export const EFFECTS: Effect[] = [
  { id: 'sky-intense', label: 'Sky · Intense', set: 'General', group: 'sky' },
  { id: 'sky-sunset', label: 'Sky · Sunset', set: 'General', group: 'sky' },
  { id: 'particles-fall', label: 'Falling particles', set: 'General', placeholder: true },
  { id: 'spots-pulse', label: 'Spotlight pulse', set: 'General', placeholder: true },
  { id: 'spots-dance', label: 'Spotlights · Dance', set: 'General' },
  { id: 'spots-dance-slow', label: 'Spotlights · Dance at half speed', set: 'General' },
  { id: 'spots-dance-easy', label: 'Spotlights · Dance at two thirds speed', set: 'General' },
  { id: 'screen-glow-pulse', label: 'Screen glow pulse', set: 'General', placeholder: true },
  { id: 'venue-walls', label: 'Walls: keep players on the pier', set: 'General', scenery: true },
  { id: 'sky-desert', label: 'Sky · Desert sun', set: 'Chan Chan', group: 'sky' },
  { id: 'sky-clouds', label: 'Sky · Clouds', set: 'Chan Chan', group: 'sky' },
  { id: 'sky-storm', label: 'Sky · Storm', set: 'Chan Chan', group: 'sky' },
  { id: 'desert', label: 'Desert road', set: 'Chan Chan', scenery: true },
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
  { id: 'embers-drift', label: 'Red snow drifts forward', set: 'Pause' },
  { id: 'sky-autumn', label: 'Sky · Autumn dusk', set: 'Dem · Sky', group: 'sky' },
  { id: 'sky-rise', label: 'Sky · Build-up glare', set: 'Dem · Sky', group: 'sky' },
  { id: 'sky-anthem', label: 'Sky · Riff (fire)', set: 'Dem · Sky', group: 'sky' },
  { id: 'sky-anthem-hot', label: 'Sky · Riff, hotter', set: 'Dem · Sky', group: 'sky' },
  { id: 'sky-epic', label: 'Sky · Epic gold', set: 'Dem · Sky', group: 'sky' },
  { id: 'sky-crimson', label: 'Sky · Riff B crimson', set: 'Dem · Sky', group: 'sky' },
  { id: 'sky-solo', label: 'Sky · Solo (electric)', set: 'Dem · Sky', group: 'sky' },
  { id: 'sky-hush', label: 'Sky · Hush', set: 'Dem · Sky', group: 'sky' },
  { id: 'sky-blaze', label: 'Sky · Final blaze', set: 'Dem · Sky', group: 'sky' },
  { id: 'sky-afterglow', label: 'Sky · Afterglow', set: 'Dem · Sky', group: 'sky' },
  { id: 'leaves', label: 'Falling leaves', set: 'Dem · Stage' },
  { id: 'planet', label: 'Ringed planet rising', set: 'Dem · Stage' },
  { id: 'rock-build', label: 'Stage · Build-up', set: 'Dem · Stage', group: 'rock' },
  { id: 'rock-riff', label: 'Stage · Riff (slam every beat)', set: 'Dem · Stage', group: 'rock' },
  { id: 'rock-drive', label: 'Stage · Double time', set: 'Dem · Stage', group: 'rock' },
  { id: 'rock-epic', label: 'Stage · Epic', set: 'Dem · Stage', group: 'rock' },
  { id: 'rock-riff-b', label: 'Stage · Riff B (4-bar builds)', set: 'Dem · Stage', group: 'rock' },
  { id: 'rock-solo', label: 'Stage · Solo', set: 'Dem · Stage', group: 'rock' },
  { id: 'rock-hush', label: 'Stage · Hush', set: 'Dem · Stage', group: 'rock' },
  { id: 'rock-finale', label: 'Stage · Final note', set: 'Dem · Stage', group: 'rock' },
  { id: 'rock-max', label: 'Stage · Even bigger', set: 'Dem · Stage' },
  { id: 'shake', label: 'Camera bump on the beat', set: 'Dem · Stage' },
  { id: 'strings-soft', label: 'Strings · soft (amber)', set: 'Dem · Strings', group: 'strings' },
  { id: 'strings-fire', label: 'Strings · riff (fire)', set: 'Dem · Strings', group: 'strings' },
  { id: 'strings-epic', label: 'Strings · epic (blue to gold)', set: 'Dem · Strings', group: 'strings' },
  { id: 'strings-crimson', label: 'Strings · riff B (crimson)', set: 'Dem · Strings', group: 'strings' },
  { id: 'strings-electric', label: 'Strings · solo (electric)', set: 'Dem · Strings', group: 'strings' },
  { id: 'strings-ember', label: 'Strings · hush (ember)', set: 'Dem · Strings', group: 'strings' },
  { id: 'strings-blaze', label: 'Strings · final note (blaze)', set: 'Dem · Strings', group: 'strings' },
  { id: 'wings-crimson', label: 'Wings of light · crimson', set: 'Dem · Hero', group: 'wings' },
  { id: 'wings-electric', label: 'Wings of light · electric', set: 'Dem · Hero', group: 'wings' },
  { id: 'wings-fire', label: 'Wings of light · fire', set: 'Dem · Hero', group: 'wings' },
  { id: 'wings-blaze', label: 'Wings of light · blaze', set: 'Dem · Hero', group: 'wings' },
  { id: 'hero-electric', label: 'Pillar of light on the guitarist · solo', set: 'Dem · Hero', group: 'hero' },
  { id: 'hero-blaze', label: 'Pillar of light on the guitarist · blaze', set: 'Dem · Hero', group: 'hero' },
  { id: 'lighters-warm', label: 'Lighters in the crowd · warm', set: 'Dem · Hero', group: 'lighters' },
  { id: 'lighters-gold', label: 'Lighters in the crowd · gold, more', set: 'Dem · Hero', group: 'lighters' },
  { id: 'lighters-ember', label: 'Lighters in the crowd · a few embers', set: 'Dem · Hero', group: 'lighters' },
  { id: 'sky-luna-sunset', label: 'Sky · Cozy sunset', set: 'Luna · Sky', group: 'sky' },
  { id: 'sky-luna-moonrise', label: 'Sky · Nightfall (68 s)', set: 'Luna · Sky', group: 'sky' },
  { id: 'sky-luna-interlude', label: 'Sky · Moonlit interlude', set: 'Luna · Sky', group: 'sky' },
  { id: 'sky-luna-groove', label: 'Sky · Upbeat, night falls (4 bars)', set: 'Luna · Sky', group: 'sky' },
  { id: 'sky-luna-blaze', label: 'Sky · Riff on fire', set: 'Luna · Sky', group: 'sky' },
  { id: 'sky-luna-hush', label: 'Sky · Silence', set: 'Luna · Sky', group: 'sky' },
  { id: 'sky-luna-swell', label: 'Sky · Slow build (66 s)', set: 'Luna · Sky', group: 'sky' },
  { id: 'sky-luna-fade', label: 'Sky · Fade to night (40 s)', set: 'Luna · Sky', group: 'sky' },
  { id: 'sea', label: 'Sea: walls keep players out of the water', set: 'Luna', scenery: true },
  { id: 'moon-light', label: 'Light from the moon (no sun disc)', set: 'Luna', scenery: true },
  { id: 'moon', label: 'Red moon rising', set: 'Luna' },
  { id: 'moon-set', label: 'Moon sets into the sea', set: 'Luna' },
  { id: 'moon-pulse', label: 'Moon flares on drum hits', set: 'Luna' },
  { id: 'moon-blaze', label: 'Moon blazing (riff)', set: 'Luna' },
  { id: 'luna-spots', label: 'Yellow spots (pulse with bass)', set: 'Luna' },
  { id: 'sea-lanterns', label: 'Lights rising from the sea', set: 'Luna', group: 'sea-lights' },
  { id: 'sea-sparks', label: 'Fire sparks from the sea', set: 'Luna', group: 'sea-lights' },
  { id: 'rock-luna', label: 'Stage · Riff (flames, spots)', set: 'Luna', group: 'rock' },
  { id: 'rock-luna-lights', label: 'Stage · Riff (spots only, no flames yet)', set: 'Luna', group: 'rock' },
  { id: 'luna-fan-2', label: 'Stage lights on the lows · 2 more', set: 'Luna', group: 'song-spots' },
  { id: 'luna-fan-4', label: 'Stage lights on the lows · 4 more', set: 'Luna', group: 'song-spots' },
  { id: 'luna-fan-6', label: 'Stage lights on the lows · 6 more', set: 'Luna', group: 'song-spots' },
  { id: 'luna-fan-8', label: 'Stage lights on the lows · 8 more', set: 'Luna', group: 'song-spots' },
  { id: 'city-lanterns', label: 'Soft lights over the sea (spectrum)', set: 'Luna', group: 'city' },
  { id: 'sky-hdiyl-night', label: 'Sky · Soft moonlit night', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-glow', label: 'Sky · Guitar glow (10 s)', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-breeze', label: 'Sky · Breeze (amber, breathing)', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-verse', label: 'Sky · Verse', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-chorus', label: 'Sky · Chorus (follows the music)', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-surge', label: 'Sky · Intense (distortion)', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-build', label: 'Sky · Build-up glare (2 bars)', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-dawn', label: 'Sky · First light (15 s)', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-dawn-surge', label: 'Sky · Dawn, intense (20 s)', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-dawn-build', label: 'Sky · Dawn build-up glare (2 bars)', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-sunburst', label: 'Sky · Sunburst (highlight)', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-sunrise', label: 'Sky · Sun just up, intense', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-morning', label: 'Sky · Morning, intense', set: 'How Deep', group: 'sky' },
  { id: 'sky-hdiyl-morning-calm', label: 'Sky · Calm morning (12 s)', set: 'How Deep', group: 'sky' },
  { id: 'sunrise', label: 'Sunrise over the sea (behind stage left)', set: 'How Deep' },
  { id: 'moon-up', label: 'Moon already risen', set: 'How Deep', scenery: true },
  { id: 'moon-swell', label: 'Moon swells (build-up)', set: 'How Deep' },
  { id: 'sky-resist-dark', label: 'Sky · Dark, lurking', set: 'Resist · Sky', group: 'sky' },
  { id: 'sky-resist-riff', label: 'Sky · Bass riff (red throb)', set: 'Resist · Sky', group: 'sky' },
  { id: 'sky-resist-swell', label: 'Sky · Riff, louder', set: 'Resist · Sky', group: 'sky' },
  { id: 'sky-resist-distort', label: 'Sky · Distortion (rust)', set: 'Resist · Sky', group: 'sky' },
  { id: 'sky-resist-drums', label: 'Sky · Drums (snapping red)', set: 'Resist · Sky', group: 'sky' },
  { id: 'sky-resist-hush', label: 'Sky · Quiet again', set: 'Resist · Sky', group: 'sky' },
  { id: 'sky-resist-creep', label: 'Sky · Slow climb (70 s)', set: 'Resist · Sky', group: 'sky' },
  { id: 'sky-resist-wake', label: 'Sky · The sky splits (1 bar)', set: 'Resist · Sky', group: 'sky' },
  { id: 'sky-resist-attack', label: 'Sky · Climax (attack)', set: 'Resist · Sky', group: 'sky' },
  { id: 'sky-resist-drone', label: 'Sky · Drone', set: 'Resist · Sky', group: 'sky' },
  { id: 'pendulum', label: 'Pendulum (tic-toc, lowering)', set: 'Resist · Stage' },
  { id: 'eyes-few', label: 'Eyes in the dark · few', set: 'Resist · Stage', group: 'eyes' },
  { id: 'eyes-many', label: 'Eyes in the dark · many', set: 'Resist · Stage', group: 'eyes' },
  { id: 'eyes-swarm', label: 'Eyes in the dark · swarm', set: 'Resist · Stage', group: 'eyes' },
  { id: 'eyes-red', label: 'Eyes turn red', set: 'Resist · Stage' },
  { id: 'eyes-creep', label: 'Eyes creep closer (85 s)', set: 'Resist · Stage' },
  { id: 'veins', label: 'Ground veins (pulse with bass)', set: 'Resist · Stage' },
  { id: 'tentacles-lurk', label: 'Tentacles · lurking', set: 'Resist · Stage', group: 'tentacles' },
  { id: 'tentacles-rise', label: 'Tentacles · rise each loop', set: 'Resist · Stage', group: 'tentacles' },
  { id: 'tentacles-thrash', label: 'Tentacles · thrash', set: 'Resist · Stage', group: 'tentacles' },
  { id: 'the-eye', label: 'The eye in the sky opens', set: 'Resist · Stage' },
  { id: 'eye-lasers', label: 'Lasers from the eye', set: 'Resist · Stage' },
  { id: 'fill-lights', label: 'Drum lights (kick + snare)', set: 'Resist · Stage' },
  { id: 'sky-anos-rain', label: 'Sky · Night rain', set: 'Años · Sky', group: 'sky' },
  { id: 'sky-anos-drift', label: 'Sky · Rain easing (20 s)', set: 'Años · Sky', group: 'sky' },
  { id: 'sky-anos-clearing', label: 'Sky · Clearing, warm glow (30 s)', set: 'Años · Sky', group: 'sky' },
  { id: 'sky-anos-funk', label: 'Sky · Funky bass (dark)', set: 'Años · Sky', group: 'sky' },
  { id: 'sky-anos-70s', label: 'Sky · 70s groove', set: 'Años · Sky', group: 'sky' },
  { id: 'sky-anos-heavy', label: 'Sky · Heavier, funkier', set: 'Años · Sky', group: 'sky' },
  { id: 'sky-anos-jazz', label: 'Sky · Dissonant jazz', set: 'Años · Sky', group: 'sky' },
  { id: 'sky-anos-clash', label: 'Sky · Dissonant groove (40 s)', set: 'Años · Sky', group: 'sky' },
  { id: 'sky-anos-return', label: 'Sky · The melody returns', set: 'Años · Sky', group: 'sky' },
  { id: 'sky-anos-dawn', label: 'Sky · Dawn (35 s)', set: 'Años · Sky', group: 'sky' },
  { id: 'rain-soft', label: 'Rain · soft', set: 'Años', group: 'rain' },
  { id: 'rain-light', label: 'Rain · light', set: 'Años', group: 'rain' },
  { id: 'rain-heavy', label: 'Rain · heavy', set: 'Años', group: 'rain' },
  { id: 'liquid-lone', label: 'Liquid light · one blob', set: 'Años', group: 'liquid' },
  { id: 'liquid-groove', label: 'Liquid light · 70s groove', set: 'Años', group: 'liquid' },
  { id: 'liquid-heavy', label: 'Liquid light · heavier', set: 'Años', group: 'liquid' },
  { id: 'liquid-scatter', label: 'Liquid light · scattered (jazz)', set: 'Años', group: 'liquid' },
  { id: 'liquid-clash', label: 'Liquid light · clashing, building', set: 'Años', group: 'liquid' },
  { id: 'spots-groove', label: 'Spots · 70s sway', set: 'Años', group: 'song-spots' },
  { id: 'spots-funk', label: 'Spots · funk (crossing)', set: 'Años', group: 'song-spots' },
  { id: 'spots-clash', label: 'Spots · clash', set: 'Años', group: 'song-spots' },
  { id: 'spots-sweep', label: 'Spots · slow sweep into the rain', set: 'Años', group: 'song-spots' },
  { id: 'city-night', label: 'City lights · night (spectrum)', set: 'Años · Lights', group: 'city' },
  { id: 'city-warm', label: 'City lights · warmer, more', set: 'Años · Lights', group: 'city' },
  { id: 'city-dark', label: 'City lights · a few (bass break)', set: 'Años · Lights', group: 'city' },
  { id: 'city-70s', label: 'City lights · 70s colors', set: 'Años · Lights', group: 'city' },
  { id: 'city-hot', label: 'City lights · hotter', set: 'Años · Lights', group: 'city' },
  { id: 'city-sickly', label: 'City lights · sickly, wandering', set: 'Años · Lights', group: 'city' },
  { id: 'city-acid', label: 'City lights · clashing, building', set: 'Años · Lights', group: 'city' },
  { id: 'city-gold', label: 'City lights · gold', set: 'Años · Lights', group: 'city' },
  { id: 'city-dawn', label: 'City lights · a few pale ones', set: 'Años · Lights', group: 'city' },
  { id: 'sunburst-groove', label: 'Sunburst · 70s (spectrum rays)', set: 'Años · Lights', group: 'sunburst' },
  { id: 'sunburst-heavy', label: 'Sunburst · heavier', set: 'Años · Lights', group: 'sunburst' },
  { id: 'sunburst-jazz', label: 'Sunburst · sickly, leaning', set: 'Años · Lights', group: 'sunburst' },
  { id: 'sunburst-clash', label: 'Sunburst · clashing, building', set: 'Años · Lights', group: 'sunburst' },
  { id: 'sunburst-gold', label: 'Sunburst · gold rays (swells)', set: 'Años · Lights', group: 'sunburst' },
  { id: 'ripples-notes', label: 'Floor ripples · every note', set: 'Años · Rings', group: 'ripples' },
  { id: 'ripples-drums', label: 'Floor ripples · notes and kicks', set: 'Años · Rings', group: 'ripples' },
  { id: 'ripples-jazz', label: 'Floor ripples · sickly (stray hits)', set: 'Años · Rings', group: 'ripples' },
  { id: 'ripples-storm', label: 'Floor ripples · gold storm, clouds lit', set: 'Años · Rings', group: 'ripples' },
  { id: 'rings-lone', label: 'Sky rings · from the lone blob (bass)', set: 'Años · Rings', group: 'sky-rings' },
  { id: 'rings-groove', label: 'Sky rings · from the stage (kick)', set: 'Años · Rings', group: 'sky-rings' },
  { id: 'rings-heavy', label: 'Sky rings · wider, kick and snare', set: 'Años · Rings', group: 'sky-rings' },
  { id: 'rings-clash', label: 'Sky rings · clashing', set: 'Años · Rings', group: 'sky-rings' },
  { id: 'sky-tossa-open', label: 'Sky · Soft afternoon', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-melody', label: 'Sky · Main melody', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-teaser', label: 'Sky · Melody B teaser (rosy)', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-full', label: 'Sky · Main melody, fuller', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-sunny', label: 'Sky · Sunny interlude', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-solo', label: 'Sky · Lead solo (gold)', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-b', label: 'Sky · Melody B (rose-gold)', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-blaze', label: 'Sky · Distorted lead (orange)', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-blaze-b', label: 'Sky · Melody B distorted (crimson)', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-slow', label: 'Sky · Slow, still sunset (20 s)', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-outro', label: 'Sky · Outro, nostalgic sunset', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sky-tossa-fade', label: 'Sky · Dusk (15 s)', set: 'Tossa · Sky', group: 'sky' },
  { id: 'sea-day', label: 'Sea · daytime blue', set: 'Tossa', scenery: true },
  { id: 'sun-low', label: 'Low sun over the sea, sinking', set: 'Tossa', scenery: true },
  { id: 'tossa-coast', label: 'The old town on the headland', set: 'Tossa', scenery: true },
  { id: 'lighthouse', label: 'Lighthouse lamp', set: 'Tossa' },
  { id: 'glitter-soft', label: 'Glitter on the water · soft', set: 'Tossa', group: 'glitter' },
  { id: 'glitter-shine', label: 'Glitter on the water · shining', set: 'Tossa', group: 'glitter' },
  { id: 'glitter-solo', label: 'Glitter on the water · follows the lead', set: 'Tossa', group: 'glitter' },
  { id: 'glitter-blaze', label: 'Glitter on the water · blazing', set: 'Tossa', group: 'glitter' },
  { id: 'gulls-few', label: 'Seagulls · a few (sun up only)', set: 'Tossa', group: 'gulls' },
  { id: 'gulls-many', label: 'Seagulls · many (sun up only)', set: 'Tossa', group: 'gulls' },
  { id: 'gulls-slow', label: 'Seagulls · slow motion', set: 'Tossa', group: 'gulls' },
  { id: 'gulls-away', label: 'Seagulls · fly off to the sunset', set: 'Tossa', group: 'gulls' },
  { id: 'orbs-soft', label: 'Gentle lights · soft', set: 'Tossa', group: 'orbs' },
  { id: 'orbs-warm', label: 'Gentle lights · warm', set: 'Tossa', group: 'orbs' },
  { id: 'orbs-blaze', label: 'Gentle lights · blazing', set: 'Tossa', group: 'orbs' },
  { id: 'orbs-slow', label: 'Gentle lights · slow', set: 'Tossa', group: 'orbs' },
  { id: 'orbs-away', label: 'Gentle lights · drift away (40 s)', set: 'Tossa', group: 'orbs' },
  { id: 'sun-dust', label: 'Golden dust floating', set: 'Tossa', group: 'dust' },
  { id: 'sun-dust-slow', label: 'Golden dust, slow', set: 'Tossa', group: 'dust' },
  { id: 'dolphins', label: 'Dolphins leaping', set: 'Tossa' },
  { id: 'sailboat', label: 'Sailboat sails into the sunset', set: 'Tossa' },
  { id: 'sky-schaden-still', label: 'Sky · Still alien night', set: 'Schaden · Sky', group: 'sky' },
  { id: 'sky-schaden-hum', label: 'Sky · Green hum (bass)', set: 'Schaden · Sky', group: 'sky' },
  { id: 'sky-schaden-signal', label: 'Sky · Dark for the four notes', set: 'Schaden · Sky', group: 'sky' },
  { id: 'sky-schaden-groove', label: 'Sky · Swung groove (wobbling)', set: 'Schaden · Sky', group: 'sky' },
  { id: 'sky-schaden-cheeky', label: 'Sky · Cheeky piano (bubblegum)', set: 'Schaden · Sky', group: 'sky' },
  { id: 'sky-schaden-warp', label: 'Sky · Synth solo (color warp)', set: 'Schaden · Sky', group: 'sky' },
  { id: 'sky-schaden-cosmos', label: 'Sky · Cosmos image', set: 'Schaden · Sky', group: 'sky' },
  { id: 'sky-schaden-hush', label: 'Sky · Break (holding still)', set: 'Schaden · Sky', group: 'sky' },
  { id: 'sky-schaden-blaze', label: 'Sky · Guitar solo (blaze)', set: 'Schaden · Sky', group: 'sky' },
  { id: 'beacon', label: 'Far beacon blinking 3-3-2', set: 'Schaden' },
  { id: 'saucers-far', label: 'Saucers · lights on the horizon', set: 'Schaden', group: 'saucers' },
  { id: 'saucers-hover', label: 'Saucers · wobbling over the venue', set: 'Schaden', group: 'saucers' },
  { id: 'saucers-cheeky', label: 'Saucers · hopping on the swing', set: 'Schaden', group: 'saucers' },
  { id: 'saucers-bizarre', label: 'Saucers · tumbling everywhere', set: 'Schaden', group: 'saucers' },
  { id: 'saucers-frenzy', label: 'Saucers · racing round the ship', set: 'Schaden', group: 'saucers' },
  { id: 'saucers-leave', label: 'Saucers · leaving', set: 'Schaden', group: 'saucers' },
  { id: 'aliens-groove', label: 'Aliens · groove dances', set: 'Schaden', group: 'aliens' },
  { id: 'aliens-cheeky', label: 'Aliens · cheeky dances (Macarena…)', set: 'Schaden', group: 'aliens' },
  { id: 'aliens-bizarre', label: 'Aliens · bizarre dances', set: 'Schaden', group: 'aliens' },
  { id: 'aliens-stare', label: 'Aliens · slow dance', set: 'Schaden', group: 'aliens' },
  { id: 'aliens-frenzy', label: 'Aliens · rave dances', set: 'Schaden', group: 'aliens' },
  { id: 'aliens-leave', label: 'Aliens · beamed back up', set: 'Schaden', group: 'aliens' },
  { id: 'giants', label: 'Two giant aliens beside the stage', set: 'Schaden' },
  { id: 'signal-notes', label: 'Four-note hook · pillars, start on the bar', set: 'Schaden' },
  { id: 'glyphs-ring', label: 'Alien writing · one slow ring', set: 'Schaden', group: 'glyphs' },
  { id: 'glyphs-scramble', label: 'Alien writing · two rings, scrambling', set: 'Schaden', group: 'glyphs' },
  { id: 'glyphs-halo', label: 'Alien writing · fast halo', set: 'Schaden', group: 'glyphs' },
  { id: 'wormhole', label: 'Wormhole behind the stage', set: 'Schaden' },
  { id: 'mothership', label: 'Mothership over the stage', set: 'Schaden' },
  { id: 'schaden-max', label: 'Even weirder (faster, bigger)', set: 'Schaden' }
]

// Listed after the songs' own effects: Schadenfreude's layers that follow the music.
EFFECTS.push(
  { id: 'trace-calm', label: 'Transmission trace · calm (teal)', set: 'Schaden · Signal', group: 'trace' },
  { id: 'trace-groove', label: 'Transmission trace · groove (acid)', set: 'Schaden · Signal', group: 'trace' },
  { id: 'trace-candy', label: 'Transmission trace · cheeky (candy)', set: 'Schaden · Signal', group: 'trace' },
  { id: 'trace-weird', label: 'Transmission trace · bizarre', set: 'Schaden · Signal', group: 'trace' },
  { id: 'trace-blaze', label: 'Transmission trace · blaze', set: 'Schaden · Signal', group: 'trace' },
  { id: 'floor-glyphs-acid', label: 'Floor script · acid (every note)', set: 'Schaden · Signal', group: 'floor-glyphs' },
  { id: 'floor-glyphs-candy', label: 'Floor script · candy', set: 'Schaden · Signal', group: 'floor-glyphs' },
  { id: 'floor-glyphs-weird', label: 'Floor script · bizarre', set: 'Schaden · Signal', group: 'floor-glyphs' },
  { id: 'floor-glyphs-blaze', label: 'Floor script · blaze', set: 'Schaden · Signal', group: 'floor-glyphs' },
  { id: 'tentacles-alien', label: 'Tentacles in alien colors (with a Tentacles mode)', set: 'Schaden · Signal' },
  { id: 'city-alien', label: 'Listening lights on the horizon (spectrum)', set: 'Schaden · Signal', group: 'city' },
  { id: 'ripples-alien', label: 'Floor ripples · the drum, alien colors', set: 'Schaden · Signal', group: 'ripples' },
  { id: 'note-stars-dusk', label: 'Stars lit by the notes · first stars', set: 'Luna', group: 'note-stars' },
  { id: 'note-stars-night', label: 'Stars lit by the notes · night', set: 'Luna', group: 'note-stars' },
  { id: 'note-stars-groove', label: 'Stars lit by the notes · upbeat, more', set: 'Luna', group: 'note-stars' },
  { id: 'sea-drops-moon', label: 'Rings on the water from the notes · moonlit', set: 'How Deep', group: 'sea-drops' },
  { id: 'sea-drops-shine', label: 'Rings on the water from the notes · chorus', set: 'How Deep', group: 'sea-drops' },
  { id: 'sea-drops-dawn', label: 'Rings on the water from the notes · first light', set: 'How Deep', group: 'sea-drops' },
  { id: 'sea-drops-morning', label: 'Rings on the water from the notes · morning', set: 'How Deep', group: 'sea-drops' }
)

// Round of 2026-12-19: Pause for a Little While's contrast, Chan Chan's storm, Resistiendo's return.
EFFECTS.push(
  { id: 'confetti', label: 'Sparkle confetti (gusts on the kick)', set: 'Pause', group: 'confetti' },
  { id: 'confetti-light', label: 'Sparkle confetti · lighter (final section)', set: 'Pause', group: 'confetti' },
  { id: 'sunburst-frenzy-soft', label: 'Sunburst · warm, tamer (final section)', set: 'Pause', group: 'sunburst' },
  { id: 'sunburst-frenzy', label: 'Sunburst · every color (spectrum rays)', set: 'Pause', group: 'sunburst' },
  { id: 'city-frenzy', label: 'Lights on the horizon · every color (spectrum)', set: 'Pause', group: 'city' },
  { id: 'rings-frenzy', label: 'Sky rings · every color, kick only', set: 'Pause', group: 'sky-rings' },
  { id: 'aurora-calm', label: 'Aurora · calm (breathes with the music)', set: 'Pause', group: 'aurora' },
  { id: 'aurora-flow', label: 'Aurora · more momentum', set: 'Pause', group: 'aurora' },
  { id: 'aurora-rise', label: 'Aurora · build-up, stretching upward', set: 'Pause', group: 'aurora' },
  { id: 'sunburst-desert', label: 'Sun rays behind the stage (spectrum)', set: 'Chan Chan', group: 'sunburst' },
  { id: 'lightning-hits', label: 'Lightning on every chan (stop-time)', set: 'Chan Chan' },
  { id: 'rain-storm', label: 'Rain · downpour', set: 'Chan Chan', group: 'rain' },
  { id: 'rain-drizzle', label: 'Rain · thin, the storm holding its breath', set: 'Chan Chan', group: 'rain' },
  { id: 'ripples-squall', label: 'Ripples on the wet road (notes and drums)', set: 'Chan Chan', group: 'ripples' },
  { id: 'ripples-dread', label: 'Floor ripples · the tic-toc (steel), kicks (red)', set: 'Resist · Stage', group: 'ripples' },
  { id: 'rings-dread', label: 'Sky rings · dark red, from the stage (kick)', set: 'Resist · Stage', group: 'sky-rings' },
  { id: 'rings-gaze', label: 'Sky rings · from the eye (kick and snare)', set: 'Resist · Stage', group: 'sky-rings' },
  { id: 'sunburst-dread', label: 'Sunburst · blood-red rays (spectrum)', set: 'Resist · Stage', group: 'sunburst' },
  { id: 'spots-dread', label: 'Spots · red searchlights, slow', set: 'Resist · Stage', group: 'song-spots' },
  { id: 'spots-attack', label: 'Spots · the attack (red, snapping)', set: 'Resist · Stage', group: 'song-spots' }
)

const AURORA_BY_EFFECT: Record<string, AuroraMode> = {
  'aurora-calm': 'calm',
  'aurora-flow': 'flow',
  'aurora-rise': 'rise'
}

const NOTE_STARS_BY_EFFECT: Record<string, NoteStarsMode> = {
  'note-stars-dusk': 'dusk',
  'note-stars-night': 'night',
  'note-stars-groove': 'groove'
}
const SEA_DROPS_BY_EFFECT: Record<string, SeaDropsMode> = {
  'sea-drops-moon': 'moon',
  'sea-drops-shine': 'shine',
  'sea-drops-dawn': 'dawn',
  'sea-drops-morning': 'morning'
}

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
  'sky-dusk-rise': 'duskRise',
  'sky-autumn': 'autumn',
  'sky-rise': 'rise',
  'sky-anthem': 'anthem',
  'sky-anthem-hot': 'anthemHot',
  'sky-epic': 'epic',
  'sky-crimson': 'crimson',
  'sky-solo': 'solo',
  'sky-hush': 'hush',
  'sky-blaze': 'blaze',
  'sky-afterglow': 'afterglow',
  'sky-luna-sunset': 'lunaSunset',
  'sky-luna-moonrise': 'lunaMoonrise',
  'sky-luna-interlude': 'lunaInterlude',
  'sky-luna-groove': 'lunaGroove',
  'sky-luna-blaze': 'lunaBlaze',
  'sky-luna-hush': 'lunaHush',
  'sky-luna-swell': 'lunaSwell',
  'sky-luna-fade': 'lunaFade',
  'sky-hdiyl-night': 'hdiylNight',
  'sky-hdiyl-glow': 'hdiylGlow',
  'sky-hdiyl-breeze': 'hdiylBreeze',
  'sky-hdiyl-verse': 'hdiylVerse',
  'sky-hdiyl-chorus': 'hdiylChorus',
  'sky-hdiyl-surge': 'hdiylSurge',
  'sky-hdiyl-build': 'hdiylBuild',
  'sky-hdiyl-dawn': 'hdiylDawn',
  'sky-hdiyl-dawn-surge': 'hdiylDawnSurge',
  'sky-hdiyl-dawn-build': 'hdiylDawnBuild',
  'sky-hdiyl-sunburst': 'hdiylSunburst',
  'sky-hdiyl-sunrise': 'hdiylSunrise',
  'sky-hdiyl-morning': 'hdiylMorning',
  'sky-hdiyl-morning-calm': 'hdiylMorningCalm',
  'sky-resist-dark': 'resistDark',
  'sky-resist-riff': 'resistRiff',
  'sky-resist-swell': 'resistSwell',
  'sky-resist-distort': 'resistDistort',
  'sky-resist-drums': 'resistDrums',
  'sky-resist-hush': 'resistHush',
  'sky-resist-creep': 'resistCreep',
  'sky-resist-wake': 'resistWake',
  'sky-resist-attack': 'resistAttack',
  'sky-resist-drone': 'resistDrone',
  'sky-anos-rain': 'anosRain',
  'sky-anos-drift': 'anosDrift',
  'sky-anos-clearing': 'anosClearing',
  'sky-anos-funk': 'anosFunk',
  'sky-anos-70s': 'anos70s',
  'sky-anos-heavy': 'anosHeavy',
  'sky-anos-jazz': 'anosJazz',
  'sky-anos-clash': 'anosClash',
  'sky-anos-return': 'anosReturn',
  'sky-anos-dawn': 'anosDawn',
  'sky-tossa-open': 'tossaOpen',
  'sky-tossa-melody': 'tossaMelody',
  'sky-tossa-teaser': 'tossaTeaser',
  'sky-tossa-full': 'tossaFull',
  'sky-tossa-sunny': 'tossaSunny',
  'sky-tossa-solo': 'tossaSolo',
  'sky-tossa-b': 'tossaB',
  'sky-tossa-blaze': 'tossaBlaze',
  'sky-tossa-blaze-b': 'tossaBlazeB',
  'sky-tossa-slow': 'tossaSlow',
  'sky-tossa-outro': 'tossaOutro',
  'sky-tossa-fade': 'tossaFade',
  'sky-schaden-still': 'schadenStill',
  'sky-schaden-hum': 'schadenHum',
  'sky-schaden-signal': 'schadenSignal',
  'sky-schaden-groove': 'schadenGroove',
  'sky-schaden-cheeky': 'schadenCheeky',
  'sky-schaden-warp': 'schadenWarp',
  'sky-schaden-cosmos': 'schadenCosmos',
  'sky-schaden-hush': 'schadenHush',
  'sky-schaden-blaze': 'schadenBlaze'
}

const ROCK_BY_EFFECT: Record<string, RockMode> = {
  'rock-build': 'build',
  'rock-riff': 'riff',
  'rock-drive': 'drive',
  'rock-epic': 'epic',
  'rock-riff-b': 'riff-b',
  'rock-solo': 'solo',
  'rock-hush': 'hush',
  'rock-finale': 'finale',
  'rock-luna': 'luna',
  'rock-luna-lights': 'luna-lights'
}

const TENTACLES_BY_EFFECT: Record<string, TentacleMode> = {
  'tentacles-lurk': 'lurk',
  'tentacles-rise': 'rise',
  'tentacles-thrash': 'thrash'
}

const RAIN_BY_EFFECT: Record<string, RainMode> = {
  'rain-soft': 'soft',
  'rain-light': 'light',
  'rain-heavy': 'heavy',
  'rain-storm': 'storm',
  'rain-drizzle': 'drizzle'
}

const LIQUID_BY_EFFECT: Record<string, LiquidMode> = {
  'liquid-lone': 'lone',
  'liquid-groove': 'groove',
  'liquid-heavy': 'heavy',
  'liquid-scatter': 'scatter',
  'liquid-clash': 'clash'
}

const STRINGS_BY_EFFECT: Record<string, StringsMode> = {
  'strings-soft': 'soft',
  'strings-fire': 'fire',
  'strings-epic': 'epic',
  'strings-crimson': 'crimson',
  'strings-electric': 'electric',
  'strings-ember': 'ember',
  'strings-blaze': 'blaze'
}

const TRACE_BY_EFFECT: Record<string, TransmissionMode> = {
  'trace-calm': 'calm',
  'trace-groove': 'groove',
  'trace-candy': 'candy',
  'trace-weird': 'weird',
  'trace-blaze': 'blaze'
}

const FLOOR_GLYPHS_BY_EFFECT: Record<string, FloorGlyphMode> = {
  'floor-glyphs-acid': 'acid',
  'floor-glyphs-candy': 'candy',
  'floor-glyphs-weird': 'weird',
  'floor-glyphs-blaze': 'blaze'
}

const WINGS_BY_EFFECT: Record<string, WingsMode> = {
  'wings-crimson': 'crimson',
  'wings-electric': 'electric',
  'wings-fire': 'fire',
  'wings-blaze': 'blaze'
}

const HERO_BY_EFFECT: Record<string, HeroMode> = {
  'hero-electric': 'electric',
  'hero-blaze': 'blaze'
}

const LIGHTERS_BY_EFFECT: Record<string, LightersMode> = {
  'lighters-warm': 'warm',
  'lighters-gold': 'gold',
  'lighters-ember': 'ember'
}

const CITY_BY_EFFECT: Record<string, CityMode> = {
  'city-alien': 'alien',
  'city-night': 'night',
  'city-warm': 'warm',
  'city-dark': 'dark',
  'city-70s': 'seventies',
  'city-hot': 'hot',
  'city-sickly': 'sickly',
  'city-acid': 'acid',
  'city-gold': 'gold',
  'city-dawn': 'dawn',
  'city-lanterns': 'lanterns',
  'city-frenzy': 'frenzy'
}

const SUNBURST_BY_EFFECT: Record<string, SunburstMode> = {
  'sunburst-groove': 'groove',
  'sunburst-heavy': 'heavy',
  'sunburst-jazz': 'jazz',
  'sunburst-clash': 'clash',
  'sunburst-gold': 'gold',
  'sunburst-frenzy': 'frenzy',
  'sunburst-frenzy-soft': 'frenzySoft',
  'sunburst-desert': 'desert',
  'sunburst-dread': 'dread'
}

const RIPPLES_BY_EFFECT: Record<string, RippleMode> = {
  'ripples-notes': 'notes',
  'ripples-drums': 'drums',
  'ripples-jazz': 'jazz',
  'ripples-storm': 'storm',
  'ripples-alien': 'alien',
  'ripples-squall': 'squall',
  'ripples-dread': 'dread'
}

const SKY_RINGS_BY_EFFECT: Record<string, SkyRingMode> = {
  'rings-lone': 'lone',
  'rings-groove': 'groove',
  'rings-heavy': 'heavy',
  'rings-clash': 'clash',
  'rings-frenzy': 'frenzy',
  'rings-dread': 'dread',
  'rings-gaze': 'gaze'
}

const SONG_SPOTS_BY_EFFECT: Record<string, SongSpotStyle> = {
  'spots-groove': 'groove',
  'spots-funk': 'funk',
  'spots-clash': 'clash',
  'spots-sweep': 'sweep',
  'spots-dread': 'dread',
  'spots-attack': 'attack'
}

const GLITTER_BY_EFFECT: Record<string, GlitterMode> = {
  'glitter-soft': 'soft',
  'glitter-shine': 'shine',
  'glitter-solo': 'solo',
  'glitter-blaze': 'blaze'
}

const GULLS_BY_EFFECT: Record<string, GullMode> = {
  'gulls-few': 'few',
  'gulls-many': 'many',
  'gulls-slow': 'slow',
  'gulls-away': 'away'
}

const ORBS_BY_EFFECT: Record<string, OrbMode> = {
  'orbs-soft': 'soft',
  'orbs-warm': 'warm',
  'orbs-blaze': 'blaze',
  'orbs-slow': 'slow',
  'orbs-away': 'away'
}

const DUST_BY_EFFECT: Record<string, DustMode> = {
  'sun-dust': 'float',
  'sun-dust-slow': 'slow'
}

const SAUCERS_BY_EFFECT: Record<string, SaucerMode> = {
  'saucers-far': 'far',
  'saucers-hover': 'hover',
  'saucers-cheeky': 'cheeky',
  'saucers-bizarre': 'bizarre',
  'saucers-frenzy': 'frenzy',
  'saucers-leave': 'leave'
}

const ALIENS_BY_EFFECT: Record<string, AlienMode> = {
  'aliens-groove': 'groove',
  'aliens-cheeky': 'cheeky',
  'aliens-bizarre': 'bizarre',
  'aliens-stare': 'stare',
  'aliens-frenzy': 'frenzy',
  'aliens-leave': 'leave'
}

const GLYPHS_BY_EFFECT: Record<string, GlyphMode> = {
  'glyphs-ring': 'ring',
  'glyphs-scramble': 'scramble',
  'glyphs-halo': 'halo'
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

// What of a song's opening look shows while the song is armed (owner, 2026-11-25): the place,
// with nothing happening in it yet. Its sky and the effects marked `scenery`; no animations, lights,
// fires or particles. A moon only counts when it is already up ('moon-up'): on its own it starts rising.
export function sceneryOf(effects: readonly string[]): string[] {
  return effects.filter((id) => {
    if (id === 'moon') return effects.includes('moon-up')
    const effect = EFFECTS.find((e) => e.id === id)
    return effect?.scenery === true || effect?.group === 'sky'
  })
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
  setLightning(active.includes('lightning'), active.includes('lightning-hits'))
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
  const dance = active.includes('spots-dance') ? 1 : active.includes('spots-dance-easy') ? 0.67 : active.includes('spots-dance-slow') ? 0.5 : 0
  setSpotsDance(dance > 0, dance > 0 ? dance : 1)
  setEmbers(active.includes('embers-fall'), active.includes('embers-rise'), active.includes('embers-drift'))
  const aurora = active.find((id) => AURORA_BY_EFFECT[id] !== undefined)
  setAurora(aurora === undefined ? null : AURORA_BY_EFFECT[aurora])
  setConfetti(active.includes('confetti') ? 'full' : active.includes('confetti-light') ? 'light' : null)
  setLeaves(active.includes('leaves'))
  setPlanet(active.includes('planet'))
  const rock = active.find((id) => ROCK_BY_EFFECT[id] !== undefined)
  setRockMode(rock === undefined ? null : ROCK_BY_EFFECT[rock], active.includes('rock-max'))
  setShake(active.includes('shake'))
  setSea(active.includes('sea'))
  setVenueWalls(active.includes('venue-walls'))
  setLunaSpots(active.includes('luna-spots'))
  setMoonLight(active.includes('moon-light'))
  setMoon(active.includes('moon'), active.includes('moon-set'), active.includes('moon-pulse'), active.includes('moon-blaze'), {
    up: active.includes('moon-up'),
    swell: active.includes('moon-swell')
  })
  setSeaLights(active.includes('sea-lanterns'), active.includes('sea-sparks'))
  setPendulum(active.includes('pendulum'))
  const eyes = active.includes('eyes-swarm') ? 'swarm' : active.includes('eyes-many') ? 'many' : active.includes('eyes-few') ? 'few' : null
  setLurkers(eyes, active.includes('eyes-red'), active.includes('eyes-creep'))
  setVeins(active.includes('veins'))
  const tentacles = active.find((id) => TENTACLES_BY_EFFECT[id] !== undefined)
  setTentacles(tentacles === undefined ? null : TENTACLES_BY_EFFECT[tentacles])
  // The skin only changes with tentacles on, so the ones sinking away keep the look they had.
  if (tentacles !== undefined) setTentacleLook(active.includes('tentacles-alien') ? 'alien' : 'beast')
  setBeastEye(active.includes('the-eye'), active.includes('eye-lasers'))
  setFillLights(active.includes('fill-lights'))
  const rain = active.find((id) => RAIN_BY_EFFECT[id] !== undefined)
  setRain(rain === undefined ? null : RAIN_BY_EFFECT[rain])
  const liquid = active.find((id) => LIQUID_BY_EFFECT[id] !== undefined)
  setLiquid(liquid === undefined ? null : LIQUID_BY_EFFECT[liquid])
  const songSpots = active.find((id) => SONG_SPOTS_BY_EFFECT[id] !== undefined)
  const lunaFan = active.find((id) => id.startsWith('luna-fan-'))
  if (lunaFan !== undefined) setSongSpots('luna', Number(lunaFan.slice('luna-fan-'.length)))
  else setSongSpots(songSpots === undefined ? null : SONG_SPOTS_BY_EFFECT[songSpots])
  const strings = active.find((id) => STRINGS_BY_EFFECT[id] !== undefined)
  setStrings(strings === undefined ? null : STRINGS_BY_EFFECT[strings])
  const trace = active.find((id) => TRACE_BY_EFFECT[id] !== undefined)
  setTransmission(trace === undefined ? null : TRACE_BY_EFFECT[trace])
  const floorGlyphs = active.find((id) => FLOOR_GLYPHS_BY_EFFECT[id] !== undefined)
  setFloorGlyphs(floorGlyphs === undefined ? null : FLOOR_GLYPHS_BY_EFFECT[floorGlyphs])
  const wings = active.find((id) => WINGS_BY_EFFECT[id] !== undefined)
  setWings(wings === undefined ? null : WINGS_BY_EFFECT[wings])
  const hero = active.find((id) => HERO_BY_EFFECT[id] !== undefined)
  setHeroLight(hero === undefined ? null : HERO_BY_EFFECT[hero])
  const lighters = active.find((id) => LIGHTERS_BY_EFFECT[id] !== undefined)
  setLighters(lighters === undefined ? null : LIGHTERS_BY_EFFECT[lighters])
  const noteStars = active.find((id) => NOTE_STARS_BY_EFFECT[id] !== undefined)
  setNoteStars(noteStars === undefined ? null : NOTE_STARS_BY_EFFECT[noteStars])
  const seaDrops = active.find((id) => SEA_DROPS_BY_EFFECT[id] !== undefined)
  setSeaDrops(seaDrops === undefined ? null : SEA_DROPS_BY_EFFECT[seaDrops])
  const city = active.find((id) => CITY_BY_EFFECT[id] !== undefined)
  setCityLights(city === undefined ? null : CITY_BY_EFFECT[city])
  const sunburst = active.find((id) => SUNBURST_BY_EFFECT[id] !== undefined)
  setSunburst(sunburst === undefined ? null : SUNBURST_BY_EFFECT[sunburst])
  const ripples = active.find((id) => RIPPLES_BY_EFFECT[id] !== undefined)
  setRipples(ripples === undefined ? null : RIPPLES_BY_EFFECT[ripples])
  const skyRings = active.find((id) => SKY_RINGS_BY_EFFECT[id] !== undefined)
  setSkyRings(skyRings === undefined ? null : SKY_RINGS_BY_EFFECT[skyRings])
  setSeaDay(active.includes('sea-day'))
  setTossaSun(active.includes('sun-low') ? 'low' : active.includes('sunrise') ? 'rise' : null)
  setTossaCoast(active.includes('tossa-coast'), active.includes('lighthouse'), active.includes('sailboat'))
  const glitter = active.find((id) => GLITTER_BY_EFFECT[id] !== undefined)
  // Softer glints in the red moon's songs (How Deep Is Your Love); Tossa de Mar keeps the crisp ones.
  setGlitter(glitter === undefined ? null : GLITTER_BY_EFFECT[glitter], active.includes('moon'))
  const gulls = active.find((id) => GULLS_BY_EFFECT[id] !== undefined)
  setGulls(gulls === undefined ? null : GULLS_BY_EFFECT[gulls])
  const orbs = active.find((id) => ORBS_BY_EFFECT[id] !== undefined)
  setOrbs(orbs === undefined ? null : ORBS_BY_EFFECT[orbs])
  const dust = active.find((id) => DUST_BY_EFFECT[id] !== undefined)
  setSunDust(dust === undefined ? null : DUST_BY_EFFECT[dust])
  setDolphins(active.includes('dolphins'))
  setSchadenMax(active.includes('schaden-max'))
  setBeacon(active.includes('beacon'))
  const saucers = active.find((id) => SAUCERS_BY_EFFECT[id] !== undefined)
  setSaucers(saucers === undefined ? null : SAUCERS_BY_EFFECT[saucers])
  const aliens = active.find((id) => ALIENS_BY_EFFECT[id] !== undefined)
  setAliens(aliens === undefined ? null : ALIENS_BY_EFFECT[aliens])
  setGiants(active.includes('giants'))
  setSignal(active.includes('signal-notes'))
  const glyphs = active.find((id) => GLYPHS_BY_EFFECT[id] !== undefined)
  setGlyphs(glyphs === undefined ? null : GLYPHS_BY_EFFECT[glyphs])
  setWormhole(active.includes('wormhole'))
  setMothership(active.includes('mothership'))
  // Placeholder effects: wire their behaviour here when they exist.
}
