# Stage — live guitar show venue 🎸

_Working design document. Last updated 2026-11-25._

Markers: `[OPEN: …]` reached but not answered · `TBD:` nobody knows yet · `[agent-decided]` chosen by the assistant, waiting for the owner's yes.

## What it is

A Decentraland concert venue where the owner performs live: **pre-recorded backing tracks with live guitar played over them**, streamed into the scene. The audience gathers in front of a stage with a large screen. Every song in the set list has its own sequence of ambient changes (sky, lights, particles…), and most of those react live to the sound of the stream.

## The venue

- **Capacity (owner):** the stage should fit 40 people easily, with room for more.
  - Read as the venue/audience area, not performers on the stage itself, since the performer is one guitarist. `[agent-decided]` — confirm.
- **Scene size (owner):** larger than the original single parcel, with empty padding around the stage to give the effects room.
  - Parcel layout: first 4×4 (owner, 2026-11-23), then 8×8, then 12×12 parcels (192 × 192 m) (owner, 2026-11-23, for Luna Roja's sea; parcels −2,0 → 9,11, base 0,0, so x runs −32..160 and z 0..192).
  - **18×16 parcels, 288 × 256 m** (owner, 2026-11-27: grown 3 parcels to each side and 4 to the north, so the trees around the scene sit further away and there is more water). Parcels −26,−6 → −9,9, base −21,−6 unchanged, so nothing in the scene moved: x runs −80..208 and z 0..256 (`SCENE_BOUNDS` in `src/venue.ts`). From the crowd the edge is about 200 m ahead and 140 m to each side. The "Sea" Water Plane was resized to cover it all (centre 64, 128; 287.6 × 255.6 m). The moon, the sun's glitter, the headland and the boat sit as far out as the scene allows, still capped at 170 m. Chan Chan's desert sand still covers only x 0..128, z 0..128, with the plain ground around it. Not checked in-world.
  - **Raised venue over the sea** (owner, 2026-11-23): the venue floor is 2 m up (`src/venue.ts` → `FLOOR_Y`) on a T-shaped pier: the audience pier (Venue Ground, x 40–88, z 10–80, with Venue Ramp from the south edge at z 0–10) and the terrace behind the stage (Venue Terrace, x 28–100, z 80–96). The Sea Water Plane covers the whole scene at y ≈ 0.4. The Stage group is lifted 2 m and every show module adds `FLOOR_Y` to its heights.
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
- Rapid flashing must stay at or below 3 flashes per second (photosensitivity). Strobe-like effects need an off/tone-down switch: that switch is **Calm visuals**, below.

### Calm visuals (owner, 2026-11-25)

A button at the bottom right of every player's screen (`src/calmUi.tsx`), for people sensitive to flashing lights. It is each player's own choice: never synced, off by default, and not remembered between visits. The switch lives in `src/comfort.ts`; every effect module reads it where it would flash, snap or pulse. While it is on:

- **Sky:** the colors and clouds are a slow follower (2 s time constant) of the look they would otherwise show, so nothing in the sky moves with the beat. Preset changes take at least 4 s, sky flashes are dropped, and sky images are not shown (an image can only appear at once; the preset's colors stand in for it).
- **Spotlights:** the heads glide slowly and never snap or flash; colors change every 16 beats instead of every beat.
- **Drum lights, flares and strobes:** Resistiendo's drum lights are off, the moon does not flare on the snare, the oil blobs and the eye's iris do not flash, lightning shows one steady bolt at most every 5 s, Schadenfreude's beacon holds steady and its pillars grow in over a couple of seconds.
- **Glows that follow the music** (yellow spots, oil blobs, ground veins, gentle lights, saucers) swell slowly instead of pulsing with every hit; color changes drift instead of stepping.
- **Demasiado:** no view bump, softer flames at most one burst every 1.2 s, the slams' glow and shockwave at 30 %.
- Not changed: movement of objects (monoliths, saucers, aliens, tentacles, the pendulum), particles (snow, rain, leaves), slow sweeps.

A new effect that flashes, snaps colors or pulses with the beat must check `comfort.on` or use `calmRate`.

### Proven recipe: the bass pulse of the oil blobs (owner, 2026-11-25)

**Owner:** the way 5 años después's oil blobs pulse with the music is perfect: "the frequencies they respond to and the timing is spotless". Reuse this response in other songs, but on **different visuals**: do not repeat the blobs. Source: `src/show/liquid.ts`, `update()` and `paint()`.

- **Input:** the bass only, `bands[0] + bands[1]` (sub-bass and bass, about 20–110 Hz: the kick and the bass guitar).
- **Auto-gain:** divided by its own decaying peak, `peak = max(raw, 0.01, peak × (1 − 0.15·dt))`, so quiet and loud passages both use the full range.
- **Shaping:** `target = min(1, raw / peak)²`. Squaring keeps the in-between level low, so only real hits stand out.
- **Timing:** follow the target at **16/s rising** and **3/s falling** (`level += (target − level) × min(1, rate·dt)`). The pulse lands with the note and dies away over about a third of a second.
- **What it drives in the blobs:**
  - Size: `× (1 + swell·level)`, written every frame. `swell` is 0.2 in the groove, 0.3 heavier, 0.45 for the lone blob in the bass break.
  - Glow: `glow × (0.55 + 0.9·level)`, painted 10 times a second. It never drops below 55 %.
- **Beat-locked layer** (heavier sections): a squash on beats 2 and 4 from the song's beat clock, `exp(−5 × fraction of the beat)`, 0.1–0.12 deep. It sits on top of the bass swell, not in place of it.
- **Without analysis** (mobile, Bevy, silence) the level stays 0: everything rests at its base size and 55 % glow.

- **Speaker cones** (owner, 2026-12-19: in every song, very subtle): the sixteen cones of the two giant amp stacks beside the stage move with the deep notes (`src/show/speakerCones.ts`, always on). Each pushes out up to 16 cm, widens up to 7 % and its dust cap swells up to 40 % with `feel.bass` (round 2, owner: the first amounts, 3.5 cm and 8 %, could only be seen from right in front; it must read from the back of the audience area). Round 3 (owner: visible enough now; the shrinking looked too damped, half as much): they fall back at 6/s, twice as fast as `feel.bass`. Round 4 (owner: the damping is good; the change in size a tad less, about 20 %): 12.8 cm, 5.6 % and 32 %. The model's cones are baked into one mesh, so each is covered by a cone and cap made in code, as children of the tower entities. `[agent-decided: the amounts; the code-made cones' color may differ slightly from the model's]` Not checked in-world.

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
  - Music from the very first frame: 5 años después, base-impro, Bossa Super Nova 2, Eucalidian Membrane, Schadenfreude (added 2026-11-25, the 15th track).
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
- **Set list (owner, 2026-11-27):** seven songs, in this order: Pause for a Little While, Chan Chan, 5 años después, Luna roja, How Deep Is Your Love, Schadenfreude, Demasiado. About 39:15 from the first file's start to the last song's last sound (38:42 of music without the count-ins; 39:24 with the 1.5 s chirps). `src/show/songs.ts` lists them in that order, each with its own timeline.
- **Set list (owner, 2026-12-19):** Resistiendo is back, eight songs, about 45:40 from the first file's start to the last song's last sound. Order: Pause for a Little While, Chan Chan, Resistiendo, 5 años después, Luna roja, How Deep Is Your Love, Schadenfreude, Demasiado. Resistiendo's position is `[agent-decided]`.
- **Shelved songs (owner, 2026-11-27; Resistiendo back on 2026-12-19):** Tossa de Mar, Eucalidian Membrane, Veiled Incantations, base-impro, Bossa Super Nova 2, Vista desde arriba and You Were Already There are out of the set list and the panel. Their originals and chirped copies are in `songs/shelved/` (the old 15-track analysis is in `songs/shelved/features/`). The timelines of Tossa de Mar, Eucalidian Membrane and Resistiendo are in the git history (commit 38c00b2). Their effects stay in the Effect presets tab, so they can be reused in other songs. `trackFingerprints.ts` and `localSongFiles.ts` were regenerated for the seven tracks; the kept fingerprints came out identical.
- **Panel visibility:** admins only. The tabs are inside the Admin Tools panel and use its admin list.

## Admin panel

Owner request (2026-11-23): customize the Admin Tools panel with a list of effect presets to toggle and a list of songs, each kicking off its own set of effects. Placeholders for now.

- Two tabs were added to the panel's header (`assets/asset-packs/admin_tools/AdminPanel.tsx`, contents in `src/show/AdminShowTabs.tsx`):
  - ⭐ **Effect presets:** each preset has an ON/OFF toggle. Effects in the same group replace each other; for now only the sky presets form a group. The change applies for everyone (synced). During a song, a manual toggle lasts until the song's next marker.
  - ▶ **Set list:** shows the status line (song, time, next marker) and lists the songs with **Arm** and **Start now** buttons, plus **Stop song**.
    - **Arming shows only the scenery** of the song's opening look (owner, 2026-11-25): its sky and the effects marked `scenery` in `effects.ts` (the desert road, the sea, the moonlight, a moon already up, Tossa's sun and coast, the venue walls). Animations, lights, fires and particles wait for the song itself: the opening marker fires when the file reaches 0:00, after the chirp's lead-in. A new effect that is part of the place gets `scenery: true`.
- Effects list (`src/show/effects.ts`):
  - Real: Sky · Intense, Sky · Sunset, Sky · Desert sun, Sky · Clouds, Sky · Storm (the sky group), Desert road, Road moving, Wind, Lightning, Distant thunder.
  - Placeholders: Falling particles, Spotlight pulse, Screen glow pulse. They show in the panel but don't do anything yet.
- **All effects are visual only (owner, 2026-11-23):** no sound effects. Thunder and wind are flickers, bolts and flying debris, never audio, so nothing interrupts the music.
- ▷ **Test player tab** (owner request, 2026-11-23: "a panel to play and hear each of the songs"):
  - Only the admin hears it. Nothing is synced.
  - It runs the song's timeline in exact sync, from when the audio starts playing.
  - Where the audio comes from (2026-11-27):
    - **Bundled with the scene** (owner, 2026-11-27: Chan Chan, Luna roja and 5 años después, to test in the published scene): `assets/Audio/test-songs/`, trimmed just past the last sound, 160 kbps, about 24 MB in all. Played as a global `AudioSource`; the clock starts on its playback event (25 s fallback). Used in the preview too, so the preview tests the published path.
    - **Local preview only:** the other songs stream their original from `songs/` through the preview's content server (`songs/` is never published).
    - **None** (the published scene, a song not bundled): the button reads **Visuals** and the timeline runs muted (owner, 2026-11-27: the show must run even with the file missing).
  - The effects are fed the track's pre-computed analysis, because the scene's analysis reads nothing from these sources. All seven songs' analyses are bundled (`assets/Audio/test-songs/*.json`), so the effects move with the music even when it is muted.
  - A stream can't seek, so each marker's **From here** button replays the visuals from that point with the music muted.
  - Tools: `tools/export-scene-test-songs.py` builds the bundled files and `src/show/sceneSongFiles.ts` (re-run when the set list or the bundled songs change); `tools/export-test-data.py` builds the preview-only ids in `src/show/localSongFiles.ts` (re-run after adding tracks or moving the project folder).
  - Known limits: the stage video player cannot play these local files (it stays at "none"), which is why this doesn't use it. The bundled `AudioSource` path is not yet checked in-world.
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


**Round of 2026-12-19: layers that follow the music** (owner: improve Chan Chan; everything below is `[agent-decided]`, not checked in-world):
- **Under the sun** (0:00–1:09 and 4:16–4:50): the sun's rays fan out behind the stage, pale gold, one frequency band a ray (`sunburst-desert`, 5 años después's sunburst in another palette).
- **The storm** (1:42, 3:22, 4:50): real rain, a cold grey downpour that thickens with the music's swells (`rain-storm`), and white ripples on the wet road for the notes, kicks and snares (`ripples-squall`).
- **The stop-time part** (now from 2:08.1, where the performer's strums start; it was 2:09): the rain thins to a drizzle and **a bolt of lightning lands on every "chan"** (`lightning-hits`, the same hit list the performer strums, `CHAN_CHAN_HITS`), nothing in between. One short flash a hit, at least 0.3 s apart and never more than three in a second; from 2:52 the list is the loudest hits only, a best guess. Toggled by hand outside the song it behaves like `lightning`.
- **The near-silence** (3:58): drizzle. **The sun comes out** (4:16): the rain stops, the rays return.

**Owner on that round (2026-12-19):**
- **No rings on the ground:** they make no sense on the road. Removed.
- **No raindrops:** falling straight down, they broke the impression of driving. Removed (the alternative offered was slanting them with the road).
- **Less lightning, on the main accented beats heard in the sound:** it felt constant. The bolt on every "chan" is gone; all storm parts use the accent detector again, with stricter ratios and a 3 s cooldown: about 10 strikes a minute in the loud storm parts and 6 in the stop-time part, measured on the track's analysis (it was about 30 and 13). `[agent-decided: the amounts]`
- **The final storm (4:50):** the road stays still.
- "Road stops" is back at 2:09. The sun's rays stay. `rain-storm`, `rain-drizzle`, `ripples-squall` and `lightning-hits` remain in the panel, unused by the song.

## Eucalidian Membrane — 4D corridor (owner, 2026-11-23)

> **Back in the set (owner, 2026-12-19):** "bring back Resistiendo, bring it back to the debug panel, and prepare it to be part of the set, and make the visuals awesome". It was shelved from 2026-11-27 to 2026-12-19; its tentacles also play in Demasiado and Schadenfreude. See the round of 2026-12-19 below.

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
| 0:00 | (silence in the file) | the resting sunset, as while armed |
| 0:01.7 | Very upbeat; sky shimmering and changing colors, spotlights dancing and changing colors around the screen, over the top and chaotic | `frenzy` sky + spotlight dance, from the music's first hit (owner, 2026-11-25: not when the song is armed) |
| 0:28.1 | (the frenzy's last hit) | the spotlights go out on the hit, in 0.3 s, their lamps dimming with the beams (owner, 2026-11-25: no lingering lights) |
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


**Round of 2026-12-19: the contrast** (owner: the over-the-top start and end against the calm parts is the song; accentuate it, the calm parts very soothing. The layers are `[agent-decided]`, not checked in-world):
- **The frenzy** (0:01.7–0:28.1 and 3:33.5 to the end) piles everything on, all of it following the music: a confetti storm in every color over the crowd, thicker the louder it gets, a gust on every kick (`confetti`, `src/show/confetti.ts`, at most 660 particles); a sunburst in every color behind the stage, one band a ray (`sunburst-frenzy`); the horizon full of colored lights, one band each (`city-frenzy`); rings across the sky on kick and snare (`rings-frenzy`). All of it starts and stops within a third of a second: on the last hit the confetti in the air is removed, the rings are cleared, the rays and lights are gone.
- **The calm parts** get one slow thing: nine tall curtains of light beyond the stage and round to the sides, an aurora in rose, violet and peach (`aurora-calm`, `src/show/aurora.ts`). Each breathes with one band and the overall swell, following them over about a second, so nothing lands on a hit. It fades in over 6 s after the frenzy, drifts a little faster with a touch of teal at 2:14 (`aurora-flow`), and stretches upward and brightens through each build-up (`aurora-rise`). The frenzy's return cuts it off in half a second.
- Textures: `aurora-curtain.png`, `confetti.png` (`tools/make-pause-textures.py`).

**Round 2 of the frenzy** (owner, 2026-12-19: "a bit too much", the final section most of all; the lights a little less fast; the falling pieces a sprite and less colorful). Amounts are `[agent-decided]`, not checked in-world:
- **Confetti:** soft four-point sparkles (`confetti.png`) in two warm ranges, gold to warm white and rose to peach, about a third fewer. No more plain rectangles in every color.
- **Opening frenzy:** the spotlights dance at two thirds of their speed (`spots-dance-easy`); the sunburst is shorter and dimmer and changes color once a bar, not every two beats; the sky rings go out on the kick only; the colored lights on the horizon are removed.
- **Final section (3:33.5):** tamer still: spotlights at half speed (`spots-dance-slow`), under half the confetti with softer gusts (`confetti-light`), a shorter sunburst in warm colors only (`sunburst-frenzy-soft`), no sky rings.

## Demasiado — heavy epic rock (owner, 2026-11-23)

**Owner's vision:** heavy, energetic rock in mixolydian, epic at times, a huge sound. Spotlights and flares (textured particle effects) from the sides of the stage, on the beat, accenting the biggest moments. Camera shake on the 4/4 beat and something huge thumping into the ground on the beat.

**Tempo** (measured from the file with an onset grid search): a steady **140.0 BPM** throughout, downbeat at 0.07 s (the count-in clicks), so beat n is at 0.07 + n × 0.4286 s. librosa's own beat tracker reported 143.55 BPM here, which is one of its fixed tempo bins, not the song's tempo. (Pause for a Little While's 143.55 BPM came from the same tracker. TBD: re-measure it the same way.)

| File time | Owner | Built as |
|---|---|---|
| 0:00 | Starts soft, leaves falling softly | `autumn` sky (amber dusk), falling leaves |
| 0:13.8 | Strong build-up | `rise` sky climbing to a gold glare; monoliths rise out of the ground and tremble; flames sputter faster and faster; spotlights converge and climb skyward |
| 0:17.2 | Huge guitar riff; camera shake on the beat; something huge thumping the ground on the beat | `anthem` sky (dark over fire); monoliths slam once a bar, from 7.7 m (round 2); flames on the 1 of each bar; spots snap to a new pose every bar; a softer view bump with each slam |
| 0:44.6 | Big build-up | as 0:13.8 |
| 0:48.1 | More energetic, double time | `anthemHot` sky; monoliths slam every beat (owner: fine as is); flames on beats 1 and 3; spots change pose every 2 beats |
| 1:15.5 | More epic, more energetic | Round 2 (owner: hide the pillars, something slow and awe-inspiring): the monoliths sink into the ground and a ringed gas giant rises slowly out of it behind the stage. `epic` sky (royal blue over blazing gold) swells slowly; spotlights sweep slowly up into the sky; one tall pair of flames every 2 bars |
| 1:44.2 (owner 1:43) | Soft again, falling leaves | as 0:00; the planet sets back into the ground over 12 s |
| 2:06.1 | Build-up | as 0:13.8 |
| 2:10.4 | The massive riff returns | as 0:17.2 |
| 2:36.1 | Build-up | as 0:13.8 |
| 2:37.8 | Riff B: a succession of 4 big build-ups | `crimson` sky. Each 4-bar cycle (round 5): 2 bars of build, the monoliths hovering and trembling harder, released by a slam on the crash; then 2 less tense bars stomping once a bar. beams converge and climb, flames sputter up, then a crash (all flames, slam, sky flash, view bump) on beats 8 + 16n: 2:41, 2:48, 2:55, 3:01.8 (measured) |
| 3:01.8 | Intense solo | `solo` sky (electric violet/cyan); slams every 2 beats; flames also answer sharp high-band accents in the guitar |
| 3:29.2 (owner 3:28) | Riff B, even bigger | riff B plus "even bigger": stomps every 2 beats in the less tense bars, flames every 2 bars, everything stronger; crashes at 3:29, 3:36, 3:43, 3:50, 3:56.6 |
| 3:57.1 | Riff B ends, softer drums, near silence | `hush` sky (dark, ember horizon); monoliths rest on the ground; spots fade out |
| 4:10.4 | Final, biggest build-up | as 0:13.8 plus "even bigger" |
| 4:13.8 | Ends in a super satisfying note | `blaze` sky (white-gold), the biggest hit of the show, spots straight up, flames held through the note |
| 4:15.5 | (after the note) | `afterglow`: cools back to the dusk over 10 s; everything else off `[agent-decided]` |

Markers sit on the beat where each change is heard, 0.02 s early. Owner's times are kept except 1:43 → 1:44.2 (where the riff actually stops) and 3:28 → 3:29.2 (the jump in the file, which is also the first crash of the bigger riff B).

Built in `src/show/rock.ts`, `src/show/leaves.ts`, the rock style in `src/show/spots.ts`, new sky presets in `src/skyReactive.ts` and `DEMASIADO` in `src/show/songs.ts`. Everything below is `[agent-decided]` unless stated above:
- **The huge thing thumping the ground:** two basalt monoliths (6 × 20 × 6 m) at x 34 and x 94, flanking the stage. They rise out of the ground over 3 s when the stage show starts, then fall 3.5 m to land exactly on the beat. Each landing flares a molten band at their foot, kicks up a dust burst and sends a glowing shockwave ring across the ground. In builds they hang at 7 m, trembling harder, and drop to land on the first beat of the next section.
- **The planet** (`src/show/planet.ts`): an 18 m-radius banded gas giant (`assets/Images/planet-bands.png`) with a 34 m ring (`planet-ring.png`), centred 45 m up behind the screen (x 64, z 108). It rises from below the ground over 26 s, slowing as it nears the top, and turns once every 90 s. Its axis points mostly at the audience, 28° below level, so from the crowd the ring reads as a narrow tilted ellipse and stays inside the scene (z 92–124, 15–75 m up). The ring glows a little brighter with the music, smoothed over seconds.
- **Flares:** two flame jets just outside the speakers (x 47.5 and 80.5), additive particles with an animated flame sprite sheet (`assets/Images/flare-flame.png`). Shot length, height and density scale with the hit.
- **Camera shake** (effect `shake`, can be turned off in the panel): Decentraland has no camera-shake API, and a scene camera would take the view away from the player. So each beat gives the local player a small upward impulse (`Physics.applyImpulseToPlayer`), and the view jolts with the slam. It is skipped while a player is mid-jump or off the ground. TBD: tune the strength (`BUMP = 5`) in-world.
- **Spotlights:** the same 7 heads as the Pause dance (5 lights), in a warm rock palette (white, amber, gold, deep orange). Poses are symmetric (V, crossing, all left, all right, wide up, down the middle) and snap on the bar. In builds and riff B, every beam converges on one point that climbs from the crowd to high above the stage. The beams widen and the lights brighten on every hit.
- **Leaves:** one emitter of up to 260 flat, tumbling leaves (`assets/Images/leaf.png`), tinted straw yellow to rust.
- Textures come from `tools/make-demasiado-textures.py` (leaf, flame sheet, shockwave ring).
- **Budgets:** 8 particle emitters in the scene now (the mobile soft limit is 8). Demasiado's live particles peak at about 480 (flames 300, dust 180); leaves (260) only fall in the soft parts. Lights stay at 5.
- **Admin panel:** two new sets, "Dem · Sky" and "Dem · Stage". The stage modes form one exclusive group; "Even bigger" and "Camera bump" are separate toggles. The set buttons now wrap onto two rows.

### Layers that follow the music (owner, 2026-12-19)

**Owner:** Demasiado is missing some oomph; give it a treatment like 5 años después's, taking ideas from it but keeping each song its own feel. It is an over-the-top, guitar-led, guitar-hero song: in the later sections the audience all plays air guitar too. Everything below is `[agent-decided]` and **not checked in-world**. Flames, monoliths, planet, tentacles, spots and marker times are unchanged.

- **"Guitar hero" (owner, 2026-12-19):** not the video game. The older meaning: the guitarist as an epic, heroic figure. Nothing in this song should look like a rhythm game. The first pass's note highway on the floor was removed for that reason.
- **Giant guitar strings** (`src/show/strings.ts`, effects `strings-*`; owner: liked, **for part of the song**): six strings from the lighting bar above the screen to 34 m up behind the crowd, fanning out. Each vibrates with one band (low E on the sub-bass … high E on the upper mids): its blur widens with the band's level. A note heard plucks the string nearest its pitch; a kick plucks the low E. In the first riffs and double time (0:13.8–1:15.5, 2:10.3–2:37.8), then from the bigger riff B (3:29.2) through the final note; not in the soft parts, the epic section, the first riff B or the solo.
- **Wings of light** (`src/show/wings.ts`, effects `wings-*`): two huge wings unfurl behind the stage, as if the guitarist's own, nine feathers a side up to 50 m long. Every feather follows one band, the wings open wider as the music swells and beat once a bar. Crimson in riff B (from 2:37.8), electric in the solo, fire in the final build-up, white-gold on the final note.
- **Pillar of light on the guitarist** (`src/show/heroLight.ts`, effects `hero-*`): in the solo and on the final note, a pillar from the stage into the sky that follows the performer's avatar around the deck (the middle of the stage when they are away). Its width and brightness are the lead guitar's bands (upper mids); every note heard sends a ring climbing up it.
- **Lighters in the crowd** (`src/show/lighters.ts`, effects `lighters-*`): small flames held up at arm's length over the audience area, swaying together once a bar, each flaring with one of the mid bands, all lifting with the swells. 30 in the soft parts, 46 brighter under the planet, 16 embers in the near-silence.
- **Crowd air guitar** (owner; round 2, 2026-12-19: more of it, on both repetitions of riff B): from the first riff B (2:37.8) through the solo to the end of the bigger riff B (3:57.1), and through the final build-up and note (4:10.3–4:15.5), every other player's avatar plays the performer's guitar emotes (riff / solo) with no guitar. Each client plays it on its own avatar at each cue, so a player who walks off is left alone until the next cue (every 8 beats in riff B). `crowd` windows on the song's performer part in `songs.ts`; no other song has them.
- **Shared with 5 años después:** only the analysis reading (`feel.ts`). No city lights, sunburst, ripples or rings here.
- **Without analysis:** strings hum faintly, feathers breathe and the wings still beat, the pillar holds its width with a ring on every beat, the lighters flicker on their own.
- **Calm visuals:** everything swells slowly; strings are not plucked, wings do not beat, at most one ring a second at half brightness.
- **Budget:** 96 more code entities (24 string planes, 18 feathers, 8 for the pillar and its rings, 46 lighters), four small textures (`string-blur.png`, `glow-line.png`, `feather.png`, `hero-beam.png`, from `tools/make-demasiado-textures.py`). No new lights or particle emitters. **Admin panel:** new sets "Dem · Strings" and "Dem · Hero".

**Round 2** (owner, 2026-11-23):
- The bump was too much on the main riff. It now comes only with the riff's slams (once a bar), at 70 % strength.
- Monolith slams on the main riff are a quarter as often (once a bar), and riff B's are half as often (once a bar; every 2 beats when bigger). Double time is unchanged. Slower slams fall from higher (3.5 / 5.6 / 7.7 m for every 1 / 2 / 4 beats).
- Flames are about half as often everywhere, including the build-up sputters and the solo's guitar accents (at least 0.8 s apart).
- The epic section hides the monoliths and raises the planet instead (see the table).

**Round 3** (owner, 2026-11-23):
- The slams felt on the wrong beat in the second riff (2:10), and the final build-up felt one beat late at both ends.
  - Checked in the file first: no skipped beat. Round 2 of the riff lines up with round 1 bar for bar, and the final build and note land on beats 584 and 592.
  - Cause (agent's read, not yet confirmed in-world): the song clocks (test player and live timeline) added up frame times. A stalled frame (e.g. textures loading at a section change) drops time from that sum while the music keeps playing. So the visuals fell further behind: about half a beat by 2:10 (slams between beats), about a beat by 4:10.
  - Fix: both clocks now follow real time from the moment the song started. The test player logs how far the old clock would have drifted every 30 s (`[test player] … lag real time by … s`), so the next test run shows whether this was the cause.
- The solo's spotlights move at 40 % of their previous speed; colours unchanged.

**Not checked in the preview yet:** the scene type-checks, but the Explorer wasn't reachable (it was likely at the sign-in screen).

**Round 4: tentacles** (owner, 2026-11-27: Resistiendo's tentacles, appearing later in the song). Agent calls:

| Time | Tentacles |
|---|---|
| 3:01.76 Intense solo | rise, a step every 16 beats (`tentacles-rise`) |
| 3:29.19 Riff B, even bigger | fully up, thrashing (`tentacles-thrash`) |
| 3:57.05 Near silence | sink back to their tips (`tentacles-lurk`) |
| 4:10.34 Final build-up | rise again |
| 4:13.76 The final note | thrash |
| 4:15.5 Afterglow | sink away |

- Their loop is 16 beats starting on beat 8 of the grid (`beat.loop` in `songs.ts`), where riff B and the solo crash (beats 424, 488, 584 …). They coil through each phrase's last bar and recoil, with a small sky flash, on its crash. Resistiendo's 32-beat loop stays the default.

**Round 5** (owner, 2026-11-27):
- The two tentacles behind the stage moved out to the sides, from x 22 and 106 to x 0 and 128 (z 104). From the crowd they sat right behind the monoliths and curled into them; now they stand about 11° to the side of each, and their tips stop well short.
- Riff B's monoliths: each 16-beat cycle is a 2-bar build like the build-ups (hovering at 7 m, trembling harder and harder, the molten band warming), released by the slam on the crash (beats 8 + 16n), then 2 less tense bars stomping as before (once a bar, every 2 beats when bigger). After the last stomp they rise straight back to the hover. No view bump during the builds. Not checked in-world.
- Not checked in-world.

## Luna Roja — red moon over the sea (owner, 2026-11-23)

**Owner's vision:** a romantic song with upbeat parts, a bit Santana. The key image: a red moon rising on the horizon over the sea, with the audience seeing its reflection on the water.

| Time | Owner | Built |
|---|---|---|
| 0:00 | Soft, cozy: falling leaves, sunset | `lunaSunset` sky (rose/peach horizon, breathing clouds), falling leaves; the sun sits low behind stage left and sinks until 2:14 |
| 0:24.06 | Main guitar (live); the red moon barely shows over the horizon, rising very slowly | the moon starts rising; `lunaMoonrise` sky falls into night over 68 s |
| 1:32.06 | Fully over the horizon | the moon is clear of the water; leaves stop |
| 1:48.86 | Break, soft interlude | `lunaInterlude` sky (violet night, rose clouds breathing every 2 bars); warm lights drift up from the sea |
| 2:14.46 | Upbeat, prominent bass, distortion; sky and clouds respond with soft easing down; accent loud drum hits | `lunaGroove` sky (attack 7, release 0.45); loud bass hits flare the moon's halo and burst the glints on the water |
| 4:22.46 | Super hard riff, intense version of the interlude: lights, fire, more | `lunaBlaze` sky (the interlude layout burning crimson/gold); the sea lights become a fire-spark storm; flames on the riff's kicks and rock spots (`rock-luna`); the moon blazes and flares on every kick |
| 5:01.26 | Silence, slow build back | `lunaHush` sky; everything calms, the moon stays |
| 5:13.66 | Soft drum; keeps escalating softly | `lunaSwell` sky builds over 66 s; lights from the sea return; soft flares on drum hits |
| 6:20.06 | Fading out, over by ~7:00 | `lunaFade` sky over 40 s; the moon sets back into the sea over 40 s |

- **Beat:** a steady 150.0 BPM with a beat at 0.083 s; 8-beat bars (kicks on beats 1 and 6; the riff adds beat 4). Markers 0.02 s before the beat where the change is heard.
- **The sea** (`src/sea.ts`): the Sea Water Plane over the whole scene, shown only while `sea` is on (Luna Roja). Otherwise solid ground at floor height covers everything around the pier, so other songs have land. Waves at the Water Plane's own scale (~13.5 m per repeat, more of them on a bigger sea), glossy (roughness 0.22), not metallic, dark blue, so the moonlight's shine stays red. While the sea shows, invisible walls line the pier and anyone below the floor over the water is moved back onto it.
- **The pier:** Venue Ground + Venue Ramp + Venue Terrace, one strip x 40–88, z 0–96 (the terrace trimmed to the pier's width so it doesn't hide the reflection).
- **Moonlight** (`moon-light`): the sun's disc is hidden and its light comes from the moon's direction, low, tinted moon-red and twice the sky look's strength, so the water's own shine draws the moon's path on the sea. Loud flares briefly brighten it.
- **The moon:** a camera-facing disc (`assets/Images/moon-disc.png`, with a halo) at azimuth 50°, 3° in radius, cut off at eye level so it rises from beyond the sea. It's placed every frame relative to the camera, as far out as the scene allows (up to 170 m), and scaled with the distance, so it never moves or changes size as you walk. It clears the horizon 68 s after 0:24, then climbs slowly; it sets from 6:20. When another song's look takes over it disappears at once.
- **Snare flares** (`moon-pulse`): on the snare's measured places in the 8-beat bar (beats 3 and 7; the riff adds 4½ and 8), sized by the live snare band.
- **Night falls in the upbeat:** `lunaGroove` at 2:14.5 darkens over the section's first 4 bars (12.8 s) to deep night (21:00) with the stars fading in. The earlier sections stay at late dusk.
- **Yellow spots** (`luna-spots`, `src/show/lunaSpots.ts`): in the upbeat, two yellow spotlights at the stage's front corners, beams raised into the sky, swaying every two bars, pulsing with the bass.
- **Corner bursts** (rock mode `luna`): in the hard riff, flames burst outward from the screen's upper corners on the snare (beats 3 and 7 both corners, 4½ and 8 alternating) and on the riff's first beat.
- **Between songs** (`src/show/show.ts`): arming or starting a song applies its opening look at once; stopping a song (panel or test player) resets to the default look.
- **Admin panel:** two new sets, "Luna · Sky" and "Luna".
- **Round 2** (owner, 2026-12-19) `[agent-decided: the details]`, not checked in-world. **Interlude** (1:48.9): more going on, softly matching the music: twenty soft rose and amber lights over the sea, each swelling gently with one frequency band (`city-lanterns`, 5 años's horizon lights in another palette). **Upbeat** (2:14.5): it builds, so stage lights join the two yellow spots every 8 bars (2:40.1 the outer towers, 3:05.7 the inner towers, 3:31.3 the bar, 3:56.9 the deck: ten in all), raised in a fan, yellow and amber, each beam's brightness and width following the lows as the first two do (`luna-fan-*`, `spots.ts`); the three truss spots keep lighting the stage. **Hard riff** (4:22.5): no flames for its first 4-bar phrase, only the spots (`rock-luna-lights`); the flames come in with a hit at 4:35.3.
- **Stars lit by the notes** (owner, 2026-12-19: Luna Roja and How Deep Is Your Love are chill, so be subtle, less is more; `src/show/noteStars.ts`, effects `note-stars-*`) `[agent-decided]`: the one layer added here that follows the music. Every note heard lights one star in the sky over the sea, which fades over 4–6 s: higher notes light stars higher up, louder ones brighter. At most one star every 0.9 s from the guitar's entrance (0:24), every 0.6 s in the interlude and the slow build, every 0.3 s in the upbeat; none in the hard riff or the silence. With no analysis a star lights by itself every 2.6 s. Calm visuals: stars swell in over 1.5 s. Not checked in-world.

## How Deep Is Your Love — after Luna Roja, same moonlit sea (owner, 2026-11-24)

**Owner's vision:** played right after Luna Roja; reuse much of its look and keep the moon and the stars. Start very soft and get more intense from the distorted breeze part on.

| Time | Owner | Built |
|---|---|---|
| 0:00 | Very soft | `hdiylNight` sky (Luna's deep night, slightly lifted, stars); the sea, moonlight and the red moon already risen (`moon-up`: if Luna Roja left it set, it comes back up over a few seconds as the song is armed) |
| 0:22.55 | Main guitar (live): something subtle | `hdiylGlow` warms over 10 s, clouds breathe every 2 bars; soft lights drift up from the sea |
| 0:42.58 | Breeze part: leaves fall | `hdiylBreeze` (amber-rose horizon); falling leaves |
| 0:57.60 | Verse | `hdiylVerse`; lights from the sea |
| 1:22.64 | Chorus | `hdiylChorus` (follows the music); yellow spots; the moon flares on the snare |
| 1:42.66 | Breeze part | as 0:42 |
| 1:57.69 | (owner: 1:56) verse | as 0:57 |
| 2:22.72 | Chorus | as 1:22 |
| 2:42.75 | Breeze part, distorted guitar; more intense from here | **Sunrise starts** (round 2): `hdiylDawn`, first light over 15 s; the moonlight hands over to a sun rising from 5° below the horizon behind stage left, opposite the moon (the moon stays up); leaves, spots, snare flares |
| 2:57.77 | (owner: 2:56) | `hdiylDawnSurge`, brightening over 20 s; spots, flares, lights from the sea; the glitter follows the lead |
| 3:20.30 → 3:25.31 | Build-up → highlight | `hdiylDawnBuild` golden glare over 2 bars, the moon swells and lands on a big flare and a sky flash; highlight in `hdiylSunburst` with the fire-spark storm. **The sun clears the horizon**, the glitter turns toward it and the seagulls arrive. After 2 bars, `hdiylSunrise` with the moon left blazing |
| 3:52.85 → 3:57.85 | Build-up → highlight | as above; more seagulls; afterwards `hdiylMorning` and the fire sparks stay |
| 4:25.39 → 4:30.40 | Build-up → highlight | as above, plus falling leaves |
| 4:35.41 | Fade out | `hdiylMorningCalm`, a calm morning; the moon stays up, a few gulls, the leaves keep falling |

**Round 2** (owner, 2026-11-27): add the sparkles on the water and the seagulls from Tossa de Mar, gulls only while the sun is visible. The song was night throughout, so (owner) it starts at night and a slow sunrise begins about halfway, bringing the gulls in. Agent calls:
- **Glitter** from the guitar's entrance at 0:22.55: soft in the verses and breezes, shining in the choruses, following the lead from 2:57, blazing on the highlights. It lies toward whichever light is up: the red moon at night (fewer, dimmer rose-silver glints), the sun once it clears the horizon (3:25).
- **Sunrise** (`sunrise` effect, `src/show/tossa.ts`): Tossa's sun, same place, rising instead of sinking. -5° at 2:42.75, the horizon at 3:25.3, 3.5° at 3:58, 6.5° at 4:31, 9° at the end. Its disc is hidden below the horizon, and its light never comes from below it.
- **Seagulls** from highlight 1 (a few), more from highlight 2, a few in the fade. They only fly while the sun is up, in any song.
- **Skies:** seven new looks, all still at 21:00 like the rest of the song, so the time of day never sweeps: the dawn is in the colors. They replace the crimson night looks of the second half (`hdiylSurge`, `hdiylBuild` and `lunaBlaze` are no longer used here).
- Not checked in-world. To watch for: the sun disc at 21:00 with its direction set (Luna Roja hides it the same way, so it should show), and the red moon in a morning sky.

- **Beat:** a steady 95.865 BPM with a downbeat at 0.04 s; 4/4, kicks on 1 and 3, snare on 2 and 4. The moon flares on the snare hits heard in the stream (`snare: 'live'`), not on fixed beat places. Markers 0.02 s before the bar line nearest the owner's time. 1:56 and 2:56 moved to 1:57.7 and 2:57.8: the verse starts six bars into the breeze part, as at 0:42 → 0:57.6. The three highlights are 13 bars apart.
- **Rings on the water** (owner, 2026-12-19: subtle, less is more; `src/show/seaDrops.ts`, effects `sea-drops-*`) `[agent-decided]`: the one layer added here that follows the music. Every note heard opens a slow ring on the sea beside the pier or beyond the stage, widening to 4–10 m and fading over about 4 s: louder notes open wider rings, low notes fall near the pier. From the guitar's entrance (0:22.55) to the end: dim rose-silver at night (at most one every 0.8 s), a little brighter in the choruses, pale gold from first light, warm white once the sun is up. With no analysis a ring opens by itself every 3.2 s. Not checked in-world.
- **New effects** ("How Deep" set in the admin panel): fourteen sky looks, `moon-up`, `moon-swell`, `sunrise`. The glitter and the gulls are Tossa de Mar's; everything else is Luna Roja's.

## Resistiendo — something lurking, waiting to attack (owner, 2026-11-24)

> **Shelved (owner, 2026-11-27):** not in the set list. Track in `songs/shelved/`, timeline in the git history (commit 38c00b2), effects still in the panel. Its tentacles now play in Demasiado.

**Owner's vision:** a long, slow, menacing and epic buildup; something lurking, waiting to attack. A very marked tic-toc from the guitar arpeggios in the first half. New elements not seen in other songs.

| File time | Owner | Built |
|---|---|---|
| 0:00 | Slow buildup, tic-toc arpeggio | `resistDark` sky (near black, cold haze); a giant crescent pendulum lowers in over the front of the crowd and swings with a tic at one end and a toc at the other, every 2 beats, its edge glinting on each |
| 0:43.97 | (agent: a new layer on beat 80) | the first eyes open in the dark around the venue, one by one |
| 1:10.15 | Main bass riff (to the end) | `resistRiff` (zenith throbs red with the bass); cracks in the ground under the crowd glow with the bass (`veins`) |
| 1:45.06 | (owner 1:46) slightly louder | `resistSwell`; more eyes |
| 2:02.52 | Distorted guitars | `resistDistort` (rust horizon); the eyes and the blade's glint turn red |
| 2:19.97 | Drums much louder, marked snares, louder every loop, fills | `resistDrums` (snapping red); six tentacles rise around the venue, a step higher every loop, coil through each fill and recoil with a sky flash on the loop's first beat; they twitch and the eyes widen on the snare hits (live detection) |
| 3:12.34 | Much quieter, tic-toc back, drums climbing every loop | `resistHush`; tentacles sink to their tips; fewer eyes, which start creeping closer (85 s) |
| 3:29.79 | (agent: next loop) | `resistCreep`: a 70 s blend up to the climax; more eyes; the tentacle tips rise a little each loop |
| 4:37.43 | (owner 4:38) the fill before the climax | the pendulum is pulled up; `resistWake` (the sky splits behind the stage); a colossal slit-pupil eye opens behind the stage over that bar |
| 4:39.61 | Climax: loud drums, funky guitar, synth, the riff again and again | `resistAttack`; the eye fully open (flash), following each player with its gaze; red lasers from its pupil sweep the crowd (patterns change every 2 bars, width follows the synth); tentacles thrash; a swarm of eyes |
| 5:49.43 | (owner 5:59) drums die, bass riff and dim drone | `resistDrone`; the eye drops to a slit, peeps for a few seconds and shuts, the tentacles sink, the eyes back off; the veins (the bass) stay |
| 6:06.88 | (agent: the fade) | the last eyes close |

- **Beat:** a steady 110.0 BPM, beat at 0.355 s; the riff's loops are 32 beats from beat 128 (1:10.17). Markers 0.02 s before the beat. Every owner time is within about 1 s of a measured change, except the drums dying out: **5:49.4 in the file, not 5:59** (`[OPEN: owner to confirm]`).
- Built in `src/show/beast.ts`, ten sky presets in `src/skyReactive.ts`, `RESISTIENDO` in `src/show/songs.ts`; textures from `tools/make-resistiendo-textures.py`. Placement, sizes, colours, rates and the eye/laser/tentacle design are `[agent-decided]`.
- **Admin panel:** two new sets, "Resist · Sky" and "Resist · Stage".
- **Budget:** about 250 code entities (36 eye pairs, 6 tentacles × 10 segments, the pendulum, the sky eye, 6 lasers, the veins plane), no particles, no lights.
- **Round 1 not checked in the preview by the agent**; the owner reviewed it (round 2 below).

**Round 2** (owner, 2026-11-24):
- **Drum fills:** new `fill-lights` effect, on in the drum section, the eye's fill bar and the climax. One point light 10 m over the crowd flashes warm orange on the kick and cold white on the snare (live detection in the stream); the veins flare on the kick, the eyes widen on the snare. Full strength in the last two bars of each loop (the fills), 45 % before. At most one flash every 0.34 s, so never more than 3 a second (photosensitivity). Lights in the scene: 8 (the mobile budget).
- **Pendulum:** comes in with the bass riff at 1:10 instead of at the start. A thicker arm (0.55 m) with three collars, a hub at the pivot and a socket on the blade, all steel with a faint glow of their own, so it reads as a pendulum rather than a crescent moon. It descends only from 27 m to 21 m above the floor (blade centre); its lowest edge stays 18 m up, above the sightline to the screen's top (owner: it covered too much of the screen).
- **Tentacles:** no more jolts. The wave's phase now advances with a speed that glides between modes (it used to be time × speed, so a speed change at a marker jumped it), and recoils are a damped spring kicked by the hits instead of an instant bend.
- **The eye in the sky:** stray lines removed. Hidden parents now hide their children (`propagateToChildren`); before, the eye (squashed shut), closed eyes in the dark and hidden tentacles still drew their children. The eye no longer opens by squashing: its lids are a plane in front of it showing one of 32 frames (`beast-lids.png`, closed → open), so the iris stays round and the lids close over it. It shows shut for the first quarter of the bar, then opens.
- **Eyes in the dark:** eyeshine instead of cartoon slit eyes: small soft glows (`eyeshine.png`, 0.34 m), 0.2–0.35 m apart, amber or pale green-gold, red from 2:02 as before. Lower: 0.3–1.2 m above the floor, the few big ones 1.6–2.8 m. Only on the venue's sides now, always at least 30 m from its middle (beyond the pier's walls), even when creeping in.
- **Walls** (new `venue-walls` effect, General set; owner: as in the other songs): the sea's pier walls, on land, for the whole of Resistiendo. Players stay on the pier (x 40–88, z 0–96); anyone already outside is put back on the nearest edge.

**Round 3** (owner, 2026-11-25):
- The pendulum's handle (arm, collars, hub, socket) looked white. It now has the blade body's grey and glows exactly as much as the blade's body, glinting with it.
- The eye's closing felt laggy (it took 9 s). Now the lids drop to a slit in 0.7 s, it peeps through it for 2.5 s (the lids flutter slightly and it keeps following you), then shuts in 0.35 s.


**Round of 2026-12-19: back in the set** (owner; everything below is `[agent-decided]` and not checked in-world):
- **The track** is back in `songs/backing-tracks` and `songs/with-chirp`; its fingerprint is added to `trackFingerprints.ts` (the others untouched), its clip and analysis to `assets/Audio/test-songs/` (4.6 MB at 96 kbps), so it is in the Set list and Test player tabs again.
- **Place in the order:** third, after Chan Chan (its storm leads into the dark) and before 5 años después (the drone fades into the night rain). `[OPEN: owner to confirm the position]`
- **No performer part yet:** the song predates the performer's cues. `[OPEN: which guitar, which emotes and where]`
- **The timeline** is the one that was shelved, plus layers that follow the music:
  - A ripple on the floor for every note of the tic-toc, cold steel, and a blood-red one for every kick: in the dark opening (which had nothing moving for its first 44 s), up to the drums, in the quiet middle and at the end (`ripples-dread`).
  - From the distorted guitars (2:02.5): the stage lights as slow red searchlights (`spots-dread`).
  - In the drums section (2:20): short blood-red rays behind the stage, one band a ray (`sunburst-dread`), and dark red rings across the sky on the kick (`rings-dread`). The rays stop before the eye opens, because long rays would cross it.
  - In the climax (4:39.6): the rings burst from the eye itself on kick and snare (`rings-gaze`), and the stage lights snap from pose to pose every two beats in reds that change once a bar (`spots-attack`). Never a color change on the beat: saturated red.

## 5 años después — five years later: rain, a 70s light show, dawn (owner, 2026-11-25)

**Owner's vision:** a song of many contrasting parts: a sad, gentle piano and bluesy guitar opening; a gentle build with drums and bass; a funky bass break into a full 70s fuzz rock groove; a weird, dissonant jazz section; the sad melody back with much more momentum; a fade. The visual concept is `[agent-decided]`: a night in the rain that turns into a 70s liquid light show, falls apart, and ends with the rain stopping at dawn.

| File time | Owner | Built |
|---|---|---|
| 0:00 | Sad, gentle piano, bluesy guitar, no drums | `anosRain` sky (overcast night, a dim sodium city glow on the horizon that lifts with the piano); soft rain (`rain-soft`) |
| 0:32.02 | (owner 0:31) drums and bass come in gently, building slowly | `anosDrift` over 20 s; the rain eases (`rain-light`) |
| 1:04.02 | (agent: bar 24, where the build gets louder) | `anosClearing` over 30 s: the rain stops, a warm glow grows, the clouds open |
| 1:36.02 | The melody stops; the bass does something funky | `anosFunk` (dark, the zenith throbbing magenta with the bass); one big oil blob alone behind the stage, swelling with each note (`liquid-lone`) |
| 1:46.68 | (owner 1:47) full 70s fuzz rock groove | `anos70s` (burnt orange to mustard, plum zenith); twelve oil blobs fill the sky (`liquid-groove`, a new color every bar); the spotlights sway once a bar in 70s colors, dipping on the snare (`spots-groove`) |
| 2:29.35 | Heavier and funkier | `anosHeavy`; blobs faster and hotter, squashed on beats 2 and 4 (`liquid-heavy`); spots twice as fast, alternate heads crossing (`spots-funk`) |
| 3:01.35 | Weird dissonant jazz, mostly acoustic, drums all over the place, diminished scale | `anosJazz` (sickly green under violet, each part of the sky wobbling in hue on its own); the blobs shrink, turn sickly and are knocked about at random by the hits heard in the stream (`liquid-scatter`); spots off |
| 3:33.35 | Drums back in a groove, still dissonant, somewhat funky, building | `anosClash` over 40 s (acid green against magenta); blobs back on the beat in clashing colors changing every beat, growing and brightening until 4:58 (`liquid-clash`); spots snap to their own poses every 2 beats (`spots-clash`) |
| 4:58.68 | The sad melody returns, much more momentum and intensity | `anosReturn` (stormy blue, gold breaking through low on the horizon); heavy rain lit warm (`rain-heavy`); slow, wide, warm-white sweeps up into the rain (`spots-sweep`); the blobs sink away |
| 6:02.68 | Fade-out starts | `anosDawn` over 35 s (a pale dawn); the rain eases |
| 6:21.35 | (agent: the rain stops) | dawn only; the song file's last sound is at 6:29.9, the silent tail is ignored |

- **Beat** (measured with an onset grid search): a steady **90.0 BPM in 4/4** from start to end, beat at 0.035 s, so bars start at 0.035 + 2.667 n s. The snare is on beat 3 until 1:36 and on 2 and 4 in the grooves. Every owner time is a bar line; markers sit 0.02 s before it. The drums come in at 0:32.0 (a pickup at 0:31.4), the groove at 1:46.7. The jazz section's drums are free, so nothing in it is locked to the beat.
- **Rain** (`src/show/rain.ts`): one emitter over the audience and the stage front, thin streak billboards (`rain-streak.png`), up to 700 live drops. Soft 160/s, light 60/s, heavy 330/s with faster drops tinted warm.
- **Liquid light show** (`src/show/liquid.ts`, owner: the pulse is perfect; its response is the reusable recipe in [Audio reactivity](#proven-recipe-the-bass-pulse-of-the-oil-blobs-owner-2026-11-25)): 12 planes with oil-blob textures (`oil-blobs.png`, 4 shapes), 70–90 m from the crowd behind and around the stage, facing the middle of the crowd. They drift, wobble (one axis grows as the other shrinks), turn slowly and swell with the bass. Painted 10 times a second.
- **Spotlights:** the dance heads (`src/show/spots.ts`) get four new styles, driven by `setSongSpots`. Color changes are at most 1.5 a second (photosensitivity).
- Sky presets in `src/skyReactive.ts`, all at 21:00 so the time of day never sweeps; textures from `tools/make-anos-textures.py`. Colors, sizes, rates and the whole visual concept are `[agent-decided]`.
- **Admin panel:** four sets: "Años · Sky", "Años", "Años · Lights" and "Años · Rings".
- **Budget:** 13 code entities, one more particle emitter (14 authored in the scene; already over the mobile soft limit of 8 before this song, `[OPEN: fold some emitters together if mobile matters]`), no lights.
- **Not checked in the preview yet:** the scene type-checks; an Explorer window was open but not connected to the Creator Hub, so the agent didn't launch one.

### Layers that follow the music (owner, 2026-12-19)

**Owner:** improve the animations; an intense audiovisual experience, with taste but with lots of visual stimuli, and always something mapped to the audio analysis variables. Everything below is `[agent-decided]` and **not checked in-world**. The oil blobs and their pulse are untouched.

- **`src/show/feel.ts`** reads the analysis once per frame and shares it: each of the 8 bands against its own recent peak (rise 18/s, fall 4/s), the blobs' bass pulse, a slow overall `energy`, and three hit detectors (kick: bands 0–1; snare: bands 5–7; note: bands 2–4, with a `pitch` from which bands sound). All relative to the sound's own recent past. Run offline on the track's bundled analysis: kick about 1.1/s in the grooves, the snare on beats 2 and 4, a note every 1.5 s in the opening.
- **City lights** (`cityLights.ts`, effects `city-*`): 44 out-of-focus lights low around the horizon, most beyond the stage. Each belongs to one band and swells and brightens while it sounds, so the horizon is the spectrum. On for the whole song; the palette and count follow the section (sodium city at night → warm → a few in the bass break → the blobs' 70s colors → hot → sickly and wandering → clashing → gold → a few pale ones at dawn).
- **Sunburst** (`sunburst.ts`, effects `sunburst-*`): 16 rays fanning out from behind the screen like a 70s poster. Each ray's length is one band, mirrored: sub-bass upright in the middle, treble in the lowest rays. In the grooves, the jazz (short, leaning) and the return (long gold rays that follow the swells).
- **Ripples and rings** (`ripples.ts`): a ripple on the venue floor for every note heard (amber for low, pale blue for high) and a wide one for every kick (`ripples-*`); rings widening across the sky from the lone blob on each bass note, then from behind the stage on each kick, plus the snare when heavier (`rings-*`, at most 2.5 a second). In the return the hardest kicks light the clouds (at most one every 2.5 s).
- **Rain** now thins and thickens with the music's swells (55–145 % of its rate). **Spotlights:** in `spots-funk` and `spots-clash` the beams widen and brighten on every snare heard.

| File time | Added |
|---|---|
| 0:00 | `city-night`, `ripples-notes` |
| 0:32 | `city-night`, `ripples-drums` |
| 1:04 | `city-warm`, `ripples-drums` |
| 1:36 | `city-dark`, `rings-lone` |
| 1:47 | `city-70s`, `sunburst-groove`, `rings-groove` |
| 2:29 | `city-hot`, `sunburst-heavy`, `rings-heavy`, `ripples-drums` |
| 3:01 | `city-sickly`, `sunburst-jazz`, `ripples-jazz` |
| 3:33 | `city-acid`, `sunburst-clash`, `rings-clash`, `ripples-drums` |
| 4:58 | `city-gold`, `sunburst-gold`, `ripples-storm` |
| 6:02 | `city-dawn`, `ripples-notes` |
| 6:21 | `city-dawn` |

- **Round 2** (owner, 2026-12-19: "excellent stuff"; a bit too much color around 3:45): in the dissonant groove (3:33–4:58) the city lights, sunburst and sky rings hold to the sky's two colors (acid green and magenta), swapping once a bar instead of five colors every beat; fewer and dimmer lights; no floor ripples there. The blobs and spots still clash in five colors `[OPEN: tone those down too if it is still too much]`.
- **Without analysis** (mobile, Bevy, silence): lights rest small and twinkle, rays rest short and breathe, a ripple lands about once a second, sky rings go out on beats 1 and 3, the rain holds its rate.
- **Calm visuals:** levels swell slowly, colors drift, no hop on the beat, at most one ring every 1.2 s at half brightness, the clouds are not lit.
- **Budget:** 78 more code entities (44 lights, 16 rays, 18 rings), all planes with three small textures (`bokeh.png`, `sun-ray.png`, `ripple-ring.png`, from `tools/make-anos-textures.py`); no new lights or particle emitters. Materials are rewritten only when a glow or color has visibly moved (at most 8 lights and 6 rays a frame).

## Tossa de Mar — an afternoon on the Costa Brava (owner, 2026-11-25)

> **Shelved (owner, 2026-11-27):** not in the set list. Track in `songs/shelved/`, timeline in the git history (commit 38c00b2), effects still in the panel. Its sparkles on the water and seagulls now play in How Deep Is Your Love.

**Owner's vision:** a sweet, romantic instrumental. The sea is present; reflections of the sun on the water; floating particles and gentle lights; mostly acoustic, with a lead guitar in the second half; maybe seagulls flying by; plus something interesting that fits the vibe (`[agent-decided]`: dolphins in the sunny interlude, the old walled town across the bay, a sailboat sailing into the sunset in the outro).

| File time | Owner | Built |
|---|---|---|
| 0:00 | (intro) | `tossaOpen` (hazy afternoon, rosé haze, clouds breathing every 8 bars); the open sea in a daytime blue; the low sun over the sea behind stage left, its glitter on the water; golden dust in the light; across the bay, the Vila Vella on its headland |
| 0:11.12 | Main melody starts | `tossaMelody`; seagulls circling (`gulls-few`); gentle lights around the crowd pulsing with the bass (`orbs-soft`) |
| 0:38.55 | (owner 0:39) teaser of melody B, different parts | `tossaTeaser` (rosier); brighter glitter; warmer, more lights |
| 1:05.97 | (owner 1:06) main melody, more instruments | `tossaFull` (richer gold, more responsive) |
| 1:33.40 | Sunny, bright interlude | `tossaSunny` (clear blue, white clouds, the brightest sun); more gulls; two pods of dolphins leap along the pier's sides, each dolphin once a bar, one beat after the one ahead |
| 2:00.83 | (owner 2:00) main melody, lead guitar soloing | `tossaSolo` (gold, clouds lit by the highs); the glitter's rate rides on the guitars (`glitter-solo`) |
| 2:28.26 | Melody B, still acoustic | `tossaB` (rose-gold) |
| 2:55.69 | (owner 2:55) the lead turns on distortion, main melody | `tossaBlaze` (saturated orange-gold, snapping); blazing glitter; the lights bigger and hotter (`orbs-blaze`); many gulls |
| 3:23.12 | Melody B, distorted lead | `tossaBlazeB` (rose and crimson) |
| 3:50.55 | Main melody super slow, no drums, getting slower | `tossaSlow` (a still sunset gold over 20 s); time stretches: gulls glide in slow motion, the lights barely drift and breathe slowly, slower still toward the end; slow golden dust |
| 4:23.53 | Soothing outro, going off into the distance, nostalgic | `tossaOutro` (nostalgic sunset); a sailboat on the horizon sails into the sun's path and is gone by 5:05; the gulls fly off toward the sunset; the lights drift out over the sea toward it, rising and shrinking (40 s) |
| 4:50.96 | (owner ~4:50) fade, over by 5:05 | `tossaFade` (dusk over 15 s); the lighthouse's lamp on the headland comes on, flashing every 6 s |

- **Beat** (measured with an onset grid search): a steady **140.0 BPM** (felt as 70), beat at 4.28 s, 4/4; every section is 16 bars (27.43 s) and every owner time is within 1 s of a section start; markers sit 0.02 s before it. The slow section is free time (33 s instead of 27.4); the outro comes back on the same grid (4:23.55). The file's music starts at 4.24 s; its last sound is at 5:05.1.
- **The sun** (`sun-low`, `src/show/tossa.ts`): its disc shows at azimuth 300° (behind stage left, where Luna Roja's sun set), sinking along the song from 15° to 7° at 3:50, 3.5° at 4:23 and 0.4° at the end.
- **Sun glitter** (`glitter-*`): a path of golden four-point glints (`sun-glint.png`) twinkling on the water from each viewer toward the sun, placed from the camera so everyone sees their own path, as on a real sea. Its rate follows the mids and highs (the guitars), hottest in the distorted sections; colors above 1 so they outshine the silver water and bloom.
- **The sea by day** (`sea-day`, `src/sea.ts`): a Mediterranean blue instead of the night songs' dark blue, and the top water layer drawn opaque. Found in the preview: the blended water sorts in front of the whole glitter emitter and hid every glint over the water; only glints against the sky showed. The horizon colors are a soft rosé haze because the sea mirrors them: a bright peach horizon turned the sea beige, a blue one made the afternoon cold.
- **Gentle lights** (`orbs-*`): 24 soft glowing orbs floating around the crowd and over the water by the pier. They swell and glow with the bass using the oil-blob recipe above (bands 0–1, auto-gain, squared, 16/s up and 3/s down; size × (1 + swell·level), glow × (0.55 + 0.9·level)), on different visuals as the owner asked. The slow section follows at 4/s up and 0.8/s down.
- **Seagulls** (`gulls-*`): 8 gull sprites (`gull-flap.png`, 8 frames of one wingbeat) circling 14–30 m up over the sea and the venue, banking into their turns, gliding in the "M" pose with bursts of wingbeats.
- **The headland** (`tossa-coast`): `tossa-headland.png`, the walled town with round towers, a church tower and the lighthouse on the point, at azimuth 44° (right of the stage), placed from the camera like the red moon so it stays on the horizon. Checked in the preview: it reads well across the water.
- **Dolphins** (`dolphins`): six sprites (`dolphin.png`), two pods of three along lanes at x 30 and x 98, the second setting off 4 bars after the first; each leap is 1.1 s and 2.6 m high, its nose following the arc, with a splash on exit and entry. Checked in the preview: they leap in sequence and the nose follows the arc.
- **Sailboat and lighthouse:** `sailboat.png` (backlit silhouette with a warm rim) and a soft lamp on the lighthouse's top.
- Textures from `tools/make-tossa-textures.py`. Colors, sizes, rates, the sun's path and every visual idea beyond the owner's list are `[agent-decided]`.
- **Admin panel:** two new sets, "Tossa · Sky" and "Tossa".
- **Budget:** about 45 code entities (8 gulls, 24 lights, 6 dolphins, headland, lamp, boat), three particle emitters (glitter up to 520, dust up to 300, splash up to 80: 900, inside the 1,000 budget with no other song's emitters on), no lights.
- **Checked in the desktop preview** (2026-11-25, test player): the afternoon sky and sun, the headland, gulls, the gentle lights and the dolphins all show; the glitter showed only against the sky before the fix above. **Not checked:** the opaque-top-layer fix (the preview connection dropped), the solo onward, the slow section, the outro's sailboat and drift-away, the lighthouse.

## Schadenfreude — a sci-fi visitation with dancing aliens (owner, 2026-11-25)

**Owner's vision:** a bizarre, over-the-top song that should feel big and weird: "go really out there, full sci-fi weirdness". Dancing aliens, wearing the [Nasca Alien](https://decentraland.org/shop/item/0xb9397d2916f4857f16c79e9cd79f44149f0d0008/0) wearable. The visual concept beyond that is `[agent-decided]`: a visitation that starts as one far light and ends with a mothership over the stage.

| File time | Owner | Built |
|---|---|---|
| 0:00 | Starts chill, a very clear but simple drum | `schadenStill` (a still, near-black teal night full of stars); one far light beyond the stage blinks the drum's 3-3-2 pattern (`beacon`) |
| 0:23.8 | (agent: the bass comes in) | `schadenHum` (a green glow on the horizon throbbing with the bass); eight lights wander low over the horizon behind the stage (`saucers-far`) |
| 1:02.0 | The song's four-note hook, loud and clear | `schadenSignal` (everything goes dark); four colossal pillars of light behind the stage light up one per note (two cyan, two magenta) and stay lit (`signal-notes`); a sky flash on the fourth. The same two dark bars and pillars at 1:34 and 2:06, where the hook is played again (owner, 2026-12-19), with the saucers and aliens staying |
| 1:04.01 | The drum starts a slightly swung regular beat; wobbling drones | `schadenGroove` (acid green under violet, wobbling); the lights turn out to be eight flying saucers, which glide in, rock slowly on two axes over the venue (`saucers-hover`) and beam down eight aliens, one a beat, who dance (`aliens-groove`); spotlights sway (`spots-groove`) |
| 1:36.01 | Piano comes in with a cheeky melody | `schadenCheeky` (bubblegum pink over mint); the saucers hop on the beat and again, smaller, on the swung off-beat, tilting side to side (`saucers-cheeky`); the aliens shrug, clap, dab and blow kisses (`aliens-cheeky`); a slow ring of glowing alien writing circles overhead (`glyphs-ring`) |
| 2:08.01 | Synth solo: get really bizarre | `schadenWarp` (every color turning round the wheel); the saucers tumble end over end all over the sky with their beams on (`saucers-bizarre`); the aliens switch to the oddest dances (Spaghetti, Popping, Worm, Dab Glitch, Matrix), all in step (`aliens-bizarre`); a second, tilted ring of writing scrambles every beat (`glyphs-scramble`); a wormhole of nested turning rings opens behind the stage (`wormhole`) |
| 2:40.01 | (agent: 16 bars in, the low end thins) | `schadenCosmos`: the sky becomes a painted cosmos (warped nebula, a spiral eye, ringed worlds) |
| 3:12.01 | (agent: 16 bars more, the low end returns) | everything faster and bigger (`schaden-max`), spots snapping (`spots-clash`) |
| 3:36.01 | (agent: the synth drops out) | `schadenHush`; the saucers settle back over the aliens, who stop and stand (`aliens-stare`); the wormhole keeps turning |
| 3:42.0 | The hook again | dark again; the pillars light on the four notes (`signal-notes`, the same timing as at 1:02); the aliens keep slow dancing; the mothership starts coming down behind the stage |
| 3:44.01 | A crazy epic guitar solo, super over the top | `schadenBlaze` (violet over blazing magenta and gold); a 76 m mothership settles over the back of the stage and turns on its beam (`mothership`); two 18 m aliens grow up beside the stage and dance (`giants`); the saucers race round the ship's beam (`saucers-frenzy`); the aliens in a frenzy, dipping on every beat; the rings of writing spin fast (`glyphs-halo`); the dancing spotlights (`spots-dance`) and warp streaks toward the crowd (`forward`). Toned down a little (owner, 2026-12-19: too frenetic): no script on the floor, the transmission keeps steady colors, the tentacles rise through the solo and thrash only in the final push (4:48), the only part that runs `schaden-max` |
| 4:16.01 | (agent: 16 bars in) | the cosmos sky and the wormhole back, everything at `schaden-max` |
| 4:48.01 | (agent: 16 bars more; stop-time hits from 4:50) | `schadenBlaze` again, still at max |
| 5:12.01 | (agent: the cymbals thin out) | `schadenGroove`; the mothership rises away, the giants shrink away, the saucers hover over the dancing aliens |
| 5:20.8 | (agent: the opening drum pattern returns) | `schadenHum`; the aliens wave and are beamed up one by one, each saucer then leaving into the sky; the beacon blinks again |
| 5:53.5 | (agent: the drums stop; last sound 6:04) | `schadenStill`; the beacon alone |

- **Beat** (measured with an onset grid search): the music starts on the file's first frame (no count-in, no silence). A steady **120.0 BPM** in 4/4, beat at 0.03 s, bars every 2 s. From 1:03 the off-beats are swung two thirds of the way through the beat (a full triplet swing in the file, so more than "slightly"). The opening drum plays 3-3-2 in eighths. Every owner time is a 16-bar boundary: 1:04.03, 1:36.03, 2:08.03, 3:44.03; markers sit 0.02 s before.
- **The four-note hook** (owner, 2026-12-19: a really catchy bit, wanted every time it is played, which is the last bar of the intro, of the next two chord sequences, and before the guitar solo): two D on swung off-beats, one just before the bar line and one just after it, then two F on beats 3 and 4. Measured from note onsets at all four places: 1:01.86 / 1:02.34 / 1:03.03 / 1:03.53, and the same from 1:33.86, 2:05.86 and 3:41.86. The pillars hang on the song's bar grid; the markers sit half a second before the bar (1:01.5, 1:33.5, 2:05.5, 3:41.5) so the sky is dark by the first note. Tries the owner rejected: 1:02.34 / .89 / 1:03.04 / .54 (out of sync: the D at 1:02.88 is a pickup into the F) and 1:03.03 / .53 / .78 / 1:04.03 (the first two pillars landed on the last two notes; the first two notes are earlier). `[agent-decided: dark sky, spots, trace and floor script off for the hook at 1:34 and 2:06 as well]` `[OPEN: owner to confirm the first two pillars now land]`
- **The aliens** (`src/show/aliens.ts`): eight `AvatarShape`s wearing only the Nasca Alien skin: six on glowing pads 1.4 m high along the pier's sides, two on the ends of the stage. An `AvatarShape` that is moved walks there and drops its emote, so they never move. Owner round 2 (2026-11-25): they always dance, all the same dance at the same moment, with dances from the Marketplace, and their size never changes (stretching and shrinking read badly); the scale only hides or shows them, and the two giants stand at a fixed 10×. Fifteen looping Marketplace dance emotes, played by urn, one per eight bars: groove Shufflin' / Milly Rock; cheeky Macarena / Carlton Dance / Flossing; bizarre Spaghetti / Popping / Worm / Dab Glitch / Matrix; the break Slow Dance; the solo Rave No1 / Gabber time! / Techno Rage / Everybody Jump Jump. **Never Rhythm Explosion** (owner, 2026-12-19: it opened the guitar solo; the avatar folds out of existence, too jarring; `[agent-decided: identified by its slot at 3:44, not confirmed by name]`). They land one by one, stand, and start together when the last is down; every change restarts everyone in the same frame. Hidden, before landing, they run through the clips once so they are loaded. `[OPEN: not yet seen in the preview: Marketplace emotes on scene avatars, and whether the dances stay in step]`
- **The giants:** the same avatar at 10× scale, at x 22 and x 106 beside the stage, outside the pier.
- **Saucers:** built from primitives (hull, dome, belly light, six rim lamps with one running round a step a beat, a cone beam). They change color every two bars; pads follow.
- **Pillars, writing, wormhole, mothership:** light pillars 120 m tall at x 37 / 55 / 73 / 91 behind the stage, lit cumulatively (never flashed); 40 glyph planes on two rings from a 16-glyph sheet; six nested rings up to 82 m across at z 126; the ship's hull is a flattened sphere with a lit underside plate and a 50 m beam.
- **Photosensitivity:** nothing strobes. Colors step at most twice a second (on the beat); the only sky flash is one per four-note figure.
- **Walls:** `venue-walls` for the whole song (the giants and the ship's beam are outside the pier).
- Textures from `tools/make-schadenfreude-textures.py` (`alien-glyphs.png`, `mothership.png`, `schaden-sky.jpg`). Nine sky looks, all at 21:00.
- **Admin panel:** two new sets, "Schaden · Sky" and "Schaden". The song is in the set list and the test player as "Schadenfreude".
- **Kickoff fingerprint** (offline check): the true start scores 1.0; no false match against the other 14 tracks (best 0.67) or their guitar-like stand-ins (best 0.59); with loud guitar over the start, median 0.91, worst 0.52 (below the 0.72 threshold: Start now is the fallback).
- **Budget:** about 165 code entities and 10 avatars; no new particle emitter (it reuses the Membrane's warp streaks) and no new lights.
- **Not checked in the preview:** the scene type-checks; an Explorer window was open on another scene, so the agent didn't launch one. Things only the preview can settle: that the skin loads on the NPC avatars; that scaling an avatar every frame doesn't interrupt its emote; that the glyph and mothership planes face the right way; which way round the cosmos image sits.

### Layers that follow the music (owner, 2026-12-19)

**Owner:** the same treatment as 5 años después and Demasiado. Effects may be reused across songs when they are recombined and the color palette changes; each song keeps its own feel. The tentacles must be in this song. Everything below is `[agent-decided]` and **not checked in-world**. Marker times, aliens, saucers' movement, pillars, wormhole, mothership and giants are unchanged.

- **Saucers, one band each** (`aliens.ts`): each of the eight saucers belongs to one of the eight bands; its belly light brightens and its beam widens while that band sounds (they all followed the bass before).
- **The transmission** (`src/show/transmission.ts`, effects `trace-*`): 51 lights in a line across the sky beyond the stage, like a seismograph's trace. The music is written at its middle and travels out to both ends over 2.5 s: bass deflects it up, the top bands down, and lights swell where it is far from rest. For the whole song except the two dark bars of the four notes; teal in the chill parts, acid green, candy, the bizarre palette sliding along it every beat in the synth solo, blaze in the guitar solo.
- **Alien script on the floor** (`src/show/floorGlyphs.ts`, effects `floor-glyphs-*`): every note heard lights one of the 16 glyphs on the venue floor for about 2 s. The sign depends on the note's pitch (the same note writes the same sign; four signs are kept for the kick), its size on the loudness. From the swung beat (1:04) to the end of the synth solo, and in the wind-down (not in the guitar solo: owner, 2026-12-19, too much going on there).
- **Tentacles** (owner; `beast.ts`, new effect `tentacles-alien` for the skin): Resistiendo's six tentacles in alien colors (wet dark teal, acid-green sheen, magenta tips). They rise through the synth solo a step every 8 bars (2:08), thrash when it gets even weirder (3:12), lurk in the held breath and the four notes (3:36), rise again through the guitar solo (3:44), thrash in its final push (4:48–5:12) and sink as it winds down. They recoil on the snare and flare on the kick as before. Their phrase here is 8 bars (`loop` on the song's beat).
- **Reused in alien colors** for the chill opening (0:00–1:02) and the fade (5:20.8 on): 5 años después's horizon lights as 22 teal, green and violet "listening" lights, one band each (`city-alien`), and a ripple on the floor for every hit of the one clear drum (`ripples-alien`).
- **Without analysis:** the saucers fall back to the bass level (0 in silence), a slow wave travels along the trace, a glyph is written on every beat.
- **Calm visuals:** the trace follows the slowed levels and its colors do not slide; at most one glyph a second, half as bright.
- **Budget:** 63 more code entities (51 trace lights, 12 glyphs); no new textures, lights or particle emitters. **Admin panel:** new set "Schaden · Signal".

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
- `[OPEN: confirm "high valence sounds" = sharp high-frequency hits for the lightning]`
- The surroundings beyond the scene edge, now that the landscape is hidden: TBD: not discussed yet. (placeholders in `src/show/songs.ts`)
- What the placeholder effects (particles, spotlight pulse, screen glow pulse) should look like: TBD: not discussed yet. (Pause for a Little While's red snow and spotlight dance are separate, real effects.)
- Should visitors who arrive mid-song catch up to the song's timeline? TBD: not discussed yet.
- Surroundings environment: TBD: not discussed yet.
- Onset detection threshold and how long the silence must be: TBD: tune with a real backing track in the preview.

Decision history: [decisions.md](decisions.md)
