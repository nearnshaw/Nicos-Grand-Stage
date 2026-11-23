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
import { setupTestPlayer } from './show/testPlayer'


export function main() {
    // uncomment the line below to initialize UI from src/ui/index.tsx
    //setupUi()

    // the stream's audio analysis, read once per frame
    setupAudio()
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
    // admin-controlled effect presets and the song timelines (panel tabs in Admin Tools)
    setupShow()
    // admin test player: plays the local backing tracks in the preview
    setupTestPlayer()
}
