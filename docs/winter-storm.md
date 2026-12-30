# A winter storm in Santa Survivor

To try the changes locally, run `pnpm preview:winter` and open [the winter preview](http://127.0.0.1:4277/#storm). The preview runs a private shift with a second elf in the Trail and downhill scenes. The normal game uses the same rendering and movement code on its regular weather calendar.

**WASD** moves the elf. Drag to look around. Use **[** and **]** to change scenes, **R** to replay and **U** to hide or restore the controls. Press **Esc** to free the mouse.

In [Drifts](http://127.0.0.1:4277/#drifts) and [Timber Run](http://127.0.0.1:4277/#timber), select a day from 1 to 12. Toggle the Day 2 and Day 3 storms independently. The preview fixes the weather so you can repeat a run. [Open both storms](http://127.0.0.1:4277/#blizzard) to start Day 3 at full strength, then turn off the Day 2 storm to see the slower buildup.

Toggle **Snowshoes**, **Sled**, **Horse** and **Skis** with the buttons or **Shift+1** through **Shift+4**. Selecting both vehicles hitches the sled to the horse. **Boots** or **B** clears the gear. Changing the day, forecast or equipment restores untracked snow at your position. Replay returns to the start with your selections. The readouts show the depth before compression and your current speed.

| Scene | What to try |
| --- | --- |
| [Storm](http://127.0.0.1:4277/#storm) | Face the workshop for 35 seconds. The preview accelerates the weather clock, then holds the strongest gusts. |
| [Timber Run](http://127.0.0.1:4277/#timber) | Stand under the arch. Switch from Day 4 to Day 5 to see how much of the lantern post and your cape comes back into view. |
| [Drifts](http://127.0.0.1:4277/#drifts) | Hold **W** up the ridge, stop, then look back. Watch the sides of the trench just after the elf passes. Walk back over the same line. |
| [Trail](http://127.0.0.1:4277/#trail) | Give the green elf six seconds to step aside, then hold **W** to follow. Press **R** and sidestep left with **A** before moving forward to try untouched snow. |
| [Snowshoes](http://127.0.0.1:4277/#snowshoes) | Repeat the climb. Look for individual basket prints and the higher stance over the crest. |
| [Workbench](http://127.0.0.1:4277/#workbench) | Press **E** to craft a pair and **E** again to wear it once it lands. **Tab** reopens the bench when gear is nearby. Swap pairs and look for the old pair on the snow. |
| [Skis](http://127.0.0.1:4277/#skis) | Push off with **W** at Timber Run, then release to glide downhill. Steer through the drifts with the camera and **A/D**. Jump with **Space** beyond the arch. Press **S** to brake. A tree crash knocks the skis off. Press **E** to recover them. Turn a little left to hit the barrel. |
| [Sled](http://127.0.0.1:4277/#sled) | Push off with **W**, then release it. The sled builds up to 26 m/s. Steer around Blue or hit them at full speed to test the knockdown. A hard crash throws you off. |
| [Horse](http://127.0.0.1:4277/#horse) | Hold **W** to gallop down the run. Dismount with **E** and hold **E** beside a downed player to revive them. Use the gear buttons in Timber Run for towing. |
| [Forest](http://127.0.0.1:4277/#forest) | Look up through a nearby crown. Watch how the sprigs flutter against the slower snow loads. |
| [Fen](http://127.0.0.1:4277/#fen) | Walk straight through the clump at the ice edge. Turn to see the last stalks spring back. |
| [Wolf](http://127.0.0.1:4277/#wolf) | Inspect the coat before moving. Hold the right mouse button to brace, then try the timing just before the bite. Press **Shift** while moving for a directional roll. |

## Weather and ground

Both campaigns start clear. The storm chance is 40% on Day 2, 80% on Day 3 and 25% thereafter. Each dawn rolls independently. If it stormed yesterday, another storm starts at full strength. Otherwise the first flakes arrive 0–20 seconds after dawn. The [shared storm clock](../src/game/snowpack.ts) gives the wind another 2–3 minutes to reach full strength. The wind pushes flakes, loose powder, branches, capes and chimney smoke in the same general direction. Snow accumulates from the first flakes to the bell. When the crew falls early, the defeat view keeps the wind and depth at that moment.

After a storm on bare ground, the tallest banks grow from 1.32 m at the bell to 1.62 m the next morning. Boots compress the bottom of the trench to about 20 cm. That leaves the surrounding bank 1.42 m above the soles, level with the elf’s face. Windblown ridges cross the marked trails, where they reach up to 1.32 m. The yard approaches, gathering spots, ice, water, bridge, cabin and workshop deck stay accessible.

The snow holds for two full days. It first settles at dawn three days after the storm, then recedes each morning. Another storm builds on the remaining snow and restarts the count. The table shows the maximum extra depth after a Day 2 storm with no further storms.

| Morning | Marked trail | Off trail |
| --- | ---: | ---: |
| Days 3 and 4 | 1.32 m | 1.62 m |
| Day 5 | 0.71 m | 0.87 m |
| Day 6 | 0.32 m | 0.39 m |
| Day 7 | 0 m | 0 m |

The visual reference was the [continuous trough left by a character wading through deep snow in Red Dead Redemption 2](https://gamingbolt.com/red-dead-redemption-2-tech-analysis-animations-physics-post-processing-effects-weather-systems-and-more). [Rockstar’s GDC terrain analysis](https://media.gdcvault.com/GDC%2B2021/making_horses_gdc2021.pdf#page=43) describes detecting depth for movement. The surface here is an original WebGL implementation. [Paolo Surricchio’s account of deforming snow in God of War Ragnarök](https://80.lv/articles/santa-monica-s-senior-programmer-on-how-god-of-war-ragnar-k-s-snow-system-was-made) informed the use of a firm bed under a deformable layer and extra geometry near contact.

- A 337 × 337 field stores depths in centimetres. Simulation, prediction and rendering interpolate the same four samples. The worker computes only cells it needs. The renderer fills [a texture](../src/snow-layer.ts) alongside the terrain, with slopes for lighting and a bed height for [windblown snow](../src/spindrift.ts).
- [Swept shapes](../src/snow-wake.ts) join successive poses, even between snapshots. The existing track texture holds prints, raised lips, stains and pressure. Maximum blending prevents repeated footfalls from digging through the bed. Later snow can fill old cuts.
- In fresh banks, a short, elliptical stroke keeps the snow against the elf. The front wall reaches half depth about 25 cm ahead, even as the shoulders of the trench widen in deeper snow. A low crest curves around the arms. The walls slide inward in two delayed steps as clumps tumble down the face. The cape picks up powder along the hem. A small [CPU copy of the broad cuts](../src/packed-snow.ts) lets props settle and reduces the spray on a second pass without reading pixels back from the GPU.
- [Boot and sled tracks](../src/game/snow-paths.ts) are shared while the crew plays. Each peer sweeps the positions it already receives into a grid with seven cells per metre. This adds no network traffic. A new shift starts fresh, and a late arrival sees only new tracks. A [bounded history](../src/client/path-history.ts) lets the display catch up after time in the cabin or a change of graphics quality. Small details such as spray stay local.
- A fallen elf leaves a hollow from head to heels. The camera checks the view over the rim, and the hollow forms again when a viewer rejoins. The [gold objective and rescue rings](../src/snow-layer.ts) follow the actual banks and the floors of the cuts. The snow also raises aim points, pellet strikes and the flight path of a diving crow.

## Traversal

| Travel | Fraction of new snow compressed | Effect |
| --- | ---: | --- |
| Boots | 87.5% | The elf lifts the knees and leans into drifts. Bare walking speed eases from 5.6 to 2.18 m/s in the deepest snow. |
| Snowshoes | 16% | The elf stays near the surface and retains the snowshoe speed bonus. |
| Skis | 16% | Two narrow tracks cross the drifts. Level speed matches snowshoes and the skis glide between strides. |
| Sled runners | 13% | Fresh powder adds up to 28% to powered speed on level ground and 16% to downhill gliding. Steering and response improve as well. |

On the deep ridge, the first elf walks at 2.18 m/s. Another elf can follow at 5.60 m/s until the trench ends, and either can take the fast route back. Following a sled gives a smaller benefit. Later snowfall fills both tracks. Run `pnpm test:winter` after building to [check two connected players](../tests/winter.mjs) or `pnpm test:winter-trail` to [compare the preview routes](../tests/winter-trail.mjs).

The changes are experimental. In a 2.8 second uphill run from the same ridge, ordinary boots covered 6.4 m, snowshoes 19.9 m and a pushed sled 17.0 m. The sled benefits from grade, load and snow condition. Ice retains its own handling. The preview grants snowshoes alone. In a campaign the Walk upgrade can also contribute to speed.

## Living detail

- [The forest notes](forest.md#close-trees-in-a-snowstorm) cover the [SpeedTree wind reference](https://docs.unity.com/en-us/speedtree-modeler/10/wind-games), authored branch pivots, root anchors, new bark and needle maps and matching shadow motion. The assets and wind shaders are built in this repository.
- [Wisp Fen reeds](../src/reeds.ts) sample one 64 × 64 two-channel field. Each moving elf pushes a small group of cells sideways and ahead. Only excited cells integrate a damped spring, and the texture uploads only when the encoded displacement changes. Height weights pin the bases, the bend shortens the vertical projection, and the shadow pass follows the stalk. The design draws on [Crytek’s vertex animation](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis) and [Siegen’s work on interactive grass](https://www.cg.informatik.uni-siegen.de/en/grass-dynamics).
- [The wolf coat](wolf-fur.md) uses tapered locks attached to the moving joints. The [shells and fins research](https://people.csail.mit.edu/ericchan/bib/pdf/p227-lengyel.pdf) informed the focus on silhouette. One extra draw per close wolf on High adds the mane, cheek, tail and shoulder hairs. The geometry simplifies at 6 m and fades out by 15 m.
- [The roll and guard](../src/defense.ts) follow the room clock. The elf tucks, turns once along the dodge direction, plants the feet and recovers. Teammates on the elf’s shoulders hop together over the turn. A block draws the weapon up with both hands. On contact the arms recoil and sparks break off at the guard. The camera stays upright.

## Profiling

Open [Winter performance](../evidence/winter/index.html) locally to inspect any of the 300 sampled frames on each route. Select a row to change scene or switch between High and software Low.

The [raw timings](../evidence/winter/samples.zip) include both orders of the optimization comparison, the original game comparison, the standalone replays and all twelve startup runs. Run `pnpm verify:evidence` to check the plots and paired differences against the recorded samples.

High refines a moving 3 × 3 group of 4.5 m terrain blocks. Spacing is 7.14 cm near the elf. Moving by one block reuses six of the nine buffers. Stitched edges meet the 21.4 cm base surface. Low refines a 3 × 3 group of 9 m blocks to 21.4 cm and leaves the rest coarse. [The mesh tests](../tests/snow-grid.test.ts) check triangle area, shared edges, tile crossings, buffer reuse and switching quality.

Heavy fog lets the renderer skip distant spruce batches once they fade out. The renderer submits the shader programs together before terrain generation. The CPU builds the terrain while the driver links the programs. A hidden draw prepares the blade ribbon and loose snow on both quality settings. On High it also draws a wolf coat and the [horse](horse-hair.md) into one pixel to prepare their buffers and the moving shadow.

The [Low mesh pass](../src/low-graphics.ts) simplifies wood and snow separately from the flat needle sprays. Simplifying them together had left just two solid triangles in one fir. Low now retains whole sprays, skips fine bark and snow relief on evergreens and keeps 3D trunks on the five spruces with collectible cones. The hanging branches use the same shader as the firs. This removed a repeatable 100 ms pause on SwiftShader when a bough first came into view behind the wolves. The [live graphics test](../tests/winter.mjs) also switches quality twice during a shift to check that the elf’s coat and lamp textures stay bound after the switch.

### High at 1920 × 1080

Chromium ran WebGL 2 through ANGLE and D3D12 on an RTX 4080 with 4× MSAA. Each route used 60 warm-up frames and 300 sampled frames with a fixed game clock. At a 60 Hz refresh rate, the 2,400 measured frame intervals ranged up to 16.8 ms. The combined CPU submission times were 1.50 ms at the median and 2.10 ms at the 95th percentile. GPU time was 3.12 ms at the median and 5.63 ms at the 95th percentile. All eight routes averaged 60.0 FPS. Hardware, browser and resolution all affect these results.

The first two columns use the standalone build at `232ef76`. The last two use GPU timer queries on alternating frames with matched camera poses. Each difference is the median of individual paired differences. Negative values are savings. The optimization comparison pools two runs with the browser frames swapped, against the full effects before the performance pass (`d01fdfb`). The original comparison uses one paired run against `8c8fdad`. The original game has no accumulated snow on the ridge.

| Route | GPU median, ms | GPU p95, ms | Change from optimization, ms | Change from original, ms |
| --- | ---: | ---: | ---: | ---: |
| Clear workshop | 3.07 | 5.68 | +0.02 | +0.08 |
| Forest in gusts | 5.00 | 5.66 | −0.27 | +1.06 |
| Workshop in heavy snow | 3.15 | 5.90 | −1.20 | +0.02 |
| Deep drifts | 2.95 | 3.85 | −0.53 | +0.65 |
| Snowshoes | 1.65 | 5.22 | −1.03 | +0.80 |
| Sled | 2.43 | 4.35 | −1.17 | +0.50 |
| Wisp Fen | 3.90 | 4.93 | +0.01 | +0.01 |
| Wolves and guard | 4.85 | 5.71 | 0.00 | +0.05 |

In heavy snow, 572 of 600 matched frames used less GPU time after optimization. The longest CPU submission fell from 6.6 to 2.6 ms on the sled route, from 6.4 to 2.4 ms on snowshoes and from 6.4 to 2.5 ms while wading. In an earlier Low comparison at `155a11e`, preparing the guard effects reduced the longest CPU submission on the wolf route from 25.6 to 2.6 ms. GPU costs varied between runs, especially when the GPU changed clock speed. Differences of a few hundredths of a millisecond are within that variation.

In a separate six-player test with two rendered views and four additional peers, the main 1440 × 900 view averaged 60 FPS on the working shift and 57.6 FPS in the staged siege. Each measurement lasted ten seconds. The siege averaged eight active enemies and 54 fallen enemies in the simulation.

The [six-elf stress replay](../tests/winter-routes.mjs) drives six players up a snowy ridge during a second storm. They cut six paths and encounter three wolves. The simulation runs before the timed replay, which measures one browser rendering all six elves. Preparing the first visible coat during loading removed a 33 ms hitch when the pack arrived. The gold trim on the guard and rescue prompts also uses simpler rounded borders to reduce the cost of drawing it for the first time.

| Six-elf replay | Mean FPS | GPU median | GPU p95 | Longest CPU submission |
| --- | ---: | ---: | ---: | ---: |
| High, 1920 × 1080 | 60.0 | 2.48 ms | 3.31 ms | 4.9 ms |
| Low, 480 × 270 | 60.0 | 0.71 ms | 1.85 ms | 3.8 ms |
| Low, SwiftShader at 480 × 270 | 31.5 | Unavailable | Unavailable | 6.4 ms |

Neither hardware run missed a 60 Hz interval. All three runs completed the measured fight without linking a new shader program.

### Startup and storm onset

Six fresh practice launches per build took a median of 4.69 seconds in the original game and 5.11 seconds in the winter build from navigation to the first animation callback after revealing the yard. The extra loading time includes preparing effects before the player moves. In the first 300 callbacks the longest pause was typically 550 ms in the original game and 508 ms in winter. These pauses happen just after the scene appears while the driver finishes queued work.

With six Chromium views on the same GPU, the fifth and sixth views could each spend 61 seconds polling shader status at 75% loaded. [A single fence](../src/canvas.ts) gives the driver up to 2.5 seconds to catch up before the first hidden draw. The six-view [barrel test](../tests/powder.mjs) then passed three times within its original timeouts. In the last run, two views stayed at 1440 × 900 and four automatically switched to Low at 303 × 189. Each view averaged 27.0 to 27.3 FPS on the first explosion and 28.3 to 28.5 FPS on replay. The longest frame intervals were 217 ms on the first run and 133 ms on replay.

A separate run starts clear and accelerates the weather clock. Preparing the simpler flake material during loading lowered CPU work on the first snow frame from 13.3 to 1.5 ms on Low. Allocating the detail buffers at 4% cover and filling them at 8% lowered the first draw of the patch from 8.2 to 6.3 ms on High and 5.6 to 3.7 ms on Low. These are single-frame observations on the same GPU. The 300-frame transition averaged 60.0 FPS on High and 59.6 on Low. Low missed two refresh intervals later in the storm, at frames 185 and 186.

### Low on software WebGL

SwiftShader used a fixed 480 × 270 viewport, the Low starting budget. These are mean presented frames per second over 300 frames per route. The production game also scales resolution in response to frame rate. These figures describe this machine and fixed resolution.

| Route | Before optimization | After optimization |
| --- | ---: | ---: |
| Clear workshop | 40.1 | 42.7 |
| Forest in gusts | 28.7 | 31.7 |
| Workshop in heavy snow | 30.0 | 37.0 |
| Deep drifts | 37.1 | 42.1 |
| Snowshoes | 38.2 | 43.6 |
| Sled | 42.2 | 46.8 |
| Wisp Fen | 48.9 | 51.7 |
| Wolves and guard | 39.3 | 42.3 |

### Reproduce the checks

The [art rebuild](../evidence/winter/reproducibility.txt) reproduced 87 assets and matched five supplied PCM recordings. The [model checks](../evidence/winter/models.txt) found no warnings or errors across ten models. All 92 [asset hashes](../evidence/winter/assets.sha256) match the production and diagnostic builds of `232ef76`. A separate offline install and rebuild matched [all 246 files](../evidence/winter/release.json) on disk and over HTTP.

```sh
pnpm build
pnpm test
pnpm test:winter
GRAPHICS_LOW=1 pnpm test:winter
pnpm test:winter-trail
pnpm test:trees
pnpm test:wolves
pnpm test:graphics-low
```

[The two-player test](../tests/winter.mjs) reads thin strips of the High and Low track textures after each traversal. Both clients measured 223/255 pressure across the full boot trench and 41/255 at the deepest snowshoe prints. It also checks the raised edge and untouched snow beside the cut. Readback stays outside the performance samples.

The second player switches quality four times before following the first elf up the ridge. In a separate run, a browser worker joins by invite and walks to the east fence. The test temporarily disables WebGL while the first elf cuts a trail. When the graphics recover, the test checks both the visible trench and the change of pace at its far end. [Simulation checks](../tests/snow-paths.test.ts) also drop two out of every five movement updates and verify that jumping, large position corrections and disconnected players leave gaps.

The same [eight fixed routes](../tests/winter-routes.mjs) run against production builds. Use a hardware WebGL 2 browser with GPU timer queries. For a paired run set `GRAPHICS_PAIR` to an earlier build directory, then repeat with `GRAPHICS_SWAP=1`. Add `GRAPHICS_LOW=1` for Low. Run the separate SwiftShader check without pairing.

```sh
export EVIDENCE_DIR=.work/winter/profile
pnpm profile:winter dist-game winter
GRAPHICS_PAIR=path/to/earlier-build pnpm profile:winter dist-game pair
GRAPHICS_PAIR=path/to/earlier-build GRAPHICS_SWAP=1 pnpm profile:winter dist-game reverse
GRAPHICS_SOFTWARE=1 pnpm profile:winter dist-game winter-software
GRAPHICS_ONLY=winter-onset pnpm test:forest dist-game onset
GRAPHICS_ONLY=winter-onset GRAPHICS_LOW=1 pnpm test:forest dist-game onset-low
GRAPHICS_ONLY=winter-crew pnpm test:forest dist-game winter-crew
GRAPHICS_ONLY=winter-crew GRAPHICS_LOW=1 pnpm test:forest dist-game winter-crew-low
GRAPHICS_ONLY=winter-crew GRAPHICS_SOFTWARE=1 pnpm test:forest dist-game winter-crew-software
```

For startup, run `bash scripts/browser.sh graphics-start <original-build> dist-game` with the earlier build directory as the first argument. This opens six fresh browser profiles per build in alternating order. It records asset readiness, the first playable frame callback and the next 300 presentation intervals for each launch.
