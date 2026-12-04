import {} from '@dcl/sdk/math'
import { engine } from '@dcl/sdk/ecs'
import { setupUi } from './ui'
import { setupAudio } from './audio'
import { setupSkyReactive } from './skyReactive'
import { setupShow } from './show/show'
import { setupDesert } from './show/desert'
import { setupLightning } from './show/lightning'
import { setupMembrane } from './show/membrane'
import { setupSpots } from './show/spots'
import { setupEmbers } from './show/embers'
import { setupLeaves } from './show/leaves'
import { setupRock } from './show/rock'
import { setupPlanet } from './show/planet'
import { setupLuna } from './show/luna'
import { setupLunaSpots } from './show/lunaSpots'
import { setupBeast } from './show/beast'
import { setupRain } from './show/rain'
import { setupLiquid } from './show/liquid'
import { setupTossa } from './show/tossa'
import { setupAliens } from './show/aliens'
import { setupPreshow } from './show/preshow'
import { setupTestPlayer } from './show/testPlayer'
import { setupSea } from './sea'
import { setupSceneWearables } from './sceneWearables'
import { setupGuitarTest } from './guitarTest'
import { setupCalmUi } from './calmUi'


export function main() {
    // uncomment the line below to initialize UI from src/ui/index.tsx
    //setupUi()

    // the green PRS guitar on the local player (scene wearable)
    setupSceneWearables()
    // throwaway test panel: switch guitars and loop the guitar emotes
    setupGuitarTest()
    // calm visuals switch (bottom right): no flashes, gradual sky, steady lights, for this player only
    setupCalmUi()
    // the stream's audio analysis, read once per frame
    setupAudio()
    // the sea around the venue: tighter waves than the Water Plane's own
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
    // Demasiado: falling leaves, flame jets, slamming monoliths, the beat bump, the rising planet
    setupLeaves()
    setupRock()
    setupPlanet()
    // Luna Roja: the sea, the rising red moon and its reflection, lights and sparks from the sea
    setupLuna()
    setupLunaSpots()
    // Resistiendo: the pendulum, eyes in the dark, ground veins, tentacles, the eye in the sky
    setupBeast()
    // 5 años después: the rain, the 70s liquid light show
    setupRain()
    setupLiquid()
    // Tossa de Mar: the low sun and its glitter on the sea, seagulls, gentle lights, the old town
    // across the bay, dolphins, a sailboat sailing into the sunset
    setupTossa()
    // Schadenfreude: dancing aliens, flying saucers, pillars of light, alien writing, a wormhole,
    // the mothership
    setupAliens()
    // the editor's "Surroundings": the forest (before the show, Pause and 5 años) and the pre-show lights
    setupPreshow()
    // admin-controlled effect presets and the song timelines (panel tabs in Admin Tools)
    setupShow()
    // admin test player: plays the local backing tracks in the preview
    setupTestPlayer()
}
