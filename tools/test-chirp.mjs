// Runs the scene's chirp detector over frames written by tools/test-chirp.py.
// Usage: node tools/test-chirp.mjs <compiled chirp.js> <frames.json> [true chirp start, seconds]
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const { hearChirp, chirpDebug } = await import(pathToFileURL(process.argv[2]).href)
const frames = JSON.parse(readFileSync(process.argv[3], 'utf8'))
const truth = process.argv[4] === undefined ? null : Number(process.argv[4])
let hits = 0
for (const f of frames) {
  const hit = hearChirp(f.t, f.bands)
  if (!hit) continue
  hits += 1
  const error = truth === null ? '' : `, error ${((hit.start - truth) * 1000).toFixed(0)} ms`
  console.log(`HIT at ${f.t.toFixed(3)}s: ${chirpDebug.lastHit}, chirp start ${hit.start.toFixed(3)}s${error}`)
}
console.log(`${hits} hit(s) in ${frames.length} frames`)
