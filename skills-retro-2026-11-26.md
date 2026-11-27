# Skills retro: Stage (2026-11-26)

## Scope

- **Scene:** Stage. A concert venue on 8×8, later 12×12, parcels. It has a large Admin Tools video screen, a per-song light, sky and particle show for 15 backing tracks driven by `AudioAnalysis` and timelines, a "calm visuals" mode, Blender-built stage models and guitar emotes and scene wearables.
- **Period:** 2026-11-23 to 2026-11-26.
- **Versions:**
  - `@dcl/sdk` 7.33.0 on 2026-11-23 and 24.
  - `@next` 7.33.1 builds from 2026-11-25: commit-218d1ca, then 1c5c591 and 6181d0f.
  - 7.34.0 on 2026-11-26.
  - Explorer v0.199.0-alpha-main, from the Player.log of 2026-11-25. Its version was not recorded on earlier days.
- **Skill text:** the sessions ran against the skills committed in the scene: `0ed9637` (2026-11-23) and `7d086b8` (2026-11-25). Quotes marked "today" come from the working-tree copy of 2026-11-26.
- **Records reviewed:** 18 Claude Code session transcripts, all primary. Child-agent transcripts were checked: one existed (de067c36), and it had no incidents. The table below lists all 18 sessions, with the short ids used below. Each is a JSONL file relative to the project's transcript root.
  - Compaction summaries in 8b1a0127 (×2), 7570cd67 and dee0abb7 were treated as context only. Every finding rests on primary records.
  - Images in transcripts were mostly not opened.
- **Corroborating records:** `design/decisions.md`, `design/gdd.md`, `design/sync-chirp.md`, git history (`0ed9637`…`38c00b2`), the build and tool output quoted in the transcripts, and the installed skills.
- **Not available:** Explorer logs from 2026-11-23 and 24, and the in-world look of most late changes. Many show changes were shipped with only a type check (noted per entry). The owner's Creator Hub sessions outside Claude are also unavailable.

| Short id | Session | Topic |
|---|---|---|
| c76664b0 | c76664b0-b0ce-4445-8a63-b145ab0e0883 | first stage, Admin Tools screen, sky↔FFT, Chan Chan (Creator Hub embedded assistant) |
| b4226d51 | b4226d51-3335-41ff-815b-f47b5e8ab153 | Euclidean Membrane |
| f668691f | f668691f-5e2d-42ba-b54c-f73bc846a64f | Pause for a Little While |
| 59c995c1 | 59c995c1-23e2-4f82-90c5-3003b250259c | Demasiado |
| de067c36 | de067c36-ae5a-44ff-8de4-d5a981945eb7 | Luna Roja, Water Plane, moon |
| 2b7370a2 | 2b7370a2-8eac-4a32-ad04-0ac1696c09ef | rename the water normal map |
| 70d2a45d | 70d2a45d-47f0-4048-bb2c-cd893464eb19 | How Deep Is Your Love |
| 2a18bc9a | 2a18bc9a-d240-4eeb-9223-081a7c64cec1 | Resistiendo |
| 9d255751 | 9d255751-61a5-4853-adec-d33054034f21 | 5 años después |
| 827b17ae | 827b17ae-e454-4f6e-a0fb-d4bd2ba09892 | Tossa de Mar |
| 8b1a0127 | 8b1a0127-ef8f-44fc-b03f-7b437b9e526a | guitar models, guitar emotes, guitar wearable |
| 32eeb470 | 32eeb470-2494-4b37-9777-7820b7490cb1 | scene wearables on `@next` |
| 7570cd67 | 7570cd67-88c2-4c57-b62c-102749418435 | Schadenfreude, AvatarShape aliens |
| dee0abb7 | dee0abb7-7fbf-424c-a857-467c9fbf2fc0 | new stage models in Blender; stream question |
| b5592996 | b5592996-ce2d-4b07-ad10-f70a5a84447a | stream sync: fingerprints, then sync chirp |
| ff1d4cb3 | ff1d4cb3-1dc4-4121-b04f-7baf17ecae51 | blank particle textures in the published scene |
| bea766ef | bea766ef-b440-44a0-99a4-ef2965af4cee | DCL Cast stream not showing |
| 3356f2a4 | 3356f2a4-fddf-4ae4-a94d-3e4a51bc9aed | start effects on song start, calm visuals mode |
| ef8a8302 | ef8a8302-11df-4788-b60a-32e05410bc17 | SDK upgrade to 7.34.0 |

## Evidence legend

- **[in-world]**: a recorded Explorer observation, screenshot, runtime state, log, or exercised interaction.
- **[source]**: skill text, implementation, typings, saved scene data, build output, or a test result.
- **[reported]**: only the owner reported it.
- **[unverified]**: the interpretation or proposed generalization still needs confirmation.

## Skill map

| Skill | Why it needs work |
|---|---|
| creator-hub-mcp | Four preview launches went over an Explorer that was already open. `fetch failed` was misread as "Explorer on the sign-in screen". Embedded-assistant waits never wake the agent. The Video Screen plays a demo video with sound. A stub `bin/index.js` appeared. |
| audio-analysis | The desktop band model (edges, scale) is undocumented, so offline templates never matched. `AudioStream` read 0 on desktop. There is no stream-sync pattern. |
| script-components (`references/smart-items.md`) | The Admin Tools build breaks on 7.34.0 because the skill text is stale. Nothing covers Water Plane tiling or DCL Cast and stream-key limits in preview. |
| sdk-scenes §8 | Prerelease SDK pinning, a duplicate `@dcl/ecs`, and leftovers when pnpm runs in an npm scene. |
| advanced-rendering | It doesn't state the `VisibilityComponent` children default. An explicit `MTM_ALPHA_BLEND` stays blended at alpha 1. |
| lighting-environment | Changing `clouds.speed` makes the clouds jump. There is no recipe for a moon or sun glint on water. The photosensitivity toggle should be proactive for music shows. |
| player-avatar (`scene-wearables.md`), plus the missing **deploy-scene** | `.dclignore` matches case-insensitively at any depth and silently dropped the wearable. Skip warnings never reach Player.log. Spring bones have no metadata. |
| scene-runtime / audio-video | Scene `dt` is capped at 0.1 s, so `dt`-summed timelines drift. Streams expose no playback position. |
| add-3d-models (`blender-authoring.md`) | A stale `matrix_world` gave 1 m colliders. Mesh edits lose imported custom normals. |
| unity-explorer-mcp | How to identify the running Explorer build. UI `crdtId`s change across hot reloads. |

---

## 1. Incorrect or missing facts that caused a wrong first attempt

### 1.1 Hidden rig roots left their children visible: a "thin red line" stayed on screen all song
*Discoverability or workflow weakness; agent error.*

1. **Skill:** advanced-rendering, *VisibilityComponent* (the first example) and *propagateToChildren*.
2. **Consulted:** no. Only the UV section was grepped (2a18bc9a:207).
3. **Symptom:**
   - The closed giant eye's root had `VisibilityComponent.create(root, { visible: false })` and a y-scale of 0.01.
   - Its mesh children kept rendering, so a red sliver showed all song.
   - The hidden tentacle roots did the same.
4. **Evidence:**
   - [source] the round-1 `beast.ts` (2a18bc9a:200).
   - [reported] "a thin red line … visible throughout all the song … a few other lines, I think from the tentacles" (2a18bc9a:296).
   - [source] today's skill: the first example hides an entity with `{ visible: false }`, and *propagateToChildren* is framed as a convenience ("avoids having to mark every child entity individually"). Neither place says the default is `false` or that children stay visible.
5. **Fix:** `{ visible: false, propagateToChildren: true }` (2a18bc9a:400–419). Only a type check verified it. The owner did not raise it again ([reported], implicit).
6. **Proposed change:** under the first example: "`visible: false` hides only this entity's own mesh. Its children stay visible unless you also set `propagateToChildren: true` (default `false`). To hide a rig (a pivot with mesh children), write `{ visible: false, propagateToChildren: true }`. Don't hide a rig by scaling one axis of its parent to near zero: a sliver stays visible."

### 1.2 A bare `wearables` line in `.dclignore` silently dropped `assets/Wearables/…glb`
*Missing guidance; discoverability (deploy-scene not installed); agent error.*

1. **Skill:** player-avatar `references/scene-wearables.md` (checklist and Troubleshooting); wearables (where to keep Builder sources); **deploy-scene**. Ten skills point to deploy-scene for `.dclignore`, but it is not installed in this scene (not in `.agents/skills` or `skills-lock.json`).
2. **Consulted:** wearables was loaded (8b1a0127:1753). player-avatar was not read, and its copy then had no scene-wearable section.
3. **Symptom:**
   - One session added `wearables` to `.dclignore` to keep Builder exports out of the deploy (8b1a0127:1993).
   - A parallel session then put the scene wearable at `assets/Wearables/green_prs_guitar_hands_wear.glb`.
   - The guitar never appeared (32eeb470:138), and the agent first blamed the Explorer version (see 3.6).
4. **Evidence:**
   - [source] sdk-commands builds the file list with `ignore` 5.3.2, which ignores case by default. `ignore().add(['wearables']).ignores('assets/Wearables/x.glb')` is `true`; with `/wearables` it is `false`.
   - [source] After anchoring the line, the preview's `/content/entities/active` listed the GLB (32eeb470:195).
   - [in-world] The owner's screenshot shows the guitar on their avatar (8b1a0127:2339).
5. **Fix:** `/wearables` (anchored). Verified as above.
6. **Proposed change:**
   - In deploy-scene's `.dclignore` section, with a one-line pointer in scene-wearables.md: "`.dclignore` uses gitignore matching and ignores case: a bare `wearables` also excludes `assets/Wearables/…` at any depth. Anchor root-only folders with a leading slash (`/wearables`). After editing it, confirm the file is served: `curl -s -X POST http://127.0.0.1:8000/content/entities/active -H 'Content-Type: application/json' -d '{\"pointers\":[\"0,0\"]}' | grep -i <file>`."
   - Also: either install deploy-scene with the other skills, or stop pointing to it from installed skills.

### 1.3 Admin Tools stops building on `@dcl/sdk` 7.34.0: `Could not resolve "@dcl/asset-packs/dist/admin-toolkit-ui/panel-api"`
*SDK defect; incorrect (stale) skill guidance.*

1. **Skill:** script-components `references/smart-items.md` (Admin Tools); composites SKILL.md checklist ("the build falls back to the `@dcl/asset-packs` copy bundled inside `@dcl/inspector`"); sdk-scenes §8.
2. **Consulted:** no skill was read in ef8a8302.
3. **Symptom:** after the SDK bump, `AdminPanel.tsx` and `src/show/AdminShowTabs.tsx` failed to resolve `panel-api` (ef8a8302:50).
4. **Evidence:**
   - [source] `@dcl/sdk-commands` now depends on `@dcl/asset-packs` 2.17.2 directly. npm hoists that copy, and it has no `admin-toolkit-ui/panel-api`. The inspector's 2.30.2 is nested, and the build's alias resolves the hoisted copy (ef8a8302:54, :65).
   - [source] The same pin is in 7.34.0 (ef8a8302:102).
   - An upstream PR to raise the pin was opened in dcl-one (#2478) and was still open on 2026-11-26.
5. **Fix:** `"overrides": { "@dcl/asset-packs": { ".": "2.30.2" } }`, then reinstall. The build and type check pass [source]. The admin panel was not exercised in-world.
6. **Proposed change:**
   - In smart-items.md → Admin Tools: "On `@dcl/sdk` 7.34.0, `@dcl/sdk-commands` pins `@dcl/asset-packs` 2.17.2, which lacks `dist/admin-toolkit-ui/panel-api`, so a scene with Admin Tools fails with `Could not resolve …/panel-api`. Until the pin is raised, add `\"overrides\": { \"@dcl/asset-packs\": { \".\": \"2.30.2\" } }` to `package.json` and reinstall."
   - In the composites checklist: "when `@dcl/sdk-commands` itself declares `@dcl/asset-packs`, the hoisted copy wins over the inspector's."

### 1.4 Prerelease SDK installs: caret ranges that don't move, and a second `@dcl/ecs`
*Missing guidance.*

1. **Skill:** sdk-scenes §8 *Package manager*. It says to keep `@dcl/js-runtime` at the `@dcl/sdk` version, and explains two `@dcl/ecs` copies only for npm↔pnpm switches.
2. **Consulted:** no, in either session (32eeb470, ef8a8302).
3. **Symptoms:**
   - `install @dcl/sdk@next @dcl/js-runtime@next` wrote caret ranges (32eeb470:74).
   - `@dcl/asset-packs` has the peer range `@dcl/ecs ^7.15.2`, which a prerelease never satisfies, so npm nested a second `@dcl/ecs` 7.33.0. The build failed with `TS2322 … IEngine is not assignable` in admin_tools (32eeb470:93).
   - The override `"$@dcl/sdk"` failed with `Unable to resolve reference` (32eeb470:105). An exact version worked (32eeb470:109).
   - Later, `"^7.33.1-45704230379…"` let npm keep a newer installed build, which no longer matched js-runtime and broke type checking (ef8a8302:83). Pinning both exactly fixed it (ef8a8302:86–89).
4. **Evidence:** [source] build output and the peer range in `node_modules/@dcl/asset-packs/package.json`.
5. **Fix:** exact versions, plus a literal `@dcl/ecs` override. The build passed.
6. **Proposed change** (sdk-scenes §8): "For a prerelease SDK (`@next` or a `…commit-xxxx` build), pin `@dcl/sdk` and `@dcl/js-runtime` to the same exact version, with no caret: a caret range keeps whatever newer build is installed. If the scene uses `@dcl/asset-packs` (Admin Tools), add `\"overrides\": { \"@dcl/asset-packs\": { \"@dcl/ecs\": \"<exact sdk version>\" } }` with a literal version (`$@dcl/sdk` fails). Otherwise asset-packs' `^7.x` peer range skips the prerelease, npm nests a second `@dcl/ecs`, and the build fails with `TS2322 IEngine … not assignable`. Check with `npm ls @dcl/ecs`: every entry should be deduped."

### 1.5 A placed Video Screen loops a demo video with sound, on top of the scene's own music
*Missing guidance.*

1. **Skill:** creator-hub-mcp, the drop table row for Video Screen; audio-video, the Video Screen note.
2. **Consulted:** creator-hub-mcp was loaded before (c76664b0:44). It explains that `defaultURL` re-seeds `src`, but nothing says the template plays audible demo media.
3. **Symptom:** "The default song from admin tools video plays at the same time as my songs, it makes a mess" (c76664b0:1751).
4. **Evidence:** [in-world] audio state showed `video_player playing` the CDN demo playlist (c76664b0:733), and `playing=0` after the fix (c76664b0:1800).
5. **Fix:** `asset-packs::VideoScreen.defaultURL = ""`, `VideoPlayer.src = ""`, `playing: false`. Verified silent in-world.
6. **Proposed change** (the creator-hub-mcp drop table, with a mention in audio-video): "A freshly placed Video Screen loops a demo stream with sound on every load. In a scene with its own music, clear `asset-packs::VideoScreen.defaultURL` **and** `VideoPlayer.src`, and set `playing: false`, so the screen stays silent until an admin starts something."

### 1.6 Water Plane: scaling made the waves look stretched, then three rounds were spent overriding the wave size
*Missing guidance; agent error.*

1. **Skill:** script-components `references/smart-items.md`. It mentions `Water.ts` but not its tiling.
2. **Consulted:** no.
3. **Symptom:**
   - The agent scaled the Water Plane items unevenly (de067c36:193–213). The owner said "all stretched out" (de067c36:394), then "still very stretched" (de067c36:694).
   - The agent overrode the ripple tiling from scene code, at 3 m, then 1 m, then 1.5 m per wave (de067c36:739, :1098).
   - The owner corrected it: "keep the same scale as the texture in the original water smart item… if the surface of the water is larger, then there will be more waves" (de067c36:1505).
4. **Evidence:** [source] `Water.ts` `fitRipples` sets each layer's `bumpTexture` tiling at runtime from the item's world scale. The editor runs no scripts, so a scaled item shows raw, stretched tiling there. Plus [reported].
5. **Fix:** the scene override was removed and the item's own wave size kept (de067c36:1521). The owner accepted it ([reported]).
6. **Proposed change** (smart-items.md, Water Plane): "`Water.ts` sets the ripple tiling at runtime from the item's world scale, so waves keep the same size (about 13.5 m per repeat) however large the water is. A scaled item, especially with unequal X and Z, looks stretched only in the editor, which doesn't run scripts. Check the water in the preview before changing anything, and don't override the tiling from scene code."

### 1.7 AvatarShape NPCs: animated or non-uniform scale looked wrong to the owner
*Missing guidance [reported]; mechanism is an unverified hypothesis.*

1. **Skill:** npcs, `references/avatar-shape-npcs.md`. It recommends a 0.001 scale to hide an avatar and "vary the copy's `Transform` scale, e.g. taller `1.07`", and says nothing about animated or non-uniform scale.
2. **Consulted:** yes, before (7570cd67:162, :172).
3. **Symptom:** the aliens were squashed on the beat, stretched in the beam and grown into giants (7570cd67:246). The owner said "avoid stretching or shrinking them, that doesn't work as well" (7570cd67:338).
4. **Evidence:** [reported] only.
5. **Fix:** scale is now either 0.001 or full size, and the giants are a fixed 10×. Not seen in-world.
6. **Proposed change:** "Give an `AvatarShape` a uniform, static scale only (0.001 to hide it). Animated or non-uniform scale (squash, stretch, growing) reads badly on avatars." Mark it `[UNVERIFIED]` until someone checks the mechanism in-world.

### 1.8 Blender: colliders exported as 1 m cubes at the origin
*Agent error; missing verification guidance.*

1. **Skill:** add-3d-models, `references/blender-authoring.md` (the placement helper and pre-export checklist item 5).
2. **Consulted:** yes, before (dee0abb7:128–161).
3. **Symptom:**
   - The build script set a new object's `scale` and `location`, then composed `o.matrix_world = turn @ o.matrix_world` without `view_layer.update()` (dee0abb7:184).
   - `matrix_world` was still the identity, so every collider exported as a 1 m cube at the origin.
   - The build's self-check only counted collider nodes ("colliders": 3, dee0abb7:192).
   - The owner reported "missing colliders!" (dee0abb7:354).
4. **Evidence:** [reported] the owner's message. [source] the script and the fix comment "a transform set on a new object is not in its matrix_world yet" (dee0abb7:370). The add-3d-models reviewer reports the skill's own helper uses the same `o.matrix_world = … @ o.matrix_world` pattern [unverified: whether the helper itself updates the view layer first was not checked].
5. **Fix:** size and position were baked into the mesh vertices. Each collider's POSITION bounds were checked in DCL axes [source]. Not walked in-world.
6. **Proposed change:**
   - Placement helper: "Call `bpy.context.view_layer.update()` before reading or composing `matrix_world` on an object whose location, rotation or scale you just set. Until then it is stale (the identity on a new object)."
   - Checklist item 5: "After export, print each `_collider` node's POSITION min and max in DCL axes and compare them with the visible mesh. A count of collider nodes proves nothing."

### 1.9 Editing an imported GLB in Blender threw away its smooth-shading normals
*Missing guidance.*

1. **Skill:** add-3d-models, `references/blender-authoring.md`. It has nothing on custom split normals.
2. **Consulted:** no. Lines 1–80 were read only after the fix (8b1a0127:1787).
3. **Symptom:** all four cleaned guitar models came out faceted. The agent caught it itself: "my pipeline was throwing away the normals stored in the original files" (8b1a0127:1741).
4. **Evidence:** [source] side-by-side renders against the originals.
5. **Fix:** a normal-transfer script from the untouched originals (8b1a0127:1688–1722). Checked with renders only, not in-world.
6. **Proposed change:** "Deleting or filling faces of an imported GLB drops its custom split normals, and the export looks faceted. Before export, transfer normals from an untouched copy (Data Transfer modifier, Custom Normals, Nearest Face Interpolated), then compare a front render with the original."

---

## 2. Generalizable gotchas and corner cases

### 2.1 Changing `Skybox.clouds.speed` makes the cloud layer jump
*Missing guidance; the mechanism is unverified.*

1. **Skill:** lighting-environment, `references/sky-sun-fog.md`, the `clouds.speed` bullet. It gives the default, the units and the direction sign, nothing else.
2. **Consulted:** yes, the full reference was read before (c76664b0:561).
3. **Symptom:** blending per-look cloud speeds at about 20 writes a second gave "the clouds go totally insane… dozens of [jumps]" (c76664b0:3223).
4. **Evidence:** [in-world] a frame-difference metric read 4.1–5.8 per 0.26 s before the fix (c76664b0:3275) and a flat 1.1 after (c76664b0:3341).
5. **Fix:** one constant cloud speed for every look; only opacity and color blend. Verified with the same metric.
6. **Proposed change:** "Don't animate or blend `clouds.speed`: each change repositions the whole cloud layer, so a fade becomes many visible jumps (desktop, in-world 2026-11-23). Keep one constant speed and blend only `opacity` and `color`. Expect one jump when you switch to a look with a different speed."

### 2.2 Music timelines built on summed `dt` drift, because the Explorer caps scene `dt` at 0.1 s
*Missing guidance. The cap is confirmed in source; that it caused this drift is unverified.*

1. **Skill:** scene-runtime, *Callbacks vs per-frame state*, which recommends `dt` accumulators. audio-video and audio-analysis have nothing on stream position.
2. **Consulted:** no.
3. **Symptom:** in Demasiado round 3, the slams fell off the beat in the second riff and the last build-up landed a beat late (59c995c1:452). The audio file's beat grid was checked bar by bar and holds (59c995c1:458–471, [source]).
4. **Evidence:**
   - [source] unity-explorer `SceneFacade.cs` sets `deltaTime = Math.Min(elapsed, MAX_DELTA_TIME)` with `MAX_DELTA_TIME = 0.1f`.
   - [source] `PBAudioEvent` carries only `state` and `timestamp`, so a stream's playback position can't be read.
5. **Fix:** both song clocks now use `Date.now()` from the start event (59c995c1:496). The drift log it added was never read, so the fix is not verified.
6. **Proposed change:**
   - scene-runtime: "The `dt` passed to systems is capped at 0.1 s, so a sum of `dt` falls behind wall time on every long frame (asset loads, hitches). For anything that must stay in step with audio or real time, compute elapsed time from `Date.now()` anchored at the start event."
   - audio-video: "`AudioStream` and `AudioEvent` expose no playback position. A visual timeline synced to a stream must anchor its own clock (see 2.3) or react to live `AudioAnalysis` hits."

### 2.3 `AudioAnalysis`: the band model is undocumented, so offline fingerprints never matched the live stream
*Missing guidance; unverified hypothesis about the cause.*

1. **Skill:** audio-analysis. It says "log-spaced" bands, with no edges in Hz, scale, window or smoothing for desktop.
2. **Consulted:**
   - The full skill was read early (c76664b0:524).
   - Greps for band edges found nothing (c76664b0:1331; b5592996:49).
3. **Symptoms:**
   - Lightning thresholds tuned on an offline simulation of the 8 bands never fired in-world, until they were made relative to a running average (c76664b0:2591–2614, [in-world]).
   - Song-start fingerprints computed offline never matched above 0.6 on the real stream (b5592996:4, [reported]).
   - A band-edge claim ("the two lowest bands are about 20–110 Hz") was written into the GDD without a source (9d255751:372).
4. **Evidence:** as above. The cause (a band-model mismatch) is [unverified].
5. **Fix:**
   - A "sync chirp": a quiet 0.6 s pattern of four tone bursts (415 Hz and 2349 Hz, alternating) prepended to each backing track. The detector compares each band with itself (on versus off), so it doesn't depend on band edges or gains. It starts only a song already armed in the scene.
   - Tested offline against a modelled analysis, then the owner reported "this strategy worked well" on the live stream (b5592996:193, [reported]). The full spec is in `design/sync-chirp.md`.
6. **Proposed change:**
   - Add the desktop band edges, value ranges at default gain and any smoothing, taken from unity-explorer source.
   - "Use relative thresholds (a ratio to a running average), not absolute values tuned offline."
   - "To mark a moment in a stream (a song start), prepend a short pattern of alternating tones in two separate bands and detect each band against its own on/off contrast. This needs no knowledge of the band edges."

### 2.4 `AudioAnalysis` read 0 from a playing `AudioStream` on desktop
*Possible Explorer defect, or incorrect skill guidance; unverified.*

1. **Skill:** audio-analysis, *RULE: Not implemented everywhere*: "Unity (desktop): implemented". The stream caveats apply only to mobile.
2. **Consulted:** yes, before (c76664b0:524).
3. **Symptom:** an `AudioStream` playing an mp3 from the preview content server logged `MS_PLAYING` with `amplitude` and all bands at 0 for over 50 s (c76664b0:1995, :2035). On the same client, a `VideoPlayer` playing HLS analysed normally (c76664b0:733, :761).
4. **Evidence:** [in-world] logs. The stream was audible ([reported], b4226d51:417).
5. **Fix:** a workaround: pre-computed analysis is fed to the show while the local test player runs. The limit was never isolated: only one URL type was tried.
6. **Proposed change:** none until the test in section 5 settles it. If it reproduces, add a desktop line to the rule and file it with report-sdk-issue.

### 2.5 Landscape terrain grew through floor-level geometry inside the scene's parcels in the preview, and hiding it needed a relaunch
*Missing guidance; possible Explorer defect.*

1. **Skill:** creator-hub-mcp (`set_scene_settings`, preview lifecycle). None of the installed skills mentions landscape terrain.
2. **Consulted:** creator-hub-mcp yes (c76664b0:44).
3. **Symptom:** Explorer landscape grass and trees rendered through the road and sand planes inside the 8×8 scene (c76664b0:2372, [in-world] screenshot).
4. **Evidence:**
   - [in-world] `explorer_reload_scene` left the terrain in place (c76664b0:2404, :2466). It went away only after closing the Explorer and running `launch_preview` again (c76664b0:2473–2556).
   - [source] the Hub starts the preview with a landscape-terrain flag (c76664b0:1689).
5. **Fix:** `hideLandscapeTerrain: true` (saved as `"landscapeTerrain": false`), an opaque ground plane, then a relaunch. Verified in-world.
6. **Proposed change** (creator-hub-mcp): "In the local preview, landscape terrain can render inside the scene's parcels and poke through floor-level geometry. Hide it with `set_scene_settings { hideLandscapeTerrain: true }`, add your own ground, then close the Explorer and launch the preview again: `explorer_reload_scene` does not apply it." Whether a deployed scene shows the same thing is unverified.

### 2.6 Moon glint on water: a recipe that worked
*Missing guidance.*

1. **Skill:** lighting-environment, *Sun*. advanced-rendering says reflections are unavailable but offers no fallback.
2. **Consulted:** no.
3. **Symptom:**
   - A faked glint streak came first (de067c36:283).
   - Metallic teal water turned the red highlight white or cyan ("the moon's reflection is white", de067c36:835).
   - Roughness 0.07 gave a thin line (de067c36:1167); at 0.3 the shine disappeared (de067c36:1069, :1097).
4. **Evidence:** [in-world] screenshots at each step. At roughness 0.22 the path was "wider, softer, and still clearly red" (de067c36:1239). The owner accepted it ([reported]).
5. **Fix:** as in the proposal below.
6. **Proposed change** (lighting-environment, *Sun*): "For a moon or sun glint path on water, point `Sun.direction` from where the moon appears, hide the default disc with `Sun.visible: false`, and set `Sun.color` to the moon's color. Use non-metallic water, because a metallic surface tints the highlight. Roughness around 0.2 gives a soft path; 0.07 makes a thin line and 0.3 loses it (desktop, in-world 2026-11-23)."

### 2.7 Camera shake: there is no API, and a player impulse reads as jumping
*Missing guidance [reported].*

1. **Skill:** camera-control. No skill mentions shake.
2. **Consulted:** greps before the attempt found nothing (59c995c1:115, :126).
3. **Symptom:** "camera shake on the beat" was built as `Physics.applyImpulseToPlayer(up, 5)` on every beat at 140 BPM. The owner: "the jumping on the main riff is a bit too much" (59c995c1:366).
4. **Evidence:** [reported] only.
5. **Fix:** once per bar at 70 % strength. Not seen in-world.
6. **Proposed change** (camera-control): "There's no camera-shake API, and the camera Transform is read-only. A small upward `applyImpulseToPlayer` makes the avatar hop, and players read that as jumping. Use it only on rare accents, behind a comfort toggle, or shake the world instead (props, lights, a sky flash)."

### 2.8 Admin Tools streaming (DCL Cast, stream key) isn't covered, and two sessions reverse-engineered `node_modules`
*Missing guidance; discoverability.*

1. **Skill:** audio-video. `livekit-video://current-stream` appears only as a code line in `references/media-reference.md`. The Admin Tools section of script-components `references/smart-items.md` was not consulted.
2. **Consulted:** audio-video was invoked (bea766ef:33). A grep for stream and admin found nothing (dee0abb7:469).
3. **Symptom:** the owner reported twice that the stream doesn't show on the screen (bea766ef:4, dee0abb7:382). Both sessions read `@dcl/asset-packs/dist` and gave different, unverified explanations. Neither resolved it.
4. **Evidence:**
   - [source] In asset-packs 2.30.2, stream-key requests are refused in local preview with "LocalPreview not supported" (dee0abb7:473).
   - [source] Scene code in `testPlayer.ts` pauses the screen, and Admin Tools re-applies it only when the source changes (bea766ef:149, unverified at runtime).
5. **Fix:** none. Still open.
6. **Proposed change:** add an "Admin Tools video screen" subsection to audio-video that links to smart-items.md:
   - "The screen is a `VideoPlayer` listed in Admin Tools `videoControl.videoPlayers`. It stays blank until DCL Cast **Activate room** or a stream key sets its source."
   - "Stream-key and DCL Cast calls are refused in local preview, so test streaming only in the deployed scene."
   - "Scene code that writes `playing: false` on that entity is not undone by Admin Tools" [unverified until tested].

### 2.9 Particle textures blank (white quads) in the published scene but fine in preview
*Suspected Explorer defect; possibly incorrect preload guidance; unverified.*

1. **Skill:** particle-system (no troubleshooting entry); optimize-scene `references/asset-preloading.md`, which says preloading makes a later `Material` texture use instant.
2. **Consulted:** yes. particle-system was invoked and the preload reference read before any change (ff1d4cb3:34, :52).
3. **Symptom:** rain and other particle sprites rendered as blank quads in the published scene ([reported], ff1d4cb3:5).
4. **Evidence:**
   - [source] The deployed sprites are byte-identical to the local ones and are served with HTTP 200.
   - [source] In unity-explorer main (not matched to the running build), the particle system requests its texture once and drops a failed result with no retry.
   - [source] `AssetPreLoadSystem` keys textures differently from `Material` and `ParticleSystem`, so a preload would not be reused.
   - The root cause was not established.
5. **Fix:**
   - A workaround that flips the rain texture's `wrapMode` each time the rain starts, to force a new request. Only type-checked.
   - Queued through report-sdk-issue (fingerprint `particle-system-texture-blank-published`). No GitHub issue was confirmed.
   - Side effect: the agent also ran every scene texture through the public asset converter (ff1d4cb3:164), which confounds any before/after test.
6. **Proposed change:**
   - Mark the texture claim in asset-preloading.md `[UNVERIFIED for Material/ParticleSystem textures]` until tested.
   - Add to particle-system troubleshooting: "Blank quads only in the published scene: first confirm the texture is in the deployed entity, then report it with report-sdk-issue."

### 2.10 An explicit `MTM_ALPHA_BLEND` keeps blending at albedo alpha 1; particles over transparent water vanished
*Agent error on the first attempt; sorting is an unverified hypothesis.*

1. **Skill:** advanced-rendering (transparency); particle-system (nothing on sorting).
2. **Consulted:** no. Only the Billboard section was read (827b17ae:198).
3. **Symptom:**
   - The sun-glitter particles showed only at the far edge of the sea (827b17ae:483, [in-world]).
   - Setting the water's albedo alpha to 1 changed nothing (827b17ae:689, [in-world]): the Water Plane script sets `MTM_ALPHA_BLEND` explicitly ([source] `Water.ts`).
   - The final fix was `MTM_OPAQUE` on the top water layer by day (827b17ae:741). It was never seen working [unverified].
4. **Evidence:** as above.
5. **Fix:** as above. Not verified in-world.
6. **Proposed change:**
   - Now, in advanced-rendering: "An explicit `transparencyMode: MTM_ALPHA_BLEND` stays blended (and sorted as transparent) even at alpha 1. To make the surface opaque, set `MTM_OPAQUE`."
   - After the test in section 5, in particle-system: "A particle system is sorted as one object against large alpha-blended surfaces."

### 2.11 Scene wearables: no spring-bone metadata, and skip warnings missing from Player.log
*Missing guidance; partly unverified.*

1. **Skill:** player-avatar `references/scene-wearables.md` (Troubleshooting: "Each skipped entry logs `Scene wearable '<entry>' skipped: <reason>`"); wearables (`*springbone*` bones).
2. **Consulted:**
   - wearables was loaded before the spring bone was built (8b1a0127:1753).
   - The scene-wearables reference did not exist in the installed copy at the time.
3. **Symptom:**
   - The agent grepped Player.log for skip warnings and found none while the guitar was being dropped (32eeb470:146).
   - A whammy-bar spring bone was promised "stiffness 3, drag 0.6, gravity 0.3" via the Builder panel, but the item was worn as a scene wearable. The owner: "remove the vertex bone… it doesn't feel natural" (8b1a0127:2000, :2472).
4. **Evidence:**
   - [source] Player.log lists `WEARABLE` among the disabled log categories (32eeb470:200).
   - [source] unity-explorer `SceneWearableDTOFactory.cs` logs the warning under that category and builds metadata with no `springBones` field.
5. **Fix:** the bar was made rigid. For the logging, the content-listing check from 1.2 is used instead.
6. **Proposed change** (scene-wearables.md):
   - "Release Explorer builds usually disable the WEARABLE log category, so skip warnings may not appear in Player.log. Confirm the file is served instead (see the `.dclignore` check)."
   - "Scene wearables carry no item metadata: Builder spring-bone parameters, hides and replaces don't apply, so keep dangling parts rigid or test them in-world first."

### 2.12 Wearable base meshes are in the armature's local space
*Missing guidance (minor).*

1. **Skill:** wearables, *Rigid parts*. avatar-animations `avatar-rig.md` notes the 0.01 armature scale only for posing.
2. **Consulted:** wearables yes (8b1a0127:1753).
3. **Symptom:** the guitar was parented with a copied parent inverse and assembled wrong (8b1a0127:1951).
4. **Evidence:** [source] a vertex debug print.
5. **Fix:** `mesh.transform(arm.matrix_world.inverted())`, then an identity `matrix_parent_inverse` (8b1a0127:1954). Checked in Blender renders.
6. **Proposed change:** "The base meshes store vertices in the armature's local space (cm, Y-up; the armature object has scale 0.01). Before parenting a new rigid part, apply `mesh.transform(arm.matrix_world.inverted())` and set `matrix_parent_inverse` to identity."

---

## 3. Avoidable investigation and iteration

### 3.1 Preview launched over an Explorer that was already open, in four sessions
*Agent error; discoverability; misleading Creator Hub tool text.*

1. **Skill:** creator-hub-mcp, *Before `launch_preview`, check the OS*, and `reference/preview.md`; unity-explorer-mcp `reference/creator-hub-path.md` ("check `preview_status` *and* the process list… then launch once"). Both were present at the time.
2. **Consulted:**
   - creator-hub-mcp was not loaded in b4226d51, f668691f, 59c995c1 or de067c36.
   - In de067c36, creator-hub-path.md was read (de067c36:433) and then violated.
3. **Symptom:**
   - `launch_preview` after `preview_status` said "No preview is running" while an Explorer was open (f668691f:221–225).
   - The same with no `pgrep` at all (59c995c1:300; de067c36:358).
   - `pgrep` and `launch_preview` sent in the same parallel batch: the launch went out before the check showed a live Explorer, leaving two windows (de067c36:766–829).
   - `stop_preview` and `launch_preview` issued in parallel lost the Hub's MCP tools for the rest of the session (b4226d51:342–349).
   - The owner: "you keep making the same mistake again and again" (de067c36:778).
4. **Evidence:** [source] tool results; [reported].
5. **Fix:** a user memory, and driving the open window with `explorer_call`. That worked in-world (de067c36:896–901).
6. **Proposed change:**
   - creator-hub-mcp: "Run the `pgrep` check as its own call and read its answer before `launch_preview`, never in the same parallel batch. Never issue `stop_preview` and `launch_preview` together."
   - For the Creator Hub team: the `launch_preview` tool description should say "if an Explorer window is already open, don't call this; drive it with `explorer_call` or ask". "No preview is running" should not imply that no Explorer is open.

### 3.2 `fetch failed` while the Explorer is running was explained as "the Explorer is at the sign-in screen"
*Incomplete skill guidance; misleading Creator Hub status message.*

1. **Skill:** creator-hub-mcp `reference/preview.md`: "A string of `fetch failed` results means 'the app is gone'". unity-explorer-mcp has nothing on an Explorer that runs but doesn't answer.
2. **Consulted:** no (59c995c1, de067c36); not applied (827b17ae).
3. **Symptom:**
   - Every `explorer_call` failed while an Explorer started from a deep link, not bound to this preview's MCP port, was alive (de067c36:414).
   - The Demasiado agent told the owner three times that it was "probably at the sign-in screen", echoing `preview_status` (59c995c1:307, :359, :445, :516).
   - The whole song shipped unchecked.
   - In 827b17ae, the Explorer restarted under a new pid. The agent stopped polling and left the camera in free mode (827b17ae:708–756).
4. **Evidence:** [in-world] a bound window answers at sign-in: `get_scene_state` returned `loadingStage: AuthenticationScreenShowing` (de067c36:826).
5. **Fix:** none in-session.
6. **Proposed change** (preview.md): "`fetch failed` with an Explorer process alive means a window that is not bound to this preview's MCP port (an earlier launch, or one opened without MCP) or a client that restarted. It does not mean the sign-in screen: a bound window answers `get_scene_state` while signing in. Compare the pid's start time (`ps -o lstart= -p <pid>`) with your launch. Poll `preview_status` for about 30 s, then tell the creator and ask before closing anything."

### 3.3 Embedded assistant: background waits never come back, and the agent sat idle until nudged
*Discoverability or workflow weakness.*

1. **Skill:** creator-hub-mcp `reference/embedded-assistant.md`. It has nothing on turn lifetime.
2. **Consulted:** creator-hub-mcp yes (c76664b0:44).
3. **Symptom:**
   - A foreground `sleep` was blocked, so the agent used `run_in_background` or Monitor and ended its turn (c76664b0:1595, :1941, :1999; f668691f:268).
   - Each wait came back only with the owner's next prompt, as "the previous Claude Code process exited" (c76664b0:1604, :1954, :2014).
   - The owner had to nudge three times ("Are you still waiting???", c76664b0:1980).
4. **Evidence:** [source] harness notifications; [reported].
5. **Fix:** none.
6. **Proposed change** (embedded-assistant.md): "The Hub's assistant process ends with your turn, so a background command or a Monitor never wakes you. Wait inside the turn by polling `explorer_get_scene_logs` or `explorer_get_scene_state` until the condition holds, and end the turn only with a result."

### 3.4 The running `bin/index.js` was a stub that only logged "Scene ready"
*Possible Creator Hub defect; cause unverified.*

1. **Skill:** creator-hub-mcp, "A save is not proof the running bundle has your change" (present at the time).
2. **Consulted:** yes (c76664b0:44). Its grep-then-touch method was applied.
3. **Symptom:** "I'm no longer seeing the admin tools menu" (c76664b0:1625). The bundle had no scene code and only logged "Scene ready" (c76664b0:1667–1701). Two `sdk-commands start` processes were running.
4. **Evidence:** [source] the bundle and process list; [in-world] `ui_list` count 0 (c76664b0:1656).
5. **Fix:** `touch src/index.ts`. The admin button came back [in-world].
6. **Proposed change:** add to that paragraph: "If the scene logs only `Scene ready` and none of your code runs, `bin/index.js` is a template stub: `touch src/index.ts` and wait for a bundle containing a string from your code."

### 3.5 Identifying the running Explorer build
*Missing guidance; agent error.*

1. **Skill:** unity-explorer-mcp (setup and `reference/recovery.md`).
2. **Consulted:** SKILL.md lines 1–80 only (32eeb470:112).
3. **Symptom:**
   - The agent read `/Applications/Decentraland.app` (the 1.x launcher) and a stale `v0.198` folder.
   - It told the owner their Explorer lacked scene wearables (32eeb470:126–134). It was running v0.199.0-alpha-main (32eeb470:147), and the agent retracted the claim (32eeb470:210).
4. **Evidence:** [source] process list and Player.log.
5. **Fix:** read the Player.log `Version:` line.
6. **Proposed change:**
   - unity-explorer-mcp: "The running Explorer's build is the `Version:` line near the top of `~/Library/Logs/Decentraland/Explorer/Player.log`. `/Applications/Decentraland.app` is the launcher, and versioned launcher folders can be stale."
   - scene-wearables.md: state the minimum Explorer build that supports scene wearables.

### 3.6 Smaller time sinks
- **UI `crdtId`s change across hot reloads.** This was observed several times: `ui_click` failed with "no UI entity with CRDT id" after reloads (de067c36:1108, :1364). Add to unity-explorer-mcp `reference/interaction.md`: "Call `ui_list` again after every scene reload; React-ECS `crdtId`s are not stable." *Missing guidance.*
- **Edits across several files shipped half-done bundles.** The result was a `ReferenceError` crash loop, a misdiagnosed circular import and an unrecoverable scene (b4226d51:296–349; same pattern at c76664b0:1485–1551). The guidance exists (unity-explorer-mcp "one write per change", recovery.md), but neither skill was loaded. Proposed: in the sdk-scenes index, "load creator-hub-mcp before any `launch_preview` or `stop_preview`, or before an edit that spans several files while a preview runs". *Agent error; discoverability.*
- **Media excluded by `.dclignore` is missing from the local preview too.** The agent found this in sdk-commands source (c76664b0:1838–1884). A preview-only `AudioStream` can use the dev server's `/content/contents/b64-<base64(path)>` URL; `VideoPlayer` did not load an mp3 that way [unverified]. This belongs in deploy-scene's `.dclignore` section (see 1.2). *Missing guidance (minor).*

---

## 4. Corrections the owner had to make that the agent could have caught

### 4.1 The photosensitivity rule was applied in part; the toggle came only when the owner asked
*Discoverability or workflow weakness.*

1. **Skill:** lighting-environment, *RULE: Photosensitivity* ("If the design depends on intense effects … add an in-scene toggle"); audio-analysis (no link to the rule).
2. **Consulted:** yes, before (2a18bc9a:311; 3356f2a4:83).
3. **Symptom:**
   - The scene had lightning, a beat-synced sky, spotlight frenzies and full-view red sky throbs. The agent capped flashes at 3 a second, but kept the full-view red throbs the rule warns against (2a18bc9a:289, :438).
   - No toggle was offered until the owner asked for an epilepsy mode (3356f2a4:4).
4. **Evidence:** [source] the rule text and the code.
5. **Fix:** Calm visuals mode:
   - per player and not synced;
   - no flashes or on-beat changes;
   - sky changes over at least 4 s;
   - glows at no more than 1 change a second.
   - It was not tested in-world.
6. **Proposed change:**
   - lighting-environment: "A music-reactive show (beat-synced sky, dancing or strobing spots, lightning) always counts as depending on intense effects. Ship the toggle in the first effects pass, stored per player and never synced."
   - audio-analysis, next to the flash example: "Beat-driven flashes fall under **lighting-environment** → *RULE: Photosensitivity*."

### 4.2 Marketplace dance emotes for AvatarShape NPCs
*Missing guidance; unverified.*

1. **Skill:** avatar-animations `references/animation-catalog.md`, whose order of preference has no Marketplace option; npcs *Playing expressions* ("a built-in emote name OR a scene-emote `.glb` path").
2. **Consulted:** yes, before (7570cd67:172, :201).
3. **Symptom:** the aliens cycled built-in gestures (shrug, wave). The owner: "look for dance emotes from the market" (7570cd67:338).
4. **Evidence:**
   - [source] The agent found 16 looping dances with the Marketplace catalog query `category=emote&emoteCategory=dance&emotePlayMode=loop` (7570cd67:398, :465).
   - [source] It converted a shop URL to a `urn:decentraland:matic:collections-v2:<contract>:<item>` URN.
   - Whether these play through `expressionTriggerId` is [unverified].
5. **Fix:** `emotes: ALL_DANCES` plus a collections-v2 `expressionTriggerId`. Not seen in-world.
6. **Proposed change** (after the test in section 5): add "Published Marketplace emote" to the catalog order with the query above. State in npcs whether a collections-v2 URN works in `expressionTriggerId` and whether it must also be listed in `emotes`.

### 4.3 Owner-visible slips with existing guidance (no skill change, or a cross-link only)
- **Texture scrolling.** It was done by rewriting the `Material` 30 times a second (c76664b0:2880). `Tween.setTextureMoveContinuous` is documented in animations-tweens, which was not consulted. Add the cross-link "scroll textures → animations-tweens" to advanced-rendering's texture section. *Agent error.*
- **Calm-mode button at the bottom right.** build-ui was not consulted. Its `ui-components.md` already says the mobile action buttons cover that area (3356f2a4:148). No skill change. *Agent error; the overlap itself is unverified.*
- **`<Btn key=…>` on a custom React-ECS component** gave `TS2322` (8b1a0127:2470; c76664b0:1045). Add to build-ui `coded-ui.md`: "A typed function component rejects `key` unless its props declare `key?: string | number`; React-ECS doesn't need it." *Missing guidance (minor).*
- **report-sdk-issue consent.** The owner said "report it as a bug", and the agent ran `consent --grant` without the skill's consent question (ff1d4cb3:215–232). Reasonable, but the skill should say an explicit request counts as consent. *Workflow weakness (minor).*
- **pnpm files in an npm-locked scene.** `pnpm-lock.yaml` and `pnpm-workspace.yaml` appeared on 2026-11-26 about 40 s before ef8a8302 started. No transcript ran pnpm in this folder, so the origin is unknown.
  - The agent reinstalled with Creator Hub's npm and left the files for the owner. They were later committed in `38c00b2` and are still tracked.
  - Proposed for sdk-scenes §8: "Signs that pnpm ran in an npm scene: `pnpm-lock.yaml` or `pnpm-workspace.yaml` at the root, `node_modules/.pnpm`, `node_modules/.ignored_*`, and `@dcl/sdk` as a symlink. Delete `node_modules`, reinstall with the Creator Hub npm, and ask before deleting or committing the pnpm files." *Workflow weakness.*

---

## 5. Claims that remain doubtful or unverified

| Claim | Why it's doubtful | Smallest test |
|---|---|---|
| `AudioAnalysis` reads 0 from `AudioStream` on desktop (2.4) | Only one URL type was tried (a local content-server mp3) | Desktop: `AudioStream` on a public https mp3 with `AudioAnalysis`, log 10 s; then the same URL in a `VideoPlayer` |
| The cloud jump is because the layer sits at speed × elapsed time (2.1) | Inferred from the symptom | Hold `clouds.speed` for 60 s, step it by +0.01 once, `capture_sequence`; the jump should scale with elapsed time |
| The 0.1 s `dt` cap caused the Demasiado drift (2.2) | The cap is in source; the drift log was never read | Play Demasiado to 4:10 with the test player and read the `lag real time by` log line |
| The fingerprint ceiling of 0.6 is a band-model mismatch (2.3) | Never measured | Stream a log sine sweep and log `bands[]` per frame |
| Landscape terrain also intrudes in deployed scenes (2.5) | Seen only in the preview | Visit the deployed scene at the same spot with terrain on |
| Particle textures fail once and are never retried; the wrap-mode flip fixes it; the preload key differs (2.9) | Read from unity-explorer main, not the running build; confounded by the texture-converter run | Local preview: serve a 404 for the first texture request, then enable the emitter; separately, preload a large PNG and time its first `Material` use against a cold control |
| A particle system sorts as one object behind alpha-blended water; `MTM_OPAQUE` fixes the Tossa glints (2.10) | The fix was never seen; the connection dropped | One emitter 0.3 m above a 40 m `MTM_ALPHA_BLEND` plane at a shallow angle; screenshot, switch to `MTM_OPAQUE`, screenshot again |
| Marketplace emote URNs play on AvatarShape via `expressionTriggerId`, and stay in step across 10 NPCs (4.2) | Not seen in-world | One AvatarShape with `emotes:[urn]`, `expressionTriggerId: urn`; then without `emotes` |
| Animated or non-uniform AvatarShape scale looks wrong (1.7) | Owner taste; mechanism unknown | Squash one AvatarShape on Y at 0.7 and screenshot the nametag, shading and emote |
| Scene-wearable spring bones run on Explorer defaults in Unity (2.11) | The defaults quoted are from a Bevy ADR | A scene wearable with a 2-bone `*springbone*` chain in Unity v0.199; record whether it moves |
| Where "Scene wearable … skipped" warnings can be seen (2.11) | Player.log disables the category | Point an AvatarShape at a missing path; check Player.log, the in-world console and `get_scene_logs` |
| Hidden (`VisibilityComponent`) meshes still cast shadows that kill the water shine (de067c36:1442) | The camera also moved between the screenshots | The same pose, a hidden box versus a removed `MeshRenderer`, over glossy water |
| Admin Tools re-applies the screen only when the source changes, and stream keys are tied to old parcels (2.8) | Read from `dist`, not exercised | In the deployed scene: pause the screen from code, toggle the DCL Cast room; generate a new key |
| The `_normal` → `_normalMap` texture rename matters (2b7370a2) | No reason was given; the Explorer loads `bumpTexture` as a normal map regardless of name | Ask the owner, or compare a deployed scene with each name |
| Most late show changes (Euclidean Membrane, Pause, Schadenfreude, new stage models, calm mode) look as described | Shipped after a type check only | Replay each song with the test player and `capture_sequence` at its markers |

---

## Appendix: skill use

| Skill | Bucket | When, relative to the failure | Access | Evidence |
|---|---|---|---|---|
| creator-hub-mcp | invoked / loaded in c76664b0 and dee0abb7; never loaded in b4226d51, f668691f, 59c995c1, de067c36, 827b17ae | before (c76664b0); absent before the preview failures in 3.1 and 3.2 | Skill tool; `cat` | c76664b0:42; dee0abb7:144 |
| unity-explorer-mcp | invoked in de067c36; partial read in 32eeb470 | after the second bad launch (de067c36); before the version claim (32eeb470) | Skill tool; `sed` 1–80 | de067c36:423, :433; 32eeb470:112 |
| audio-analysis | loaded (c76664b0); partial grep later | before 2.3 and 2.4 | `cat`, grep | c76664b0:524, :1331; b5592996:49 |
| lighting-environment | loaded or partial in most show sessions | before 2.1 and 4.1; not consulted for 2.6 | `cat` / `sed` / grep | c76664b0:561; f668691f:81; 2a18bc9a:311; 3356f2a4:83 |
| advanced-rendering | partial (UVs, Billboard, transparency grep) | VisibilityComponent and transparency sections not read before 1.1 and 2.10 | `sed`, grep | 2a18bc9a:207; 827b17ae:198 |
| particle-system | loaded (b4226d51, f668691f, 59c995c1); invoked (ff1d4cb3) | before; no failure from its guidance | `cat`; Skill tool | 59c995c1:108; ff1d4cb3:34 |
| optimize-scene (`asset-preloading.md`) | partial / full reference | before 2.9 | grep, `cat` | ff1d4cb3:48, :52 |
| player-physics | loaded | before 2.7 | `sed` | 59c995c1:119 |
| camera-control | partial (grep) | before 2.7, nothing found | grep | 59c995c1:115 |
| scene-runtime | partial (priority grep) | during a repair; it caught a wrong system priority before the build | grep | c76664b0:987 |
| audio-video | partial (c76664b0); invoked (bea766ef) | before 2.8, nothing found on Admin Tools streaming | grep; Skill tool | c76664b0:1868; bea766ef:33; dee0abb7:469 |
| script-components (`smart-items.md`) | installed, no evidence of use | relevant to 1.3, 1.6, 2.8 | none | — |
| sdk-scenes | invoked (dee0abb7); never consulted for SDK upgrades | relevant to 1.3, 1.4, 4.3 | Skill tool | dee0abb7:102 |
| add-3d-models | invoked (8b1a0127, dee0abb7) | before 1.8; `blender-authoring.md` read only after 1.9 | Skill tool, `sed` | 8b1a0127:45, :1787; dee0abb7:103, :161 |
| wearables | invoked | before 1.2, 2.11, 2.12 | Skill tool | 8b1a0127:1753 |
| avatar-animations | invoked; `avatar-rig.md` read in full | before; no emote failures | Skill tool, `cat` | 8b1a0127:2191, :2206 |
| player-avatar | partial (c76664b0, 7570cd67); never for scene wearables | its scene-wearables section did not exist until 2026-11-26 | grep | c76664b0:3105; 7570cd67:201 |
| npcs | partial before; invoked after the owner's correction | before 1.7 and 4.2 | `cat`, `sed`, Skill tool | 7570cd67:162, :172, :380 |
| build-ui | installed, no evidence of use | relevant to 4.3 | none | — |
| animations-tweens | partial in 9d255751; not consulted in c76664b0 | relevant to 4.3 (texture scroll) | grep | 9d255751:157 |
| report-sdk-issue | invoked | on the owner's request | Skill tool | ff1d4cb3:219 |
| deploy-scene | **not installed**; referenced by 10 installed skills | relevant to 1.2 | — | — |
