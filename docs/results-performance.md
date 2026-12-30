# Ending and scoreboard performance

The main stall occurs when the game prepares portraits for a full crew during a mid-shift defeat. At 6× CPU slowdown, the median longest gap during that ending dropped from **874 ms to 71 ms**. The first scoreboard paint still needs attention. Its median longest gap went from **235 ms to 157 ms** on this graphics driver.

## Comparison

All 36 [recorded transitions](../evidence/results-transitions.csv) reached the scoreboard and registered a replay vote. Each pair below gives the longest frame gap in milliseconds on the release (`c86975f`) and the local optimization (`22ed103`). The first row uses the median of three fresh browsers per build. Other rows are individual comparisons. The table uses 10 elves, High graphics, 1280 × 720 and 6× slowdown.

| Scenario | Final tally | Ending | Reveal and awards | Settled |
| --- | ---: | ---: | ---: | ---: |
| Mid-shift defeat, first run | — | 874 → 71 | 235 → 157 | 24 → 28 |
| Mid-shift defeat, replay | — | 492 → 52 | 64 → 58 | 25 → 24 |
| Vacation, first run | 427 → 81 | 296 → 31 | 279 → 226 | 31 → 20 |
| Freedom, replay | 98 → 53 | 42 → 47 | 80 → 56 | 29 → 29 |
| Siege defeat, replay | 101 → 51 | 43 → 40 | 90 → 40 | 30 → 22 |

In the three fresh defeats, the longest ending gaps ranged from 866 to 917 ms on the release and 67 to 82 ms locally. The median longest main-thread task during the ending went from 871 to 75 ms. The median time for Play Again to show a selected vote was 60 ms on both builds.

The first Vacation frame arrived in 286 ms on the release and 15 ms locally. At 1920 × 1080 with four elves and 4× slowdown, it went from 158 to 13 ms. The worst frame of that countdown also improved, from 360 to 105 ms. Freedom and the siege defeat already had short endings. Small changes in those single replay runs are within the variation seen between runs.

Additional checks covered paths that the outdoor test could miss.

- With a player in the cabin at the last bell, the first Vacation frame arrived in 17 ms locally, down from 360 ms. The indoor camera used to return before the beach could prepare.
- Low graphics improved the mid-shift defeat from 893 to 84 ms with ten elves at 6× slowdown. Lowering the resolution alone left most of the original stall in place.
- At 10× slowdown, the longest mid-shift defeat frame fell from 1,463 to 145 ms and the measured hold shortened from 2,328 to 2,073 ms. The 177 ms panel reveal and 70 ms worst settled frame show that this extreme setting still drops frames.
- SwiftShader lacks parallel shader compilation. The first attempt logged an unsupported-extension warning and failed the profiler's error check. The follow-up (`8648ef3`) submits the programs without polling for that extension. With software rendering, four elves and 4× slowdown, defeat improved from 407 to 130 ms and Vacation from 117 to 55 ms.
- The native-speed control also used `8648ef3`. With hardware acceleration and ten elves, defeat improved from 326 to 50 ms. The panel still had a 115 ms gap. The worst frame during the following Vacation tally increased from 69 to 83 ms, while the ending improved from 235 to 18 ms.

## Where the time went

The largest stall was a mid-shift defeat with a full crew. There is no preceding tally to prepare portraits. The original results table created the editor's WebGL context on first use, posed all ten elves and encoded ten PNGs on one frame. A separate 6× CPU trace sampled about 883 ms in that path, including about 299 ms sculpting faces and 175 ms in `toDataURL`. Replaying avoided context creation but still repeated the portrait work.

[Results](../src/client/results.ts) now requests one missing portrait per frame during the ending, or one per snapshot during the last tally. The [portrait renderer](../src/client/elf-portrait.ts) uses a small render target in the existing WebGL context, the lighter in-game face geometry and asynchronous readback. The vote and scores never await the pictures. Unchanged outfits can be reused on replay. The editor keeps its detailed, interactive preview.

Vacation had a separate bottleneck. A trace sampled about 230 ms waiting for the first shader programs and 95 ms sculpting guests. The [beach scene](../src/holiday.ts) now links its shaders during the final tally when every order is complete, fits guests on separate frames and draws a pixel for each group of materials during the quiet part of the countdown. A single warm-up draw had simply moved the pause earlier. The preparation runs indoors too, before the camera decides between the yard and the kitchen.

The remaining first-paint pause coincided with raster work on Chromium's GPU thread. Across the fresh defeats, the median longest main-thread task during reveal was 59 ms on both builds. Turning off GPU rasterization for a diagnostic run reduced the pause. Removing any one of the slide, shadows, clipped corners or icons did not eliminate it. The game keeps the approved effects. Further investigation should compare the same scene on native graphics drivers before changing the design.

The two-second hold and all row timings are unchanged. A separate failure test interrupted one portrait and withheld another until after the vote. All 35 cells appeared, Play Again worked and all five portraits returned on replay.

## Reproduction

Build once, then run [the profiler](../tests/results-profile.mjs). Each invocation starts a fresh browser. Subsequent cases in one invocation use Play Again in the same room. The first example includes both the initial defeat and its replay.

```sh
pnpm build:static
BROWSER_BUILD=dist pnpm profile:results early early vacation freedom siege
BROWSER_BUILD=dist pnpm profile:results vacation
BROWSER_BUILD=dist RATE=1 pnpm profile:results early vacation
BROWSER_BUILD=dist RATE=4 ELVES=4 GRAPHICS_HEIGHT=1080 pnpm profile:results vacation early
BROWSER_BUILD=dist GRAPHICS_LOW=1 pnpm profile:results early vacation
BROWSER_BUILD=dist INDOORS=1 pnpm profile:results vacation
BROWSER_BUILD=dist RATE=10 pnpm profile:results early
BROWSER_BUILD=dist GPU_MODE=cpu RATE=4 ELVES=4 pnpm profile:results early vacation
```

The runner also accepts the normal `pnpm build` output when `BROWSER_BUILD` is unset. Set `EVIDENCE_DIR` to retain separate runs. The default is `.work/evidence/results-profile/`. To compare revisions, point `BROWSER_BUILD` at each static build while keeping the same harness. Use one foreground run at a time. Timing varies with hardware and driver state. The assertions cover completion, portraits, stats, records and replay.

The fixture stages a shift with customized elves, nonzero rows and ties. It advances to the last bell, preserves all 6.5 seconds of the final tally, and either fills the order or triggers the battle. In the battle, Santa retreats for Freedom or the crew falls for defeat. A mid-shift defeat skips the bell entirely. The browser receives a lower previous best from peers on both victories, so the record animation is included.

## Reading the measurements

- Tests used Chromium 161.0.8219.4 on an Intel Core i9-13900K with an RTX 4080 through ANGLE and D3D12, except for the SwiftShader runs. CPU slowdown applies to the foreground page after loading. The staged peers run in Node on a local relay. This isolates the renderer from real network latency and worker load. Low uses an adaptive drawing buffer. Viewport dimensions in the CSV describe the UI.
- Frame gaps are elapsed milliseconds between foreground animation callbacks. They approximate visible stalls. They do not measure physical display presentation. Each gap counts in the phase where the next callback arrived.
- First frame runs from receipt of the terminal snapshot to the first callback with a visible caption. Hold runs from that callback to the first callback with a visible results panel. The game keeps the two-second timer. Small differences reflect sampling and room clock updates.
- Ending covers the terminal snapshot up to the results panel becoming visible. Reveal covers the next 2.15 seconds, including the row awards. Settled covers the remaining frames before Play Again. Vote measures the click event to the selected state on the same page.
- The browser reports main-thread long tasks starting at 50 ms. Zero means none were observed overlapping that interval. A task spanning a boundary may appear in both intervals. GPU work can produce a long frame gap without a matching long task.
- Each session ID identifies a paired run. Position starts at one in each browser. The first three mid-shift defeats are position one of sessions `6a`, `6b` and `6c`. Session `6v` starts with Vacation. The replay rows above come from `6a`.
