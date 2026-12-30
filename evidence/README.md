# Gameplay references and test baselines

[Winter performance](winter/index.html) compares the original game, the winter effects and the optimized build. Open it locally to inspect individual frames on High and software Low. See the [raw timings](winter/samples.zip) and the [routes and reproduction steps](../docs/winter-storm.md#profiling).

[Graphics lab comparison](graphics/index.html) · [Rendering notes and measurements](../docs/graphics.md) · [Replay data](graphics/samples.zip)

Open `graphics/index.html` locally to use the slider and frame plots. Keep the directory together. The captures and timings compare two historical production builds.

[Workshop](workshop.png) · [Yard](yard.png) · [Siege](siege.png)

[Sled steering and downhill glide](sled/steering.mp4) compares the same steering taps before and after the change, follows a loaded sled down Timber Run from both driving positions and compares them on level snow. See the [measurements and controls](sled/README.md).

[Bow practice](bow/bow-demo.mp4) shows a short draw, full draws against the bear, two arrows lodged in the snow and three hits on flying crows. The recording runs at game speed with game effects audible and music off. [Cut timings](bow/bow-demo.json) give the three takes. Try them in the [practice room](../docs/README.md#combat-practice).

[Shotgun practice](shotgun/shotgun-demo.mp4) shows the spread, recoil and pump action against the bear and crows. The [cut timings](shotgun/shotgun-demo.json) cover both encounters.

[Small trees and landing sounds](timber/small-trees.mp4) follows two players through a four-stick harvest, a birch and fir landing, a tall tree for comparison and a rescue. Each camera uses its player's stereo game audio at the same playback level. See the [recording details](timber/small-trees.json) or the [three-player timber run](timber/tree-felling.mp4).

The workshop screenshot shows the upgraded building. The yard and siege frames come from the six-player performance check. Run the commands below from the repository root after `pnpm build`. Their default outputs live under `.work/`, so running tests leaves these references intact.

| Reference | Run | Output under `.work/` |
| --- | --- | --- |
| [Yard](perf.json) and [siege](siege.json) frame intervals, simulation updates and relay traffic | `pnpm test:perf` | `evidence/performance/` |
| [Ten-player playthrough](playthrough/segments.csv) · [Frame gaps, network traffic and worker CPU](../docs/playthrough-performance.md) | `pnpm profile:playthrough` | `evidence/playthrough/` |
| [Worker snapshot and GC runs](worker.csv) · [Method and results](../docs/worker.md) | `pnpm profile:worker` | `worker/` |
| [Turns and recovery after a 1.4 second stall](latency.json) | `pnpm test:latency` | `evidence/latency/` |
| [Contested actions and duplicate inputs](races.json) | `pnpm test:race` | `race/` |
| [Six seats and a live reservation timeout](seats.json) | `pnpm test:seats` | `seats/` |
| [Two simulated campaigns and replays](stream.json) | `pnpm test:stream` | `stream/` |
| [Five live shifts with a changing crew](open-house.json) | `pnpm test:open-house` | `open-house/` |
| [Seeded balance runs across three difficulties](balance.json) | `pnpm test:balance` | `evidence/` |

The [Chrome profiling report](performance/README.md) and [paired screenshots](performance/comparison.png) cover the performance work before the forest changes. Open the [interactive comparison](performance/index.html) locally to inspect the shadows. The [forest benchmarks and videos](../docs/forest.md) cover the later changes to tree, rock and grass detail.

For performance comparisons, match the renderer and resolution in the report. Compare the median and 95th percentile frame intervals separately from simulation updates per second. The yard uses a live room. The siege starts from a staged battle with at least 51 fallen enemies. Both runs use two rendering browsers and four additional peers.

To refresh a baseline, inspect the new run, copy only the relevant files here and run `pnpm verify:evidence`. The verifier checks the saved results and local documentation links without launching a game.
