// The venue stands on a raised pier above the sea (owner, 2026-11-23: raised so the water has depth).
// Every height in the show modules is measured from the venue floor, so they add FLOOR_Y.
// The sea's surface sits near y 0; the land boxes (Venue Ground, Venue Terrace) top out at FLOOR_Y,
// and the Stage group in the editor is lifted by the same amount.

export const FLOOR_Y = 2

// The scene's extent in scene coordinates (base parcel -21,-6 at 0,0): 18×16 parcels, from parcel
// x -26 to -9 and y -6 to 9 (owner, 2026-11-27: grown to the north and the sides, so the trees
// around the scene sit further away and the sea reaches further). The "Sea" Water Plane covers it.
export const SCENE_BOUNDS = { x0: -80, x1: 208, z0: 0, z1: 256 }
