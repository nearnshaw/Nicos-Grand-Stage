import {} from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'
// Static: the synced components and the message schemas must exist on both sides at module load.
import './net/state'
import './net/messages'
import { setupUi } from './ui'
import { setupAudio } from './audio'
import { setupSkyReactive } from './skyReactive'
import { setupShow } from './show/show'
import { setupDesert } from './show/desert'
import { setupLightning } from './show/lightning'
import { setupMembrane } from './show/membrane'
import { setupSpots } from './show/spots'
import { setupEmbers } from './show/embers'
import { setupSpeakerCones } from './show/speakerCones'
import { setupConfetti } from './show/confetti'
import { setupAurora } from './show/aurora'
import { setupLeaves } from './show/leaves'
import { setupRock } from './show/rock'
import { setupPlanet } from './show/planet'
import { setupLuna } from './show/luna'
import { setupLunaSpots } from './show/lunaSpots'
import { setupNoteStars } from './show/noteStars'
import { setupSeaDrops } from './show/seaDrops'
import { setupBeast } from './show/beast'
import { setupRain } from './show/rain'
import { setupLiquid } from './show/liquid'
import { setupFeel } from './show/feel'
import { setupCityLights } from './show/cityLights'
import { setupSunburst } from './show/sunburst'
import { setupRipples } from './show/ripples'
import { setupStrings } from './show/strings'
import { setupWings } from './show/wings'
import { setupHeroLight } from './show/heroLight'
import { setupLighters } from './show/lighters'
import { setupTransmission } from './show/transmission'
import { setupFloorGlyphs } from './show/floorGlyphs'
import { setupTossa } from './show/tossa'
import { setupAliens } from './show/aliens'
import { setupPreshow } from './show/preshow'
import { setupSwallows } from './show/swallows'
import { setupTestPlayer } from './show/testPlayer'
import { setupSea } from './sea'
import { setupSceneWearables } from './sceneWearables'
import { setupGuitarTest } from './guitarTest'
import { setupPerformer } from './show/performer'
import { setupCalmUi } from './calmUi'
import { setupServerClock } from './net/clock'
import { setupAdminBridge } from './net/adminBridge'
import { setupAdminListOffers } from './net/adminList'
import { setupStageAccess } from './stageAccess'

export async function main() {
  // The same bundle runs on the Multiplayer Server, which owns the show state and checks every
  // command (server/server.ts), and on every client, which renders the show.
  if (isServer()) {
    const { initServer } = await import('./server/server')
    initServer()
    return
  }

  // uncomment the line below to initialize UI from src/ui/index.tsx
  //setupUi()

  // this client's estimate of the server's clock, for song start times
  setupServerClock()
  // the Admin Toolkit's screen and announcement controls go through the server
  setupAdminBridge()
  // signs the Admin Toolkit's admin-list request for the server, which cannot sign it (server/admins.ts)
  setupAdminListOffers()
  // the performer's guitar, seen by everyone (scene wearable on the performer's avatar)
  setupSceneWearables()
  // performer panel: switch guitars and loop the guitar emotes
  setupGuitarTest()
  // the performer's guitar emotes, following each song's parts (songs.ts → performer)
  setupPerformer()
  // only the performer gets past the stage blocker
  setupStageAccess()
  // calm visuals switch (bottom right): no flashes, gradual sky, steady lights, for this player only
  setupCalmUi()
  // the stream's audio analysis, read once per frame
  setupAudio()
  // what the music is doing (levels per band, kicks, snares, notes), shared by the visuals
  setupFeel()
  // the giant amp stacks' speaker cones move slightly with the deep notes, in every song
  setupSpeakerCones()
  // the sea around the venue: walls at the pier's edges, and the Water Plane's surface restyled
  setupSea()
  // sky, cloud and ambient colors follow the audio under the active sky preset
  setupSkyReactive()
  // visual-only show scenery: Chan Chan's desert road and the storm's lightning
  setupDesert()
  setupLightning()
  // Eucalidian Membrane: corridor, 4D shapes, floating shapes, particles
  setupMembrane()
  // Pause for a Little While: dancing spotlights and the red snow
  setupSpots()
  setupEmbers()
  // and its contrast: a confetti storm in the frenzy, a slow aurora in the calm parts
  setupConfetti()
  setupAurora()
  // Demasiado: falling leaves, flame jets, slamming monoliths, the beat bump, the rising planet
  setupLeaves()
  setupRock()
  setupPlanet()
  // and its layers that follow the music, around the guitarist as a heroic figure: giant guitar
  // strings over the crowd (one band each), wings of light behind the stage (one band a feather),
  // a pillar of light on the guitarist, lighters held up in the crowd
  setupStrings()
  setupWings()
  setupHeroLight()
  setupLighters()
  // Luna Roja: the sea, the rising red moon and its reflection, lights and sparks from the sea
  setupLuna()
  setupLunaSpots()
  // one quiet layer each that follows the notes: stars over the sea (Luna Roja), rings on the
  // water (How Deep Is Your Love)
  setupNoteStars()
  setupSeaDrops()
  // Resistiendo: the pendulum, eyes in the dark, ground veins, tentacles, the eye in the sky
  setupBeast()
  // 5 años después: the rain, the 70s liquid light show
  setupRain()
  setupLiquid()
  // and its layers that follow the music: city lights around the horizon (the spectrum), the
  // sunburst behind the stage (one band per ray), ripples and rings set off by notes and drums
  setupCityLights()
  setupSunburst()
  setupRipples()
  // Tossa de Mar: the low sun and its glitter on the sea, seagulls, gentle lights, the old town
  // across the bay, dolphins, a sailboat sailing into the sunset
  setupTossa()
  // Schadenfreude: dancing aliens, flying saucers, pillars of light, alien writing, a wormhole,
  // the mothership
  setupAliens()
  // and its layers that follow the music: the transmission (the music as a trace across the sky)
  // and the alien script each note writes on the floor
  setupTransmission()
  setupFloorGlyphs()
  // the editor's "Surroundings": the forest (before the show, Pause and 5 años) and the pre-show lights
  setupPreshow()
  // swallows darting about over the venue, while no song is armed or playing
  setupSwallows()
  // admin-controlled effect presets and the song timelines (panel tabs in Admin Tools)
  setupShow()
  // admin test player: plays the local backing tracks in the preview
  setupTestPlayer()
}
