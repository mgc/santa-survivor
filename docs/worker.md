# Worker snapshots at 30 Hz

The worker sends a local update every 33.3 ms. In a six-player siege, comparing the document state and passing a snapshot to the page took **0.252 ms per tick before and 0.147 ms after**. The largest benefit was lower garbage collection pressure in combat. These stages took a small fraction of the tick interval even before the changes.

## What changed

* [Projection](../src/coop/state.ts) already serialized the durable fields to JSON each tick. It now compares that string with the previous one **before** parsing it. On an exact match, it can reuse the detached copy and skip walking the world to generate edits. It still checks stock, damage, ownership and the calendar. Reading a remote document invalidates the comparison.
* The [snapshot encoder](../src/coop/snapshot.ts) sends a full frame on the first tick and at each round change. In between, it compares resource counts, timber and crew stats by value. It checks blood, corpses and flashes by list length and row identity. The rows are immutable after emission. A change sends the entire affected list, including an empty list on expiry.
* Tuning can be absent in a fresh world. Only `reuseTuning: true` tells the page to keep the previous settings. Without that flag, an omitted tuning field clears old overrides.
* [Session](../src/coop/session.ts) consumes each message on the ordered worker port and restores omitted fields before calling the renderer. This keeps the forest’s resource map stable between harvests so [spruces](../src/land.ts) and [birches](../src/trails.ts) can reuse their instance data. The renderer must treat those shared fields as read-only. Future changes that discard messages must first reconstruct the snapshot or arrange a full refresh.

## Network traffic and profiling

The local page receives a snapshot every tick. Other players receive [motion messages](santa-survivor-implementation.md#what-crosses-the-network) when a pose changes or a refresh is due. The compact `pose1` format applies only to that network traffic.

The [production worker](../src/coop/worker.ts) sets Subduction logging to `error` to avoid retaining a User Timing span for every received packet. Development builds keep the default diagnostics. The local snapshot measurements below exclude relay traffic.

## Results

Chromium 161.0.8219.4 ran on a Linux VM reporting an Intel Core i9-13900K. The [individual runs](../evidence/worker.csv) compare `773cb78` with `worker-perf`. Each value below is the median of six runs per version for the native 30 Hz test and three per version for the throttled and burst tests. Pairs alternate which version runs first. All timings are elapsed milliseconds. Each arrow goes from the baseline to the new worker.

**Dedicated worker at 30 Hz.** Each run warms up for 500 ticks and measures 450 more per scene. The first three timing columns show mean time per tick for generating edits, serializing and posting the frame, then accessing `event.data` and restoring fields. Total adds those intervals for each tick. The p95 columns show 95th percentiles. Delivery starts just before packing and ends when the page has read the message, including scheduling and queueing. It overlaps the other measurements. The browser does not expose a separate internal copy timer. `jsonBytes` in the report describes the initial world as JSON. The browser uses a different binary format for messages.

| Scene | Projection | Pack and post | Read and restore | Mean total | p95 total | p95 delivery |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Opening shift | 0.064 → 0.043 | 0.042 → 0.062 | 0.025 → 0.033 | 0.130 → 0.138 | 0.170 → 0.265 | 0.175 → 0.328 |
| Siege | 0.102 → 0.043 | 0.086 → 0.063 | 0.064 → 0.041 | 0.252 → 0.147 | 0.463 → 0.222 | 0.405 → 0.245 |
| Full histories | 0.084 → 0.046 | 0.122 → 0.069 | 0.125 → 0.050 | 0.331 → 0.165 | 0.473 → 0.280 | 0.453 → 0.440 |

**Simulated slower CPU at 30 Hz.** In a calibration loop, Chromium’s 4× CPU throttle changed page execution from about 60 ms to 241 ms while the dedicated worker still took about 60 ms. The slow run therefore puts both endpoints of a `MessageChannel` on the throttled page. It exercises the same projection, packing, structured cloning and restoration, with one thread and one heap. Treat these as sensitivity measurements. Actual low-end hardware and cross-thread scheduling can behave differently.

| Scene | Projection | Pack and post | Read and restore | Mean total | p95 total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Opening shift | 0.155 → 0.081 | 0.101 → 0.083 | 0.067 → 0.077 | 0.326 → 0.251 | 0.805 → 0.730 |
| Siege | 0.218 → 0.100 | 0.192 → 0.133 | 0.170 → 0.117 | 0.571 → 0.363 | 1.025 → 0.860 |
| Full histories | 0.205 → 0.098 | 0.436 → 0.164 | 0.429 → 0.141 | 1.070 → 0.404 | 1.670 → 0.930 |

**Garbage collection.** A separate burst run feeds 6,000 updates per scene over the dedicated worker port, acknowledging each group of eight to bound the queue. The runner sums the heap size drops and elapsed durations reported by Chromium for minor and major GC events. MB uses decimal units. These totals include harness allocations and depend on collection timing. They do not measure live memory or exact allocation counts.

| Scene | Worker MB reclaimed | Worker GC ms | Page MB reclaimed | Page GC ms |
| --- | ---: | ---: | ---: | ---: |
| Opening shift | 244.4 → 62.0 | 16.1 → 4.4 | 15.8 → 16.2 | 6.3 → 6.1 |
| Siege | 385.7 → 84.3 | 16.8 → 5.1 | 75.1 → 25.6 | 18.4 → 8.7 |
| Full histories | 386.6 → 82.5 | 18.8 → 5.7 | 584.3 → 80.2 | 83.1 → 16.8 |

The siege and full-history cases took less total time in all six native pairs. The opening shift had little history to skip. In that scene the median of the run means rose by 0.008 ms and p95 delivery rose by 0.153 ms, with substantial variation between runs. The new checks still cut worker heap turnover there, while page GC barely changed. Mean arrival intervals stayed near 33.3 ms across all paced runs.

Given these costs, keeping the normal update rate and structured cloning for moving objects looks worthwhile. A binary format would need to save a fraction of a millisecond and keep up with changes to player, inventory and combat data.

## Reproduce

Run with Node 24, the frozen pnpm dependencies and Playwright Chromium. Close competing workloads. The [runner](../tests/worker-profile.mjs) builds a separate test bundle and serves it on loopback. Use the same checkout for both versions. `BASE_REF` loads that revision’s projection and selects full snapshots.

```sh
BASE_REF=773cb78 pnpm profile:worker
pnpm profile:worker
RATE=4 BASE_REF=773cb78 pnpm profile:worker
RATE=4 pnpm profile:worker
BURST=1 BASE_REF=773cb78 pnpm profile:worker
BURST=1 pnpm profile:worker
```

Reports default to `.work/worker/` in separate directories per mode and version. Set `EVIDENCE_DIR` to retain individual repeats, `TRACE=1` for raw DevTools traces or `TICKS` to change the sample length.

The [workload](../tests/worker-load.mjs) uses a seeded two-player opening shift and a six-player siege after 170 seconds of scripted combat. The siege has 7 spills, 21 fallen enemies and 8 flashes. The stress case fills those lists to 128, 192 and 80. Each tick updates motion and acknowledgements. Resource counts change every 45 ticks. Nonempty lists replace one flash every 3 ticks, one spill every 90 and one fallen enemy every 240. The runner checks the received tick count, final clock and number of updates that produce document edits.

[The campaign replay](../tests/stream.ts) compares each reconstructed snapshot with the complete world using a structured clone. Both six-player campaigns and their resets passed, covering 119,265 ticks. A separate 20-second check with two moving players, compiled workers and a local relay measured 30.0 snapshots per second per player on both builds.

The profile isolates document comparison and local messaging. It excludes physics, applying Automerge edits, relay traffic, prediction, drawing and GPU work. Use `pnpm test:coop` to check real synchronization and `pnpm test:perf` for rendered frame intervals.
