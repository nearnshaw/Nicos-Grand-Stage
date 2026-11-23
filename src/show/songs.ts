import { TRACK_FINGERPRINTS, TrackFingerprint } from './trackFingerprints'

// The set list. All times are positions in the backing-track FILE (owner's rule: markers follow the
// file's own clock, count-ins and leading silence included), so a marker at 1:09 fires when the file
// reaches 1:09. The kickoff detector maps the moment it recognises back onto that clock.
// Kickoff fingerprints come from songs/backing-tracks via tools/analyze-tracks.py.
// Songs without their own timeline yet get one opening look (see design/gdd.md).

export type SongMarker = {
  at: number // seconds into the file
  label: string
  effects: string[] // full set of active effects from this moment (ids from effects.ts)
}

export type Song = {
  id: string
  title: string
  fingerprint: TrackFingerprint
  end: number // seconds into the file of the last sound
  markers: SongMarker[] // sorted by `at`; the first one (at 0) is the song's opening look
  beat?: { bpm: number; first: number } // tempo and the file time of a downbeat, when known
}

function song(id: string, title: string, file: string, markers: SongMarker[], beat?: Song['beat']): Song {
  const fingerprint = TRACK_FINGERPRINTS[file]
  if (fingerprint === undefined) throw new Error(`No fingerprint for "${file}": re-run tools/analyze-tracks.py`)
  return { id, title, fingerprint, end: fingerprint.musicStart + fingerprint.duration, markers, beat }
}

const OPENING: SongMarker[] = [{ at: 0, label: 'Start', effects: ['sky-sunset'] }]

const m = (min: number, sec: number) => min * 60 + sec

// Chan Chan: driving a desert road; a storm builds, the road stops and starts, the sun comes back.
const CHAN_CHAN: SongMarker[] = [
  { at: 0, label: 'Desert road', effects: ['sky-desert', 'desert', 'road-moving'] },
  { at: m(1, 9), label: 'Clouds, distant thunder', effects: ['sky-clouds', 'desert', 'road-moving', 'distant-thunder'] },
  { at: m(1, 42), label: 'Storm', effects: ['sky-storm', 'desert', 'road-moving', 'lightning', 'wind'] },
  { at: m(2, 9), label: 'Road stops', effects: ['sky-storm', 'desert', 'lightning', 'wind'] },
  { at: m(3, 22), label: 'Road moves', effects: ['sky-storm', 'desert', 'road-moving', 'lightning', 'wind'] },
  { at: m(3, 58), label: 'Road stops', effects: ['sky-storm', 'desert', 'lightning', 'wind'] },
  { at: m(4, 16), label: 'Sun comes out', effects: ['sky-desert', 'desert', 'road-moving'] },
  { at: m(4, 50), label: 'Storm again', effects: ['sky-storm', 'desert', 'road-moving', 'lightning', 'wind'] }
]
// Measured from the file (librosa): the count-in clicks run at 118.0 BPM; the best constant grid over
// the music is 118.5 BPM with a beat at 0:19.79, where the music starts.
const CHAN_CHAN_BEAT = { bpm: 118.5, first: 19.787 }

// Eucalidian Membrane: a chill opening drifting forward; fog and the corridor at 0:48; the tesseract
// arrives with the threat at 2:14 (owner: not before); a 5/4 breakdown of floating shapes at 2:42 that
// climaxes at 3:20; a suspended moment at 3:44; then it fades away.
// Owner's times, snapped to the measured change in the file where there is a clear one (all within
// 1 s); 2:42 and 3:20 are the owner's (the 5/4 builds in from ~2:39; 3:20 is a gradual climb).
const MEMBRANE_CHAOS = ['sky-tessellate', 'tunnel', 'forward', 'hypercubes', 'polyhedra', 'climax']
const EUCALIDIAN_MEMBRANE: SongMarker[] = [
  { at: 0, label: 'Chill, drifting forward', effects: ['sky-membrane', 'forward'] },
  { at: m(0, 48.15), label: 'Mist, motes hang still', effects: ['sky-mist', 'tunnel', 'motes'] },
  { at: m(1, 32.85), label: 'Forward again, clearer', effects: ['sky-membrane', 'tunnel', 'forward'] },
  { at: m(2, 14.4), label: 'Threatening riffs', effects: ['sky-threat', 'tunnel', 'forward', 'hypercubes'] },
  { at: m(2, 42), label: '5/4 breakdown, floating shapes', effects: ['sky-prism', 'tunnel', 'hypercubes', 'polyhedra'] },
  { at: m(3, 20), label: 'Climax of weirdness', effects: MEMBRANE_CHAOS },
  { at: m(3, 43.75), label: 'Suspended, idly turning', effects: ['sky-stillness', ...MEMBRANE_CHAOS.slice(1), 'suspend'] },
  { at: m(3, 55.85), label: 'Chaos returns', effects: MEMBRANE_CHAOS },
  { at: m(4, 32.95), label: 'Still, fading away', effects: ['sky-void', 'tunnel', 'hypercubes', 'polyhedra', 'motes', 'dissolve'] }
]
// Measured from the file (librosa): a steady 100.0 BPM from start to end, with a beat at 0.04 s.
// 4/4 until ~2:39; the riff then switches to 5/4 (bars of 3.0 s) until ~3:44, and again 3:55-4:30.
const EUCALIDIAN_MEMBRANE_BEAT = { bpm: 100, first: 0.04 }

// Pause for a Little While: an over-the-top opening (color-storm sky, spotlights dancing); at 0:28 a
// complete change to a calm sunset with red snow; more momentum at 2:14; calm at 2:40; build-ups at
// 2:54 and 3:20 where the snow floats up, each resolving to calm; the frenzy returns at 3:33.
// Owner's times; 0:28 and 3:33 snapped to the measured change in the file (0:28.5, 3:33.5).
const PAUSE_FRENZY = ['sky-frenzy', 'spots-dance']
const PAUSE_CALM = ['sky-dusk', 'embers-fall']
const PAUSE_BUILD = ['sky-dusk-rise', 'embers-rise']
const PAUSE_FOR_A_LITTLE_WHILE: SongMarker[] = [
  { at: 0, label: 'Upbeat frenzy', effects: PAUSE_FRENZY },
  { at: m(0, 28.5), label: 'Calm sunset, red snow', effects: PAUSE_CALM },
  { at: m(2, 14), label: 'More momentum forward', effects: ['sky-dusk-flow', 'embers-fall', 'embers-drift'] },
  { at: m(2, 40), label: 'Calm again', effects: PAUSE_CALM },
  { at: m(2, 54), label: 'Build-up, snow floats up', effects: PAUSE_BUILD },
  { at: m(3, 6), label: 'Resolves, calm', effects: PAUSE_CALM },
  { at: m(3, 20), label: 'Build-up again', effects: PAUSE_BUILD },
  { at: m(3, 33.5), label: 'Frenzy returns', effects: PAUSE_FRENZY }
]
// Measured from the file (librosa): a steady 143.6 BPM from start to end, with a beat at 0.09 s.
const PAUSE_FOR_A_LITTLE_WHILE_BEAT = { bpm: 143.55, first: 0.093 }

// Order: the numbered files first, then alphabetical. TBD: the real running order.
export const SONGS: Song[] = [
  song('demasiado', 'Demasiado', '1 - Demasiado-backing-track-remake.mp3', OPENING),
  song('5-anos-despues', '5 años después', '3 - 5 años despues - backing.wav', OPENING),
  song('tossa-de-mar', 'Tossa de Mar', '5 -Tossa de Mar.wav', OPENING),
  song('base-impro', 'Base impro', 'base-impro.mp3', OPENING),
  song('bossa-super-nova-2', 'Bossa Super Nova 2', 'bossa-super-nova-2-BACKING.mp3', OPENING),
  song('chan-chan', 'Chan Chan', 'ChanChanRemake ( c arreglos)-1.mp3', CHAN_CHAN, CHAN_CHAN_BEAT),
  song('eucalidian-membrane', 'Eucalidian Membrane', 'eucalidian-membrane.mp3', EUCALIDIAN_MEMBRANE, EUCALIDIAN_MEMBRANE_BEAT),
  song('how-deep-is-your-love', 'How Deep Is Your Love', 'how-deep-is-your-love-SLOW-SHORT.mp3', OPENING),
  song('luna-roja', 'Luna roja', 'luna roja.mp3', OPENING),
  song('pause-for-a-little-while', 'Pause for a Little While', 'pause-for-a-little-while-BACKING.mp3', PAUSE_FOR_A_LITTLE_WHILE, PAUSE_FOR_A_LITTLE_WHILE_BEAT),
  song('resistiendo', 'Resistiendo', 'resistiendo-remake-2024(shorter).mp3', OPENING),
  song('veiled-incantations', 'Veiled Incantations', 'Veiled Incantations backing (shorter).mp3', OPENING),
  song('vista-desde-arriba', 'Vista desde arriba', 'vista desde arriba.mp3', OPENING),
  song('you-were-already-there', 'You Were Already There', 'you-were-already-there-BACKING.mp3', OPENING)
]
