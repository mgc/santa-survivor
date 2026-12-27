# Santa Survivor performance measurements

[Open the interactive shadow comparison](index.html) · [View paired screenshots](comparison.png) · [See all 30 camera positions](views.csv)

Measured December 27, 2026 on the `automerge-perf` worktree, starting at `automerge-coop` commit `32b3541`. The tests used local production builds, an in-memory Subduction relay and Chromium 161.0.8219.4 on an RTX 4080. Each change was profiled separately. Results on a public relay, a different GPU or a different browser may vary.

## What changed for players

With six players moving, the game spent **about half as much main-thread time per frame**. At 20 Mbps, the first steady frames arrived **1.50 seconds sooner**. A warm local visit saved half a second. A cold local start still spends time on the first GPU draws.

| Startup metric, median | Original | Combined |
| --- | ---: | ---: |
| Local cold, first co-op snapshot | 3.25 s | 2.02 s |
| Local cold, first steady frames | 3.89 s | 3.75 s |
| Local cold, longest main-thread task | 2.34 s | 0.53 s |
| Local warm, first steady frames | 2.00 s | 1.49 s |
| 20 Mbps cold, first co-op snapshot | 8.19 s | 6.01 s |
| 20 Mbps cold, first steady frames | 8.725 s | 7.227 s |

The [startup runs](startup.csv) include each experimental stage. For the combined comparison, I alternated build order across five pairs. Each cold run used a fresh Chromium profile, followed by a warm visit in the same profile. The 20 Mbps comparison used three cold trials per build through an HTTP proxy with a shared download budget and a 35 ms response delay. This shaped static downloads, including worker code and WebAssembly. Room traffic stayed local. The small cold local improvement varied between pairs.

| Six-player movement | Original | Combined |
| --- | ---: | ---: |
| Mean frame callback time | 3.57 ms | 1.73 ms |
| 95th percentile callback | 4.20 ms | 2.15 ms |
| Mean callback at 4× CPU slowdown | 14.04 ms | 7.44 ms |
| 95th percentile at 4× CPU slowdown | 16.1 ms | 9.3 ms |
| Intervals over 25 ms, normal speed | 4 | 0 |
| Intervals over 25 ms, 4× CPU slowdown | 39 | 0 |

The [four movement pairs](movement.csv) each used 5.1 s at each speed. Times are medians of per-run statistics. Gap counts are totals. A separate check with two rendering windows before the final prompt CSS measured 59.8 fps in the yard and 59.9 fps in the siege. Both had a 33.3 ms worst interval. Simulation steps stayed near 33.3 ms, independent of the display rate.

The first snapshot can arrive while the GPU is still preparing its first draws. The steady-frame measurement includes that wait. From the first snapshot onward, it looks for nine consecutive game callbacks with eight intervals under 27 ms and callback times under 24 ms. It reports the start of the sequence. Callbacks shorter than 0.45 ms are excluded to avoid counting empty loading frames.

## Profiling each change

The times here are comparisons between adjacent versions or isolated experiments. They measure different costs, so adding the savings would overstate the result.

| Change | What Chrome measured | Decision |
| --- | --- | --- |
| Queue shaders and build snow in batches, `5e8278b` | Across three pairs the median longest cold task dropped from 2,527 to 563 ms. Steady frames arrived at 3,806 ms, down from 4,289 ms. One startup trace spent 1,941 ms in program log queries before the change and zero afterward. | Compile asynchronously and draw one hidden pixel. Skip synchronous shader log checks in production. Development and graphics-check builds still report shader errors. |
| Start loading the worker earlier, `225b550` and `b919ac1` | Creating the worker immediately moved its local median start from 1,735 to 363 ms. With a deliberate 1.5 s delay on the worker script, two cold trials put steady frames at 3,448 ms, down from 4,189 ms. | Start loading early and defer the actual room request. The shared bandwidth test below determines when to begin the download. |
| Prepare the frost silhouette, `e94fc71` | On first approach the frost program used to activate 3.91 s into combat. It now activates during loading. In two 6.6 s siege samples the p95 callback changed from 4.5 to 4.0 ms. Neither exceeded 8 ms at the approach. | Keep the hidden stencil draw. It removes first use from combat. The earlier 41–43 ms stall was intermittent and did not recur at that magnitude in this comparison. |
| Move cloth motion to shaders, `2c2fcf9` | With six moving elves, mean callback time went from 3.18 ms to 2.05 ms with cached CPU math and 1.68 ms with shaders. At 4× CPU slowdown p95 went from 14.9 to 13.4 to 7.5 ms. | Use the shader on wool, depth, stencil and frost. The CPU prototype still uploaded positions. Median buffer updates fell from 311,676 to 26,508 bytes per frame with the shader. |
| Simplify sun geometry, `5a307f6` | Each of 30 views submitted 193,072 fewer triangles. The yard sun pass took 0.176 ms, down from 0.222 ms. | Keep the original visible meshes and the shorter shadow index lists. See the quality checks below. |
| Warm the forest with a tinted instance per distance band, `399ded2` | In four pairs, steady frames moved from 3,554 to 3,484 ms cold and from 1,444 to 1,380 ms warm. | Keep the representative trees. This avoids drawing the full unpositioned forest and compiling another variant on the first live frame. |
| Isolate the lesson plaque, `dc292c8` | A two-browser trace showed a 349.9 ms frame as the opening ribbon disappeared. Two repeats reached 333.3 ms. A GPU raster task accounted for about 344 ms in the trace. | Give the small plaque its own compositor layer. In two subsequent yard runs and a siege run the measured client held 60 fps with a 16.8 ms worst interval in each 10 s window. |
| Let models download first, `8d332a2` | At 20 Mbps, starting the worker immediately delayed the last model by about a second. Starting it after the art arrived brought steady frames from 8,275 to 7,279 ms in three pairs. Local cold times were 3,639 and 3,641 ms in four pairs. | Start the worker just before terrain and shader preparation. There was one worker script and one Wasm download per shaped trial. |
| Narrow each snow tile's trail search, `5594b34` | In the final CPU profiles the search took 27 ms, down from 108 ms. In three 4× startup pairs, steady frames moved from 5,438 to 4,955 ms cold and from 3,878 to 3,630 ms warm. | Keep the exact calculation. Every one of 462,400 vertices returned the same distance as a full search. Normal-speed cold timings were inconclusive, varying from a slowdown in the initial experiment to a 7 ms difference with the new download order. |

## The hitch on the way to Santa

On the test route the player passed the workbench before Santa came close. A 50 ms frame interval remained after the frost shader fix. In the trace the CPU callbacks on either side took about 2 ms each. Chrome spent most of the gap drawing the new interaction prompt. Hiding just the prompt removed the stall. Hiding the control hints left it in place.

Compositing the key and text separately brought the worst interval around the first Workbench prompt from **33.3–33.4 ms to 16.8 ms** in three alternating pairs. The prompt kept its size in 18 layout comparisons, covering six prompts at three widths. The browser rasterizes the letters slightly differently. Compare [the original prompt](frames/prompt-before.png) and [the updated prompt](frames/prompt-after.png).

The production build with this adjustment (`867ddf3`) held a worst interval of 16.8 ms throughout two 5.5 s siege samples, including the prompt and first approach. One sample had DevTools tracing enabled. The [individual trials](prompt.csv) report the worst interval ending from 12 ms before the prompt update to 230 ms after it, alongside the worst interval over each complete sample.

### Stress test with two rendering clients

The build with the prompt fix held 60 fps with a 16.8 ms worst interval during a 10 s traced yard run and a 10 s uninstrumented siege. The siege averaged 4.51 moving teammates. Combat makes the workload variable. In [six more sieges with tracing](stress.csv), five fell below the test's minimum of 3.3 moving teammates. During the third, all five teammates went down while the test driver kept polling. All six maintained 30 simulation updates per second.

Two of these samples shared the machine with a particularly heavy Chrome workload. They reached 46.8 and 40.4 fps. The others ranged from 58.1 to 60 fps. The last run included a 50 ms interval with 3.0 and 3.3 ms callbacks on either side and raster work in Chrome's GPU process. The paired movement comparison uses the controlled route with all players moving.

For three more trials I changed only the script controlling the four extra players. They dodged imminent attacks and moved toward teammates who needed help. All three met the same test criteria with 4.17–4.77 moving teammates. Their frame rates varied from 36.8 to 58.9 fps on the shared machine. In the first two trials, 83 ms gaps coincided with the local player going down. Chrome recorded 42 and 49 ms calls to `GLContextEGL::MakeCurrent` during those gaps. The surrounding game callbacks took 3–5 ms. Those two traces alone could not separate the cost of switching graphics contexts from the cost of drawing the new controls.

### A second hitch when an elf goes down

I isolated the first hit in one 1440 × 900 window with five independent non-rendering peers in the game's test fixture. The game applied damage about a second after the start of each recording. These [24 trials](injury.csv) measure frame intervals ending from 25 ms before the health update to 500 ms after it. The script checked the local elf's health, the game phase and browser errors.

| Condition | Worst interval at the hit |
| --- | ---: |
| 100 to 80 health, three initial trials | 16.8 ms |
| 100 to 0 health, three initial trials | 33.3–33.4 ms |
| Knockdown, controls or belt on separate layers | 33.3–49.9 ms |
| Knockdown, damage tint temporarily hidden | 16.8 ms |
| Knockdown, four alternating pairs, original | 33.3–33.4 ms |
| Knockdown, four alternating pairs, tint on its own layer | 16.8 ms |
| Knockdown, three repeats of the final build | 16.8 ms |

The first knockdown changes the belt and control hints as the red damage tint appears. In `521304b`, Chrome can fade that tint independently. All three knockdowns and the nonfatal hit on the built stylesheet held 16.8 ms throughout each 2.9 s window. These tests isolate a repeatable missed frame. They cannot establish that the larger stalls on a shared GPU are gone.

Chrome reported one paint for the tint during a sequence of opacity changes, down from three. A full-screen layer can use additional graphics memory. In 12 image comparisons over the same yard capture at 720p, 1440 × 900 and 1080p, the fully hidden and fully visible states matched exactly. At 15% and 44% opacity, channel differences were at most 2 out of 255.

I repeated the dodge-and-rescue test on the final build. The first run averaged 4.57 moving teammates at 60 fps. The second averaged 4.83 at 59.4 fps and still had a **100 ms gap** as the local player went down. Chrome recorded 28.5 ms finishing a raster task and 39 ms switching graphics contexts, with 4.2 and 3.3 ms frame callbacks either side. The two uninstrumented `pnpm test:perf` runs on this build passed at 60 fps in both the yard and the siege, with 4.97 and 4.70 moving teammates respectively. Both had 16.8 ms worst intervals.

## Shadow geometry and quality

The [baker](../../art/shadows.mjs) projects each model along the [fixed sun direction](../../art/sun.json) to identify triangles that can affect the shadow map. It stores only a second set of indices for each model. The player camera still renders the full model. The sun's 3072 × 3072 map, filtering and lighting are unchanged. If the sun direction or these models' orientation changes, rebake the two packs and repeat the comparisons.

| Shadow caster | Original | Reduced | Saved |
| --- | ---: | ---: | ---: |
| Sleeping cabin | 93,790 | 22,025 | 71,765 |
| Eaves | 71,716 | 19,712 | 52,004 |
| Delivery tree | 78,300 | 8,997 | 69,303 |
| **Three casters** | **243,806** | **50,734** | **193,072 (79.2%)** |
| **Entire yard shadow pass** | **699,192** | **506,120** | **193,072 (27.6%)** |
| **Yard, all passes** | **1,999,147** | **1,806,075** | **193,072 (9.7%)** |

The last two rows include the same three casters. Savings depend on which objects enter the sun's view. The two GLB files grew by 97,168 bytes combined with no extra HTTP requests. An array comparison across all 44 original meshes matched the 177 original attribute and index arrays. Every triangle on the new shadow lists came from its original mesh.

![Paired screenshots of the six-player yard, cabin porch and delivery tree](comparison.png)

### Image checks

The before and after captures isolate the shadow change. They hold the scene, camera, sun, animation time and random seed constant. At 1920 × 1080, 21 of 30 pairs matched exactly. Across 62,208,000 pixels, 142 differed by at most 4 levels per RGB channel out of 255. All three pairs pictured above were exact. A repeat with the same shadow geometry can produce a handful of different edge pixels. The [offline viewer](index.html) includes the full-resolution frames, a movable divider, zoom and an example of a discarded version.

### Why the roof matters

A more aggressive cut let a bright line through the cabin roof. Preserving broad panels underneath the seams closed the gap. Comparing depth from the sun at 43 positions found no missing coverage in the retained version. The seven regular checks matched exactly. Two depth samples differed by less than 2 cm under deliberately shifted sampling grids.

### GPU cost

Four alternating pairs used WebGL disjoint timer queries. Per view and build, each trial warmed 45 frames and measured 330 more, alternating between the sun pass and the whole frame. The numbers below are medians of the per-trial medians. See [the timed samples](gpu.csv).

| View | Sun before | Sun after | Reduction | Whole frame before | Whole frame after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Six-player yard | 0.222 ms | 0.176 ms | 20.8% | 1.821 ms | 1.770 ms |
| Cabin porch | 0.267 ms | 0.220 ms | 17.5% | 1.608 ms | 1.561 ms |

Every paired sun measurement improved. Whole-frame variance exceeded the small median difference, and the display capped frame rate at 60 Hz. These results support a reduction in shadow work. They do not establish a whole-game FPS increase.

## Test conditions

- Chrome DevTools Protocol recorded startup, CPU stacks, WebGL activity and frame timing in separate runs. Hidden source maps were generated separately and the resulting scripts were checked byte for byte against production. The browser used ANGLE on D3D12 through WSL and a 60 Hz virtual display. All browser profiles and rooms were disposable.
- The six-player callback tests used one 1280 × 720 game with five independent co-op workers. Other players moved in circles while the first held a direction. Callback time includes JavaScript and synchronous graphics calls. GPU work can run in parallel. The 4× test slowed the page's main thread, with the same GPU and worker speed.
- The live yard and siege checks used two rendering windows at 1440 × 900 and 1280 × 720 plus four peers. The fixed screenshots and GPU timers used controlled game snapshots to repeat the exact same views. The movement and live tests used the real game worker.
- Rendering tests also covered the outline under cover, clothing in motion, a sled rider with a separate pusher, release, tree cutting, WebGL context loss and recovery, and a browser without the parallel compilation extension. Static tests cover root and nested hosting, a worker arriving late and retries after worker or seat setup fails.

The 7 s sled pass held 59.2 fps with a rider, a separate pusher and a successful release. The latency test added 32–48 ms in each direction plus a 1.4 s upstream stall and confirmed that play recovered.

## Reading the results

- In the CSV files, `base` is the original Automerge build. `prod` and `lane` are the combined build through `5594b34`. The prompt and damage-overlay changes were profiled separately afterward. The final stylesheet and all 158 served files were checked against an independent build. Its JavaScript matched the combined profiling build byte for byte.
- Earlier labels follow the rows above. `phase1` prepares shaders, `worker` loads the worker immediately, `outline` prepares the frost draw, `cloth` moves animation to the GPU and `casters` adds reduced sun geometry. `final` adds retry cleanup, `seed` warms the forest and `release` separates the lesson layer. `tile` tests the faster snow search before changing download order. `models` gives the art downloads priority.
- In the injury trials, `fall` is a knockdown and `hurt` is a nonfatal hit. The `test` runs used the original overlay. During diagnosis, `quiet` hid the overlay, `hotbar` isolated the belt, `help` isolated the controls, `both` isolated both, `shield` isolated the tint and `all` isolated all three. The `built` runs used the final stylesheet.
- [Model validation](models.txt) covers all eight packs. [Checksums](assets.sha256) cover the 64 current model, texture and sound files. The [release manifest](release.json) records the normal and diagnostics builds served over local HTTP. The temporary test server is no longer running.
