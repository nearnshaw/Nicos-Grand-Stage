# Stage — live guitar show venue 🎸

_Working design document. Last updated 2026-11-23._

Markers: `[OPEN: …]` reached but not answered · `TBD:` nobody knows yet · `[agent-decided]` chosen by the assistant, waiting for the owner's yes.

## What it is

A Decentraland concert venue where the owner performs live: **pre-recorded backing tracks with live guitar played over them**, streamed into the scene. The audience gathers in front of a stage with a large screen. Every song in the set list has its own sequence of ambient changes (sky, lights, particles…), and most of those react live to the sound of the stream.

## The venue

- **Capacity (owner):** the stage should fit 40 people easily, with room for more.
  - Read as the venue/audience area, not performers on the stage itself, since the performer is one guitarist. `[agent-decided]` — confirm.
- **Scene size (owner):** larger than the original single parcel, with empty padding around the stage to give the effects room.
  - Parcel layout: first 4×4 (owner, 2026-11-23), then **8×8 parcels, 128 × 128 m** (owner, 2026-11-23; parcels 0,0 → 7,7).
  - The stage sits at the center back: platform x 52–76, front edge at z = 80, screen at z ≈ 85.
  - That leaves ~42 m behind the stage and ~52 m on each side. The audience area runs from about z = 45 to z = 79.
  - Spawn is at x 60–68, z 52–58, facing the stage.
- **Landscape hidden** `[agent-decided]` (2026-11-23): `scene.json` landscapeTerrain = false.
  - Why: the Explorer's surrounding landscape grew grass and trees straight through the desert road.
  - Replacement: a dark "Venue Ground" plane (128 × 128 m, with collider) is the default floor. Show scenery covers it when active.
  - Outside the scene there is now empty void plus fog/haze per sky preset. TBD: the surroundings environment.
- **Surroundings (owner):** the venue will have a surrounding environment. TBD: not discussed yet (theme, density, what it frames).
- **Built so far:** a raised stage (24 × 6 m, 1 m high, glowing front edge, center steps), a large video screen (~20.8 × 11.7 m, about 13 m tall at the top; owner chose "2× wider and taller" on 2026-11-23) in a glowing frame, a 14.4 m lighting truss with 3 spotlights (magenta / warm white / cyan), two tower speakers at 1.5× scale.
- **Scene admin tools:** the Admin Tools smart item controls the big screen's video/stream and can toggle the spotlights. Access is limited to the owner, the scene owners and an allow-list. Owner request (2026-11-23): the panel also lists the effect presets and the songs — see [Admin panel](#admin-panel).
- **One music at a time (owner, 2026-11-23):** the Stage Screen's default demo video was playing its own soundtrack over the owner's songs. The screen now has no default video and starts stopped. The only sound comes from what an admin starts in the Admin Tools video tab (the show stream).

## Audio reactivity

- **Owner:** heavy use of audio analysis to drive things dynamically. Named examples: spotlight intensity, the sky itself, falling particles.
- **Audio source:** the live stream. Proposed: analyze the audio of the Stage Screen's video/stream (`AudioAnalysis` on the screen entity). `[OPEN: confirm the show's audio comes through the Stage Screen stream rather than a separate audio-only stream]`
- **Current experiment (owner request):** map the sky color, cloud color and ambient light color to different FFT parameters. See [Sky ↔ FFT mapping](#sky--fft-mapping-experiment).

### Platform facts that shape this

- Decentraland gives 8 frequency bands (`bands[0]` sub-bass → `bands[7]` treble) plus an overall `amplitude`. These are only computed on the **desktop client**. On mobile, stream/video audio returns zeros, and the Bevy client ignores analysis entirely. Every reactive effect needs a calm, good-looking fallback for zero input.
- The sky override (`Skybox`, `Sun`, `EnvironmentFog`) is **desktop-only** as well; mobile and Bevy players see the normal sky.
- **Ambient light comes from the sky colors.** There is no separate ambient-light field. The sky's zenith color sets the sky ambient, the horizon color sets the equator ambient, and the nadir color (the sky below the horizon, mostly hidden by terrain) sets the ground ambient. So "sky color" and "ambient color" can't be fully independent. The experiment below uses nadir as the main ambient control because it's barely visible as sky.
- Rapid flashing must stay at or below 3 flashes per second (photosensitivity). Strobe-like effects need an off/tone-down switch.

## Songs, set list and timeline

- **Owner (2026-11-23): all marker times are positions in the backing-track file**, not offsets from where the audio becomes detectable. The kickoff detector maps the recognised moment back onto the file clock (music start + anchor + time since anchor). "Start now" means file time 0.

- **Owner:** an admin-only panel to switch between songs from an established set list.
- **Owner:** each song has its own series of ambient changes; most also include elements that respond live to the stream's sound.
- **Owner:** song durations are known exactly (backing tracks), so key moments can be marked to change the visualizations.
- **Owner:** the scene can't know exactly when a song file starts playing. Every backing-track file begins with a few seconds of silence, so **audio analysis must detect when the music starts**. Each song needs a hard-coded duration and key-change markers, **measured from the moment the audio starts**, not from the start of the file.
- **Owner (2026-11-23):** the 14 backing tracks are in `songs/backing-tracks` as a local reference only. They are streamed live, never uploaded (`songs` and `tools` are in `.dclignore`).
- **Owner (2026-11-23):** the owner's live guitar comes through the same stream channel, so guitar noise before a song (tuning, noodling) must not be mistaken for the kickoff.
- **What the files actually contain** (measured by `tools/analyze-tracks.py`):
  - Count-in clicks before the music: Demasiado, How Deep Is Your Love, Pause for a Little While, Vista desde arriba. Chan Chan has about 18 s of metronome clicks.
  - True silence: Tossa de Mar (4.2 s), Resistiendo (13.2 s).
  - Music from the very first frame: 5 años después, base-impro, Bossa Super Nova 2, Eucalidian Membrane.
  - Quiet build-ups before the loud entrance: Luna roja, You Were Already There, Resistiendo.
  - Several files end with long silent tails (up to 13 min in 5 años después), so each song's duration runs from music start to the last sound, not to the end of the file.
  - A plain "silence, then something loud" rule would fire on the clicks or the guitar, or never fire at all.
- **Kickoff detection** `[agent-decided]` (`src/show/kickoff.ts`, data in the generated `src/show/trackFingerprints.ts`):
  - Each song's fingerprint is the shape of the 3 s after its first loud entrance (the "anchor"), in 0.1 s steps: overall loudness plus the low (bass/kick), mid and high band groups.
  - The scene starts a song when what it just heard matches that shape (score ≥ 0.72) right after a rise of at least 6 dB.
  - The timeline then starts 3 s in, at the correct song time.
  - For the first 20 s, a clearly better match re-syncs the timeline. This corrects an early false start.
- **Offline check** (2026-11-23, each song's fingerprint against all 14 tracks):
  - A guitar-like stand-in (the other tracks with bass and treble filtered out) never false-matched: 0 hits across about 44,000 positions per song, best score 0.68.
  - Other full songs playing produced a few false matches for Tossa de Mar (11), base-impro (3) and Resistiendo (2). This matters only if the next song is armed while another song still plays.
  - With loud guitar over the intro, the true kickoff usually still matched (median 0.71–0.99), but dropped as low as 0.27 for some songs. Start now is the fallback.
- **In-world check: not done yet.** The fingerprints come from offline loudness analysis. Whether Decentraland's own analysis values have the same shape is TBD. A preview test was started, but it was interrupted and never produced data.
- Song commands sync to all visitors; onset detection and the timeline run on each client. `[agent-decided]`
- Known gaps `[agent-decided]`:
  - A visitor who arrives mid-song doesn't join that song's timeline. They keep the last effects the admin toggled.
  - Clients without audio analysis (mobile, Bevy) never detect the start. They only follow Start now and the admin's manual toggles.
- **Set list data:** `src/show/songs.ts` holds the 14 real songs, with durations and fingerprints from the files. The running order is TBD (numbered files first, then alphabetical). Markers are placeholders: one opening look per song. TBD: owner to supply the key-moment markers (time + what changes).
- **Panel visibility:** admins only. The tabs are inside the Admin Tools panel and use its admin list.

## Admin panel

Owner request (2026-11-23): customize the Admin Tools panel with a list of effect presets to toggle and a list of songs, each kicking off its own set of effects. Placeholders for now.

- Two tabs were added to the panel's header (`assets/asset-packs/admin_tools/AdminPanel.tsx`, contents in `src/show/AdminShowTabs.tsx`):
  - ⭐ **Effect presets:** each preset has an ON/OFF toggle. Effects in the same group replace each other; for now only the sky presets form a group. The change applies for everyone (synced). During a song, a manual toggle lasts until the song's next marker.
  - ▶ **Set list:** shows the status line (song, time, next marker) and lists the songs with **Arm** and **Start now** buttons, plus **Stop song**.
- Effects list (`src/show/effects.ts`):
  - Real: Sky · Intense, Sky · Sunset, Sky · Desert sun, Sky · Clouds, Sky · Storm (the sky group), Desert road, Road moving, Wind, Lightning, Distant thunder.
  - Placeholders: Falling particles, Spotlight pulse, Screen glow pulse. They show in the panel but don't do anything yet.
- **All effects are visual only (owner, 2026-11-23):** no sound effects. Thunder and wind are flickers, bolts and flying debris, never audio, so nothing interrupts the music.
- ▷ **Test player tab** (owner request, 2026-11-23: "a panel to play and hear each of the songs"):
  - Local preview only, and only the admin hears it. Nothing is synced.
  - It streams the file from `songs/` through the preview's content server, so the file is never uploaded.
  - It runs the song's timeline in exact sync, from when the stream starts playing.
  - The scene's audio analysis reads nothing from that kind of stream, so the effects are fed the track's pre-computed analysis instead (`songs/features/`, built by `tools/export-test-data.py`).
  - A stream can't seek, so each marker's **From here** button replays the visuals from that point with the music muted.
  - Re-run `tools/export-test-data.py` after adding tracks or moving the project folder.
  - Known limits: the stage video player cannot play these local files (it stays at "none"), which is why this uses a stream. `src/show/localSongFiles.ts` (bundled) holds base64 ids that encode the local file paths.
- Checked in the desktop preview on 2026-11-23. Toggling Intense switched the sky and turned Sunset off. "Start now" on Song 1 applied its opening look and showed "0:00 / 4:00 · next: Chorus at 0:45".
- Risk: the panel change lives in the Admin Tools item's own folder. Placing another Admin Tools from the catalog could overwrite `AdminPanel.tsx`.

## Chan Chan — desert road (owner, 2026-11-23)

**Owner's vision:** a desert road.
- The strip directly in front of the stage stays still; everything on the sides moves on a conveyor, as if everyone is driving down the road.
- Cacti and desert decorations pass by. The sun is bright.

**Owner's timeline** (file time):

| Time | What happens |
|---|---|
| 0:00 | Desert road, moving, bright sun |
| 1:09 | Clouds and distant thunder |
| 1:42 | Much more intense and darker; large visible lightning that comes with the "high valence" sounds; wind with things flying to the side |
| 2:09 | Road stops; dark, lightning and wind continue |
| 3:22 | Road moves again |
| 3:58 | Road stops |
| 4:16 | Road moves and the sun comes out |
| 4:50 | Back to lightning (owner, round 2). Built as the full 1:42 storm look `[agent-decided]` — confirm |

Built in `src/show/desert.ts`, `src/show/lightning.ts` and `CHAN_CHAN` in `src/show/songs.ts` `[agent-decided]` where not stated above:
- **Static strip** (x 44–84, full length): asphalt road as wide as the stage, with solid edge lines and a double yellow center line, plus static sand shoulders. Solid lines look the same moving or still.
- **Conveyor sides:**
  - The sand texture scrolls.
  - 26 props per side (4 cacti types, desert cactus, rocks, rock patches, dunes, an occasional dead tree) travel toward the audience at 14 m/s, wrap from behind the stage, and grow in/shrink out at the ends.
  - A row of telephone poles every 31 m beside each shoulder gives the strongest sense of speed.
  - Starts and stops ease over ~2–3 s.
- **Sky presets:**
  - `desert`: 13:00, deep blue zenith, sandy haze, sun ×1.8, light fog that hides the edge of the world.
  - `clouds`: overcast, sun ×0.75.
  - `storm`: near-black sky and clouds, sun ×0.12, dark fog.
- **"High valence" read as sharp high-frequency hits** `[agent-decided]` — confirm. A strike fires when the high bands (5–7) jump to 1.6× their recent average.
  - Strikes are at least 0.75 s apart, and there's a strike after 6 quiet seconds anyway.
  - Each strike is a big jagged bolt with a branch, 75–95 m tall, behind the stage or far out to the sides, so always in front of the audience.
  - Each strike flashes twice. The sky flash is capped at about half-way to white (photosensitivity: a full-strength flash turned the whole view white in testing).
- **Distant thunder:** faint sky flickers every 4–11 s, no bolt.
- **Wind:** 12 tumbleweeds rolling and 28 pieces of debris fluttering across (+x) at 8–22 m/s, also drifting back with the road.

**Round 2 feedback** (owner, 2026-11-23) and what changed:
- **Road texture moves too.** The road and its sand shoulders now scroll at the road's speed. The asphalt was redrawn with cracks, repair patches and reflective markers every 6 m (`desert-road-2.png`); the plain texture barely showed motion. `[agent-decided]`: the shoulders scroll as well.
- **Smoother sky transitions.** Presets now blend from whatever is showing: desert in over 10 s, clouds over 12 s, storm over 8 s, with smoothstep easing. Sun and fog blend too. Desert, clouds and storm share 13:00, so the sun never jumps.
  - Checked: the jump into the storm darkened the sky steadily over ~7 s.
- **Higher lightning threshold:** only hard cymbals and guitar-accented beats.
  - Each 0.1 s step is compared with the last 8 s. A strike needs an overall-loudness accent (top 2 %, 1.6× the average) or a crash-level hit in the top bands 6–7 (top 1 %, 1.8× the average), and it must be rising.
  - Strikes are ≥ 0.9 s apart, and the idle fallback moved from 6 s to 15 s.
  - Offline on Chan Chan: ~15.6 strikes/min over the storm, down from ~25–40. In-engine: 7 accent strikes in the storm's dense opening 12 s, no idle ones.
- **Road speed matches the BPM** (owner: "test").
  - Chan Chan is 118.5 BPM with a beat at 0:19.79, measured from the file; the count-in clicks are 118.0.
  - The road covers 7 m per beat (13.8 m/s), sand repeats every 2 beats, and a telephone pole passes every bar (28 m).
  - The default is 118 BPM when no song is running.
- **Something new pops up on the horizon on every beat** while the road is really moving (> 60 % speed), one per side.
  - Pop-ups grow in with a small overshoot (0.35 s). Props that reach the near end wait to be popped up again instead of wrapping.
- **4:50 storm again** (see the table).

**Round 3** (owner, 2026-11-23):
- **Keep players on the road** while the road effect is on, and move anyone already off it back to the middle.
  - Read as "while the desert road is showing", including the stops at 2:09/3:58 `[agent-decided]` — confirm.
  - Invisible 20 m walls stand along both asphalt edges (x 52 / 76, full length); their colliders exist only while the desert is on.
  - Each client checks its own player when the desert starts and every 0.5 s after. Anyone outside the road (inside the scene) goes to the middle of the road at the same distance along it, facing the stage; beside the stage, they go just in front of it.
  - Checked in the preview: an avatar at x = 30 was moved to x = 64 when Chan Chan started; running and jumping at the edge stopped at x = 52.4.
- **Removed the dark rectangular repair patch** from the road texture (`desert-road-3.png`); it made the repeat too obvious. The cracks, markers and faint patches stay.

**Round 4** (owner, 2026-11-23): during climate transitions the clouds jumped abruptly dozens of times.
- Cause: each sky look had its own cloud speed, and the blend changed that speed 20 times a second. The renderer places the cloud layer at speed × total elapsed time, so every speed change teleported the whole layer. Before blending was added, the same thing caused one jump per switch.
- Fix: one constant cloud speed for every look (0.015 rad/s, one turn every ~7 min). Opacity and colour still blend. The storm's "racing clouds" are given up; faster clouds would need a different technique.
- Checked: during the 1:09 blend, frame-to-frame cloud-shape change dropped from 4–6 (jumping) to a steady 1.1 (drift), while the sky colour faded smoothly.

**Checked in the desktop preview** (2026-11-23, Test player):
- 0:00 desert road looks right, and frame comparison shows the sides moving while the road strip stays put.
- 1:09 clouds roll in.
- 1:42 storm: dark sky, bolts visible in front of the audience, 4 strikes in ~3 s on music hits, debris flying.
- The live-stream version is not tested yet. Lightning on the live stream depends on Decentraland's own analysis values, but the trigger is relative only, so the scale of those values shouldn't matter.

## Eucalidian Membrane — 4D corridor (owner, 2026-11-23)

**Owner's vision:** mysterious; weird geometric shapes and physics; strange shifting shapes that seem to have more than 3 dimensions; particles and strange skyboxes at times; a sense of always moving forward.

**Tempo** (measured from the file with librosa): a steady **100.0 BPM** from start to end, beat grid at 0.04 s + n × 0.6 s.
- 4/4 until about 2:39. From there the riff is in **5/4** (3.0 s bars) until about 3:44, and again from 3:55 to 4:30.
- The 5/4 riff accents every 2.5 beats, on beats 2 and 4½ of the 5-beat grid (kick onsets folded onto the grid).
- The tempo doesn't change between sections; what changes is the meter and the accent pattern.

**Owner's timeline** (file time; snapped to the measured change where there is a clear one, all within 1 s):

| Time | Owner | Built as |
|---|---|---|
| 0:00 | Chill, mostly pleasing | Twilight sky (violet / teal, first stars) swelling slowly, gentle warp particles drifting toward the audience. No corridor, no tesseract (owner, round 2) |
| 0:48.15 | More mysterious, less forward, heavy fog, particles suspended in the air | Heavy mist (fog 0.024), the corridor appears, standing still and not pulsing (owner, round 2), dense motes (up to 650) hang in the air |
| 1:32.85 | Moving forward again, less hazy | Twilight again, corridor and warp particles flow |
| 2:14.4 | Threatening, heavy riffs, darker | The tesseract appears (owner: not before 2:14). Black / blood-red sky snapping with the riffs, red corridor twisting faster, bass jolts the shapes |
| 2:42 (owner's) | Breaks down, weird, 5/4, floating geometric shapes, shifting colors | Prism sky cycling hues, corridor stops, floating shapes, two 5-cells, hyperspheres |
| 3:20 (owner's) | Climax of weirdness | Lattice sky image, everything faster and bigger, corridor rushing at 2 frames per beat |
| 3:43.75 | Goes still, calms down | Suspend (owner, round 2: not literally still): the flow stops and the shapes keep turning slowly, like an idle animation; still indigo sky, bright stars, colors wash to blue-white |
| 3:55.85 | Back to the chaos | Climax look again |
| 4:32.95 | Still, more mysterious, slowly fading away | Void sky fading over 20 s, motes, everything dissolves over ~24 s |

Built in `src/show/membrane.ts`, the new sky presets in `src/skyReactive.ts` and `EUCALIDIAN_MEMBRANE` in `src/show/songs.ts`. Everything below is `[agent-decided]` unless stated above:
- **Corridor:** 16 glowing square frames (40 m) around the stage and audience, twisted into a corkscrew (3°/m). With "forward" on, they flow toward the audience at one frame per beat (12.9 m/s at 100 BPM), with warp particles streaming the same way. A new frame takes the next palette colour, so mood changes wash in from the far end.
- **Tesseract:** a 4D cube above the stage (x 64, y 23, z 98), rotated in four planes and projected into 3D with perspective, so it keeps turning itself inside out. Vertices nearer in the 4th dimension draw larger. Bass hits push its rotation.
- **Breakdown shapes (5/4):** 16 floating primitives (cubes, rods, slabs, cones, spikes, lenses, discs) orbiting at 7–30 m. On every 5/4 accent they pop, snap-turn 90° and step 36° around the hue wheel. Two 5-cells (4D simplexes, 5 vertices, a nod to the 5/4) flank the stage. Four hyperspheres cross our space: each grows from a point and shrinks back once per 5/4 bar.
- **Sky presets:** `membrane`, `mist`, `threat`, `prism` (hue cycles every 15 s), `tessellate`, `stillness` (no audio reaction), `void` (20 s fade).
  - `tessellate` uses a generated 2:1 panorama, `assets/Images/membrane-sky.jpg`: a five-fold quasicrystal lattice of neon lines (`tools/make-membrane-sky.py`). The image switches in instantly (sky images can't blend), and it may take a moment to load the first time.
- **Colours** follow the sky: each sky preset picks a palette for the corridor and shapes.
- **Particles:** 320 warp streaks + 420 motes, inside the 1,000-particle scene budget.
- **Admin panel:** the Effects tab now has set buttons (General / Chan Chan / Membrane), because 28 effects no longer fit one page.
- Desktop only for the sky, sun and fog (as with the other songs). Shapes, corridor and particles show on every client.

**Round 2** (owner, 2026-11-23): "decent start".
- The tesseract only from 2:14. The opening is more chill: no corridor ("cube spirals"), a slower sky, sparser and slower warp particles.
- 0:48: the corridor no longer pulses with the bass; more particles (650 motes, filling the air in ~4 s).
- 3:44: suspended rather than frozen. Motion slows to 12 % over about a second, shapes keep turning and bobbing, no pops.

**Not checked in the preview yet:** the scene built cleanly, but the Explorer connection dropped before the in-world check.

## Pause for a Little While — frenzy and red snow (owner, 2026-11-23)

Measured from the file: a steady 143.6 BPM throughout, with a beat at 0.09 s. The drop at 0:28 and the return at 3:33 show clearly in the audio (0:28.5 and 3:33.5); the other changes have no sharp edge in the file, so the owner's times are used as given.

| File time | Owner's description | What the scene does |
|---|---|---|
| 0:00 | Very upbeat; sky shimmering and changing colors, spotlights dancing and changing colors around the screen, over the top and chaotic | `frenzy` sky + spotlight dance |
| 0:28.5 | Complete change of vibe, super calm; sunset, cloud intensity and colors pulsating softly with dithering; red particles falling softly like snow, soft-edged texture | `dusk` sky + red snow falling |
| 2:14 | Still calm, a bit more momentum forward | `duskFlow` sky (warmer, breathes twice as fast) + the snow drifts toward the audience |
| 2:40 | Back to the soft calm | as 0:28 |
| 2:54 | Strong build-up, particles slowly floating upward | `duskRise` sky (a 12 s climb to hot pink and gold) + the snow turns and floats up |
| 3:06 | Resolves to the same calm | as 0:28 |
| 3:20 | The build-up again | as 2:54 |
| 3:33.5 | Back to the frenzy | as 0:00 |

Built in `src/show/spots.ts`, `src/show/embers.ts`, the new sky presets in `src/skyReactive.ts` and `PAUSE_FOR_A_LITTLE_WHILE` in `src/show/songs.ts`. Everything below is `[agent-decided]` unless stated above:
- **Frenzy sky:** saturated night colors whose hue cycles every 5 s, and each part of the sky (zenith, horizon, rim, clouds) wobbles ±65° in hue at its own rate, so the parts slide against each other. Snaps to the music.
- **Spotlight dance (`spots-dance`, in the General set):** the three truss spots are taken over, and four more heads join them: two at the screen's top corners (with lights) and two uplights on the stage floor (beams only). That makes 5 lights in total, inside the Medium preset's cap of 6.
  - Every head sweeps along a moving path (one sweep per 4 beats, pushed by bass hits). The pattern changes every 2 bars: unison, mirrored, free-for-all or a rolling fan.
  - Every head changes color on the beat (2.4 changes per second, under the 3-per-second photosensitivity limit), from a saturated palette that avoids pure red.
  - Spot lights have no visible beam in the air, so each head carries a fake one: three crossed planes with a soft wedge texture (`assets/Images/beam-wedge.png`).
  - When the effect stops, the beams shrink away and the truss spots swing back to their own aim and color.
- **Dusk skies:** the clouds breathe in opacity, brightness and hue on a slow wave. Part of the wave is replaced by smooth random noise (the "dithering"), so the breathing never looks mechanical. Breath length: 6.7 s (4 bars) when calm, 3.35 s at 2:14, 1.67 s (1 bar) in the build-ups.
- **Red snow:** one emitter of up to 600 soft red discs (`assets/Images/soft-dot.png`) over the audience and the stage front, in world space.
  - Falling: from 24 m at about 1 m/s.
  - Rising: from the ground at 0.75 m/s. Flipping gravity also turns the snow already in the air, so it slows, stops and floats up.
  - The Membrane's particle systems are never on during this song, so the scene's live-particle budget holds.
- Both textures come from `tools/make-pause-textures.py`.
- The sky now takes the shorter way round when the time of day changes (21:00 → 18:30 used to sweep through almost a full day).

## Sky ↔ FFT mapping (experiment)

Status: first build running (`src/skyReactive.ts`). The sky is pinned at 21:00 so the colors and spotlights read.

**First observation (2026-11-23, desktop preview, the default test video on the Stage Screen, 6 frames 0.4 s apart):**
- Zenith (purple) and ground ambient visibly pulsed with the audio: the zenith's red channel ranged 68–113 across frames.
- The horizon stayed near full cyan the whole time, so the mids mapping is close to saturated with this content.

This is not yet tested with the owner's own backing tracks.

Each channel has its own auto-gain (divided by its decaying peak) and fast-attack/slow-release smoothing, so quiet and loud streams both use the full range.

### Sky presets

Presets live in `SKY_PRESETS` in `src/skyReactive.ts`. `setSkyPreset(name)` switches between them, ready for per-song timelines and the admin panel to call. The same band → sky-part mapping is used in both.

| Preset | Use | Look | Motion |
|---|---|---|---|
| `intense` | intense songs. **Owner: OK as is**, keep as a preset (2026-11-23) | night (21:00), purple zenith / cyan horizon / bright clouds | snaps up and back fast |
| `sunset` | calm songs (owner request: fast ramp-up, dampened ramp-down, sunset colors from red to yellow, clouds colored independently) | 18:30, deep red at rest → orange → yellow on swells. Clouds: dusk violet → pink → peach-gold | rises in ~0.1 s, fades over ~2 s. The level is measured against the song's own recent quiet moments, so ordinary passages sit around orange and only swells reach yellow |

**`sunset` observation (2026-11-23, desktop preview, default test video, 16 frames 0.5 s apart):**
- The first version, without quiet-moment tracking, sat near yellow and looked washed out. Fixed by measuring against the song's quiet moments and lowering the brightness.
- After the fix, the zenith moved between red-orange and amber (green channel 59–121), with one clear swell that faded over about a second.
- The ground reads deep red. In earlier daylight screenshots the default terrain already looked reddish, so this isn't clearly caused by the preset. TBD: judge on the owner's screen.
- Not yet tested with a calm backing track.

Scene start: the effects list starts with Sky · Sunset on (`DEFAULT_EFFECTS`). `[agent-decided]` Turning every sky preset off returns the regular time-of-day sky.

| Visual | Driven by | Why |
|---|---|---|
| Sky zenith (top of sky + sky ambient) | low bands (0–1, bass/kick) | big slow color field breathes with the beat |
| Sky horizon + rim glow (+ equator ambient) | mid bands (2–4) | vocals/guitar body |
| Cloud color | high bands (5–7) | shimmer, cymbals, pick attack |
| Nadir (ground ambient — the "ambient light") | overall amplitude | whole-venue light level follows loudness |

Mapping values (palette, gains, smoothing) are proposed `[agent-decided]` and are expected to be retuned by ear and eye.

## Open questions

- `[OPEN: is the show audio the Stage Screen stream?]`
- `[OPEN: owner supplies timelines for the other 11 songs]` (Chan Chan's, Eucalidian Membrane's and Pause for a Little While's are in)
- `[OPEN: confirm "high valence sounds" = sharp high-frequency hits for the lightning]`
- The surroundings beyond the scene edge, now that the landscape is hidden: TBD: not discussed yet. (placeholders in `src/show/songs.ts`)
- What the placeholder effects (particles, spotlight pulse, screen glow pulse) should look like: TBD: not discussed yet. (Pause for a Little While's red snow and spotlight dance are separate, real effects.)
- Should visitors who arrive mid-song catch up to the song's timeline? TBD: not discussed yet.
- Surroundings environment: TBD: not discussed yet.
- Onset detection threshold and how long the silence must be: TBD: tune with a real backing track in the preview.

Decision history: [decisions.md](decisions.md)
