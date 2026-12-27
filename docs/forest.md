# Forest draw distance and performance

Walking away from a spruce used to remove it at 127 m from the camera. The ten tall timber trees disappeared at 103 m from the player. Both could stand out against the sky.

[Watch the 22-second comparison](../evidence/forest/distance.mp4). The first two shots cross the old cutoffs in both directions. The next two show changing detail at Timber Run. The last follows the chase camera up the lane.

The renderer keeps a two-triangle impostor ready for each living hillside spruce. An impostor is an upright card showing the tree from the camera’s direction. During loading and on WebGL context restoration, the renderer bakes 16 angles of the middle mesh into one texture. Two neighboring views blend as the camera moves around a trunk. The cards use the tree’s original scale, tint, painted material and live lighting. Their surface normals account for variations in trunk height and spread. The ten timber trees keep their existing middle meshes at long range.

## Where to look

From the lane, walk toward the Timber Run sign and watch the snow on the high branches. Back up while looking at the ridgeline and watch the crowns against the sky. Turn the camera in place, then repeat from the summit looking back into the valley. A cut tree should leave a single stump, with no distant copy or shadow.

[Tree coverage](../src/tree-lod.ts) uses horizontal distance from the camera. Each trunk has a stable offset of up to 5% applied to that distance. The table shows the nominal bands.

| Transition | Range |
| --- | ---: |
| Spruce shadow fades | 14–20 m |
| Full spruce to middle mesh | 16–20 m |
| Tall timber to middle mesh | 28–34 m |
| Birch and holly to simpler meshes | 36–44 m |
| Middle spruce to impostor | 47–59 m |

The shadow pass draws a middle spruce even when the tree is behind the camera. It fades in shadow-map texels. On screen, multisampling smooths the dither. Devices without it split pixels between models, which can show a fine pattern in motion. Beyond the detail bands, the fog density sets the final fade. Clear weather gives about 137–193 m, snow 97–136 m, fog 55–78 m and storms 48–68 m before the per-tree offset. Fog and storms can overlap the last detail transition.

The [atlas](../src/spruce-atlas.ts) replaces 387 triangles per distant spruce with two. It uses one 1280 × 1024 RGBA8 render target, about 6.7 MiB with mipmaps, plus the depth attachment and instance buffers. There is one extra draw at preparation time. The build adds about 2.5 KiB of gzipped JavaScript and no new model or texture downloads. At a steep angle an upright card can look flatter than a mesh.

## Visual checks

`pnpm test:trees` uses a [single spruce](../tests/spruce-probe.ts) at a fixed projected size to check for missing pixels in the two detail transitions, across the old cutoff, around the tree and through the weather fades. It requests both multisampled and single-sample contexts. The same suite also checks felling and two-player views in the built game.

The same camera passed both old cutoff distances in both directions. These are magnified views of the rendered environment in clear weather. The top row shows a spruce 132.2 m from the camera. The bottom row shows timber 107 m from the player.

| Before | After |
| --- | --- |
| ![Open sky where the two spruces were](../evidence/forest/skyline-before.webp) | ![Both spruce crowns remain above the ridge](../evidence/forest/skyline-after.webp) |
| ![Bare ridge behind the timber site](../evidence/forest/timber-before.webp) | ![Tall timber trees remain visible](../evidence/forest/timber-after.webp) |

For a check on sudden changes, compare the same 192 × 138 pixel region over the crowns in successive 30 fps frames. Its top left corner is (288, 69) in the 768 × 552 game image, excluding the title. Convert the WebP frames to grayscale with Sharp and take the mean absolute difference over that region for each adjacent pair within a shot. On a scale of 0–255 the peak changed as follows.

| Shot | Before | After |
| --- | ---: | ---: |
| Spruces crossing 127 m | 9.09 | 1.06 |
| Timber crossing 103 m | 11.09 | 1.27 |
| Distant detail near Timber Run | 8.02 | 3.30 |
| Close detail near Timber Run | 7.61 | 3.79 |

This measures abrupt brightness changes in those shots. It includes camera motion, changes in occlusion and texture compression. All image captures were separate from performance sampling.

## Frame time

Reference revision `399ded2` of `automerge-perf` and the new renderer at `a2eb711` ran on the same RTX 4080 in Playwright Chromium through ANGLE and D3D12. Each pass used the production bundle at 1920 × 1080. The benchmark feeds repeatable snapshots in place of networking. The client still runs prediction, camera motion, HUD, scene updates and rendering. The staged sled run follows the descent route at a fixed speed.

Two sets of six paired runs alternated the order of the builds. Each route used 60 warm-up frames followed by 300 measured frames per run, for 10,800 measured frames per build. WebGL timer queries covered the frame’s GPU commands. Callback time is elapsed CPU-side time for the game frame. The two can overlap. The browser scheduled animation callbacks at about 60 Hz, limiting the reported frame rate.

| Route | Median GPU ms | 95th percentile GPU ms | Median callback ms | Average fps |
| --- | ---: | ---: | ---: | ---: |
| Lane | 1.590 → 1.419 | 4.467 → 3.336 | 1.5 → 1.6 | 59.95 → 59.97 |
| Ridge | 2.016 → 1.510 | 4.215 → 3.383 | 1.5 → 1.7 | 59.99 → 59.92 |
| Sled descent | 1.881 → 1.567 | 4.622 → 3.641 | 1.5 → 1.6 | 59.77 → 59.79 |
| All frames | 1.809 → 1.497 | 4.464 → 3.449 | 1.5 → 1.6 | 59.90 → 59.89 |

The 95th percentile frame interval was 16.7 ms in both builds. Intervals above 25 ms rose from 16 to 19 out of 10,800. The longest was 50.0 ms before and 50.1 ms after. These measurements cover steady movement on one GPU. They do not establish startup cost or performance on integrated graphics.

GPU load varied considerably between [individual runs](../evidence/forest/runs.csv). During the second set, 87 of 135 checks found other Chromium processes running on the machine. Because other jobs shared the GPU, the 0.312 ms difference between medians cannot establish a speedup.

### Matched GPU cost

To reduce the effect of changing GPU load, a separate check rendered each camera pose on consecutive display ticks, one build per tick. It alternated which build went first, then swapped their browser frames and repeated the three routes. Each client advanced on the same fixed game clock. This check measures GPU cost only. Rendering both clients on the same tick had biased the timer even with identical code.

Across 1,800 matched poses, the median of the individual GPU time differences was **+0.055 ms** for the new renderer. The route medians were +0.023 ms on the lane, +0.074 ms on the ridge and +0.100 ms on the descent. A 900-pose control using the original build twice gave −0.001 ms. The middle half of individual differences spanned −0.352 to +0.519 ms, so treat the small increase as an estimate. The sample archive includes these pairs in `adjacent.csv`.

### Geometry and uploads

One separate pass counted WebGL draw calls, submitted triangles and bytes written with `bufferSubData`. Each value is a per-frame mean over 300 frames for the entire scene, including shadows. Submitted geometry includes triangles the GPU subsequently clips. The upload column counts partial buffer updates only. The timing runs did not wrap the draw calls.

| Route | Draw calls | Triangles | Buffer updates, bytes |
| --- | ---: | ---: | ---: |
| Lane | 252.0 → 252.6 | 1,856,327 → 1,857,590 | 63,141 → 46,584 |
| Ridge | 281.6 → 281.4 | 1,939,763 → 1,892,084 | 92,492 → 58,864 |
| Sled descent | 268.9 → 269.5 | 1,979,734 → 1,883,429 | 152,482 → 85,916 |

Across the three routes, submitted triangles fell 2.5% and buffer updates fell 37.9%. The camera can move without rebuilding the distant instance list. That list changes when trees are cut or restored. Close and middle meshes overlap during blends, so the savings are smallest on the lane.

## Multiplayer checks

The primary browser rendered at 1440 × 900. Each trail result pools three runs from that browser with a second client also rendering. The live yard and staged siege used two browsers and four other peers, with a 10 s sample in each scenario. The [multiplayer results](../evidence/forest/multiplayer.csv) include both clients’ trail results and per-run frame interval summaries.

| Scene | Before, fps | After, fps | 95th percentile frame interval, ms |
| --- | ---: | ---: | ---: |
| Holly Hollow | 58.72 | 55.27 | 16.8 → 33.3 |
| Crags | 60.00 | 60.00 | 16.7 → 16.7 |
| Timber Run | 60.00 | 60.00 | 16.8 → 16.8 |
| Wisp Fen | 59.81 | 59.75 | 16.8 → 16.8 |
| Six-player yard | 58.21 | 58.01 | 16.7 → 16.7 |
| Siege | 59.80 | 58.01 | 16.7 → 16.8 |

The updated Holly Hollow passes measured 59.62, 46.97 and 59.24 fps. Both browsers slowed during the second pass. The table includes that dip. Each yard build had one long frame (316.7 ms before and 350 ms after). Siege averaged 3.92 moving teammates after and 4.44 before. The shared machine ran other graphics jobs during parts of the multiplayer tests, so these checks alone cannot isolate the cost of the new trees.

Earlier development runs also had a 56.74 fps Crags pass and two siege attempts with too few moving teammates for a valid sample. All three Crags passes on the final renderer held 60 fps, and the final siege met the workload check.

## Repeating the test

Run `pnpm build` first. Use the same browser, graphics driver, resolution and display refresh rate for both versions. Close other game tabs and screen recorders. The [benchmark](../tests/forest-benchmark.mjs) needs hardware WebGL 2 with `EXT_disjoint_timer_query_webgl2`. It aborts on a disjoint timer, missing samples, software renderer or unexpected buffer size.

```sh
pnpm test:forest
```

For a comparison, keep the production build from the reference revision in `.work/before` and the new one in `dist-game`. Use this checkout to run both bundles with the same harness and paths.

```sh
FOREST_PAIRS=12 pnpm test:forest:compare .work/before dist-game
```

The [comparison](../tests/forest-compare.mjs) defaults to six pairs, alternates build order and writes each pass, `runs.csv` and `summary.json` in `.work/forest/`. Use `EVIDENCE_DIR` to select another folder. It pools the samples for a given route and build, uses nearest-rank percentiles and calculates frames per second as 1000 divided by the mean frame interval in milliseconds.

To check the table from the [saved frame samples](../evidence/forest/frames.zip), run

```sh
unzip -n evidence/forest/frames.zip -d .work/recorded
FOREST_PAIRS=12 EVIDENCE_DIR=.work/recorded pnpm test:forest:compare
```

For the multiplayer checks, run the following in each checkout after its production build. Give the two builds separate evidence directories if using the same checkout.

```sh
EVIDENCE_DIR=.work/forest-multiplayer pnpm test:regions
EVIDENCE_DIR=.work/forest-multiplayer pnpm test:perf
```
