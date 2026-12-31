# Loading the yard

On a 25 Mbps link the yard appeared **1.98 seconds earlier** than at `969252e`. On a fast local connection the main cost was graphics setup. The median High start still took about eight seconds. The median longest interruption to the loading screen fell from **4.29 to 0.87 seconds**. Practice also benefited from fewer first-use stalls. See [the Hard siege profile](siege-performance.md) for geometry, frame costs and transitions.

The early bar counts completed files and partial transfers. The later bar marks rendering steps. A percentage point has no fixed duration.

## Where time went

Each entry shows before → after in milliseconds from navigation. The two gaps are durations.

| Case | Pairs | 100% | Next frame | Room snapshot | Loading gap | Play gap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High, local | 5 | 7,982 → 8,101 | 7,987 → 8,104 | 8,066 → 8,209 | 4,291 → 871 | 142 → 57 |
| High, local, repeat | 5 | 6,490 → 6,360 | 6,527 → 6,363 | 6,494 → 6,486 | 1,556 → 1,165 | 184 → 50 |
| High, 25 Mbps | 5 | 13,358 → 11,376 | 13,360 → 11,378 | 13,439 → 11,465 | 4,470 → 824 | 141 → 41 |
| Low, local | 5 | 4,888 → 4,983 | 4,915 → 5,001 | 5,077 → 5,002 | 4,134 → 1,062 | 80 → 46 |
| Software Low, local | 3 | 2,403 → 3,755 | 4,602 → 4,109 | 4,871 → 4,094 | 2,302 → 426 | 103 → 109 |
| Practice, High | 5 | 7,572 → 7,271 | 7,598 → 7,297 | 7,553 → 7,251 | 3,428 → 803 | 707 → 504 |

These are medians in Chromium 161 on a GeForce RTX 4080 through ANGLE, D3D12 and WSL. The browser viewport was 1920 × 1080 with seed 25 and a private relay. Each trial launched a fresh browser. Builds alternated order. A repeat visited `?new` in the same tab. The 25 Mbps test used Chromium's page network emulation with 30 ms latency. Worker subrequests, an actual CDN, driver caches and other GPUs can behave differently. The software runs used SwiftShader.

The five local High cold starts ranged from 7.89 to 8.44 seconds before, and 7.87 to 15.53 seconds after. The slowest run hit **both** 4.5-second fence limits and took another 6.58 seconds from 92% to the first frame. The next run of the same build took 8.10 seconds. The outlier remains in the table. The local start and repeat differences are too small to claim a consistent speedup.

- **100%** means the first completed preview or game draw. A host can still be connecting when the yard appears. A guest starts the room lookup during asset loading. The first worker snapshot and the next browser frame are separate measurements.
- **Loading gap** is the longest interval between animation callbacks through the first callback after 100%. It catches driver stalls that Chromium sometimes omits from the long-task log. **Play gap** is the largest interval within the next 60 callbacks. Timings include scheduling and graphics driver waits. They are not isolated GPU execution times.

Median time within each step follows. These medians are calculated separately and need not add up to the median total.

| Case | 0–5% | 5–61% | 61–75% | 75–84% | 84–92% | 92–100% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High, local | 395 → 412 | 204 → 170 | 776 → 749 | 2,198 → 2,696 | 4,276 → 642 | 235 → 3,397 |
| High, 25 Mbps | 572 → 574 | 5,035 → 2,485 | 780 → 1,064 | 2,214 → 2,909 | 4,460 → 758 | 195 → 3,560 |
| Low, local | 416 → 416 | 191 → 153 | 657 → 634 | 312 → 224 | 3,053 → 1,573 | 239 → 1,976 |
| Software Low, local | 188 → 175 | 210 → 166 | 708 → 661 | 314 → 219 | 862 → 635 | 104 → 1,903 |

- **0–5%** includes HTML and module startup, map selection and WebGL context creation.
- **5–61%** loads the models and seven landscape textures, including decompression, Meshopt decoding and registration. The room worker starts in parallel. The worker script and Automerge WASM transferred about 1.40 and 1.46 MB on this host. The worker's WASM request is missing from the page's resource timeline, so the profiler records it separately.
- **61–75%** builds the scenery, actors and instance batches. On High, the renderer submits the main shader batch before finishing the snow grid on the CPU. The first fence overlaps the snow work. The remaining wait and quality selection take the bar to **84%**.
- **84–92%** prepares portraits, the 32-view spruce atlas, lighting, trail targets and a one-pixel draw. Separate checkpoints at **86%, 88% and 90%** let the browser process input and show actual progress. The previous 2.5 s fence cutoff could push a backlog into synchronous WebGL calls here or after 92%. In one detailed trace a single program query waited over a second behind earlier GPU work.
- **92–100%** waits for submitted draws and shows the yard. The bounded waits now allow 4.5 s each. Low batches visible programs on its actual linear target and also waits for the hidden draw. This can make 100% arrive later in software, where the old page could stop painting for two seconds immediately after reaching 100%.

High linked **174 → 152** programs by 100% and used **128 → 130** through the first 60 callbacks. The savings come from deferring the indoor passes, skipping colour programs for sun-only copies and sharing one dry snow program between the hills and tiles. Grouping Three's first uniform lookups avoids blocking between individual draws. The shadow shader now performs the live depth lookup in one place. A redundant full-size render between the one-pixel draw and first visible frame added no programs and has been removed.

A separate trace counted 360 colour draws and 120 depth draws in High's hidden yard pass. It exercised 101 colour programs. The first visible frames used only 59 programs across **all** passes. Some effects, masks, mounts, ice and boss poses are deliberately warmed for later use. In diagnostic builds, reducing every hidden yard draw to at most two triangles took 8.11 seconds versus 8.14 seconds for the regular build. Omitting the hidden draw reached 100% in 4.39 seconds but left a 1.55 second gap within the next 60 callbacks. Those are single-run experiments. The value of the hidden draw is exercising the graphics pipelines, even when the driver has already reported the links complete.

## What changed recently

Three fresh runs of each historical release on this machine gave these median times to 100%. The earlier builds used the Classic layout that was the default at the time. The current build uses a seeded valley. These were a separate series, so compare within the series.

| Revision | Startup | Observation |
| --- | ---: | --- |
| `9409e57` | 6.43 s | Before the valley rendering merge |
| `3f4cbaa` | 7.15 s | Random valleys supported, Classic still default |
| `a7ebec9` | 7.21 s | Last version with Classic |
| `969252e` | 8.71 s | Seeded valleys only |

The public assets actually shrank by 424,638 bytes between the first and last builds. The earlier renderer linked 173 programs, close to today's original 174, but the later one includes the combined valley shadow path in 68 programs and prepares the scenery for a different map. A second comparison forced seed 25 on `a7ebec9`, `b2cd5b6`, `268a713` and `969252e`. Medians were 8.44, 8.47, 7.78 and 7.67 s. The extra time is concentrated in rendering setup. These timings do not isolate a single commit or implicate the recent Snack bar changes.

## What the game needs

The original ten Meshopt GLBs contained 300 named meshes. The counts below distinguish game use from use in the first preview. Bytes are exact changes to the startup files before gzip, including packing overhead.

| Group | Meshes | Bytes off startup | Treatment |
| --- | ---: | ---: | --- |
| Obsolete art | 8 | 183,552 | Remove Fir, Copse, Rune, Tuft, TimberNotch, Lanternbug, FallenCap and CapThread at packing time |
| Original elf heads | 10 | 162,548 | Only the comparison tools request the original heads |
| Cabin, shared bed and stove, Dream Upgrades | 18 | 2,237,676 | Keep food in its own startup pack, load the rooms separately |
| Beach | 30 | 745,164 | Load only on a winning final tally or a direct vacation join |
| Cape seams | 0 | 3,872 | Keep all ten capes, reduce the segments in the piping |
| Total | 66 | 3,332,812 | 27.4% of the original GLB bytes |

Only **18 meshes and 346,100 bytes (2.85%)** were obsolete or outside the game. The other 48 are real scenes. Of the remaining 234, a traced preview looked up 190, including shadow geometry. The remaining 44 are five bear parts, the roadster, 32 kit meshes and six food meshes. Their first use depends on gameplay. The nine startup packs keep them available for direct joins and immediate interactions. An offline comparison of each retained mesh against the original found identical transforms, extras, indices and vertex attributes for 282 of 292. The ten capes are the only retained meshes with geometry changes.

The nine GLBs take 8,824,140 bytes before gzip and **5,126,522 bytes on the wire**, down from 12,156,952 when the original plain GLBs were served without content encoding. This 57.8% reduction includes compression. A host already compressing GLBs will see a smaller transfer benefit. Production builds ship gzipped files. The loader accepts both raw gzip and GLBs already decoded by the browser through `Content-Encoding`. Source assets and the independent art tools use ordinary GLBs. The seven landscape textures cost 1,810,318 bytes and two UI images cost another 567,310. The desktop yard did not request the mobile trailer.

The first preview used to start 72 sound requests (12,623,592 bytes), around the end of the bar. With sound and music on, the waiting room starts 23 (6,398,882 bytes), including the first shift's opening cues. A ready vote or a direct join starts gameplay effects. Surf waits for vacation. Muted sessions skip new audio downloads. These savings are separate from bar timings.

## Later scenes

Three seconds after the first frame, the game starts a low-priority cabin download, then the shore. Together these cost **1,619,148 bytes** on this build, outside the bar. The game holds each response as a blob until a view requests it. The host can apply HTTP compression, but the game defers its own inflation, GLTF parsing, Meshopt decoding, Low simplification, scene construction and shader work.

A confirmed indoor crossing starts the cabin decode under the door fade. An eligible nonfinal tally requests the same pack and warms the loft shaders. A winning final tally requests the shore and starts the existing staged beach preparation. Direct joins also request their view. Demand can start before the timer or reuse a download in progress. The shared registry retains downloads and decoded meshes across valley changes. Failed loads retry after five seconds while needed. A 30-second timeout bounds individual optional transfers on browsers with `AbortSignal.timeout`.

If a view is still missing, the canvas fades through black. The room, menus and votes continue. Reduced motion skips the animation. If the cabin is still missing after 2.5 seconds, a temporary floor and exit mat let players see their elf, move and leave until the furniture arrives. A late beach can extend the caption hold by up to two seconds before scores and replay become available.

## Reproduce

Build the version to compare and keep a copy of its production output under `.work/`. The current harness accepts any number of compatible production directories. Leave `VITE_SYNC_URL` unset. The harness routes its own rooms to a private relay.

```sh
pnpm build
STARTUP_RUNS=5 STARTUP_WARM=1 EVIDENCE_DIR=.work/high pnpm profile:startup .work/before dist-game
STARTUP_MBPS=25 EVIDENCE_DIR=.work/network pnpm profile:startup .work/before dist-game
GRAPHICS_LOW=1 EVIDENCE_DIR=.work/low pnpm profile:startup .work/before dist-game
GPU_MODE=cpu EVIDENCE_DIR=.work/software pnpm profile:startup .work/before dist-game
PRACTICE=1 EVIDENCE_DIR=.work/practice pnpm profile:startup .work/before dist-game
pnpm test:deferred-views
GRAPHICS_LOW=1 pnpm test:deferred-views
```

[The profiler](../tests/startup.mjs) defaults to three runs of `dist-game`. It saves JSON traces under `.work/evidence/startup/` unless overridden. Each contains bar writes, link and first-use counts, fences, resource sizes, worker milestones, long tasks and frame times. The delayed-view test holds individual network requests, checks the room clock, menu access, audio timing, shared furniture, the victory hold and the rendered image after release.
