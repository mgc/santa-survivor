# Loading the yard

On a simulated 25 Mbps connection the yard appeared **3.73 seconds earlier**. The longest interruption to the bar fell from **4.94 to 0.71 seconds**. On a local connection the median High start actually took 0.19 seconds longer in this series, though the longest interruption fell from 3.27 to 0.74 seconds. Time to first draw on a fast connection is still dominated by graphics setup.

Of 299 packed meshes, **eight were obsolete** and **ten belonged to comparison tools**. Those 18 accounted for 346,112 bytes, or 2.84% of model files. Another 49 are legitimate later-scene assets. Deferring those, changing precision and compressing the production files cut startup models from **12.17 MB to 4.14 MB** on the tested host.

The paired comparison uses production builds at `0b6ba62` on main and `f8994b7` on this branch, including the ten-bed cabin, Ideas and its follow-up fixes. The final shader pass removed another five programs. It was checked separately. See [the Hard siege profile](siege-performance.md) for frame costs, geometry and transitions.

The early bar counts completed files and partial transfers. The later bar marks rendering steps. A percentage point has no fixed duration.

## Where time went

Each entry shows before → after in milliseconds from navigation. The two gaps are durations.

| Case | Pairs | 100% | Next frame | Room snapshot | Loading gap | Play gap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High, local | 5 | 7,403 → 7,597 | 7,428 → 7,600 | 7,470 → 7,679 | 3,267 → 738 | 390 → 78 |
| High, local, repeat | 5 | 6,080 → 6,077 | 6,114 → 6,080 | 6,087 → 6,182 | 1,188 → 1,104 | 144 → 72 |
| High, 25 Mbps | 5 | 13,762 → 10,036 | 13,766 → 10,037 | 13,824 → 10,130 | 4,942 → 712 | 385 → 70 |
| Low, local | 5 | 4,790 → 4,790 | 4,811 → 4,809 | 4,975 → 4,795 | 3,315 → 580 | 309 → 50 |
| Software Low, local | 3 | 2,286 → 3,619 | 4,325 → 3,961 | 4,561 → 3,958 | 2,142 → 410 | 84 → 102 |
| Practice, High | 5 | 6,720 → 7,197 | 6,739 → 7,217 | 6,668 → 7,177 | 767 → 734 | 1,087 → 515 |

These are medians in Chromium 161 on a GeForce RTX 4080 through ANGLE, D3D12 and WSL. The browser viewport was 1920 × 1080 with seed 25 and a private relay. Each trial launched a fresh browser. Builds alternated order. A repeat visited `?new` in the same tab. The 25 Mbps test used Chromium's page network emulation with 30 ms latency. Worker subrequests, an actual CDN, driver caches and other GPUs can behave differently. The software runs used SwiftShader.

The five local High starts ranged from 7.33 to 7.69 seconds on main and 7.40 to 7.77 seconds after. Local results changed direction across series. In the first test after merging the new cabin and Ideas at `3b4d8c4`, the median was 7.85 → 7.69 seconds locally and 13.70 → 10.32 seconds at 25 Mbps. One 15.27-second outlier on the optimized build hit both 4.5-second fence limits. It took another 3.26 seconds to reach the yard after the second cutoff. The next run on the same build took 8.07 seconds. All trials are included.

On software rendering, 100% took longer even as the first browser frame and room snapshot arrived sooner. Practice spent an extra 477 ms before 100% and the worst pause during the first 60 callbacks fell by 572 ms. A player may still notice it.

I repeated all six conditions on the final renderer at `5a61e0a` for 28 more starts. These are **standalone medians**. Main was not retimed in this series, so use the paired runs above to compare builds. The extra five shader removals reduced work, with no clear change in the time to the first local yard frame.

| Final build | 100% | Next frame | Loading gap | Play gap | Programs linked by 100% |
| --- | ---: | ---: | ---: | ---: | ---: |
| High, local | 7,604 | 7,607 | 727 | 74 | 147 |
| High, local, repeat | 6,491 | 6,494 | 1,112 | 82 | 147 |
| High, 25 Mbps | 10,109 | 10,111 | 721 | 72 | 147 |
| Low, local | 4,664 | 4,682 | 610 | 41 | 105 |
| Software Low, local | 3,630 | 3,993 | 431 | 102 | 105 |
| Practice, High | 6,741 | 6,762 | 727 | 500 | 147 |

- **100%** means the first completed preview or game draw. A host can still be connecting when the yard appears. A guest starts the room lookup during asset loading. The first worker snapshot and the next browser frame are separate measurements.
- **Loading gap** is the longest interval between animation callbacks through the first callback after 100%. It catches driver stalls that Chromium sometimes omits from the long-task log. **Play gap** is the largest interval within the next 60 callbacks. Timings include scheduling and graphics driver waits. They are not isolated GPU execution times.

Median time within each step follows. These medians are calculated separately and need not add up to the median total.

| Case | 0–5% | 5–61% | 61–75% | 75–84% | 84–92% | 92–100% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| High, local | 381 → 374 | 184 → 156 | 735 → 696 | 2,211 → 2,341 | 3,256 → 584 | 613 → 3,491 |
| High, 25 Mbps | 567 → 561 | 5,041 → 2,003 | 796 → 892 | 2,211 → 2,148 | 4,928 → 672 | 227 → 3,691 |
| Low, local | 401 → 405 | 180 → 157 | 652 → 617 | 299 → 215 | 3,015 → 1,385 | 230 → 1,990 |
| Software Low, local | 179 → 172 | 193 → 165 | 675 → 630 | 304 → 215 | 840 → 596 | 103 → 1,842 |

- **0–5%** includes HTML and module startup, map selection and WebGL context creation.
- **5–61%** loads the models and seven landscape textures, including decompression, Meshopt decoding and registration. The room worker starts in parallel. The worker script and Automerge WASM transferred about 1.40 and 1.46 MB on this host. The worker's WASM request is missing from the page's resource timeline, so the profiler records it separately.
- **61–75%** builds the scenery, actors and instance batches. On High, the renderer submits the main shader batch before finishing the snow grid on the CPU. The first fence overlaps the snow work. The remaining wait and quality selection take the bar to **84%**.
- **84–92%** prepares portraits, the 32-view spruce atlas, lighting, trail targets and a one-pixel draw. Separate checkpoints at **86%, 88% and 90%** let the browser process input and show actual progress. The previous 2.5 s fence cutoff could push a backlog into synchronous WebGL calls here or after 92%. In one detailed trace a single program query waited over a second behind earlier GPU work.
- **92–100%** waits for submitted draws and shows the yard. The bounded waits now allow 4.5 s each. Low batches visible programs on its actual linear target and also waits for the hidden draw. This can make 100% arrive later in software, where the old page could stop painting for two seconds immediately after reaching 100%.

The largest pause after joining the lobby was a separate rasterization problem. A trace showed Chromium redoing the clipped edges of the right-hand panel as the controls appeared. The same test saw a 417 ms gap with the panel, 83 ms with its clips removed and 67 ms with the existing clips on a dedicated compositor layer. The last option preserves the artwork. The five-run paired result above shows 390 → 78 ms locally.

## Shader and texture coverage

High linked **174 → 152 → 147** programs by 100% on main, the paired build and the final build. Deferring the cabin interior, skipping colour programs for sun-only meshes and sharing the dry-snow shader removed work. Posing the result portrait before compilation avoided five weapon and effect programs. Batching the first uniform lookups avoided repeated waits. A redundant full-size render between the one-pixel draw and the first visible frame added no programs and was removed.

The last five redundant programs came from one portrait coat, two ski colour layouts, the sled harness and gift wrapping. The last two lacked normal buffers until their first animation. The renderer now sees the final layout at compile time. The rigs still animate independently. The bow and ice keep their physically based highlights but skip shadow filters, as these meshes never receive shadows.

On a separate instrumented High replay the hidden yard pass issued 373 colour draws and 126 sun draws. The initial preview used 55 programs across the first on-screen draw and its auxiliary passes. Including preparation, 132 of the 147 were bound by then. Counting only the visible preview would misclassify a lot of useful work.

A second probe recorded named mesh lookups, linked programs, actual draws and active texture samplers through the preview and **52 scripted views**. These included active mill jobs, wrapping, arrivals, a crow landing, hitching a sled, falling trees, dropped tools and food, dusk wisps, ice, snow, combat and the 192-body limit. All 147 initial programs issued draws. Of those, **129 drew outside setup**. Eighteen were only observed in preparation, including four portrait programs, the tree atlas, effects, timber and shadow work. No pair of linked programs had identical source after normalizing whitespace, comments and shader names. A warm-up draw alone cannot prove that a variant is needed in ordinary play.

All seven landscape textures reached active samplers during gameplay. A simple request or upload was insufficient evidence. Earlier experiments reduced all hidden draws to two triangles and saw 8.11 seconds versus 8.14 for complete draws. Omitting the hidden pass reached 100% in 4.39 seconds but left a 1.55 second gap during the next 60 callbacks. Those were single-run experiments.

## What changed recently

Three fresh runs of each historical release on this machine gave these median times to 100%. The earlier builds used the Classic layout that was the default at the time. The current build uses a seeded valley. These were a separate series, so compare within the series.

| Revision | Startup | Observation |
| --- | ---: | --- |
| `9409e57` | 6.43 s | Before the valley rendering merge |
| `3f4cbaa` | 7.15 s | Random valleys supported, Classic still default |
| `a7ebec9` | 7.21 s | Last version with Classic |
| `969252e` | 8.71 s | Seeded valleys only |

The public assets actually shrank by 424,638 bytes between the first and last builds. The earlier renderer linked 173 programs, close to the 174 in the unmodified merged game, but the later one includes the combined valley shadow path in 68 programs and prepares the scenery for a different map. A second comparison forced seed 25 on `a7ebec9`, `b2cd5b6`, `268a713` and `969252e`. Medians were 8.44, 8.47, 7.78 and 7.67 s. The extra time is concentrated in rendering setup. These timings do not isolate a single commit or implicate the recent Snack bar changes.

## What the game needs

The merged build contained 299 named meshes in ten Meshopt GLBs. The table measures changes to the actual files before transport compression, including packing overhead. The byte-precision change is measured last so that it only counts savings on meshes still needed at startup.

| Group | Meshes off startup | Bytes off startup | Treatment |
| --- | ---: | ---: | --- |
| Obsolete art | 8 | 183,564 | Drop Fir, Copse, Rune, Tuft, TimberNotch, Lanternbug, FallenCap and CapThread during packing |
| Original elf heads | 10 | 162,548 | Retain the originals for the comparison tools |
| Cabin and Slumber | 19 | 2,261,024 | Keep the eight items that can travel outdoors in their own startup pack |
| Beach | 30 | 745,164 | Open on a winning final tally or a direct vacation join |
| Cape seams | 0 | 3,872 | Keep all ten capes, simplify the fine piping |
| Packed normals | 0 | 1,469,084 | Encode each normal component in a byte and normalize into the four-lane runtime buffer |
| Total | 67 | 4,825,256 | 39.6% of the original model bytes before gzip |

**18 entries and 346,112 bytes (2.84%)** were obsolete or outside the game. The other 49 belong to real later scenes. A traced preview looked up 190 of the remaining 232 entries, including shadow geometry. The remaining 42 are five bear parts, 30 kit meshes and seven foods or drinks. All 232 were looked up across the extended replay. A lookup includes geometry copied into a batch, a procedural model or a shadow index list, so it need not produce a separate named draw. Tools, toys, weapons, a sled, defenses and the new WispCocktail can all appear before anyone goes indoors. Ten numbered Dream heads and the ten sets of beach chairs and shirts are selected by player profile.

The nine startup GLBs contain 885,228 triangles, down from 1,282,434. They take **7,348,712 bytes before gzip** and **4,140,686 bytes as served**, down from 12,173,968 bytes on the original host. The 66.0% reduction includes gzip. Applying the same gzip settings to the original GLBs would yield 6,873,404 bytes, a 39.8% saving on a host already doing that work. Production includes compressed files. The loader handles both raw gzip and files already decoded by HTTP Content-Encoding. Source assets and independent art tools use ordinary GLBs. The comparison heads occupy 49,800 bytes in the compressed build and are never requested by the ordinary game.

On 1,044,247 unique vertices the change to packed normals gave a mean angular error of 0.127°, p99 of 0.324° and maximum of 0.451°. The runtime widens the directions before applying the model transform. The larger change from reducing precision on other attributes as well was rejected. In a separate 16-view comparison changing only the normals, the largest mean absolute channel difference was below 0.040 on a 0–255 scale.

The seven landscape textures went from 1,810,296 to 1,474,414 bytes. Two procedural 512 × 512 fields held most of the noise. Quantizing paint to steps of five and relief to steps of three saves **335,882 bytes** while retaining separate channels, slopes, tile edges and the original dimensions. The largest mean absolute channel difference across 16 fixed views was 0.148 on a 0–255 scale. The two UI images cost 567,310 bytes. The loading letter is requested immediately. The 309,674-byte shift ribbon starts at low priority after the model and terrain requests finish. The desktop yard never requested the mobile trailer.

## Audio

The original build on main requested **75 clips and 13,152,132 bytes** at the first local preview with sound and music on. The first pass moved later effects out of the lobby. A follow-up compared that build with the current loader. Audio requests began around 92% in the local traces. The table counts response bytes separately from the bar timings above.

| Point reached | Requests before → after follow-up | Audio bytes before → after follow-up |
| --- | ---: | ---: |
| Campaign lobby | 23 → 21 | 6,398,882 → 5,765,202 |
| First shift, cumulative | 74 → 73 | 12,734,492 → 12,159,412 |
| Practice menu | 74 → 54 | 13,654,525 → 8,282,208 |
| Lobby with music off | 21 → 19 | 4,956,311 → 4,322,631 |
| Muted through first shift | 0 → 0 | 0 → 0 |

The [loader](../src/audio.ts) keeps the opening cues available even if the last ready vote starts a shift immediately. Ice breaking waits for play. The snow rustle waits for a snow or storm forecast. Surf waits for a successful final tally or vacation. Practice skips the mill, recorder, cabin, travel gear and other campaign effects. It also skips the Slumber and victory music previews. The current fight still gets its score.

The old turret export `shot.wav` occupied **72,040 bytes** in the build. Its playback and loading code had already gone in `fbea7a7`, so removing the export saves zero startup bytes. The turret now layers parts of `shotgun.wav`, `boom.wav` and `powder.mp3`. The source recording remains in the art directory.

I compared the shipped files, checked the playback paths and recorded requests, decoding and Web Audio source starts separately. **All 79 remaining files** (16,722,205 bytes) decoded across the campaign, Practice and both endings. All 79 also started in browser scenarios covering the workshop, cabin, shared loads, timber, weather, wildlife, weapons and replays. The rare-event checks staged combat events and advanced the weather and day clocks. A source start establishes a reachable playback path. It cannot establish how often a player hears it. The [two-player test](../tests/feedback.mjs) compares actual requests with the shipped sound directory and checks knockdown voices across valley changes.

Playback buffers are a separate cost. Summing decoded frames × channels × four bytes per sample gave **51.92 MB** in the lobby, including 27.80 MB for the two outdoor loops. Practice dropped from 84.50 to 58.89 MB. These are decoded sample sizes at the measured points, excluding browser overhead. The score cache holds at most two passages and sometimes re-decodes a previous cue. The volume and quality of the recordings are unchanged.

## Later scenes

In a campaign, three seconds after the first completed draw, the game starts a low-priority cabin download, then the shore. Practice skips both. Together these cost **1,182,772 bytes** on this build, outside the bar. The game holds each response as a blob until a view requests it. The host can apply HTTP compression, but the game defers its own inflation, GLTF parsing, Meshopt decoding, Low simplification, scene construction and shader work.

A confirmed indoor crossing starts the cabin decode under the door fade. An eligible nonfinal tally requests the same pack and spreads the first draws of the loft shaders across the tally. A winning final tally requests the shore and starts the existing staged beach preparation. Direct joins also request their view. Demand can start before the timer or reuse a download in progress. The shared registry retains downloads and decoded meshes across valley changes. Failed loads retry after five seconds while needed. A 30-second timeout bounds individual optional transfers on browsers with `AbortSignal.timeout`.

If a view is still missing, the canvas fades through black. The room, menus and votes continue. Reduced motion skips the animation. If the cabin is still missing after 2.5 seconds, a temporary floor and exit mat let players see their elf, move and leave until the furniture arrives. A late beach can extend the caption hold by up to five seconds before scores and replay become available.

In a ten-player victory at 1280 × 720 with 2× CPU slowdown, the longest gap from vacation start to the score reveal was **22 ms**. There were no shader compiles, links or first uses during that interval. The caption appeared after 12 ms and stayed for 5.01 seconds. There were longer gaps during the tally (142 ms) and the score reveal (161 ms). This was a single run with the shore download available. The [deferred-view checks](../tests/deferred-views.mjs) separately exercise blocked downloads and retries.

## Reproduce

Build the version to compare and keep a copy of its production output under `.work/`. The current harness accepts any number of compatible production directories. Leave `VITE_SYNC_URL` unset. The harness routes its own rooms to a private relay.

```sh
pnpm build
STARTUP_RUNS=5 STARTUP_WARM=1 EVIDENCE_DIR=.work/high pnpm profile:startup .work/before dist-game
STARTUP_RUNS=5 STARTUP_MBPS=25 EVIDENCE_DIR=.work/network pnpm profile:startup .work/before dist-game
STARTUP_RUNS=5 GRAPHICS_LOW=1 EVIDENCE_DIR=.work/low pnpm profile:startup .work/before dist-game
GPU_MODE=cpu EVIDENCE_DIR=.work/software pnpm profile:startup .work/before dist-game
STARTUP_RUNS=5 PRACTICE=1 EVIDENCE_DIR=.work/practice pnpm profile:startup .work/before dist-game
pnpm test:feedback
pnpm test:practice
pnpm test:deferred-views
GRAPHICS_LOW=1 pnpm test:deferred-views
RATE=2 PROGRAMS=1 EVIDENCE_DIR=.work/vacation pnpm profile:results vacation
```

[The profiler](../tests/startup.mjs) defaults to three runs of `dist-game`. It saves JSON traces under `.work/evidence/startup/` unless overridden. Each contains bar writes, link and first-use counts, fences, resource sizes, worker milestones, long tasks and frame times. The delayed-view test holds individual network requests, checks the room clock, menu access, audio timing, shared furniture, the victory hold and the rendered image after release.
