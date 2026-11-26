import { TRACK_FINGERPRINTS, TrackFingerprint } from './trackFingerprints'

// The set list. All times are positions in the backing-track FILE (owner's rule: markers follow the
// file's own clock, count-ins and leading silence included), so a marker at 1:09 fires when the file
// reaches 1:09. The kickoff detector maps the moment it recognises back onto that clock.
// "The file" is the ORIGINAL in songs/backing-tracks. The copies played live (songs/with-chirp) start
// with a 1.5 s sync chirp lead-in that the song runner absorbs, so a time read off a chirped file
// needs 1.5 s subtracted before it goes here (design/sync-chirp.md).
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
  // Tempo and the file time of a downbeat, when known. `snare`: where the moon flares on the snare.
  // Unset = Luna Roja's measured places in its 8-beat bar; 'live' = on the snare hits heard in the stream.
  beat?: { bpm: number; first: number; snare?: 'live' }
}

// While a song is armed (and through the chirp's lead-in) only the scenery of its opening look
// shows: see sceneryOf in effects.ts. Everything else starts with the song.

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

// Pause for a Little While: an over-the-top opening (color-storm sky, spotlights dancing) that starts
// on the music's first hit at 0:01.7 (owner, 2026-11-25: not before; the file opens with silence);
// the spotlights go out on the frenzy's last hit at 0:28.1 (owner: no lingering lights); at 0:28 a
// complete change to a calm sunset with red snow; more momentum at 2:14; calm at 2:40; build-ups at
// 2:54 and 3:20 where the snow floats up, each resolving to calm; the frenzy returns at 3:33.
// Owner's times; 0:28 and 3:33 snapped to the measured change in the file (0:28.5, 3:33.5).
const PAUSE_FRENZY = ['sky-frenzy', 'spots-dance']
const PAUSE_CALM = ['sky-dusk', 'embers-fall']
const PAUSE_BUILD = ['sky-dusk-rise', 'embers-rise']
const PAUSE_FOR_A_LITTLE_WHILE: SongMarker[] = [
  { at: 0, label: 'Waiting for the first hit', effects: ['sky-sunset'] },
  { at: m(0, 1.68), label: 'Upbeat frenzy', effects: PAUSE_FRENZY },
  { at: m(0, 28.08), label: 'Last hit: the spotlights go out', effects: ['sky-frenzy'] },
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

// Demasiado: heavy, epic rock in mixolydian. Soft opening with falling leaves; a huge riff at 0:17
// with flames, spotlights and monoliths slamming the ground on the beat (and the view bumped with
// them); double time at 0:48; more epic at 1:15, where the monoliths sink and a ringed planet rises; soft leaves again at 1:44; the riff returns at
// 2:10; riff B at 2:38 is four 4-bar build-ups, each crashing; the solo at 3:02; riff B bigger at
// 3:29; near-silence at 3:57; the final build at 4:10 lands on the last huge note at 4:14.
// Measured from the file (onset grid search): a steady 140.0 BPM with a downbeat at 0.07 s (the
// count-in clicks), so beat n is at 0.07 + n × 0.4286 s. Every marker sits on the beat where the
// change is heard, 0.02 s early so the new look is in place when the beat fires. Owner's times
// except: 1:43 → 1:44.2 (where the riff stops), 3:28 → 3:29.2 (the jump in the file, also the
// first crash of the bigger riff B). Riff B's crashes land on beats 8 + 16n (2:41, 2:48, 2:55,
// 3:01.8 and 3:36, 3:43, 3:50, 3:56.6).
const DEM_RIFF = ['sky-anthem', 'rock-riff', 'shake']
const DEM_SOFT = ['sky-autumn', 'leaves']
const DEMASIADO: SongMarker[] = [
  { at: 0, label: 'Soft, falling leaves', effects: DEM_SOFT },
  { at: m(0, 13.76), label: 'Strong build-up', effects: ['sky-rise', 'leaves', 'rock-build'] },
  { at: m(0, 17.19), label: 'The huge riff', effects: DEM_RIFF },
  { at: m(0, 44.62), label: 'Big build-up', effects: ['sky-rise', 'rock-build', 'shake'] },
  { at: m(0, 48.05), label: 'Double time', effects: ['sky-anthem-hot', 'rock-drive', 'shake'] },
  { at: m(1, 15.48), label: 'More epic, a planet rises', effects: ['sky-epic', 'rock-epic', 'planet', 'shake'] },
  { at: m(1, 44.19), label: 'Soft again, leaves', effects: DEM_SOFT },
  { at: m(2, 6.05), label: 'Build-up', effects: ['sky-rise', 'leaves', 'rock-build'] },
  { at: m(2, 10.34), label: 'The riff returns', effects: DEM_RIFF },
  { at: m(2, 36.05), label: 'Build-up', effects: ['sky-rise', 'rock-build', 'shake'] },
  { at: m(2, 37.76), label: 'Riff B: four build-ups', effects: ['sky-crimson', 'rock-riff-b', 'shake'] },
  { at: m(3, 1.76), label: 'Intense solo', effects: ['sky-solo', 'rock-solo', 'shake'] },
  { at: m(3, 29.19), label: 'Riff B, even bigger', effects: ['sky-crimson', 'rock-riff-b', 'rock-max', 'shake'] },
  { at: m(3, 57.05), label: 'Drums only, near silence', effects: ['sky-hush', 'rock-hush'] },
  { at: m(4, 10.34), label: 'Final build-up', effects: ['sky-rise', 'rock-build', 'rock-max', 'shake'] },
  { at: m(4, 13.76), label: 'The final note', effects: ['sky-blaze', 'rock-finale', 'rock-max', 'shake'] },
  { at: m(4, 15.5), label: 'Afterglow', effects: ['sky-afterglow'] }
]
const DEMASIADO_BEAT = { bpm: 140, first: 0.07 }

// Luna Roja: romantic, Santana-ish. A cozy sunset over the sea with falling leaves (no sun disc: the
// light comes from where the moon will rise, so the water shines toward it); the guitar comes in at
// 0:24 and a red moon starts rising beyond the sea behind the stage's right side, clear of the
// horizon by 1:32; a soft interlude at 1:48 with lights drifting up from the sea; upbeat at 2:14,
// night falling over its first 4 bars with the stars coming out, the sky following the music, two
// yellow spotlights pulsing with the bass and the moon flaring on the snare; the super hard riff at 4:22
// is the interlude on fire (same sky layout burning, sparks instead of lights, flames, spots, a
// blazing moon); silence at 5:00, soft drums at 5:13 building slowly; fading out from 6:20 while
// the moon sets back into the sea, over by 7:00.
// Measured from the file (librosa): a steady 150.0 BPM with a beat at 0.083 s; the bar is 8 beats
// (kicks on beats 1 and 6), so bars start at 0.083 + 3.2 n s. Markers sit 0.02 s before the beat
// where the change is heard. Owner's times except: 1:48 → 1:48.9 and 2:14 → 2:14.5 (the bar where
// the drums change in the file), 4:22 → 4:22.5 (the bar line), 5:00 → 5:01.3 (just after the last
// hit, at 5:00.9), 5:13 → 5:13.7 (the first soft drum hit). The guitar is live, so 0:24 is the
// owner's time snapped to the nearest beat.
const LUNA_ROJA: SongMarker[] = [
  { at: 0, label: 'Cozy sunset, falling leaves', effects: ['sky-luna-sunset', 'sea', 'moon-light', 'leaves'] },
  { at: m(0, 24.06), label: 'Guitar: the red moon starts rising', effects: ['sky-luna-moonrise', 'sea', 'moon-light', 'leaves', 'moon'] },
  { at: m(1, 32.06), label: 'The moon is up', effects: ['sky-luna-moonrise', 'sea', 'moon-light', 'moon'] },
  { at: m(1, 48.86), label: 'Soft interlude, lights from the sea', effects: ['sky-luna-interlude', 'sea', 'moon-light', 'moon', 'sea-lanterns'] },
  { at: m(2, 14.46), label: 'Upbeat: night falls, yellow spots', effects: ['sky-luna-groove', 'sea', 'moon-light', 'moon', 'moon-pulse', 'luna-spots'] },
  {
    at: m(4, 22.46),
    label: 'Super hard riff: the interlude on fire',
    effects: ['sky-luna-blaze', 'sea', 'moon-light', 'moon', 'moon-pulse', 'moon-blaze', 'sea-sparks', 'rock-luna']
  },
  { at: m(5, 1.26), label: 'Silence', effects: ['sky-luna-hush', 'sea', 'moon-light', 'moon'] },
  { at: m(5, 13.66), label: 'Soft drums, slowly building', effects: ['sky-luna-swell', 'sea', 'moon-light', 'moon', 'moon-pulse', 'sea-lanterns'] },
  { at: m(6, 20.06), label: 'Fading out, the moon sets', effects: ['sky-luna-fade', 'sea', 'moon-light', 'moon', 'moon-set'] }
]
const LUNA_ROJA_BEAT = { bpm: 150, first: 0.083 }

// How Deep Is Your Love: played right after Luna Roja, on the same moonlit sea (owner: keep the moon
// and the stars). Very soft night; something subtle when the live guitar comes in at 0:22; leaves
// fall in each breeze part (0:42, 1:42, 2:42); verses calm, choruses warm and follow the music with
// the yellow spots. From 2:42 the guitar is distorted and it keeps getting more intense: three small
// build-ups (the moon swells) land on highlights at 3:25, 3:58 and 4:30, each leaving more behind
// (the moon blazing, then the fire sparks); the fade starts at 4:35 and the moon stays out.
// Measured from the file (onset grid search): a steady 95.865 BPM with a beat at 0.04 s, 4/4 with
// kicks on beats 1 and 3 and the snare on 2 and 4, so bars start at 0.04 + 2.5035 n s. Markers sit
// 0.02 s before the bar line nearest the owner's time, where the measured change is; 1:56 and 2:56
// → 1:57.7 and 2:57.8 (the verse starts six bars into the breeze part, as at 0:42 → 0:57.6). The
// guitar is live, so 0:22 is the nearest bar line. The build-ups are two bars long.
// The moon flares on the snare hits heard in the stream (owner: fixed places on beats 2 and 4 landed
// at unexpected beats); measured on the file, the crack band picks out beats 2 and 4, ~2 hits a bar.
const HDIYL_BASE = ['sea', 'moon-light', 'moon', 'moon-up']
const HDIYL_INTENSE = [...HDIYL_BASE, 'luna-spots', 'moon-pulse']
const HOW_DEEP_IS_YOUR_LOVE: SongMarker[] = [
  { at: 0, label: 'Very soft, moonlit night', effects: ['sky-hdiyl-night', ...HDIYL_BASE] },
  { at: m(0, 22.55), label: 'Guitar: lights drift up from the sea', effects: ['sky-hdiyl-glow', ...HDIYL_BASE, 'sea-lanterns'] },
  { at: m(0, 42.58), label: 'Breeze part, leaves fall', effects: ['sky-hdiyl-breeze', ...HDIYL_BASE, 'leaves'] },
  { at: m(0, 57.6), label: 'Verse', effects: ['sky-hdiyl-verse', ...HDIYL_BASE, 'sea-lanterns'] },
  { at: m(1, 22.64), label: 'Chorus', effects: ['sky-hdiyl-chorus', ...HDIYL_INTENSE] },
  { at: m(1, 42.66), label: 'Breeze part, leaves fall', effects: ['sky-hdiyl-breeze', ...HDIYL_BASE, 'leaves'] },
  { at: m(1, 57.69), label: 'Verse', effects: ['sky-hdiyl-verse', ...HDIYL_BASE, 'sea-lanterns'] },
  { at: m(2, 22.72), label: 'Chorus', effects: ['sky-hdiyl-chorus', ...HDIYL_INTENSE] },
  { at: m(2, 42.75), label: 'Breeze part, distorted: leaves, more intense', effects: ['sky-hdiyl-surge', ...HDIYL_INTENSE, 'leaves'] },
  { at: m(2, 57.77), label: 'Intense from here on', effects: ['sky-hdiyl-surge', ...HDIYL_INTENSE, 'sea-lanterns'] },
  { at: m(3, 20.3), label: 'Build-up 1', effects: ['sky-hdiyl-build', ...HDIYL_INTENSE, 'moon-swell', 'sea-lanterns'] },
  { at: m(3, 25.31), label: 'Highlight 1', effects: ['sky-luna-blaze', ...HDIYL_INTENSE, 'moon-blaze', 'sea-sparks'] },
  { at: m(3, 30.32), label: 'Intense, the moon blazing', effects: ['sky-hdiyl-surge', ...HDIYL_INTENSE, 'moon-blaze', 'sea-lanterns'] },
  { at: m(3, 52.85), label: 'Build-up 2', effects: ['sky-hdiyl-build', ...HDIYL_INTENSE, 'moon-blaze', 'moon-swell', 'sea-lanterns'] },
  { at: m(3, 57.85), label: 'Highlight 2', effects: ['sky-luna-blaze', ...HDIYL_INTENSE, 'moon-blaze', 'sea-sparks'] },
  { at: m(4, 2.86), label: 'More intense, fire sparks', effects: ['sky-hdiyl-surge', ...HDIYL_INTENSE, 'moon-blaze', 'sea-sparks'] },
  { at: m(4, 25.39), label: 'Build-up 3', effects: ['sky-hdiyl-build', ...HDIYL_INTENSE, 'moon-blaze', 'moon-swell', 'sea-sparks'] },
  { at: m(4, 30.4), label: 'Highlight 3, leaves', effects: ['sky-luna-blaze', ...HDIYL_INTENSE, 'moon-blaze', 'sea-sparks', 'leaves'] },
  { at: m(4, 35.41), label: 'Fade out, the moon stays', effects: ['sky-luna-fade', ...HDIYL_BASE, 'leaves'] }
]
const HOW_DEEP_IS_YOUR_LOVE_BEAT = { bpm: 95.865, first: 0.04, snare: 'live' as const }

// Resistiendo: a long, slow, menacing build; something lurks in the dark, waiting to attack. Eyes
// open in the dark around the venue during the guitar's tic-toc; the bass riff from 1:10 (there to
// the end) is a heartbeat glowing in cracks in the ground, and brings in a giant pendulum swinging
// on the tic-toc over the crowd; distorted guitars at 2:02 turn the eyes red; the drums at 2:20 raise tentacles around the venue a
// step every loop, each loop's fill landing on a recoil and a flash; quiet at 3:12, the tic-toc back,
// tentacle tips and eyes creeping closer loop by loop; the climax at 4:39.6 is the attack: a colossal
// eye opens in the sky behind the stage (over the fill bar before it), looks at each player and
// sweeps the crowd with lasers on the synth while the tentacles thrash; the drums die at 5:49.4 and
// the eye closes, leaving the bass in the veins and a dim drone.
// Measured from the file (onset grid search): a steady 110.0 BPM with a beat at 0.355 s, so beat n
// is at 0.355 + n × 0.5455 s. The sections are 32-beat loops of the riff from beat 128 (1:10.17).
// Markers sit 0.02 s before the beat where the change is heard; every owner time is within 1 s of
// one except the drums dying out: owner 5:59, measured 5:49.4 (beat 640, where the drums stop in
// the file). 0:44 (beat 80, a new layer) and 6:06.9 (beat 672, the fade) are agent picks; the
// climax's fill bar starts at 4:37.4 (beat 508, owner 4:38) and the climax lands on beat 512.
// Round 2 (owner): the pendulum comes in with the bass riff at 1:10; the drum lights respond to the
// kick and snare in the loud sections (strongest in each loop's fills); walls keep everyone on the
// pier for the whole song, so nobody walks out to the eyes and tentacles.
const RESIST_BASE = ['venue-walls', 'veins']
const RESIST_LURK = [...RESIST_BASE, 'pendulum']
const RESISTIENDO: SongMarker[] = [
  { at: 0, label: 'Darkness', effects: ['sky-resist-dark', 'venue-walls'] },
  { at: m(0, 43.97), label: 'Eyes open in the dark', effects: ['sky-resist-dark', 'venue-walls', 'eyes-few'] },
  { at: m(1, 10.15), label: 'Bass riff: heartbeat, the pendulum comes in', effects: ['sky-resist-riff', ...RESIST_LURK, 'eyes-few'] },
  { at: m(1, 45.06), label: 'Slightly louder, more eyes', effects: ['sky-resist-swell', ...RESIST_LURK, 'eyes-many'] },
  { at: m(2, 2.52), label: 'Distorted guitars: the eyes turn red', effects: ['sky-resist-distort', ...RESIST_LURK, 'eyes-many', 'eyes-red'] },
  {
    at: m(2, 19.97),
    label: 'Drums: tentacles rise every loop, drum lights',
    effects: ['sky-resist-drums', ...RESIST_LURK, 'eyes-many', 'eyes-red', 'tentacles-rise', 'fill-lights']
  },
  {
    at: m(3, 12.34),
    label: 'Quiet: the tic-toc again',
    effects: ['sky-resist-hush', ...RESIST_LURK, 'eyes-few', 'eyes-red', 'eyes-creep', 'tentacles-lurk']
  },
  {
    at: m(3, 29.79),
    label: 'Restrained, climbing every loop',
    effects: ['sky-resist-creep', ...RESIST_LURK, 'eyes-many', 'eyes-red', 'eyes-creep', 'tentacles-lurk']
  },
  {
    at: m(4, 37.43),
    label: 'Fill: the eye opens',
    effects: ['sky-resist-wake', ...RESIST_BASE, 'eyes-swarm', 'eyes-red', 'eyes-creep', 'tentacles-lurk', 'the-eye', 'fill-lights']
  },
  {
    at: m(4, 39.61),
    label: 'Climax: the attack',
    effects: ['sky-resist-attack', ...RESIST_BASE, 'eyes-swarm', 'eyes-red', 'eyes-creep', 'tentacles-thrash', 'the-eye', 'eye-lasers', 'fill-lights']
  },
  { at: m(5, 49.43), label: 'Drums die: the bass alone, the eye closes', effects: ['sky-resist-drone', ...RESIST_BASE, 'eyes-few', 'eyes-red'] },
  { at: m(6, 6.88), label: 'Fading, the last eyes close', effects: ['sky-resist-drone', ...RESIST_BASE] }
]
const RESISTIENDO_BEAT = { bpm: 110, first: 0.355 }

// 5 años después: five years later. A sad night in the rain (piano, bluesy guitar); drums and bass
// come in gently at 0:32 and the rain eases, gone by 1:04 as it builds; the funky bass break at 1:36
// leaves one oil blob swelling in the dark; the 70s fuzz groove at 1:47 fills the sky with a liquid
// light show and the spots sway; heavier and funkier at 2:29; the dissonant jazz at 3:01 knocks the
// blobs apart at random; the dissonant groove at 3:33 puts them back on the beat in clashing colors,
// building; the sad melody returns at 4:58 with heavy rain lit gold and slow sweeps into it; the fade
// at 6:02 brings the dawn as the rain stops.
// Measured from the file (onset grid search): a steady 90.0 BPM in 4/4 from start to end, beat at
// 0.035 s, so bars start at 0.035 + 2.667 n s (kick on 1 and 3; the snare on 3 until 1:36, on 2 and 4
// in the grooves). Every owner time is a bar line; markers sit 0.02 s before it. The drums actually
// come in at 0:32.0 (owner 0:31, a pickup at 0:31.4), the groove at 1:46.7 (owner 1:47) and the
// return at 4:58.7. 1:04 (bar 24, the build getting louder) and 6:21.4 (the rain stops) are agent
// picks. The jazz section's drums are free, so nothing in it is locked to the beat.
const ANOS_DESPUES: SongMarker[] = [
  { at: 0, label: 'Sad piano and blues guitar: night rain', effects: ['sky-anos-rain', 'rain-soft'] },
  { at: m(0, 32.02), label: 'Drums and bass, gently: the rain eases', effects: ['sky-anos-drift', 'rain-light'] },
  { at: m(1, 4.02), label: 'Building: the rain stops, a warm glow', effects: ['sky-anos-clearing'] },
  { at: m(1, 36.02), label: 'Funky bass: one blob in the dark', effects: ['sky-anos-funk', 'liquid-lone'] },
  { at: m(1, 46.68), label: '70s fuzz groove: liquid light show', effects: ['sky-anos-70s', 'liquid-groove', 'spots-groove'] },
  { at: m(2, 29.35), label: 'Heavier and funkier', effects: ['sky-anos-heavy', 'liquid-heavy', 'spots-funk'] },
  { at: m(3, 1.35), label: 'Dissonant jazz: everything comes apart', effects: ['sky-anos-jazz', 'liquid-scatter'] },
  { at: m(3, 33.35), label: 'Dissonant groove, building', effects: ['sky-anos-clash', 'liquid-clash', 'spots-clash'] },
  { at: m(4, 58.68), label: 'The sad melody returns: heavy rain, gold light', effects: ['sky-anos-return', 'rain-heavy', 'spots-sweep'] },
  { at: m(6, 2.68), label: 'Fading out: the rain eases, dawn comes', effects: ['sky-anos-dawn', 'rain-light'] },
  { at: m(6, 21.35), label: 'The rain stops', effects: ['sky-anos-dawn'] }
]
const ANOS_DESPUES_BEAT = { bpm: 90, first: 0.035 }

// Tossa de Mar: a sweet, romantic afternoon on the Costa Brava, all acoustic but the lead guitar in
// the second half. The open sea under a low sun that sinks through the song, the sun's glitter on
// the water, seagulls, gentle lights pulsing with the bass, golden dust in the light, and across the
// bay the old walled town on its headland. The main melody at 0:11; a teaser of melody B at 0:39;
// fuller at 1:06; the sunny interlude at 1:33 brings dolphins leaping along the pier; the lead solos
// at 2:00 (the glitter follows it); melody B at 2:28; distorted lead at 2:55 and 3:23 (everything
// burns hotter); at 3:50 the melody slows with no drums and time stretches (slow-motion gulls, the
// lights barely drifting, slower still toward the end); the outro at 4:23 sends it all off into the
// distance (a sailboat sails into the sun's path, the gulls and lights drift away to the sunset);
// at 4:50 the fade brings dusk and the lighthouse's lamp. Last sound 5:05.
// Measured from the file (onset grid search): a steady 140.0 BPM (felt as 70) with a beat at 4.28 s,
// 4/4, so bars start at 4.28 + 1.714 n s and every section is 16 bars (27.43 s). Every owner time
// is a section start: 0:11.14, 0:38.57, 1:05.99, 1:33.42, 2:00.85, 2:28.28, 2:55.71, 3:23.14, 3:50.57;
// markers sit 0.02 s before. The slow section is free time (33 s instead of 27.4); the outro comes
// back on the same grid at 4:23.55. 4:50 (owner "around 4:50") is bar 16 of the outro, 4:50.98.
const TOSSA_BASE = ['sea', 'sea-day', 'sun-low', 'tossa-coast']
const TOSSA_DE_MAR: SongMarker[] = [
  { at: 0, label: 'The sea in the afternoon sun', effects: ['sky-tossa-open', ...TOSSA_BASE, 'glitter-soft', 'sun-dust'] },
  { at: m(0, 11.12), label: 'Main melody: seagulls, gentle lights', effects: ['sky-tossa-melody', ...TOSSA_BASE, 'glitter-soft', 'sun-dust', 'gulls-few', 'orbs-soft'] },
  { at: m(0, 38.55), label: 'Melody B teaser', effects: ['sky-tossa-teaser', ...TOSSA_BASE, 'glitter-shine', 'sun-dust', 'gulls-few', 'orbs-warm'] },
  { at: m(1, 5.97), label: 'Main melody, more instruments', effects: ['sky-tossa-full', ...TOSSA_BASE, 'glitter-shine', 'sun-dust', 'gulls-few', 'orbs-warm'] },
  { at: m(1, 33.4), label: 'Sunny interlude: dolphins', effects: ['sky-tossa-sunny', ...TOSSA_BASE, 'glitter-shine', 'sun-dust', 'gulls-many', 'orbs-soft', 'dolphins'] },
  { at: m(2, 0.83), label: 'Lead guitar solo: the water sparkles with it', effects: ['sky-tossa-solo', ...TOSSA_BASE, 'glitter-solo', 'sun-dust', 'gulls-few', 'orbs-warm'] },
  { at: m(2, 28.26), label: 'Melody B, acoustic', effects: ['sky-tossa-b', ...TOSSA_BASE, 'glitter-shine', 'sun-dust', 'gulls-few', 'orbs-warm'] },
  { at: m(2, 55.69), label: 'Distorted lead over the main melody', effects: ['sky-tossa-blaze', ...TOSSA_BASE, 'glitter-blaze', 'sun-dust', 'gulls-many', 'orbs-blaze'] },
  { at: m(3, 23.12), label: 'Melody B, distorted lead', effects: ['sky-tossa-blaze-b', ...TOSSA_BASE, 'glitter-blaze', 'sun-dust', 'gulls-many', 'orbs-blaze'] },
  { at: m(3, 50.55), label: 'Super slow, no drums: time stretches', effects: ['sky-tossa-slow', ...TOSSA_BASE, 'glitter-soft', 'sun-dust-slow', 'gulls-slow', 'orbs-slow'] },
  { at: m(4, 23.53), label: 'Outro: off into the distance', effects: ['sky-tossa-outro', ...TOSSA_BASE, 'glitter-shine', 'sun-dust', 'gulls-away', 'orbs-away', 'sailboat'] },
  { at: m(4, 50.96), label: 'Fading: dusk, the lighthouse', effects: ['sky-tossa-fade', ...TOSSA_BASE, 'lighthouse', 'glitter-soft', 'orbs-away', 'sailboat'] }
]
const TOSSA_DE_MAR_BEAT = { bpm: 140, first: 4.28 }

// Schadenfreude: bizarre and over the top, a full sci-fi visitation. A chill opening on one clear,
// simple drum, with a far beacon blinking its pattern; the bass brings lights to the horizon; at 1:02
// the song's four notes light four colossal pillars behind the stage and the swung beat starts with
// the wobbling drones: eight saucers wobble in over the venue and beam down dancing aliens; the
// cheeky piano at 1:36 has the saucers hopping on the swing under a ring of alien writing; the synth
// solo at 2:08 goes properly bizarre (the saucers tumble through the sky, the aliens swap sizes and
// stretch, a wormhole opens, the sky turns into a painted cosmos); a held breath at 3:36; at 3:42
// the four notes again bring the mothership down, and the guitar solo is everything at once: two
// 18 m aliens dancing beside the stage, the saucers racing round the ship's beam, dancing
// spotlights; it winds down at 5:12, the opening drum returns at 5:20.8 and the aliens are beamed
// back up one by one.
// Measured from the file (onset grid search): the music starts on the file's first frame; a steady
// 120.0 BPM in 4/4 with a beat at 0.03 s, so bars start at 0.03 + 2 n s, and from 1:03 the off-beats
// are swung two thirds of the way through the beat (a triplet swing). The opening drum plays 3-3-2
// in eighths. Every owner time is a 16-bar boundary of that grid: 1:04.03 (the beat, after the notes),
// 1:36.03, 2:08.03, 3:44.03; markers sit 0.02 s before. The four notes: at 1:02 a pickup at 1:02.33
// then 1:03.03, 1:03.53, 1:04.03 (the drums come in under the second); at 3:42 four quick ones at
// 3:43.30, .53, .78 and 3:44.03 (measured from note onsets; less sure than the grid). Agent picks,
// each a measured change: 0:23.8 (the bass comes in), 2:40 and 3:12 (16-bar thirds of the synth
// solo: the low end thins out, then returns), 3:36 (the synth drops out), 4:16 and 4:48 (16-bar
// thirds of the guitar solo; stop-time hits from 4:50), 5:12 (the cymbals thin out), 5:20.8 (the
// opening drum pattern returns), 5:53.5 (the drums stop; last sound 6:04).
const SCHADEN_SOLO = ['mothership', 'giants', 'aliens-frenzy', 'saucers-frenzy', 'glyphs-halo', 'spots-dance', 'forward']
const SCHADENFREUDE: SongMarker[] = [
  { at: 0, label: 'Chill: a far beacon blinks with the drum', effects: ['sky-schaden-still', 'venue-walls', 'beacon'] },
  { at: m(0, 23.8), label: 'Bass: lights gather on the horizon', effects: ['sky-schaden-hum', 'venue-walls', 'beacon', 'saucers-far'] },
  { at: m(1, 2), label: 'The four notes: four pillars of light', effects: ['sky-schaden-signal', 'venue-walls', 'saucers-far', 'signal-notes'] },
  {
    at: m(1, 4.01),
    label: 'Swung beat, wobbling drones: saucers beam down the aliens',
    effects: ['sky-schaden-groove', 'venue-walls', 'saucers-hover', 'aliens-groove', 'spots-groove']
  },
  {
    at: m(1, 36.01),
    label: 'Cheeky piano: saucers hop, alien writing',
    effects: ['sky-schaden-cheeky', 'venue-walls', 'saucers-cheeky', 'aliens-cheeky', 'glyphs-ring', 'spots-groove']
  },
  {
    at: m(2, 8.01),
    label: 'Synth solo: it gets bizarre',
    effects: ['sky-schaden-warp', 'venue-walls', 'saucers-bizarre', 'aliens-bizarre', 'glyphs-scramble', 'wormhole', 'spots-funk']
  },
  {
    at: m(2, 40.01),
    label: 'Synth solo: the sky turns inside out',
    effects: ['sky-schaden-cosmos', 'venue-walls', 'saucers-bizarre', 'aliens-bizarre', 'glyphs-scramble', 'wormhole', 'spots-funk']
  },
  {
    at: m(3, 12.01),
    label: 'Synth solo: even weirder',
    effects: ['sky-schaden-cosmos', 'venue-walls', 'saucers-bizarre', 'aliens-bizarre', 'glyphs-scramble', 'wormhole', 'spots-clash', 'schaden-max']
  },
  { at: m(3, 36.01), label: 'Break: everything holds its breath', effects: ['sky-schaden-hush', 'venue-walls', 'saucers-hover', 'aliens-stare', 'wormhole'] },
  {
    at: m(3, 42),
    label: 'The four notes again: the mothership comes down',
    effects: ['sky-schaden-signal', 'venue-walls', 'saucers-hover', 'aliens-stare', 'wormhole', 'signal-notes', 'mothership']
  },
  { at: m(3, 44.01), label: 'Guitar solo: giants, the mothership, everything', effects: ['sky-schaden-blaze', 'venue-walls', ...SCHADEN_SOLO] },
  { at: m(4, 16.01), label: 'Guitar solo: the cosmos again, even bigger', effects: ['sky-schaden-cosmos', 'venue-walls', ...SCHADEN_SOLO, 'wormhole', 'schaden-max'] },
  { at: m(4, 48.01), label: 'Guitar solo: the final push', effects: ['sky-schaden-blaze', 'venue-walls', ...SCHADEN_SOLO, 'wormhole', 'schaden-max'] },
  {
    at: m(5, 12.01),
    label: 'Winding down: the mothership and the giants leave',
    effects: ['sky-schaden-groove', 'venue-walls', 'saucers-hover', 'aliens-groove', 'glyphs-ring', 'spots-groove']
  },
  { at: m(5, 20.8), label: 'The opening drum returns: the aliens are beamed up', effects: ['sky-schaden-hum', 'venue-walls', 'saucers-leave', 'aliens-leave', 'beacon'] },
  { at: m(5, 53.5), label: 'Fading: the beacon, alone again', effects: ['sky-schaden-still', 'venue-walls', 'beacon'] }
]
const SCHADENFREUDE_BEAT = { bpm: 120, first: 0.03 }

// Order: the numbered files first, then alphabetical. TBD: the real running order.
export const SONGS: Song[] = [
  song('demasiado', 'Demasiado', '1 - Demasiado-backing-track-remake.mp3', DEMASIADO, DEMASIADO_BEAT),
  song('5-anos-despues', '5 años después', '3 - 5 años despues - backing.wav', ANOS_DESPUES, ANOS_DESPUES_BEAT),
  song('tossa-de-mar', 'Tossa de Mar', '5 -Tossa de Mar.wav', TOSSA_DE_MAR, TOSSA_DE_MAR_BEAT),
  song('base-impro', 'Base impro', 'base-impro.mp3', OPENING),
  song('bossa-super-nova-2', 'Bossa Super Nova 2', 'bossa-super-nova-2-BACKING.mp3', OPENING),
  song('chan-chan', 'Chan Chan', 'ChanChanRemake ( c arreglos)-1.mp3', CHAN_CHAN, CHAN_CHAN_BEAT),
  song('eucalidian-membrane', 'Eucalidian Membrane', 'eucalidian-membrane.mp3', EUCALIDIAN_MEMBRANE, EUCALIDIAN_MEMBRANE_BEAT),
  song('how-deep-is-your-love', 'How Deep Is Your Love', 'how-deep-is-your-love-SLOW-SHORT.mp3', HOW_DEEP_IS_YOUR_LOVE, HOW_DEEP_IS_YOUR_LOVE_BEAT),
  song('luna-roja', 'Luna roja', 'luna roja.mp3', LUNA_ROJA, LUNA_ROJA_BEAT),
  song('pause-for-a-little-while', 'Pause for a Little While', 'pause-for-a-little-while-BACKING.mp3', PAUSE_FOR_A_LITTLE_WHILE, PAUSE_FOR_A_LITTLE_WHILE_BEAT),
  song('resistiendo', 'Resistiendo', 'resistiendo-remake-2024(shorter).mp3', RESISTIENDO, RESISTIENDO_BEAT),
  song('schadenfreude', 'Schadenfreude', 'Schadenfreude2.mp3', SCHADENFREUDE, SCHADENFREUDE_BEAT),
  song('veiled-incantations', 'Veiled Incantations', 'Veiled Incantations backing (shorter).mp3', OPENING),
  song('vista-desde-arriba', 'Vista desde arriba', 'vista desde arriba.mp3', OPENING),
  song('you-were-already-there', 'You Were Already There', 'you-were-already-there-BACKING.mp3', OPENING)
]
