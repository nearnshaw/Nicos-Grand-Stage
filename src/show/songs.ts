import { TRACK_FINGERPRINTS, TrackFingerprint } from './trackFingerprints'
import type { AvatarEmote, GuitarEmote } from '../performerEmote'
import type { GuitarId } from '../sceneWearables'

// The set list. All times are positions in the backing-track FILE (owner's rule: markers follow the
// file's own clock, count-ins and leading silence included), so a marker at 1:09 fires when the file
// reaches 1:09. The kickoff detector maps the moment it recognises back onto that clock.
// "The file" is the ORIGINAL in songs/backing-tracks. The copies played live (songs/with-chirp) start
// with a 1.5 s sync chirp lead-in that the song runner absorbs, so a time read off a chirped file
// needs 1.5 s subtracted before it goes here (design/sync-chirp.md).
// Kickoff fingerprints come from songs/backing-tracks via tools/analyze-tracks.py.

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
  // `loop`: the phrase the tentacles keep time with (beast.ts), `beats` long, starting `offset` beats
  // after a multiple of `beats`. Unset = 32-beat loops from beat 0, Resistiendo's riff.
  beat?: { bpm: number; first: number; snare?: 'live'; loop?: { beats: number; offset: number } }
  performer?: PerformerPart
}

// What the performer (NicoE) does in a song (show/performer.ts): the guitar they wear (null: none),
// put on when the song is armed (server/server.ts), and the emote of each part. File times, like
// the markers. A cue plays a guitar emote (`emote`), strums only on `hits` and stands still in
// between, or plays a built-in dance (`dance`); a cue with none of them stops the emote. `guitar`
// changes the guitar from that cue on (sent a second early, show/performer.ts).
// Owner (2026-12-12): while the live guitar is silent, no emote.
export type PerformerCue = {
  at: number
  label: string
  emote?: GuitarEmote
  hits?: number[]
  dance?: AvatarEmote
  guitar?: GuitarId | null
}
// `crowd`: file-time windows in which everyone else in the venue plays the same guitar emotes as
// air guitar (owner, 2026-12-19: Demasiado's later sections; never in other songs).
export type PerformerPart = { guitar: GuitarId | null; cues: PerformerCue[]; crowd?: [number, number][] }

// While a song is armed (and through the chirp's lead-in) only the scenery of its opening look
// shows: see sceneryOf in effects.ts. Everything else starts with the song.

function song(id: string, title: string, file: string, markers: SongMarker[], beat?: Song['beat'], performer?: PerformerPart): Song {
  const fingerprint = TRACK_FINGERPRINTS[file]
  if (fingerprint === undefined) throw new Error(`No fingerprint for "${file}": re-run tools/analyze-tracks.py`)
  return { id, title, fingerprint, end: fingerprint.musicStart + fingerprint.duration, markers, beat, performer }
}

const m = (min: number, sec: number) => min * 60 + sec

// Chan Chan: driving a desert road; a storm builds, the road stops and starts, the sun comes back.
// Under the sun, its rays fan out behind the stage, one band a ray (sunburst.ts 'desert'; agent
// pick, 2026-12-19). Owner, same day, on a first pass that also had rain, ripples on the road and a
// bolt on every "chan": no rings on the ground (they make no sense there); no raindrops (falling
// straight down, they broke the impression of driving); less lightning, only on the song's main
// accented beats as heard in the sound (lightning.ts); and the road stays still in the final storm.
const CHAN_STORM = ['sky-storm', 'desert', 'lightning', 'wind']
const CHAN_CHAN: SongMarker[] = [
  { at: 0, label: 'Desert road, the sun\'s rays', effects: ['sky-desert', 'desert', 'road-moving', 'sunburst-desert'] },
  { at: m(1, 9), label: 'Clouds, distant thunder', effects: ['sky-clouds', 'desert', 'road-moving', 'distant-thunder'] },
  { at: m(1, 42), label: 'Storm', effects: [...CHAN_STORM, 'road-moving'] },
  { at: m(2, 9), label: 'Road stops', effects: CHAN_STORM },
  { at: m(3, 22), label: 'Road moves', effects: [...CHAN_STORM, 'road-moving'] },
  { at: m(3, 58), label: 'Road stops', effects: CHAN_STORM },
  { at: m(4, 16), label: 'Sun comes out, the rays return', effects: ['sky-desert', 'desert', 'road-moving', 'sunburst-desert'] },
  { at: m(4, 50), label: 'Storm again, the road still', effects: CHAN_STORM }
]
// Measured from the file (librosa): the count-in clicks run at 118.0 BPM; the best constant grid over
// the music is 118.5 BPM with a beat at 0:19.79, where the music starts.
const CHAN_CHAN_BEAT = { bpm: 118.5, first: 19.787 }
// The performer (owner, 2026-12-12): Ibanez. The riff starts after 4 beats of the drums; in
// the stop-time part from 2:08 a strum on each "chan" and stillness in between; chill when the band
// comes back; nothing in the near-silence; the riff again when the main riff returns.
// Measured from the file: soft drums start at 0:02.07, 118 BPM in 4/4 (accent on each bar's 1), so
// after 4 beats the riff comes in on the second bar, 0:04.12, alone over the drums until the band at
// 0:19.79 (owner: "4 beats" first read as 4 beats after the band, which was much too late); the riff's last full hit is at 2:07.97; the band comes back at 3:23.12 (the 3:22 marker is a
// little early); its last chord at 3:57.55 rings into the near-silence (cut at 3:58, with the road);
// the main riff returns at 4:15.98. The chans are the hits that jump 10 dB or more above the
// sustained chord under the stop-time part (loudness peaks in 10 ms steps). Up to 2:52 they are
// clear: three or four hits each few bars. From 2:52 to 3:18 the backing gets busier and the list
// is the loudest hits only, a best guess to check against the song.
export const CHAN_CHAN_HITS = [
  128.23, 128.56, 129.37, 130.25, 135.12, 142.17, 143.18, 144.25, 149.46, 150.51, 151.14, 152.23,
  159.14, 160.19, 161.29, 162.16, 165.82, 166.31, 167.21, 170.37, 170.74, 171.08,
  // busier from here (best guess)
  172.68, 173.0, 173.75, 174.82, 176.8, 178.21, 179.19, 179.52, 179.83, 182.8, 183.38, 183.69,
  185.39, 188.54, 189.5, 193.72, 194.49, 194.86, 195.46, 196.25, 196.85, 197.16, 197.64, 198.33
]
const CHAN_CHAN_PERFORMER: PerformerPart = {
  guitar: 'ibanez',
  cues: [
    { at: 0, label: 'Waiting for the drums' },
    { at: m(0, 4.1), label: 'Riff, after 4 beats of drums', emote: 'riff' },
    { at: m(2, 8.1), label: 'Stop-time: a strum on each chan', hits: CHAN_CHAN_HITS },
    { at: m(3, 23.1), label: 'The band comes back: chill', emote: 'chill' },
    { at: m(3, 58), label: 'Near-silence: nothing' },
    { at: m(4, 15.96), label: 'The main riff returns', emote: 'riff' }
  ]
}

// Pause for a Little While: an over-the-top opening (color-storm sky, spotlights dancing) that starts
// on the music's first hit at 0:01.7 (owner, 2026-11-25: not before; the file opens with silence);
// the spotlights go out on the frenzy's last hit at 0:28.1 (owner: no lingering lights); at 0:28 a
// complete change to a calm sunset with red snow; more momentum at 2:14; calm at 2:40; build-ups at
// 2:54 and 3:20 where the snow floats up, each resolving to calm; the frenzy returns at 3:33.
// Owner's times; 0:28 and 3:33 snapped to the measured change in the file (0:28.5, 3:33.5).
// The contrast (owner, 2026-12-19: an over-the-top start and end against calm parts that should be
// very soothing; accentuate it). The frenzy piles everything on, all of it following the music and
// all of it gone at once on the last hit: a confetti storm gusting on the kick (confetti.ts), a
// sunburst in every color behind the stage (one band a ray), the horizon full of colored lights
// (one band each), rings bursting across the sky on kick and snare. The calm parts have one new
// thing, slow: an aurora beyond the stage that breathes with the music and never lands on a hit
// (aurora.ts); it drifts a little faster at 2:14 and stretches upward through each build-up.
// Round 2 (owner, 2026-12-19: the frenzy was a bit too much, the final section most of all; the
// lights a little less fast; the falling pieces a sprite and less colorful). The opening: the
// spotlights dance at two thirds of their speed, the confetti is warm sparkles, the sunburst
// changes color once a bar, the rings go out on the kick only, and the colored lights on the
// horizon are gone. The final section is tamer still: the spotlights at half speed, under half the
// confetti, a shorter warm sunburst, no rings.
const PAUSE_FRENZY = ['sky-frenzy', 'spots-dance-easy', 'confetti', 'sunburst-frenzy', 'rings-frenzy']
const PAUSE_FRENZY_END = ['sky-frenzy', 'spots-dance-slow', 'confetti-light', 'sunburst-frenzy-soft']
const PAUSE_CALM = ['sky-dusk', 'embers-fall', 'aurora-calm']
const PAUSE_BUILD = ['sky-dusk-rise', 'embers-rise', 'aurora-rise']
const PAUSE_FOR_A_LITTLE_WHILE: SongMarker[] = [
  { at: 0, label: 'Waiting for the first hit', effects: ['sky-sunset'] },
  { at: m(0, 1.68), label: 'Upbeat frenzy: confetti, sunburst, rings', effects: PAUSE_FRENZY },
  { at: m(0, 28.08), label: 'Last hit: everything goes out', effects: ['sky-frenzy'] },
  { at: m(0, 28.5), label: 'Calm sunset, red snow, a slow aurora', effects: PAUSE_CALM },
  { at: m(2, 14), label: 'More momentum forward', effects: ['sky-dusk-flow', 'embers-fall', 'embers-drift', 'aurora-flow'] },
  { at: m(2, 40), label: 'Calm again', effects: PAUSE_CALM },
  { at: m(2, 54), label: 'Build-up, snow floats up', effects: PAUSE_BUILD },
  { at: m(3, 6), label: 'Resolves, calm', effects: PAUSE_CALM },
  { at: m(3, 20), label: 'Build-up again', effects: PAUSE_BUILD },
  { at: m(3, 33.5), label: 'Frenzy returns, a little tamer', effects: PAUSE_FRENZY_END }
]
// Measured from the file (librosa): a steady 143.6 BPM from start to end, with a beat at 0.09 s.
const PAUSE_FOR_A_LITTLE_WHILE_BEAT = { bpm: 143.55, first: 0.093 }
// The performer (owner, 2026-12-12): Ibanez; the riff in the frenzy, nothing from the calm part
// until the guitar comes in at 0:40 with chill, the riff again when the frenzy returns. On the
// markers' times; 0:40 → 0:40.2, the nearest bar line (beat 96 at 0.093 + n × 0.418 s).
const PAUSE_FOR_A_LITTLE_WHILE_PERFORMER: PerformerPart = {
  guitar: 'ibanez',
  cues: [
    { at: 0, label: 'Waiting for the first hit' },
    { at: m(0, 1.68), label: 'Frenzy: riff', emote: 'riff' },
    { at: m(0, 28.5), label: 'Calm: guitar silent' },
    { at: m(0, 40.2), label: 'Guitar: chill', emote: 'chill' },
    { at: m(3, 33.5), label: 'Frenzy returns: riff', emote: 'riff' }
  ]
}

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
// Tentacles (salvaged from Resistiendo, owner 2026-11-27: later in the song). Agent calls: they rise
// with the solo, a step every 16 beats, thrash through the bigger riff B, sink to their tips in the
// near-silence, climb again in the final build, thrash on the final note and sink away in the
// afterglow. Their 16-beat loop starts on beat 8 of the grid (beat 8 + 16n), where riff B and the
// solo crash, so they coil through each phrase's last bar and recoil on its crash.
// Layers that follow the music (owner, 2026-12-19: the same treatment as 5 años después, with its
// own feel: the guitarist as an epic, heroic figure). Lighters held up in the crowd in the quiet
// passages and under the planet (lighters.ts); six giant guitar strings over the crowd, one band
// each, in the first riffs and again from the bigger riff B (strings.ts: owner liked them, for
// part of the song); wings of light behind the stage from riff B on, one band a feather
// (wings.ts); a pillar of light on the guitarist in the solo and on the final note
// (heroLight.ts). From the solo on, the audience plays air guitar with the performer (`crowd`).
const DEM_RIFF = ['sky-anthem', 'rock-riff', 'shake', 'strings-fire']
const DEM_SOFT = ['sky-autumn', 'leaves', 'lighters-warm']
const DEMASIADO: SongMarker[] = [
  { at: 0, label: 'Soft, falling leaves', effects: DEM_SOFT },
  { at: m(0, 13.76), label: 'Strong build-up', effects: ['sky-rise', 'leaves', 'rock-build', 'strings-fire'] },
  { at: m(0, 17.19), label: 'The huge riff', effects: DEM_RIFF },
  { at: m(0, 44.62), label: 'Big build-up', effects: ['sky-rise', 'rock-build', 'shake', 'strings-fire'] },
  { at: m(0, 48.05), label: 'Double time', effects: ['sky-anthem-hot', 'rock-drive', 'shake', 'strings-fire'] },
  { at: m(1, 15.48), label: 'More epic, a planet rises', effects: ['sky-epic', 'rock-epic', 'planet', 'shake', 'lighters-gold'] },
  { at: m(1, 44.19), label: 'Soft again, leaves', effects: DEM_SOFT },
  { at: m(2, 6.05), label: 'Build-up', effects: ['sky-rise', 'leaves', 'rock-build', 'lighters-warm'] },
  { at: m(2, 10.34), label: 'The riff returns', effects: DEM_RIFF },
  { at: m(2, 36.05), label: 'Build-up', effects: ['sky-rise', 'rock-build', 'shake', 'strings-fire'] },
  { at: m(2, 37.76), label: 'Riff B: four build-ups, wings unfurl', effects: ['sky-crimson', 'rock-riff-b', 'shake', 'wings-crimson'] },
  {
    at: m(3, 1.76),
    label: 'Intense solo: tentacles rise, a pillar of light',
    effects: ['sky-solo', 'rock-solo', 'shake', 'tentacles-rise', 'wings-electric', 'hero-electric']
  },
  {
    at: m(3, 29.19),
    label: 'Riff B, even bigger: tentacles thrash',
    effects: ['sky-crimson', 'rock-riff-b', 'rock-max', 'shake', 'tentacles-thrash', 'wings-crimson', 'strings-crimson']
  },
  { at: m(3, 57.05), label: 'Drums only, near silence: tentacles lurk', effects: ['sky-hush', 'rock-hush', 'tentacles-lurk', 'lighters-ember'] },
  { at: m(4, 10.34), label: 'Final build-up', effects: ['sky-rise', 'rock-build', 'rock-max', 'shake', 'tentacles-rise', 'strings-fire', 'wings-fire'] },
  {
    at: m(4, 13.76),
    label: 'The final note',
    effects: ['sky-blaze', 'rock-finale', 'rock-max', 'shake', 'tentacles-thrash', 'strings-blaze', 'wings-blaze', 'hero-blaze']
  },
  { at: m(4, 15.5), label: 'Afterglow', effects: ['sky-afterglow'] }
]
const DEMASIADO_BEAT = { bpm: 140, first: 0.07, loop: { beats: 16, offset: 8 } }
// The performer (owner, 2026-12-12): Samick. Chill from 0:04, riff when riff A starts (0:17.19), strum on the big build-up
// 0:44, solo in double time 0:48, shred in the epic part 1:15, chill in the soft part 1:44, solo
// 2:05, riff 2:10; in riff B the riff over each build-up and the solo in the rests between them;
// the solo between both riff Bs; the end at 4:15.
// Times on the grid (beat n at 0.07 + n × 0.4286 s, 0.02 s early): 0:04 is the live guitar's,
// snapped to the nearest beat (3.93); the riff waits for riff A, the huge riff marker at 0:17.19
// (owner: 0:15 was too early), chill through the build-up before it; 2:05 → 2:05.19, the bar (beat 292) where
// the backing drops out before the build-up; the rest are the markers. Riff B: 16-beat cycles whose
// 8 beats before each crash (beats 8 + 16n) build up and the 8 after it drop back (measured,
// 6–8 dB quieter), so the riff runs from beat 8 + 16n − 8 and the solo from each crash. The second
// riff B opens on a crash (beat 488) but loud all through its first 16 beats, so it opens with the
// riff. Agent calls: nothing in the near-silence at 3:57 (drums only), the riff over the final
// build-up and note from 4:10.34, the end on the afterglow (4:15.5).
const demBeat = (n: number) => 0.07 + (n * 60) / 140 - 0.02
const riffB = (fromBeat: number, toBeat: number, startWithRiff: boolean): PerformerCue[] => {
  const cues: PerformerCue[] = []
  for (let b = fromBeat; b < toBeat; b += 8) {
    const build = (b - 8) % 16 !== 0 // the 8 beats before a crash
    if (b === fromBeat && startWithRiff) cues.push({ at: demBeat(b), label: 'Riff B: riff', emote: 'riff' })
    else cues.push(build ? { at: demBeat(b), label: 'Riff B build-up: riff', emote: 'riff' } : { at: demBeat(b), label: 'Riff B rest: solo', emote: 'solo' })
  }
  return cues
}
const DEMASIADO_PERFORMER: PerformerPart = {
  guitar: 'samick',
  cues: [
    { at: 0, label: 'Count-in' },
    { at: demBeat(9), label: 'Guitar: chill', emote: 'chill' },
    { at: m(0, 17.19), label: 'The huge riff (riff A)', emote: 'riff' },
    { at: m(0, 44.62), label: 'Big build-up: strum', emote: 'strum' },
    { at: m(0, 48.05), label: 'Double time: solo', emote: 'solo' },
    { at: m(1, 15.48), label: 'Epic: shred', emote: 'shred' },
    { at: m(1, 44.19), label: 'Soft: chill', emote: 'chill' },
    { at: demBeat(292), label: 'Solo', emote: 'solo' },
    { at: m(2, 10.34), label: 'The riff returns', emote: 'riff' },
    ...riffB(368, 424, false), // 2:37.76 to the solo
    { at: m(3, 1.76), label: 'Solo between both riff Bs', emote: 'solo' },
    ...riffB(488, 553, true), // 3:29.19 to the near-silence
    { at: m(3, 57.05), label: 'Drums only: nothing' },
    { at: m(4, 10.34), label: 'Final build-up and note: riff', emote: 'riff' },
    { at: m(4, 15.5), label: 'End' }
  ],
  // The audience plays air guitar through both riff Bs and the solo between them (owner,
  // 2026-12-19: on both repetitions of riff B), and again through the final build-up and note.
  crowd: [
    [m(2, 37.76), m(3, 57.05)],
    [m(4, 10.34), m(4, 15.5)]
  ]
}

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
// One quiet layer that follows the music (owner, 2026-12-19: chill songs, subtle, less is more):
// every note lights a star over the sea (noteStars.ts), from the guitar's entrance; none in the
// hard riff (the fire has it) or the silence.
// Owner, 2026-12-19: more going on in the soft interlude, softly matching the music (soft lights
// over the sea, one band each: cityLights.ts 'lanterns'); the upbeat builds, so stage lights join
// every 8 bars, all following the lows like the two yellow spots (spots.ts 'luna'); the riff's
// flames wait for its second 4-bar phrase.
const LUNA_UPBEAT = ['sky-luna-groove', 'sea', 'moon-light', 'moon', 'moon-pulse', 'luna-spots', 'note-stars-groove']
const LUNA_RIFF = ['sky-luna-blaze', 'sea', 'moon-light', 'moon', 'moon-pulse', 'moon-blaze', 'sea-sparks']
const LUNA_ROJA: SongMarker[] = [
  { at: 0, label: 'Cozy sunset, falling leaves', effects: ['sky-luna-sunset', 'sea', 'moon-light', 'leaves'] },
  { at: m(0, 24.06), label: 'Guitar: the red moon starts rising', effects: ['sky-luna-moonrise', 'sea', 'moon-light', 'leaves', 'moon', 'note-stars-dusk'] },
  { at: m(1, 32.06), label: 'The moon is up', effects: ['sky-luna-moonrise', 'sea', 'moon-light', 'moon', 'note-stars-dusk'] },
  {
    at: m(1, 48.86),
    label: 'Soft interlude, lights from the sea and over it',
    effects: ['sky-luna-interlude', 'sea', 'moon-light', 'moon', 'sea-lanterns', 'note-stars-night', 'city-lanterns']
  },
  { at: m(2, 14.46), label: 'Upbeat: night falls, yellow spots', effects: [...LUNA_UPBEAT] },
  { at: m(2, 40.06), label: 'Upbeat: two more lights', effects: [...LUNA_UPBEAT, 'luna-fan-2'] },
  { at: m(3, 5.66), label: 'Upbeat: four more', effects: [...LUNA_UPBEAT, 'luna-fan-4'] },
  { at: m(3, 31.26), label: 'Upbeat: six more', effects: [...LUNA_UPBEAT, 'luna-fan-6'] },
  { at: m(3, 56.86), label: 'Upbeat: every light on', effects: [...LUNA_UPBEAT, 'luna-fan-8'] },
  { at: m(4, 22.46), label: 'Super hard riff: the interlude on fire, no flames yet', effects: [...LUNA_RIFF, 'rock-luna-lights'] },
  { at: m(4, 35.26), label: 'Super hard riff: the flames come in', effects: [...LUNA_RIFF, 'rock-luna'] },
  { at: m(5, 1.26), label: 'Silence', effects: ['sky-luna-hush', 'sea', 'moon-light', 'moon'] },
  { at: m(5, 13.66), label: 'Soft drums, slowly building', effects: ['sky-luna-swell', 'sea', 'moon-light', 'moon', 'moon-pulse', 'sea-lanterns', 'note-stars-night'] },
  { at: m(6, 20.06), label: 'Fading out, the moon sets', effects: ['sky-luna-fade', 'sea', 'moon-light', 'moon', 'moon-set', 'note-stars-dusk'] }
]
const LUNA_ROJA_BEAT = { bpm: 150, first: 0.083 }
// The performer (owner, 2026-12-12): strum when the guitar comes in at 0:07, chill 0:31, strum
// 1:48, solo 2:14, riff 4:22, nothing in the silence 5:01, chill 5:13 to the end. No guitar named:
// the PRS, the default one. 0:07 and 0:31 are the live guitar's, snapped to the nearest beat
// (6.88, 30.88); the rest are the markers.
const LUNA_ROJA_PERFORMER: PerformerPart = {
  guitar: 'prs',
  cues: [
    { at: 0, label: 'Waiting for the guitar' },
    { at: m(0, 6.86), label: 'Guitar: strum', emote: 'strum' },
    { at: m(0, 30.86), label: 'Chill', emote: 'chill' },
    { at: m(1, 48.86), label: 'Interlude: strum', emote: 'strum' },
    { at: m(2, 14.46), label: 'Upbeat: solo', emote: 'solo' },
    { at: m(4, 22.46), label: 'Super hard riff', emote: 'riff' },
    { at: m(5, 1.26), label: 'Silence: nothing' },
    { at: m(5, 13.66), label: 'Soft drums: chill', emote: 'chill' }
  ]
}

// How Deep Is Your Love: played right after Luna Roja, on the same moonlit sea (owner: keep the moon
// and the stars). Very soft night; something subtle when the live guitar comes in at 0:22; leaves
// fall in each breeze part (0:42, 1:42, 2:42); verses calm, choruses warm and follow the music with
// the yellow spots. From 2:42 the guitar is distorted and it keeps getting more intense: three small
// build-ups (the moon swells) land on highlights at 3:25, 3:58 and 4:30, each leaving more behind
// (the moon blazing, then the fire sparks); the fade starts at 4:35 and the moon stays out.
// Round 2 (owner, 2026-11-27): the sparkles on the water and the seagulls from Tossa de Mar; start at
// night, a slow sunrise from about halfway, the gulls coming in with the sun. Agent calls: the
// glitter from the guitar's entrance at 0:22, toward the moon at night (soft in the verses, shining
// in the choruses, following the lead from 2:57, blazing on the highlights); the sunrise from 2:42.75
// (the distorted breeze part), the sun rising behind stage left opposite the moon and clearing the
// horizon on highlight 1 (3:25.3), where the glitter turns toward it and the gulls arrive, more of
// them from highlight 2; seven dawn-to-morning skies replace the second half's crimson night looks;
// the fade is a calm morning.
// Measured from the file (onset grid search): a steady 95.865 BPM with a beat at 0.04 s, 4/4 with
// kicks on beats 1 and 3 and the snare on 2 and 4, so bars start at 0.04 + 2.5035 n s. Markers sit
// 0.02 s before the bar line nearest the owner's time, where the measured change is; 1:56 and 2:56
// → 1:57.7 and 2:57.8 (the verse starts six bars into the breeze part, as at 0:42 → 0:57.6). The
// guitar is live, so 0:22 is the nearest bar line. The build-ups are two bars long.
// The moon flares on the snare hits heard in the stream (owner: fixed places on beats 2 and 4 landed
// at unexpected beats); measured on the file, the crack band picks out beats 2 and 4, ~2 hits a bar.
// One quiet layer that follows the music (owner, 2026-12-19: chill songs, subtle, less is more):
// every note opens a slow ring on the water (seaDrops.ts), from the guitar's entrance to the end,
// its color going from the moon's to the morning's.
const HDIYL_BASE = ['sea', 'moon-light', 'moon', 'moon-up']
const HDIYL_INTENSE = [...HDIYL_BASE, 'luna-spots', 'moon-pulse']
// From 2:42 the sun comes up behind stage left: its light takes over from the moonlight, the moon
// stays up on the other side.
const HDIYL_DAWN = ['sea', 'moon', 'moon-up', 'sunrise', 'luna-spots', 'moon-pulse']
const HOW_DEEP_IS_YOUR_LOVE: SongMarker[] = [
  { at: 0, label: 'Very soft, moonlit night', effects: ['sky-hdiyl-night', ...HDIYL_BASE] },
  { at: m(0, 22.55), label: 'Guitar: lights drift up from the sea, the water glitters', effects: ['sky-hdiyl-glow', ...HDIYL_BASE, 'sea-lanterns', 'glitter-soft', 'sea-drops-moon'] },
  { at: m(0, 42.58), label: 'Breeze part, leaves fall', effects: ['sky-hdiyl-breeze', ...HDIYL_BASE, 'leaves', 'glitter-soft', 'sea-drops-moon'] },
  { at: m(0, 57.6), label: 'Verse', effects: ['sky-hdiyl-verse', ...HDIYL_BASE, 'sea-lanterns', 'glitter-soft', 'sea-drops-moon'] },
  { at: m(1, 22.64), label: 'Chorus', effects: ['sky-hdiyl-chorus', ...HDIYL_INTENSE, 'glitter-shine', 'sea-drops-shine'] },
  { at: m(1, 42.66), label: 'Breeze part, leaves fall', effects: ['sky-hdiyl-breeze', ...HDIYL_BASE, 'leaves', 'glitter-soft', 'sea-drops-moon'] },
  { at: m(1, 57.69), label: 'Verse', effects: ['sky-hdiyl-verse', ...HDIYL_BASE, 'sea-lanterns', 'glitter-soft', 'sea-drops-moon'] },
  { at: m(2, 22.72), label: 'Chorus', effects: ['sky-hdiyl-chorus', ...HDIYL_INTENSE, 'glitter-shine', 'sea-drops-shine'] },
  { at: m(2, 42.75), label: 'Breeze part, distorted: first light, the sun starts rising', effects: ['sky-hdiyl-dawn', ...HDIYL_DAWN, 'leaves', 'glitter-shine', 'sea-drops-dawn'] },
  { at: m(2, 57.77), label: 'Intense from here on: dawn', effects: ['sky-hdiyl-dawn-surge', ...HDIYL_DAWN, 'sea-lanterns', 'glitter-solo', 'sea-drops-dawn'] },
  { at: m(3, 20.3), label: 'Build-up 1', effects: ['sky-hdiyl-dawn-build', ...HDIYL_DAWN, 'moon-swell', 'sea-lanterns', 'glitter-solo', 'sea-drops-dawn'] },
  {
    at: m(3, 25.31),
    label: 'Highlight 1: the sun clears the horizon, seagulls',
    effects: ['sky-hdiyl-sunburst', ...HDIYL_DAWN, 'moon-blaze', 'sea-sparks', 'glitter-blaze', 'gulls-few', 'sea-drops-morning']
  },
  {
    at: m(3, 30.32),
    label: 'Intense: the sun just up, the moon blazing',
    effects: ['sky-hdiyl-sunrise', ...HDIYL_DAWN, 'moon-blaze', 'sea-lanterns', 'glitter-solo', 'gulls-few', 'sea-drops-morning']
  },
  {
    at: m(3, 52.85),
    label: 'Build-up 2',
    effects: ['sky-hdiyl-dawn-build', ...HDIYL_DAWN, 'moon-blaze', 'moon-swell', 'sea-lanterns', 'glitter-solo', 'gulls-few', 'sea-drops-morning']
  },
  {
    at: m(3, 57.85),
    label: 'Highlight 2: more seagulls',
    effects: ['sky-hdiyl-sunburst', ...HDIYL_DAWN, 'moon-blaze', 'sea-sparks', 'glitter-blaze', 'gulls-many', 'sea-drops-morning']
  },
  {
    at: m(4, 2.86),
    label: 'More intense: morning, fire sparks',
    effects: ['sky-hdiyl-morning', ...HDIYL_DAWN, 'moon-blaze', 'sea-sparks', 'glitter-solo', 'gulls-many', 'sea-drops-morning']
  },
  {
    at: m(4, 25.39),
    label: 'Build-up 3',
    effects: ['sky-hdiyl-dawn-build', ...HDIYL_DAWN, 'moon-blaze', 'moon-swell', 'sea-sparks', 'glitter-solo', 'gulls-many', 'sea-drops-morning']
  },
  {
    at: m(4, 30.4),
    label: 'Highlight 3, leaves',
    effects: ['sky-hdiyl-sunburst', ...HDIYL_DAWN, 'moon-blaze', 'sea-sparks', 'leaves', 'glitter-blaze', 'gulls-many', 'sea-drops-morning']
  },
  {
    at: m(4, 35.41),
    label: 'Fade out: a calm morning, the moon stays',
    effects: ['sky-hdiyl-morning-calm', 'sea', 'moon', 'moon-up', 'sunrise', 'leaves', 'glitter-soft', 'gulls-few', 'sea-drops-morning']
  }
]
const HOW_DEEP_IS_YOUR_LOVE_BEAT = { bpm: 95.865, first: 0.04, snare: 'live' as const }
// The performer (owner, 2026-12-12): chill when the guitar comes in at 0:12, the solo from 2:42, a
// moment of shred at 3:30. No guitar named: the PRS. 0:12 is the live guitar's, snapped to the
// nearest beat (11.93); 2:42 and 3:30 are the markers. Agent calls: the shred lasts two bars, back
// to the solo at 3:35.33; the solo runs to the end, through the fade.
const HOW_DEEP_IS_YOUR_LOVE_PERFORMER: PerformerPart = {
  guitar: 'prs',
  cues: [
    { at: 0, label: 'Waiting for the guitar' },
    { at: m(0, 11.91), label: 'Guitar: chill', emote: 'chill' },
    { at: m(2, 42.75), label: 'Distorted: solo', emote: 'solo' },
    { at: m(3, 30.32), label: 'A moment of shred', emote: 'shred' },
    { at: m(3, 35.33), label: 'Solo', emote: 'solo' }
  ]
}

// Resistiendo: a long, slow, menacing build; something lurks in the dark, waiting to attack. Eyes
// open in the dark around the venue during the guitar's tic-toc; the bass riff from 1:10 (there to
// the end) is a heartbeat glowing in cracks in the ground, and brings in a giant pendulum swinging
// on the tic-toc over the crowd; distorted guitars at 2:02 turn the eyes red; the drums at 2:20 raise
// tentacles around the venue a step every loop, each loop's fill landing on a recoil and a flash;
// quiet at 3:12, the tic-toc back, tentacle tips and eyes creeping closer loop by loop; the climax
// at 4:39.6 is the attack: a colossal eye opens in the sky behind the stage (over the fill bar
// before it), looks at each player and sweeps the crowd with lasers on the synth while the
// tentacles thrash; the drums die at 5:49.4 and the eye closes, leaving the bass in the veins and a
// dim drone.
// Measured from the file (onset grid search): a steady 110.0 BPM with a beat at 0.355 s, so beat n
// is at 0.355 + n × 0.5455 s. The sections are 32-beat loops of the riff from beat 128 (1:10.17).
// Markers sit 0.02 s before the beat where the change is heard; every owner time is within 1 s of
// one except the drums dying out: owner 5:59, measured 5:49.4 (beat 640, where the drums stop in
// the file). 0:44 (beat 80, a new layer) and 6:06.9 (beat 672, the fade) are agent picks; the
// climax's fill bar starts at 4:37.4 (beat 508, owner 4:38) and the climax lands on beat 512.
// Round 2 (owner): the pendulum comes in with the bass riff at 1:10; the drum lights respond to the
// kick and snare in the loud sections (strongest in each loop's fills); walls keep everyone on the
// pier for the whole song, so nobody walks out to the eyes and tentacles.
// Back in the set (owner, 2026-12-19, shelved since 2026-11-27: bring it back and make the visuals
// awesome). The timeline is the one that was shelved, with layers that follow the music added in
// its own colors (agent picks). A ripple on the floor for every note of the tic-toc, cold steel,
// and a blood-red one for every kick, in the dark opening, the quiet middle and the ending
// (ripples.ts 'dread'). From the distorted guitars, the stage lights as slow red searchlights
// (spots.ts 'dread'). In the drums section, short blood-red rays behind the stage, one band a ray
// (sunburst.ts 'dread'), and dark red rings across the sky on the kick. In the climax the rings
// burst from the eye itself on kick and snare, and the stage lights snap from pose to pose.
const RESIST_BASE = ['venue-walls', 'veins']
const RESIST_LURK = [...RESIST_BASE, 'pendulum']
const RESISTIENDO: SongMarker[] = [
  { at: 0, label: 'Darkness, the tic-toc on the floor', effects: ['sky-resist-dark', 'venue-walls', 'ripples-dread'] },
  { at: m(0, 43.97), label: 'Eyes open in the dark', effects: ['sky-resist-dark', 'venue-walls', 'eyes-few', 'ripples-dread'] },
  { at: m(1, 10.15), label: 'Bass riff: heartbeat, the pendulum comes in', effects: ['sky-resist-riff', ...RESIST_LURK, 'eyes-few', 'ripples-dread'] },
  { at: m(1, 45.06), label: 'Slightly louder, more eyes', effects: ['sky-resist-swell', ...RESIST_LURK, 'eyes-many', 'ripples-dread'] },
  {
    at: m(2, 2.52),
    label: 'Distorted guitars: the eyes turn red, red searchlights',
    effects: ['sky-resist-distort', ...RESIST_LURK, 'eyes-many', 'eyes-red', 'ripples-dread', 'spots-dread']
  },
  {
    at: m(2, 19.97),
    label: 'Drums: tentacles rise every loop, drum lights, red rays and rings',
    effects: ['sky-resist-drums', ...RESIST_LURK, 'eyes-many', 'eyes-red', 'tentacles-rise', 'fill-lights', 'spots-dread', 'sunburst-dread', 'rings-dread']
  },
  {
    at: m(3, 12.34),
    label: 'Quiet: the tic-toc again',
    effects: ['sky-resist-hush', ...RESIST_LURK, 'eyes-few', 'eyes-red', 'eyes-creep', 'tentacles-lurk', 'ripples-dread']
  },
  {
    at: m(3, 29.79),
    label: 'Restrained, climbing every loop',
    effects: ['sky-resist-creep', ...RESIST_LURK, 'eyes-many', 'eyes-red', 'eyes-creep', 'tentacles-lurk', 'ripples-dread']
  },
  {
    at: m(4, 37.43),
    label: 'Fill: the eye opens',
    effects: ['sky-resist-wake', ...RESIST_BASE, 'eyes-swarm', 'eyes-red', 'eyes-creep', 'tentacles-lurk', 'the-eye', 'fill-lights']
  },
  {
    at: m(4, 39.61),
    label: 'Climax: the attack, rings from the eye',
    effects: [
      'sky-resist-attack',
      ...RESIST_BASE,
      'eyes-swarm',
      'eyes-red',
      'eyes-creep',
      'tentacles-thrash',
      'the-eye',
      'eye-lasers',
      'fill-lights',
      'spots-attack',
      'rings-gaze'
    ]
  },
  { at: m(5, 49.43), label: 'Drums die: the bass alone, the eye closes', effects: ['sky-resist-drone', ...RESIST_BASE, 'eyes-few', 'eyes-red', 'ripples-dread'] },
  { at: m(6, 6.88), label: 'Fading, the last eyes close', effects: ['sky-resist-drone', ...RESIST_BASE] }
]
// No `loop`: the tentacles' default, 32-beat loops from beat 0, is this song's riff.
const RESISTIENDO_BEAT = { bpm: 110, first: 0.355 }

// 5 años después: five years later. A sad night in the rain (piano, bluesy guitar); drums and bass
// come in gently at 0:32 and the rain eases, gone by 1:04 as it builds; the funky bass break at 1:36
// leaves one oil blob swelling in the dark; the 70s fuzz groove at 1:47 fills the sky with a liquid
// light show and the spots sway; heavier and funkier at 2:29; the dissonant jazz at 3:01 knocks the
// blobs apart at random; the dissonant groove at 3:33 puts them back on the beat in clashing colors,
// building; the sad melody returns at 4:58 with heavy rain lit gold and slow sweeps into it; the fade
// at 6:02 brings the dawn as the rain stops.
// On top of that, every section has layers driven by the audio analysis (owner, 2026-12-19: an
// intense audiovisual experience, always something mapped to the analysis): the city lights around
// the horizon (one band each, cityLights.ts), the sunburst behind the stage in the grooves (one
// band per ray, sunburst.ts), ripples on the floor for the notes and rings in the sky for the kick
// (ripples.ts), and the rain itself thickening with the swells (rain.ts).
// Measured from the file (onset grid search): a steady 90.0 BPM in 4/4 from start to end, beat at
// 0.035 s, so bars start at 0.035 + 2.667 n s (kick on 1 and 3; the snare on 3 until 1:36, on 2 and 4
// in the grooves). Every owner time is a bar line; markers sit 0.02 s before it. The drums actually
// come in at 0:32.0 (owner 0:31, a pickup at 0:31.4), the groove at 1:46.7 (owner 1:47) and the
// return at 4:58.7. 1:04 (bar 24, the build getting louder) and 6:21.4 (the rain stops) are agent
// picks. The jazz section's drums are free, so nothing in it is locked to the beat.
const ANOS_DESPUES: SongMarker[] = [
  { at: 0, label: 'Sad piano and blues guitar: night rain', effects: ['sky-anos-rain', 'rain-soft', 'city-night', 'ripples-notes'] },
  { at: m(0, 32.02), label: 'Drums and bass, gently: the rain eases', effects: ['sky-anos-drift', 'rain-light', 'city-night', 'ripples-drums'] },
  { at: m(1, 4.02), label: 'Building: the rain stops, a warm glow', effects: ['sky-anos-clearing', 'city-warm', 'ripples-drums'] },
  { at: m(1, 36.02), label: 'Funky bass: one blob in the dark', effects: ['sky-anos-funk', 'liquid-lone', 'city-dark', 'rings-lone'] },
  { at: m(1, 46.68), label: '70s fuzz groove: liquid light show', effects: ['sky-anos-70s', 'liquid-groove', 'spots-groove', 'city-70s', 'sunburst-groove', 'rings-groove'] },
  { at: m(2, 29.35), label: 'Heavier and funkier', effects: ['sky-anos-heavy', 'liquid-heavy', 'spots-funk', 'city-hot', 'sunburst-heavy', 'rings-heavy', 'ripples-drums'] },
  { at: m(3, 1.35), label: 'Dissonant jazz: everything comes apart', effects: ['sky-anos-jazz', 'liquid-scatter', 'city-sickly', 'sunburst-jazz', 'ripples-jazz'] },
  { at: m(3, 33.35), label: 'Dissonant groove, building', effects: ['sky-anos-clash', 'liquid-clash', 'spots-clash', 'city-acid', 'sunburst-clash', 'rings-clash'] },
  { at: m(4, 58.68), label: 'The sad melody returns: heavy rain, gold light', effects: ['sky-anos-return', 'rain-heavy', 'spots-sweep', 'city-gold', 'sunburst-gold', 'ripples-storm'] },
  { at: m(6, 2.68), label: 'Fading out: the rain eases, dawn comes', effects: ['sky-anos-dawn', 'rain-light', 'city-dawn', 'ripples-notes'] },
  { at: m(6, 21.35), label: 'The rain stops', effects: ['sky-anos-dawn', 'city-dawn'] }
]
const ANOS_DESPUES_BEAT = { bpm: 90, first: 0.035 }
// The performer (owner, 2026-12-12): PRS. Chill when the guitar comes in at 0:09, nothing in the
// silence at 1:37, riff 1:47, nothing at 3:02, loose strums 3:12, chill 3:25, riff 3:49, solo 4:59,
// chill 5:50, stop 6:10. Times on the bar lines (0.035 + 2.667 n s, 0.02 s early): 1:37 → 1:36.02
// (the funky bass break), 1:47, 3:02 and 4:59 are the markers, 3:12 → 3:12.02, 3:25 → 3:25.35,
// 3:49 → 3:49.35, 5:50 → 5:49.35, 6:10 → 6:10.68; 0:09 is the live guitar's, on the nearest beat
// (8.70). The jazz drums are free, so the loose strums are on the loudest hits of the backing.
const ANOS_LOOSE_STRUMS = [192.41, 193.44, 195.76, 197.62, 198.79, 199.46, 201.13, 201.45, 202.97, 204.24]
const ANOS_DESPUES_PERFORMER: PerformerPart = {
  guitar: 'prs',
  cues: [
    { at: 0, label: 'Waiting for the guitar' },
    { at: m(0, 8.68), label: 'Guitar: chill', emote: 'chill' },
    { at: m(1, 36.02), label: 'Funky bass: guitar silent' },
    { at: m(1, 46.68), label: '70s groove: riff', emote: 'riff' },
    { at: m(3, 1.35), label: 'Dissonant jazz: guitar silent' },
    { at: m(3, 12.02), label: 'Loose strums', hits: ANOS_LOOSE_STRUMS },
    { at: m(3, 25.35), label: 'Chill', emote: 'chill' },
    { at: m(3, 49.35), label: 'Riff', emote: 'riff' },
    { at: m(4, 58.68), label: 'The sad melody: solo', emote: 'solo' },
    { at: m(5, 49.35), label: 'Chill', emote: 'chill' },
    { at: m(6, 10.68), label: 'Stop' }
  ]
}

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
// 1:36.03, 2:08.03, 3:44.03; markers sit 0.02 s before. The four-note hook (owner, 2026-12-19: a
// catchy bit, wanted every time it is played) is the last bar before 1:04.03, 1:36.03, 2:08.03
// and 3:44.03: two D on the swung off-beats either side of that bar's line (2.17 and 1.69 s before
// the downbeat), two F on its beats 3 and 4 (1.00 and 0.50 s before); measured from note onsets,
// see aliens.ts. Its markers sit half a second before the bar. Agent picks,
// each a measured change: 0:23.8 (the bass comes in), 2:40 and 3:12 (16-bar thirds of the synth
// solo: the low end thins out, then returns), 3:36 (the synth drops out), 4:16 and 4:48 (16-bar
// thirds of the guitar solo; stop-time hits from 4:50), 5:12 (the cymbals thin out), 5:20.8 (the
// opening drum pattern returns), 5:53.5 (the drums stop; last sound 6:04).
// Layers that follow the music (owner, 2026-12-19: the same treatment as 5 años después and
// Demasiado, its own feel; some effects reused in other colors). Each saucer glows with one band
// (aliens.ts). The transmission, a trace of the music across the sky (transmission.ts), for the
// whole song but the dark bars of the four-note hook. Alien script written on the floor by every
// note, from the swung beat to the end of the synth solo (floorGlyphs.ts). The tentacles (owner),
// in alien colors: they rise through the synth solo a step every 8 bars, thrash when it gets even
// weirder, lurk in the held breath, rise again through the guitar solo, thrash in its final push
// and sink as it winds down.
// Reused in alien colors for the chill opening and the fade: the lights on the horizon
// (cityLights.ts) and a ripple on the floor for every hit of the one clear drum (ripples.ts).
const SCHADEN_CHILL = ['venue-walls', 'beacon', 'city-alien', 'ripples-alien', 'trace-calm']
const SCHADEN_SYNTH = ['venue-walls', 'saucers-bizarre', 'aliens-bizarre', 'glyphs-scramble', 'wormhole', 'trace-weird', 'floor-glyphs-weird', 'tentacles-alien']
// The guitar solo (owner, 2026-12-19: it was too frenetic, toned down a little): no script on the
// floor, the tentacles rise through it and thrash only in the final push, which is also the only
// part that runs "even weirder". Round 2, still too busy: the saucers race without their beams
// (aliens.ts) and the stage lights dance at half speed.
const SCHADEN_SOLO = ['mothership', 'giants', 'aliens-frenzy', 'saucers-frenzy', 'glyphs-halo', 'spots-dance-slow', 'forward', 'trace-blaze', 'tentacles-alien']
// The four-note hook (aliens.ts): two bars of dark sky, the pillars lit one per note.
const SCHADEN_HOOK = ['sky-schaden-signal', 'venue-walls', 'signal-notes']
const SCHADENFREUDE: SongMarker[] = [
  { at: 0, label: 'Chill: a far beacon blinks with the drum', effects: ['sky-schaden-still', ...SCHADEN_CHILL] },
  { at: m(0, 23.8), label: 'Bass: lights gather on the horizon', effects: ['sky-schaden-hum', ...SCHADEN_CHILL, 'saucers-far'] },
  { at: m(1, 1.5), label: 'The four-note hook: four pillars of light', effects: [...SCHADEN_HOOK, 'saucers-far'] },
  {
    at: m(1, 4.01),
    label: 'Swung beat, wobbling drones: saucers beam down the aliens',
    effects: ['sky-schaden-groove', 'venue-walls', 'saucers-hover', 'aliens-groove', 'spots-groove', 'trace-groove', 'floor-glyphs-acid']
  },
  { at: m(1, 33.5), label: 'The hook again: the pillars', effects: [...SCHADEN_HOOK, 'saucers-hover', 'aliens-groove'] },
  {
    at: m(1, 36.01),
    label: 'Cheeky piano: saucers hop, alien writing',
    effects: ['sky-schaden-cheeky', 'venue-walls', 'saucers-cheeky', 'aliens-cheeky', 'glyphs-ring', 'spots-groove', 'trace-candy', 'floor-glyphs-candy']
  },
  { at: m(2, 5.5), label: 'The hook again: the pillars', effects: [...SCHADEN_HOOK, 'saucers-cheeky', 'aliens-cheeky', 'glyphs-ring'] },
  { at: m(2, 8.01), label: 'Synth solo: it gets bizarre, tentacles rise', effects: ['sky-schaden-warp', ...SCHADEN_SYNTH, 'spots-funk', 'tentacles-rise'] },
  { at: m(2, 40.01), label: 'Synth solo: the sky turns inside out', effects: ['sky-schaden-cosmos', ...SCHADEN_SYNTH, 'spots-funk', 'tentacles-rise'] },
  {
    at: m(3, 12.01),
    label: 'Synth solo: even weirder, tentacles thrash',
    effects: ['sky-schaden-cosmos', ...SCHADEN_SYNTH, 'spots-clash', 'schaden-max', 'tentacles-thrash']
  },
  {
    at: m(3, 36.01),
    label: 'Break: everything holds its breath',
    effects: ['sky-schaden-hush', 'venue-walls', 'saucers-hover', 'aliens-stare', 'wormhole', 'trace-calm', 'tentacles-lurk', 'tentacles-alien']
  },
  {
    at: m(3, 41.5),
    label: 'The hook again: the mothership comes down',
    effects: [...SCHADEN_HOOK, 'saucers-hover', 'aliens-stare', 'wormhole', 'mothership', 'tentacles-lurk', 'tentacles-alien']
  },
  { at: m(3, 44.01), label: 'Guitar solo: giants, the mothership, tentacles rising', effects: ['sky-schaden-blaze', 'venue-walls', ...SCHADEN_SOLO, 'tentacles-rise'] },
  { at: m(4, 16.01), label: 'Guitar solo: the cosmos again, even bigger', effects: ['sky-schaden-cosmos', 'venue-walls', ...SCHADEN_SOLO, 'wormhole', 'tentacles-rise'] },
  { at: m(4, 48.01), label: 'Guitar solo: the final push, tentacles thrash', effects: ['sky-schaden-blaze', 'venue-walls', ...SCHADEN_SOLO, 'wormhole', 'schaden-max', 'tentacles-thrash'] },
  {
    at: m(5, 12.01),
    label: 'Winding down: the mothership and the giants leave, the tentacles sink',
    effects: ['sky-schaden-groove', 'venue-walls', 'saucers-hover', 'aliens-groove', 'glyphs-ring', 'spots-groove', 'trace-groove', 'floor-glyphs-acid']
  },
  {
    at: m(5, 20.8),
    label: 'The opening drum returns: the aliens are beamed up',
    effects: ['sky-schaden-hum', ...SCHADEN_CHILL, 'saucers-leave', 'aliens-leave']
  },
  { at: m(5, 53.5), label: 'Fading: the beacon, alone again', effects: ['sky-schaden-still', 'venue-walls', 'beacon', 'city-alien', 'trace-calm'] }
]
// `loop`: the tentacles' phrase (beast.ts), 8 bars from the first bar line.
const SCHADENFREUDE_BEAT = { bpm: 120, first: 0.03, loop: { beats: 32, offset: 0 } }
// The performer (owner, 2026-12-12): plays the piano for most of the song, so no guitar on the
// avatar, which dances and does different things; from 4:16 the Samick and shred. Agent calls, all
// on the markers or 16-bar lines: a new dance every 8 bars or section, a built-in one-shot on the
// big moments (arms up for both sets of four notes, the head exploding when the sky turns inside
// out), still in the held breath at 3:36; after the solo winds down (5:12) the guitar comes off and
// the dancing comes back, a wave when the aliens are beamed up (5:20.8), still in the fade (5:53.5).
const SCHADENFREUDE_PERFORMER: PerformerPart = {
  guitar: null,
  cues: [
    { at: 0, label: 'Chill: tik', dance: 'tik' },
    { at: m(0, 23.8), label: 'Bass: clap', dance: 'clap' },
    { at: m(0, 40.01), label: 'Tik', dance: 'tik' },
    { at: m(1, 2), label: 'The four notes: hands in the air', dance: 'handsair' },
    { at: m(1, 4.01), label: 'Swung beat: robot', dance: 'robot' },
    { at: m(1, 20.01), label: 'Dance', dance: 'dance' },
    { at: m(1, 34), label: 'The hook again: hands in the air', dance: 'handsair' },
    { at: m(1, 36.01), label: 'Cheeky piano: hammer', dance: 'hammer' },
    { at: m(1, 52.01), label: 'Disco', dance: 'disco' },
    { at: m(2, 6), label: 'The hook again: hands in the air', dance: 'handsair' },
    { at: m(2, 8.01), label: 'Synth solo: tektonik', dance: 'tektonik' },
    { at: m(2, 24.01), label: 'Robot', dance: 'robot' },
    { at: m(2, 40.01), label: 'The sky turns inside out: head explodes', dance: 'headexplode' },
    { at: m(2, 44.01), label: 'Tektonik', dance: 'tektonik' },
    { at: m(3, 12.01), label: 'Even weirder: disco', dance: 'disco' },
    { at: m(3, 36.01), label: 'Held breath: still' },
    { at: m(3, 42), label: 'The four notes again: hands in the air', dance: 'handsair' },
    { at: m(3, 44.01), label: 'Guitar solo (backing): dance', dance: 'dance' },
    { at: m(4, 16.01), label: 'The Samick: shred', emote: 'shred', guitar: 'samick' },
    { at: m(5, 12.01), label: 'Winding down: guitar off, clap', dance: 'clap', guitar: null },
    { at: m(5, 20.8), label: 'The aliens are beamed up: wave', dance: 'wave' },
    { at: m(5, 23.01), label: 'Tik', dance: 'tik' },
    { at: m(5, 53.5), label: 'Fading: still' }
  ]
}

// The set list, in running order (owner, 2026-11-27; Resistiendo back on 2026-12-19): about 45
// minutes from the first file's start to the last song's last sound. Other songs and their tracks are shelved in songs/shelved/.
export const SONGS: Song[] = [
  song('pause-for-a-little-while', 'Pause for a Little While', 'pause-for-a-little-while-BACKING.mp3', PAUSE_FOR_A_LITTLE_WHILE, PAUSE_FOR_A_LITTLE_WHILE_BEAT, PAUSE_FOR_A_LITTLE_WHILE_PERFORMER),
  song('chan-chan', 'Chan Chan', 'ChanChanRemake ( c arreglos)-1.mp3', CHAN_CHAN, CHAN_CHAN_BEAT, CHAN_CHAN_PERFORMER),
  // Back from the shelf (owner, 2026-12-19). Its place in the order is an agent pick: Chan Chan's
  // storm leads into its dark, and its fading drone into 5 años después's night rain. No performer
  // part yet (the owner has not said which guitar or which emotes).
  song('resistiendo', 'Resistiendo', 'resistiendo-remake-2024(shorter).mp3', RESISTIENDO, RESISTIENDO_BEAT),
  song('5-anos-despues', '5 años después', '3 - 5 años despues - backing.wav', ANOS_DESPUES, ANOS_DESPUES_BEAT, ANOS_DESPUES_PERFORMER),
  song('luna-roja', 'Luna roja', 'luna roja.mp3', LUNA_ROJA, LUNA_ROJA_BEAT, LUNA_ROJA_PERFORMER),
  song('how-deep-is-your-love', 'How Deep Is Your Love', 'how-deep-is-your-love-SLOW-SHORT.mp3', HOW_DEEP_IS_YOUR_LOVE, HOW_DEEP_IS_YOUR_LOVE_BEAT, HOW_DEEP_IS_YOUR_LOVE_PERFORMER),
  song('schadenfreude', 'Schadenfreude', 'Schadenfreude2.mp3', SCHADENFREUDE, SCHADENFREUDE_BEAT, SCHADENFREUDE_PERFORMER),
  song('demasiado', 'Demasiado', '1 - Demasiado-backing-track-remake.mp3', DEMASIADO, DEMASIADO_BEAT, DEMASIADO_PERFORMER)
]
