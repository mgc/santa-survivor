# Hard siege with ten players

The largest avoidable spike in the simulation came from a single unreachable destination. The main rendering cost in crowded fights was submitting individual draws once the pool of 16 guards filled up. A simultaneous fall now takes **517 draws instead of 1,002**. The change also helps a full patrol of 19 living guards. The benefit depends on how many bodies are moving. The original renderer already batched guards at rest.

The comparison starts at `969252e`. Tests used Chromium 161 on an i9-13900K and GeForce RTX 4080 through ANGLE, D3D12 and WSL. High used a 1920 × 1080 view unless stated otherwise. See [the startup profile](startup-performance.md) for the transfer and shader preparation costs before the first frame.

## Where the draws went

These are single frames from the production game, including colour, shadow and other offscreen passes. The fixed camera and snapshots isolate changes in geometry and batching. They also let us check the rendered image separately from the timings.

| View | Draws before → after | Triangles before → after |
| --- | ---: | ---: |
| Yard | 206 → 206 | 1,226,250 → 1,218,690 |
| Mill | 150 → 150 | 1,083,076 → 1,081,186 |
| Cabin exterior | 141 → 141 | 1,051,692 → 1,040,496 |
| Forest | 110 → 110 | 855,261 → 820,800 |
| Snowstorm | 181 → 179 | 1,073,529 → 957,649 |
| Watch | 242 → 241 | 1,277,471 → 1,252,316 |
| Siege, no bodies | 436 → 386 | 1,548,000 → 1,530,117 |
| Siege, 51 falling | 1,002 → 517 | 1,790,704 → 1,777,581 |
| Siege, 51 settled | 577 → 527 | 1,795,464 → 1,777,581 |
| Siege, 192 settled | 578 → 528 | 2,298,322 → 2,090,039 |

Each [siege view](../tests/siege-view.mjs) has six bows, two shotguns, two swords, Santa, 19 minions, two barricades, two turrets and two traps. The first 51 fallen enemies include a bear, three wolves and 47 guards. The limit case adds 141 guards. Simultaneous falls deliberately exaggerate the peak after a blast.

- **Guards.** The four [opaque batches](../src/guard-ranks.ts) grow together when more guards need poses. Reflected arms keep positive instance determinants. Individual eyes still dim and go out as a guard falls. Arrows stay attached through death. A [resting guard](../src/visitor.ts) now skips the body draws if its posed bounds miss the camera and cannot shadow anything in view. Ground shading remains. This last change alone saved 190,400 submitted triangles in the limit case.
- **Trees.** A tall spruce has a much narrower crown than its bounding sphere suggests. The camera test now uses both a sphere and a vertical cylinder, allowing for wind, tilt and movement. Distant harvestable crowns leave the list once the last staggered tree has faded into fog. The sun still gets an independent visibility test.
- **Capes.** Reducing the sides in the fine trim brought each cape from 5,790 to 5,160 triangles. It saved 13,230 triangles in the falling frame across all passes. The outer shape, painted pattern and animations remain.
- **Shaders.** Incoming distant tree batches never receive shadows. Their vertex and fragment programs now omit the transforms and filtered shadow reads. Dry snow tiles and the hills use one material. The valley and the smaller live shadow map share a single code path for the live sample. These changes leave the light direction, filtering, map sizes, tree textures and ice reflections in place.

### Visual checks and rejected cuts

The 292 meshes retained after removing obsolete art had 1,278,688 triangles before the cape change and 1,272,388 after. The 128,358 apparently unused vertices in shadow meshes belong to shared buffers. These meshes draw a subset of the painted geometry with shorter index lists. Duplicating the vertices would cost more. The scan found 4,112 triangles below 10⁻¹⁰ square metres, mostly in the Dream heads, and 1,743 repeated same-winding triangles by position. Position alone cannot tell whether the paint, normals, UVs or deformation agree. These small groups were left intact.

A broader simplification trial changed 4.75% of forest pixels by at least 8 levels in one channel. That version was discarded. Across the four retained siege comparisons the mean absolute channel difference was below 0.05 on a 0–255 scale. At most 0.22% of pixels changed by 8 levels and 0.021% by 64. Isolating the resting guard change gave no difference of 3 levels or more in any of the four views. Effects and object creation order can affect these comparisons. Spot checks cannot rule out differences from every camera angle.

## Rendering cost

A paired replay uses two copies of the production game with the same camera, world, animation ticks and display size. It gives each renderer a separate animation callback and alternates which one goes first. Each pass measures 300 frames after 60 warm-up frames. The second pass swaps the two browser frames. CPU below is elapsed time in the game's frame callback, including any driver waits. GPU is elapsed time from WebGL timer queries. The two can overlap.

The four fixed camera runs send full 30 Hz snapshots to stress pose rebuilding. The falling case loops the early animation. The others hold the guard positions steady while the camera moves. A separate recorded fight uses the simulation and the worker's history reuse. This matters because a full copy of a body invalidates its cached pose.

**Median and 95th percentile frame costs, in milliseconds**, across 600 matched samples per build. These measurements preceded the two simulation changes below.

| High | CPU median | CPU p95 | GPU median | GPU p95 |
| --- | ---: | ---: | ---: | ---: |
| Yard | 2.30 → 2.30 | 3.00 → 3.20 | 2.12 → 2.17 | 5.39 → 5.04 |
| Forest | 1.60 → 1.60 | 2.10 → 2.20 | 1.59 → 1.81 | 3.86 → 3.67 |
| Storm | 1.90 → 1.90 | 2.70 → 2.70 | 2.29 → 2.35 | 4.60 → 4.24 |
| No bodies | 3.60 → 3.50 | 5.20 → 5.00 | 1.19 → 1.16 | 3.14 → 2.85 |
| 51 falling | 5.30 → 4.90 | 7.00 → 6.50 | 1.39 → 1.36 | 3.79 → 2.88 |
| 51 settled | 4.00 → 4.00 | 5.60 → 5.40 | 1.21 → 1.19 | 2.04 → 2.08 |
| 192 settled | 4.90 → 5.00 | 8.30 → 8.70 | 1.63 → 1.54 | 3.07 → 3.18 |

The median of the **individual paired differences** was −0.50 ms of CPU time during mass falls and zero in both resting cases. Computing bounds costs CPU when fresh snapshots invalidate the poses. The settling case with 192 bodies shows the tradeoff most clearly. GPU clocks varied during the runs. The median paired GPU difference was within 0.05 ms in the siege scenes. The draw and triangle reductions are more consistent than changes in GPU time.

## Live campaigns

The [playthrough](../tests/playthrough/run.mjs) used ten seats, Hard, 12 days, seed 628 and map 1. The host was a local Node coordinator. One Chromium guest rendered the game. Eight more compiled browser workers ran their own replicas over a private relay. All ten took part in the votes. The driver skipped quiet minutes and any leftover evening raid before tally. The game handled siege spawns, damage, revives and defeat. Santa had 120,000 HP and a retreat threshold of 19,200.

The stress setting starts the approach with eight additional minions, 51 falls and six defenses. The room receives those changes through the motion stream. Fight length and populations vary with input delivery. This measures a single rendering guest on local loopback. It does not measure public relay latency, voice traffic or ten simultaneous displays.

Two campaigns with these settings illustrate the renderer changes. The CPU and GPU columns are the 95th percentiles for each phase. The optional draw and GPU probes add overhead. The main scenes outside the siege also sustained 60 FPS, including gathering, the sled ride, the fen crossing and dusk.

| Phase | FPS | Longest frame interval | CPU p95 | GPU p95 | Mean draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| Opening lobby | 60.0 → 60.0 | 16.8 → 16.8 ms | 2.5 → 2.4 ms | 2.70 → 4.96 ms | 239 → 239 |
| Yard | 60.0 → 60.0 | 16.8 → 16.8 ms | 3.0 → 2.9 ms | 5.50 → 4.62 ms | 232 → 232 |
| Siege approach | 54.7 → 59.3 | 166.6 → 50.1 ms | 7.3 → 5.9 ms | 5.23 → 4.55 ms | 643 → 555 |
| Battle | 59.9 → 59.8 | 33.4 → 33.4 ms | 5.4 → 5.2 ms | 5.07 → 5.15 ms | 642 → 545 |

The approach peaked at 14 live minions in both builds. During combat the first room reached 16 minions and 100 bodies in 61.4 s. The second reached 12 minions and 85 bodies in 50.5 s. Snapshots arrived at 30 Hz in both. The guest received 122 and 103 kB/s respectively, with 39 and 32 kB/s leaving the host. Scene population affects traffic and draw counts. The fixed replays above are a better comparison of rendering cost.

### Normal waves and variation

Four more trials per build used normal siege reinforcements without the staged defenses or falls. Execution order was A B B A B A A B. The time limit was 40 s including the 7.5 s approach. Each row below reports the rest of the battle.

| Trial | Seconds | Max minions | Max bodies | FPS | Intervals over 50 ms | Snapshot Hz |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Before 1 | 32.55 | 10 | 23 | 59.97 | 0 | 30.00 |
| After 1 | 32.51 | 17 | 19 | 52.71 | 26 | 30.00 |
| After 2 | 32.52 | 12 | 20 | 59.88 | 0 | 30.05 |
| Before 2 | 32.55 | 12 | 23 | 59.94 | 0 | 30.00 |
| After 3 | 32.52 | 15 | 14 | 59.97 | 0 | 30.01 |
| Before 3 | 32.60 | 15 | 15 | 60.00 | 0 | 30.00 |
| Before 4 | 24.23 | 12 | 9 | 44.38 | 30 | 30.00 |
| After 4 | 32.56 | 14 | 16 | 60.00 | 0 | 30.01 |

An earlier 48.84 FPS run with ten live minions prompted these repeats. Both builds had a slow trial. In the two dips the frame callbacks grew much slower as system load changed and the GPU clock fell as low as 540–555 MHz. The worker continued to deliver updates. Another trial stayed at 60 FPS with 15 minions. The machine was shared. These observations cannot isolate a cause or establish a general FPS improvement.

### Transitions and remaining stalls

The first campaign pair's worst frame intervals from 100 ms before to 1.5 s after each transition were 233 → 217 ms on starting work, 133 → 117 ms at night, 383 → 317 ms at Dream Upgrades, 117 → 117 ms at dawn and 167 → 50 ms on entering the siege. The final bell and defeat were both under 17 ms. A first draw for the icy tile, wolf mask and Santa's coat moves graphics work out of play. The timing of a room's messages and first-use costs still varies.

The upgrade screen can still miss frames. In a separate staged run an extra hidden draw during tally moved some of that cost earlier, adding a 118 ms gap there. Hiding the interface reduced the upgrade gap to about 104 ms. The interface and its effects were kept. See also the [earlier UI profiling](playthrough-performance.md).

## Simulation

The [simulation benchmark](../tests/siege-simulation.mjs) times the authoritative step separately from bot input, drawing and network transport. Each run warms up once, then plays four 120-second fights at 30 Hz with ten armed players on Hard. Each starts with the full guard count and 192 bodies. The same seeds (553–556) ran twice per build in opposite orders. Minion and body counts matched at every tick.

| Samples per build | Median | p95 | p99 | Maximum |
| --- | ---: | ---: | ---: | ---: |
| All 28,800 ticks | 0.0678 → 0.0401 ms | 0.1760 → 0.1071 ms | 0.4176 → 0.3169 ms | 27.07 → 10.31 ms |
| 3,208 with 16+ live minions | 0.0594 → 0.0398 ms | 0.2001 → 0.1343 ms | 0.7294 → 0.5065 ms | 5.68 → 4.40 ms |

The median saving is small compared with a 33.3 ms update. The main win is avoiding an occasional long search.

- In an initial CPU sample, [line-of-sight tests](../src/game/movement.ts) took 28.8% of samples inside the tick. Long lines examined every obstacle in the valley, including tree state lookups. A padded bounding box now skips disjoint obstacles before the exact intersection tests. Comparison with the previous implementation gave the same decisions on 240,000 sight lines across eight maps, including grazing contacts and felled trees.
- At tick 3,569 of seed 553, Santa could stand on (22, −2) between a tree and a fence, but every step into the cell clipped an obstacle at his radius. The original [pathfinder](../src/game/navigation.ts) examined 15,783 positions before failing. It now tests for a possible incoming step before starting A*. The same tick fell from 27.07 and 26.55 ms to 0.125 and 0.120 ms. A separate comparison matched 1,440 complete paths on eight maps, including 1,228 reachable destinations.

## Reproduce the measurements

Keep a copy of the reference production build under `.work/before/`. Use a separate evidence directory per run. Leave `VITE_SYNC_URL` unset.

```sh
pnpm build
pnpm profile:siege
DIFFICULTY=hard pnpm profile:worker
SEATS=10 DIFFICULTY=hard STRESS=1 VIEW_WIDTH=1920 VIEW_HEIGHT=1080 \
  FIGHT_SECONDS=75 GPU_TIMERS=1 DRAWS=1 EVIDENCE_DIR=.work/hard pnpm profile:playthrough
SCENARIO=battle SEATS=10 DIFFICULTY=hard STRESS=0 VIEW_WIDTH=1920 VIEW_HEIGHT=1080 \
  FIGHT_SECONDS=40 GPU_TIMERS=1 DRAWS=1 EVIDENCE_DIR=.work/normal pnpm profile:playthrough
```

For the GPU comparison use an accelerated WebGL 2 browser with timer queries. Make a separate capture for draw counts and screenshots. Set `GRAPHICS_LOW=1` for a fixed 480 × 270 Low comparison. A live Low client can adapt its resolution as it plays.

```sh
export GRAPHICS_ONLY=siege-clear,siege-fall,siege-crowd,siege-limit,siege-fight
GRAPHICS_PAIR=.work/before pnpm test:forest dist-game after
GRAPHICS_PAIR=.work/before GRAPHICS_SWAP=1 pnpm test:forest dist-game reverse
GRAPHICS_CAPTURE=all pnpm test:forest dist-game pictures
```

For a CPU breakdown, build with source maps and run the live fight with `PROFILE_CPU=1` and the draw and GPU probes off. The page and its guest worker have separate profiles. The coordinator and the other eight replicas are outside those samples.
