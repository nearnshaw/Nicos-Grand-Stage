import { RGB } from '../skyReactive'

// 5 años después: the colors shared by its city lights, sunburst and ripples, section by section.
// The grooves' palettes match the oil blobs' (liquid.ts).

export const ANOS = {
  // A city at night seen through the rain: sodium lamps, cool windows, a tail light, a green light.
  city: [
    [1, 0.62, 0.25],
    [0.75, 0.85, 1],
    [1, 0.7, 0.35],
    [1, 0.22, 0.15],
    [0.55, 0.7, 1],
    [0.3, 0.9, 0.7]
  ] as RGB[],
  warm: [
    [1, 0.6, 0.25],
    [1, 0.45, 0.3],
    [1, 0.75, 0.45],
    [0.95, 0.4, 0.5],
    [1, 0.85, 0.6]
  ] as RGB[],
  dark: [
    [0.8, 0.08, 0.5],
    [0.5, 0.1, 0.8],
    [1, 0.5, 0.1]
  ] as RGB[],
  seventies: [
    [1, 0.42, 0.08],
    [0.95, 0.72, 0.1],
    [0.95, 0.1, 0.55],
    [0.05, 0.65, 0.6],
    [0.55, 0.12, 0.6],
    [0.55, 0.65, 0.1]
  ] as RGB[],
  hot: [
    [1, 0.25, 0.05],
    [1, 0.12, 0.45],
    [1, 0.7, 0.05],
    [0.6, 0.1, 0.9],
    [1, 0.5, 0]
  ] as RGB[],
  sickly: [
    [0.35, 0.55, 0.25],
    [0.4, 0.3, 0.55],
    [0.25, 0.45, 0.5],
    [0.6, 0.55, 0.3],
    [0.5, 0.25, 0.35]
  ] as RGB[],
  acid: [
    [0.5, 1, 0.05],
    [1, 0.05, 0.75],
    [0.1, 0.35, 1],
    [1, 0.45, 0],
    [0, 1, 0.9]
  ] as RGB[],
  // The dissonant groove's two colors, the sky's own (acid green against magenta): the blobs and
  // spots already clash in five, so the other layers hold to these (owner: too much color).
  duo: [
    [0.5, 1, 0.05],
    [1, 0.05, 0.75]
  ] as RGB[],
  gold: [
    [1, 0.82, 0.5],
    [1, 0.66, 0.3],
    [1, 0.92, 0.75],
    [0.7, 0.8, 1]
  ] as RGB[],
  dawn: [
    [1, 0.75, 0.6],
    [1, 0.85, 0.75],
    [0.8, 0.82, 1]
  ] as RGB[]
}

// A seeded random sequence, so every client lays its lights out the same way.
export function seededRandom(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}
