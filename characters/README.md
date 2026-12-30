# Character lab

[Open the offline studio](../evidence/characters/index.html) · [Compare three faces](../evidence/characters/faces.jpg) · [See the crew in the yard](../evidence/characters/row-simple.jpg) · [View six expressions](../evidence/characters/expressions.jpg)

In the studio, **B** always shows the simplified elf. Set **A** to **Original** for the first static face or **Previous** for the animated face from `848fbb5`. Try **Rest**, **Focus** and **Alarm** with the camera fixed. The old and new animated heads follow the same clock. **Save GLB** exports B.

The game uses the lighter face rig for [ten default profiles](../src/game/profile.ts) and custom elves. The offline studio and the measurements below cover the original six. From the repository root run `pnpm dev`, then open [the yard](http://127.0.0.1:4210/). Open the room’s invite link in a second browser profile to try eye contact. Stand one or two elf heights apart and turn to look back at the other elf. A fixed stare gets a short greeting and then a pause. A threat or a job can interrupt it.

[Watch the room fill and empty](../evidence/characters/waiting.mp4) · [One player](../evidence/characters/lobby-1.jpg) · [Two players](../evidence/characters/lobby-2.jpg) · [Six players](../evidence/characters/lobby-6.jpg) · [Original framing](../evidence/characters/lobby-before.jpg)

## How it works

- [Sculpt](../src/faces/head.ts) and [geometry](../src/faces/geometry.ts) build the head from the selected profile. Repeat the same vertex order for every shape. The ear and mouth mesh has six poses. The eye mesh adds Blink, Wink, Left and Right. Closing a lid replaces the open eye while the mouth can finish its grin.
- The [elf editor](../src/client/elf-editor.ts) opens from the lobby pencil or **Workbench → Character**. Edits stay private until **Save elf**. The [wardrobe](../src/client/wardrobe.ts) stores the profile under `santa-survivor:elf` in local storage or keeps it in memory if storage is blocked. Peers share profiles through presence. Keep saved trait indices stable when adding choices.
- The [rig](../src/faces/rig.ts) pivots the head and cap together just below the jaw. The brim is fitted once per color. Existing body IK, walking, cape, mittens, attack timing, lighting, outline and shadow passes still run. The [vacation scene](../src/holiday.ts) uses a smiling pose with its own sunglasses.
- The [compact mesh](../src/faces/light.ts) puts the eyes first, the other moving features next, then the static hair and skull. The simplified head has 511 moving vertices per elf, down from 1,147. A position and normal update costs at most 12,264 bytes per elf, or 7,056 for just the eyes. A held expression needs no new upload. Previous edits survive temporary culling.
- [Attention](../src/faces/attention.ts) checks distance, facing, obstacles and terrain approximately ten times per second. Another player has to be within 3.85 metres, in front and looking back within about 21 degrees horizontally. Camera yaw is available to peers. Vertical mouse pitch is private, so the height difference between players serves as a check.
- The [reaction mixer](../src/faces/reactions.ts) blends the eyes, neck and face at frame rate. A seat change, a new round or a large clock discontinuity resets the history. Blinks and lobby gestures run locally on independent clocks and may differ between browsers. No face weights travel over the network.
- Successful deliveries and machine results travel briefly with [existing poses](../src/coop/motion.ts). [Damage](../src/game/damage.ts) records the attacker on the fall, including arrows, grenades, ignited barrels and crows. Each client can play the right celebration. The match clock and simulation randomness stay separate from facial animation.
- The [lobby camera](../src/lobby.ts) frames the occupied spawn positions, including gaps between seats. Idle elves face the lens. Roaming elves can move away without pulling the camera along. The [camera](../src/camera.ts) moves behind the local elf when the shift starts.

## Ways to review the art

The studio, expression sheet and Red GLB show the simplified faces. The films, lobby stills and [performance measurements](#performance) document the previous animated design.

The [game reel](../evidence/characters/events.mp4) uses the lightweight mesh and the same update path as a match. [The camera script](events.js) stages eye contact, a wolf, a stalled mill and a delivery. It checks the resulting cues. The [lobby clip](../evidence/characters/waiting.mp4) plays one uninterrupted waiting round, with joins and departures scripted at 60 Hz. The studio and Red and Blue films are directed separately.

| File | What to check |
| --- | --- |
| [A/B studio](../evidence/characters/index.html) | Open the single HTML file in a WebGL 2 browser. Try **Carry**, drag to profile, zoom with the wheel, or double-click to reset. **1–6** switches elves. **Solo B** isolates the simplified head. The controls and assets work offline. |
| [Red and Blue](../evidence/characters/alibi.mp4) | A short exchange with directed gaze and pauses in the workshop yard. |
| [Before and after](../evidence/characters/elves.mp4) | Identical body animation and lighting on both sides. Watch the cap when either elf turns. |
| [Expression sheet](../evidence/characters/expressions.jpg) | Compare the eyebrow angles, ear silhouette, mouth and eye shapes. |
| [Red GLB](../evidence/characters/Red-Idle-Sequence.glb) | The **Save GLB** button exports the selected elf, action and expression. It bakes eight seconds of rigid part transforms and morph weights at 30 Hz. The file uses vertex colors and standard materials. Cloth shaders, scene lighting, game logic and a retargetable skeleton are outside the export. |

## Performance

**The face fits the existing draw budget.** The [yard study](../evidence/characters/yard.json) compares the same six moving bodies, shadows and lighting from the same chase camera. Both the original and the new game submitted **324 draw calls**. Triangle submissions went from 1,601,005 to 1,621,261, a rise of 20,256 or **1.27%** including shadows. The detailed studio version would have used 348 calls and 1,761,617 triangles. The browser generates the new heads from code. No new game model or texture download is required.

### Frame time

Each cell is the median change in milliseconds per frame, calculated by subtracting the old time from the new time at each matching frame. Positive values mean more work. The left pair of columns isolates the head and its animation by selecting the old head in the new game. The right pair compares the character changes at `866b3e8` with `graphics-lab` at `c65f61b`, including the waiting camera and formation. This deliberately keeps the later Santa model out of both measurements.

| Scene | Face only, callback | Face only, GPU | Full update, callback | Full update, GPU |
| --- | ---: | ---: | ---: | ---: |
| Yard, six elves | 0.00 | −0.013 | +0.20 | +0.005 |
| Mill, two elves | 0.00 | +0.001 | +0.20 | −0.002 |
| Night, six elves | 0.00 | +0.014 | +0.10 | +0.022 |
| Siege, one elf | 0.00 | −0.003 | +0.10 | +0.023 |
| Eye contact, six elves | 0.00 | +0.033 | +0.20 | +0.037 |
| Waiting, six elves | +0.10 | +0.013 | +0.50 | −0.022 |

With the same camera, the largest increase in the median paired frame callback was **0.10 ms** in the lobby. The largest paired GPU increase was **0.033 ms**, during eye contact. Against the complete earlier game the callback increased **0.10 to 0.20 ms in play and 0.50 ms in the lobby**. The game has 16.67 ms between frames at 60 Hz. A callback difference of 0.00 means that the test could not resolve a median change at the browser’s timer precision.

**How much of that can we trust?** Running the same new build in both slots gave a median callback difference of −0.10 ms in each scene, and GPU differences from −0.013 ms to +0.001 ms. That puts the face-only callback changes close to the test’s noise level. The two face-only GPU passes at the mill disagreed (+0.303 and −0.008 ms). The pooled median there hides that variation. In the six-player lobby the full update moved the callback’s 95th percentile from 3.3 to 4.1 ms. With the camera fixed, the equivalent change was 2.2 to 2.3 ms.

Read the [per-scene medians, p95s and run-to-run variation](../evidence/characters/performance.json) alongside this table. A median of paired differences can differ from the difference of medians. Small negative readings do not establish a speedup. The complete lobby comparison also changes the part of the world in view.

- **Setup** — Chromium, WebGL 2, ANGLE on an RTX 4080 via D3D12, 1920 × 1080. Each scene had 60 warm-up frames and 300 measured frames per build in each of two passes. The builds alternated which ran first, then swapped browser slots for the second pass. That gives 3,600 frame pairs per comparison.
- **What was timed** — Wall time inside the browser animation callback and time from WebGL 2 GPU timer queries. They overlap. Adding them would double-count work. Both versions rendered the game and HUD from matching simulated snapshots at 60 Hz. The replay excludes the network, peer simulation, screenshots and live AI. Times apply to this machine.
- **JavaScript alone** — A [separate Node test](cpu.mjs) on an i9-13900K times the face decisions, neck rotations and mesh blending together. Across 3,600 frames per case, six elves averaged 0.019 ms waiting, 0.019 ms greeting one another, and 0.136 ms in a stress test with six moving wolves and repeated swings. This excludes drawing and driver uploads. [CPU sample](../evidence/characters/cpu.json)

### Geometry memory

In the six-elf benchmark, the game retained about **4.30 MiB** of additional typed arrays. The shape templates take 2,387,688 bytes, fitted cap positions take 146,640 bytes and the six live heads take 988,872 bytes. The vacation poses have their own 988,872 bytes. The [accounting script](results.mjs) sums indices, attributes and shape deltas. It excludes object overhead, temporary allocations, browser caches and GPU memory.

### Launch cost

The JS and CSS bundles, including the worker, grew by 18,710 bytes or **8,367 bytes gzipped**. The viewer, GLB, videos and screenshots are separate from the game build.

The [startup test](../tests/graphics-start.mjs) alternated six fresh Chromium profiles per build in a private practice room on loopback. Browser time is measured from navigation. Median scene preparation took **2.268 → 2.381 seconds**, about 113 ms more. The first content appeared at 530 → 538 ms. The first game callback varied with driver work during loading, so the test also follows the next 29 frames. The median time to frame 30 was 4.919 → 5.065 seconds. These numbers include the rest of the application. Testing an idle prefill during asset downloads yielded no consistent improvement, so the game creates its face templates once when it builds the scene.

## Reproduce

To include **Previous** in the offline studio, pass the path to a checkout of the earlier animated rig. The checked-in viewer uses the source from `848fbb5`. Both models use the current costume pack. Without a path, the build still compares **Original** and **Simplified**.

Use Node 24 and pnpm 10 from the repository root. To repeat the measurements after the merge, use a scratch copy of this guide’s revision with the source, public assets and art from `866b3e8`. Later art changes can affect both screenshots and timings. The app and the study use the same dependencies. The benchmark needs hardware WebGL 2 with timer queries. The commands below use this project's Linux graphics launcher. On a desktop with a working display, the study commands can also run as plain Node scripts. The films require FFmpeg with libx264.

```sh
pnpm install --frozen-lockfile
mkdir -p .work/characters/previous
git archive 848fbb5 src | tar -x -C .work/characters/previous
node characters/build.mjs .work/characters/previous
pnpm build
pnpm test
pnpm test:lobby
pnpm test:hud
node characters/inspect.mjs public/models/cast.glb evidence/characters/Red-Idle-Sequence.glb
source scripts/graphics.sh
function run_character_study() {
  xvfb-run -a -s '-screen 0 1920x1200x24' node "$@"
}
run_character_study characters/check.mjs
run_character_study characters/profile.mjs
run_character_study characters/profile.mjs --film
run_character_study characters/sheet.mjs
run_character_study characters/film.mjs
run_character_study characters/yard.mjs
run_character_study characters/yard.mjs --film
run_character_study characters/yard.mjs --events
```

[Studio checks](check.mjs) export all six characters, check the files with the Khronos validator, reload them in Three.js and play back a blink and alarm. They also compare limb transforms against the old bodies. [Layout checks](profile.mjs) test 30 desktop configurations between 1024 × 576 and 2560 × 1080. They project each face into the actual menu and rotated letter coordinates and save screenshots in `.work/characters/profile`. [Unit tests](../tests/faces.test.ts) cover every local seat, arrivals and departures at 30, 60 and 120 Hz, ten simulated minutes of lobby behavior, occlusion, reactions, event delivery between clients and unchanged GPU buffers.

To benchmark from a clean checkout, prepare the original production bundle once in an empty scratch directory. The control build uses the current code and layout with only the original heads selected. The third build is the normal game from `pnpm build` above.

```sh
mkdir -p .work/graphics-base
git archive c65f61b src public index.html art package.json tsconfig.json vite.config.ts LICENSE | tar -x -C .work/graphics-base
ln -s "$PWD/node_modules" .work/graphics-base/node_modules
(cd .work/graphics-base && pnpm build)
node characters/control.mjs
EVIDENCE_DIR=.work/characters/head run_character_study characters/profile.mjs .work/characters/original
EVIDENCE_DIR=.work/characters/branch run_character_study characters/profile.mjs .work/graphics-base/dist-game
EVIDENCE_DIR=.work/characters/repeat run_character_study characters/profile.mjs dist-game
EVIDENCE_DIR=.work/characters/entry bash scripts/browser.sh graphics-start .work/graphics-base/dist-game dist-game
node characters/cpu.mjs
node characters/results.mjs
```

Run timings without other graphics work. The [production comparison](profile.mjs) reuses the [graphics-lab timing loop](../tests/forest-benchmark.mjs) and [paired runner](../tests/graphics-lab.mjs). Keep raw runs in `.work` for investigation. [Results](results.mjs) writes the compact summary used here.
