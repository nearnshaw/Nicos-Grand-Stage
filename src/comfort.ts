// Calm visuals: each player's own choice (the button at the bottom right, calmUi.tsx), for people
// sensitive to flashing lights. Never synced: it only changes what this client draws.
// While it is on:
//  - the sky only changes gradually: no flashes, nothing on the beat, no sudden sky image
//  - lights hold steady: no strobes or drum flashes, no color changes on the beat, slow sweeps
//  - glows that follow the music swell slowly instead of pulsing with every hit
//  - the view is never bumped
// Every effect module reads `comfort.on` (or `calmRate`) where it would flash, snap or pulse.

export const comfort = { on: false }

const CALM_RATE = 1 // per second: the fastest a glow may follow the music

export function setComfort(on: boolean) {
  comfort.on = on
}

// How fast (per second) a level may follow the music: as given, or slowed right down in calm
// mode, so a beat becomes a slow swell.
export function calmRate(rate: number): number {
  return comfort.on ? Math.min(rate, CALM_RATE) : rate
}
