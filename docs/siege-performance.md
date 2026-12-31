# Hard siege with ten players

The most expensive burst of avoidable draw calls came when the 16 available guard poses ran out. More guards could appear and fall at once than the renderer could batch. In a frame with 51 simultaneous falls, batching and culling cut the work from **1,001 to 518 draws**. The other clear win was on the host, where a single impossible move could cost most of a 33 ms update.

The production comparison uses `0b6ba62` on main, including Ideas and the ten-bed cabin. Measurements used Chromium 161 on an i9-13900K and GeForce RTX 4080 through ANGLE, D3D12 and WSL. See [the startup profile](startup-performance.md) for loading and the first few seconds of play.

## Where the draws went

Each number covers one frame, including colour, shadow and offscreen passes. These captures use fixed positions and camera angles. The replays below move the camera.

| View | Draws before → after | Triangles before → after |
| --- | ---: | ---: |
| Yard | 205 → 205 | 1,211,408 → 1,203,848 |
| Mill | 145 → 145 | 1,069,122 → 1,067,232 |
| Cabin exterior | 142 → 142 | 1,048,846 → 1,037,850 |
| Forest | 102 → 102 | 830,005 → 796,244 |
| Snowstorm | 180 → 178 | 1,063,067 → 947,187 |
| Watch | 239 → 238 | 1,262,119 → 1,237,464 |
| Siege, no bodies | 417 → 387 | 1,539,246 → 1,521,463 |
| Siege, 51 falling | 1,001 → 518 | 1,780,508 → 1,768,927 |
| Siege, 51 settled | 558 → 528 | 1,786,710 → 1,765,119 |
| Siege, 192 settled | 579 → 529 | 2,289,568 → 2,100,425 |

Each fixed [siege view](../tests/siege-view.mjs) has six bows, two shotguns, two swords, Santa, 19 minions, two barricades, two turrets and two traps. The first 51 fallen enemies include a bear, three wolves and 47 guards. The limit case adds 141 guards. Simultaneous falls deliberately exaggerate the peak after a blast.

- **Guards.** The four [opaque batches](../src/guard-ranks.ts) grow together when more guards need poses. Reflected arms keep positive instance determinants. Individual eyes still dim and go out as a guard falls. Arrows stay attached through death. A [resting guard](../src/visitor.ts) now skips the body draws if its posed bounds miss the camera and cannot shadow anything in view. Ground shading remains. In an isolated test before the cabin merge, culling the resting guards saved 190,400 submitted triangles at the history limit.
- **Trees.** A tall spruce has a much narrower crown than its bounding sphere suggests. The camera test now uses both a sphere and a vertical cylinder, allowing for wind, tilt and movement. Distant harvestable crowns leave the list once the last staggered tree has faded into fog. The sun still gets an independent visibility test.
- **Capes.** Reducing the sides in the fine trim brought each cape from 5,790 to 5,160 triangles. The outer shape, painted pattern and animations remain.
- **Shaders.** Incoming distant tree batches never receive shadows. Their vertex and fragment programs now omit the transforms and filtered shadow reads. Dry snow tiles and the hills use one material. The valley and the smaller live shadow map share a single code path for the live sample. These changes leave the light direction, filtering, map sizes, tree textures and ice reflections in place.

### Mesh and image checks

The original 299 packed meshes had 1,282,434 triangles. Removing eight retired meshes saved 14,192. The cape change saved another 6,300 across the ten colours, leaving 1,261,942 triangles. This includes ten comparison heads and 49 later-scene meshes kept off the startup path. The largest remaining meshes are the cabin exterior (94,182), the deferred loft (49,506), eaves (46,114), the delivery tree (42,418) and the bridge (38,324).

The six shorter shadow index lists refer to the same vertex streams as the painted meshes. Their 128,794 skipped vertices cost no extra storage. Of 4,166 near-zero-area faces, 3,760 were on the deferred sleeping heads. There were also 959 same-winding faces with repeated positions. Some have different surface or colour data. The packer preserves seams. A broader simplification trial changed 4.75% of forest pixels by at least eight levels in one channel and was discarded.

I compared 42 paired captures including eight moments from the moving fight. In the four fixed siege views the mean absolute channel difference was 0.077–0.093 on a 0–255 scale. Between 0.134% and 0.203% of pixels differed by at least eight levels in any channel. That share was 0.767% at the mill and peaked at 1.236% in moving fight frame 308. These tests include differences in pose and particles. Checking only the last five shader removals against the preceding build gave a maximum mean difference of 0.0022.

Two follow-up captures used a clear 10.9 m path through deep snow. The earlier route crossed a fence after the map change. On the new route, 0.0003% of pixels differed by at least eight levels with boots and 0.0090% with snowshoes.

Cheaper diffuse lighting changed the bow's appearance. A separate 16-view trial with just the bow isolated changed 79.6% of its pixels by at least eight levels. The bow and ice keep their existing highlights.

## Rendering cost

A paired replay uses two copies of the production game with the same camera, world, animation ticks and display size. It gives each renderer a separate animation callback and alternates which one goes first. Each pass measures 300 frames after 60 warm-up frames. The second pass swaps the two browser frames. CPU below is elapsed time in the game's frame callback, including any driver waits. GPU is elapsed time from WebGL timer queries. The two can overlap.

The four fixed camera runs send full 30 Hz snapshots to stress pose rebuilding. The falling case loops the early animation. The others hold the guard positions steady while the camera moves. A separate recorded fight uses the simulation and the worker's history reuse. This matters because a full copy of a body invalidates its cached pose.

The moving fight replays 180 snapshots over six seconds with 15–17 live minions and the 192-body history full. Animation time, first-person input and snapshot contents are common to both builds. Figures are **before → after, in milliseconds**, over 600 matched frames per build and route. Each table uses a separate pair of runs. A smaller time leaves more room for other work at a fixed refresh rate.

| High, 1920 × 1080 | CPU median | CPU p95 | GPU median | GPU p95 |
| --- | ---: | ---: | ---: | ---: |
| Yard | 2.20 → 2.20 | 2.60 → 2.60 | 3.24 → 3.15 | 5.30 → 5.30 |
| Forest | 1.60 → 1.60 | 1.90 → 1.90 | 2.18 → 2.12 | 4.24 → 4.18 |
| Storm | 1.90 → 1.90 | 2.20 → 2.20 | 3.11 → 3.10 | 5.16 → 5.29 |
| No bodies | 3.20 → 3.20 | 3.60 → 3.50 | 3.05 → 3.13 | 4.83 → 5.16 |
| 51 falling | 4.20 → 3.70 | 4.50 → 4.10 | 3.07 → 3.01 | 5.58 → 5.13 |
| 51 settled | 3.40 → 3.50 | 3.90 → 3.90 | 3.13 → 3.27 | 5.26 → 5.57 |
| 192 settled | 4.00 → 3.90 | 4.70 → 4.40 | 3.21 → 3.25 | 5.34 → 5.38 |
| Moving fight | 4.80 → 4.30 | 5.60 → 5.10 | 3.07 → 2.92 | 5.46 → 5.15 |

| High, 3840 × 2160 | CPU median | CPU p95 | GPU median | GPU p95 |
| --- | ---: | ---: | ---: | ---: |
| No bodies | 3.30 → 3.20 | 3.70 → 3.60 | 3.74 → 3.71 | 3.87 → 3.89 |
| 51 falling | 4.20 → 3.70 | 4.70 → 4.20 | 3.83 → 3.84 | 4.59 → 4.84 |
| 51 settled | 3.60 → 3.60 | 4.20 → 4.10 | 3.93 → 3.90 | 4.93 → 4.90 |
| 192 settled | 4.20 → 3.90 | 4.90 → 4.70 | 3.90 → 3.85 | 4.03 → 4.00 |
| Moving fight | 4.70 → 4.30 | 5.60 → 5.20 | 4.02 → 3.96 | 6.04 → 6.61 |

| Low, 480 × 270 | CPU median | CPU p95 | GPU median | GPU p95 |
| --- | ---: | ---: | ---: | ---: |
| No bodies | 2.40 → 2.30 | 2.80 → 2.70 | 0.83 → 0.84 | 0.96 → 2.07 |
| 51 falling | 3.00 → 2.80 | 3.40 → 3.10 | 0.93 → 0.87 | 3.97 → 4.13 |
| 51 settled | 2.50 → 2.50 | 2.90 → 2.80 | 0.92 → 0.91 | 4.72 → 4.80 |
| 192 settled | 3.10 → 2.90 | 3.79 → 3.50 | 0.93 → 0.93 | 2.13 → 4.87 |
| Moving fight | 3.70 → 3.20 | 4.50 → 4.00 | 0.86 → 0.85 | 3.74 → 3.69 |

The moving fight used **0.4–0.5 ms less CPU time** at the median in all three modes. At 1080p its GPU median and p95 fell by 0.15 and 0.31 ms. At 4K the GPU median barely changed and p95 rose by 0.57 ms. The 192-body Low run also had a worse GPU p95. Fewer draws helped the CPU most while guards were falling. Static piles and GPU costs show mixed results.

Across eight captured frames of the moving fight, mean draws went from 508 to 476 and submitted triangles from 2.30 million to 1.95 million. Those counts include the shadow pass. The camera can miss most of a pile while the light still sees it.

## Live campaigns

The [playthrough](../tests/playthrough/run.mjs) used ten seats, Hard, 12 days, seed 628 and map 1. The host was a local Node coordinator. One Chromium guest rendered the game. Eight more compiled browser workers ran their own replicas over a private relay. All ten took part in the votes. The driver skipped quiet minutes and any leftover evening raid before tally. The game handled siege spawns, damage, revives and defeat. Santa had 120,000 HP and a retreat threshold of 19,200.

The stress setting starts the approach with eight additional minions, 51 falls and six defenses. The room receives those changes through the motion stream. Fight length and populations vary with input delivery. This measures a single rendering guest on local loopback. It does not measure public relay latency, voice traffic or ten simultaneous displays.

The two live campaigns used the merged rules and art at `3b4d8c4`. They preceded the final lobby CSS change, the live switch to Low on main and the last shader cleanup. High ran at 1920 × 1080. Frame interval, CPU and GPU are in milliseconds.

| Phase | FPS | Longest frame interval | CPU p95 | GPU p95 | Mean draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| Opening lobby | 60.0 → 60.0 | 16.8 → 16.8 | 2.8 → 2.3 | 2.94 → 3.49 | 238 → 238 |
| Yard | 60.0 → 60.0 | 16.8 → 16.8 | 3.3 → 2.8 | 2.78 → 5.53 | 233 → 233 |
| Dusk | 60.0 → 60.0 | 16.8 → 16.8 | 4.8 → 3.7 | 4.21 → 4.71 | 453 → 459 |
| Siege approach | 59.5 → 58.7 | 50.0 → 50.0 | 6.5 → 5.4 | 4.33 → 5.56 | 635 → 555 |
| Battle | 60.0 → 60.0 | 16.8 → 16.8 | 5.8 → 4.9 | 5.26 → 5.30 | 581 → 552 |

Both approaches peaked at 14 minions. The first battle reached 12 live minions and 112 bodies in 67.5 seconds. The second reached 15 and 85 in 47.1 seconds. Both maintained 30 Hz snapshot delivery and 60 FPS in combat. The guest's median CPU cost went from 4.5 to 4.1 ms, with GPU time of 2.90 and 3.14 ms. The two battles had different combat outcomes. Use the paired replays to compare the same workload.

### What occupied the guest CPU

I profiled the final renderer (`5a61e0a`) with source maps, without the GPU timers or draw counters. The separate 37.5-second fight peaked at 14 active minions and 82 bodies. The guest received 30.0 snapshots per second, rendered 60.0 FPS, and spent 3.8 ms median and 4.6 ms p95 on its frame callback.

Chromium's page samples were 68.6% idle. The game frame appeared in 23.3% of elapsed sample time. Three's renderer appeared in 14.0%, including 8.5% in `renderBufferDirect`, and the scene update in 7.4%. World transforms and draw submission were the largest named functions by time spent in the function itself, at 1.2% each. The guest worker was 93.6% idle. Subduction callbacks appeared in 3.0% of worker time. These percentages include idle time on each thread, and nested calls overlap. The GPU work itself is outside these CPU profiles.

On the earlier `969252e` version, four more campaigns per build used normal waves without staged defenses, in ABBA BAAB order. Six ran at 59.9–60 FPS. There was one slow run on each build, 44.38 FPS before and 52.71 after. Snapshot delivery stayed near 30 Hz. GPU clocks fell as low as 540–555 MHz during the dips on this shared machine. These trials do not establish a general FPS improvement.

### Transitions

In the two merged campaigns the worst frame gaps from 100 ms before to 1.5 seconds after each boundary were 133 → 133 ms on starting work, 117 → 117 at night, **433 → 200 at Slumber**, 133 → 117 at dawn and 117 → 50 at the siege. Timing for steady-state phases excludes those transitions.

A driver trace showed a stall on the first loft draws even after linking. The game now prepares one example of each distinct loft shader in its real lighting, on one pixel, spread across a qualifying tally. In three isolated rechecks the Slumber gap was 242–326 ms, down from 414–446 ms, with some 40–66 ms gaps and a 110–160 ms interruption during tally. The remaining pause is visible. The room clock keeps moving.

## Simulation

The [simulation benchmark](../tests/siege-simulation.mjs) times the authoritative step separately from bot input, drawing and network transport. Each run warms up once, then plays four 120-second fights at 30 Hz with ten armed players on Hard. Each starts with the full guard count and 192 bodies. The same seeds (553–556) ran twice per build in opposite orders. The merged builds agreed on minion and body counts at every tick.

| Samples per build | Median | p95 | p99 | Maximum |
| --- | ---: | ---: | ---: | ---: |
| All 28,800 ticks | 0.0620 → 0.0373 ms | 0.1457 → 0.0802 ms | 0.9006 → 0.7165 ms | 9.26 → 12.28 ms |
| 1,008 with 16+ live minions | 0.0804 → 0.0518 ms | 0.3749 → 0.1898 ms | 2.6760 → 2.8545 ms | 6.27 → 4.93 ms |

The typical saving is small relative to a 33.3 ms update. The worst overall tick and the crowded p99 went up in these runs. The seed-specific long search below was found and replayed on the earlier `969252e` rules.

- In an initial CPU sample, [line-of-sight tests](../src/game/movement.ts) took 28.8% of samples inside the tick. Long lines examined every obstacle in the valley, including tree state lookups. A padded bounding box now skips disjoint obstacles before the exact intersection tests. Comparison with the previous implementation gave the same decisions on 240,000 sight lines across eight maps, including grazing contacts and felled trees.
- At tick 3,569 of seed 553, Santa could stand on (22, −2) between a tree and a fence, but every step into the cell clipped an obstacle at his radius. The original [pathfinder](../src/game/navigation.ts) examined 15,783 positions before failing. It now tests for a possible incoming step before starting A*. The same tick fell from 27.07 and 26.55 ms to 0.125 and 0.120 ms. A separate comparison matched 1,440 complete paths on eight maps, including 1,228 reachable destinations.

In a separate 480-update Hard worker test, comparing the document, posting the snapshot and reading it took **0.215 ms median and 0.290 ms p95** in total. Delivery intervals were 33.315 and 33.445 ms. These exclude the simulation, public network and drawing.

## Reproduce the measurements

Keep a copy of the reference production build under `.work/before/`. Use a separate evidence directory per run. Leave `VITE_SYNC_URL` unset.

```sh
pnpm build
pnpm profile:siege
DIFFICULTY=hard TICKS=480 pnpm profile:worker
SEATS=10 DIFFICULTY=hard STRESS=1 VIEW_WIDTH=1920 VIEW_HEIGHT=1080 \
  FIGHT_SECONDS=75 GPU_TIMERS=1 DRAWS=1 EVIDENCE_DIR=.work/hard pnpm profile:playthrough
SCENARIO=battle SEATS=10 DIFFICULTY=hard STRESS=0 VIEW_WIDTH=1920 VIEW_HEIGHT=1080 \
  FIGHT_SECONDS=40 GPU_TIMERS=1 DRAWS=1 EVIDENCE_DIR=.work/normal pnpm profile:playthrough
```

For the GPU comparison use an accelerated WebGL 2 browser with timer queries. Make a separate capture for draw counts and screenshots. Set `GRAPHICS_HEIGHT=2160` for 4K or `GRAPHICS_LOW=1` for a fixed 480 × 270 Low comparison. A live Low client can adapt its resolution as it plays.

```sh
export GRAPHICS_ONLY=siege-clear,siege-fall,siege-crowd,siege-limit,siege-fight
GRAPHICS_PAIR=.work/before pnpm test:forest dist-game after
GRAPHICS_PAIR=.work/before GRAPHICS_SWAP=1 pnpm test:forest dist-game reverse
GRAPHICS_CAPTURE=all pnpm test:forest dist-game pictures
```

For a CPU breakdown, build with source maps. Leave the draw and GPU probes off. The page and its guest worker have separate profiles. The coordinator and the other eight replicas are outside those samples.

```sh
pnpm exec vite build --sourcemap --outDir .work/profile-build
BROWSER_BUILD=.work/profile-build SCENARIO=battle PROFILE_CPU=1 STRESS=1 \
  SEATS=10 DIFFICULTY=hard VIEW_WIDTH=1920 VIEW_HEIGHT=1080 \
  FIGHT_SECONDS=45 EVIDENCE_DIR=.work/cpu pnpm profile:playthrough
```
