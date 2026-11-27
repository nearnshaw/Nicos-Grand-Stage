# Sync chirp

How the scene knows exactly when a song starts on the live stream, and how to prepare a backing track for it.

## What it is

Every backing track played in a show has a short chirp before the music. The admin arms the song in the scene, the performer presses play, and each visitor's timeline starts when *their* stream plays the chirp. Because the chirp is part of the audio, it reaches each visitor with their own stream delay, so the visuals line up with what each one hears.

The chirp is the same for all songs. It carries no song name: the armed song is the one that starts.

## The exact sound

| | |
|---|---|
| Pattern | four bursts: low, high, low, high |
| Low tone | 415.3 Hz sine (G#4) |
| High tone | 2349.3 Hz sine (D7) |
| Burst | 0.12 s of tone in a 0.15 s slot, so 0.03 s of gap between bursts |
| Fades | 0.03 s raised-cosine fade in and out on every burst |
| Level | −28 dBFS peak, same in both channels |
| Length | 0.6 s |

Layout of a chirped file:

| Time | Content |
|---|---|
| 0.00 – 0.30 s | silence |
| 0.30 – 0.90 s | the chirp |
| 0.90 – 1.50 s | silence |
| 1.50 s onward | the original file, untouched |

So a chirped file is exactly 1.5 s longer than its original.

Why these choices:

- **Two tones, two analysis bands apart.** The scene reads the stream as 8 frequency bands. Each tone lands in its own band, and the detector looks for one band on while the other is off, then swapped.
- **Four bursts.** Tested against all the backing tracks as a stand-in for guitar playing while a song is armed: two bursts gave 416 false starts, three gave 19, four gave none.
- **Quiet and faded.** The detector compares each band with itself (burst on against burst off), so the level only has to clear whatever else is sounding. The fades remove the click at the edges.

## Add the chirp to a song

1. Put the original file in `songs/backing-tracks/`. Keep it: it stays the reference for everything else.
2. Run:

   ```bash
   uv run --with numpy python -I tools/make-sync-chirp.py songs/with-chirp "songs/backing-tracks/<file>"
   ```

   Several files can be given at once. To redo all of them: `songs/backing-tracks/*.mp3 songs/backing-tracks/*.wav`.
3. The chirped copy is `songs/with-chirp/<same name>.mp3` (320 kbps). Play that one in the show.

Needs `ffmpeg` and `uv`. The original is never changed.

A song that is new to the scene also needs its entry in the set list:

```bash
uv run --with numpy python -I tools/analyze-tracks.py songs/backing-tracks src/show/trackFingerprints.ts
uv run --with numpy python -I tools/export-test-data.py songs/backing-tracks
```

then a `song(...)` line in `src/show/songs.ts`, and the files the test player needs in the published scene:

```bash
uv run --with numpy python -I tools/export-scene-test-songs.py songs/backing-tracks --audio "<files whose audio is bundled>"
```

Songs not in the set list are kept in `songs/shelved/`, out of `songs/backing-tracks/`, so none of these tools sees them.

To hear other versions of the chirp, add `--previews`: it writes each entry of `VARIANTS` over the first seconds of the first track into `songs/with-chirp/previews/`. `MAIN` picks the one used for the full files.

## Timestamps

**All times in the scene are positions in the ORIGINAL file** (`songs/backing-tracks/`): song markers, beats, fingerprints, the test player. Adding the chirp does not move any of them. The scene accounts for the 1.5 s itself:

- Started by the chirp: the timeline begins at a negative time and reaches 0:00 when the original file's first sample plays.
- Started with **Start now**: the timeline begins at −1.5 s, on the assumption that play was pressed on a chirped file at the same moment.
- Started by the fingerprint match (fallback): it recognises the music itself, so the lead-in does not matter.

One thing to watch: a media player showing a chirped file runs 1.5 s ahead of the scene's clock. **A time read off a chirped file needs 1.5 s subtracted** before it goes into `songs.ts`. Times read off the originals go in as they are.

## Running a song live

1. Arm the song in the admin panel's Set list tab.
2. Press play on the chirped file.
3. Stay off the guitar strings for the second the chirp plays. Steady amp hum is fine; playing over the chirp can hide it.

Once a song is playing, chirps are ignored, so nothing in the music can restart it. The Set list tab shows the loudest band and the last chirp heard, for checking that it arrives.

If the chirp is missed, **Start now** starts the timeline by hand, and the fingerprint match keeps listening while the song is armed.

Players on mobile get no audio analysis from streams, so they do not hear the chirp.

## If it has to change

The generator and the detector must agree. These values appear in both `tools/make-sync-chirp.py` and `src/show/chirp.ts`: the pattern, the slot length (`SYMBOL`), where the chirp starts (`CHIRP_AT`) and the lead-in (`LEAD_IN`). The tone pitches and level live only in the generator: the detector finds the tones in whichever bands they land in.

After any change, re-make every chirped file and check the detector offline:

```bash
node_modules/.bin/esbuild src/show/chirp.ts --format=esm --outfile=/tmp/chirp.mjs
uv run --with numpy python -I tools/test-chirp.py "songs/with-chirp/<file>.mp3" /tmp/frames.json
node tools/test-chirp.mjs /tmp/chirp.mjs /tmp/frames.json 0.3
```

One hit, with an error of about 20 ms, is the expected result. Running it on an original file (no chirp) should give no hits. The offline check uses a model of the scene's audio analysis, so a change also needs one run on the real stream.

Detector settings still set by estimate: `CONTRAST` (how much louder a band must be during its bursts) and `ANALYSIS_LAG` (delay of the analysis behind the audio, currently 0).

## Trial: a chirp below laptop speakers (owner, 2026-11-27)

Owner's idea: a chirp low enough that most laptop speakers don't play it would be much less intrusive, if the analysis still recognises it. Four versions of Demasiado, each with a different chirp and the same timing (so the scene needs no change), in `songs/with-chirp/variants/` (`make-sync-chirp.py --variants`):

| Variant | Tones | Levels (dBFS) | Offline contrast (clean) |
|---|---|---|---|
| `soft` (control, the chirp in use) | 415 Hz + 2349 Hz | −28 / −28 | 155× |
| `sub` | 35 Hz + 75 Hz (bands 0 and 1) | −18 / −20 | 4× |
| `deep` | 75 Hz + 180 Hz (bands 1 and 2) | −20 / −26 | 28× |
| `deep-high` | 75 Hz + 2349 Hz | −20 / −34 | 63× |

The detector needs 2.5×. Offline, every variant was recognised, clean, with guitar-like noise at −12 dB, and with 50/60 Hz amp hum, within 30 ms. But the offline band model reads 46 ms windows, and at that length 35 Hz and 75 Hz smear into each other's bands, which is why `sub` scores so low (3× with hum). The Explorer's real window length is unknown, so only the live stream can settle it.

To test one: arm Demasiado, play its variant file on the stream, and read the Set list tab's chirp line (the loudest band, and "last heard" with the bands and contrast it matched).
