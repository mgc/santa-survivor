# A winter storm in Santa Survivor

To try the changes locally, run `pnpm preview:winter` and open [the winter preview](http://127.0.0.1:4277/#storm). The preview uses a private solo shift. The normal game uses the same rendering and movement code on its regular weather calendar.

**WASD** moves the elf. Drag to look around. Use **[** and **]** to change scenes, **R** to restart the current scene and **U** to hide or restore the controls. High shows the close tree detail, blowing powder and wolf coat.

| Scene | What to try |
| --- | --- |
| [Storm](http://127.0.0.1:4277/#storm) | Face the workshop for 35 seconds. The preview accelerates the weather clock, then holds the strongest gusts. |
| [Drifts](http://127.0.0.1:4277/#drifts) | Hold **W** up the ridge, stop, then look back. Watch the sides of the trench just after the elf passes. Walk back over the same line. |
| [Snowshoes](http://127.0.0.1:4277/#snowshoes) | Repeat the climb. Look for individual basket prints and the higher stance over the crest. |
| [Sled](http://127.0.0.1:4277/#sled) | Hold **W**, steer around the tree ahead, then look back for the two narrow runner tracks. **G** releases the handles. |
| [Forest](http://127.0.0.1:4277/#forest) | Look up through a nearby crown. Watch how the sprigs flutter against the slower snow loads. |
| [Fen](http://127.0.0.1:4277/#fen) | Walk straight through the clump at the ice edge. Turn to see the last stalks spring back. |
| [Wolf](http://127.0.0.1:4277/#wolf) | Inspect the coat before moving. Hold the right mouse button to brace, then try the timing just before the bite. Press **Shift** while moving for a directional roll. |

## Weather and ground

A [shared storm clock](../src/game/snowpack.ts) follows the duration of the actual work shift. Flurries become a full squall at 62% of the day. The wind pushes flakes, loose powder, branches, capes and chimney smoke in the same general direction. Accumulation continues to the bell. When the crew falls early, the defeat view keeps the wind and depth at that moment.

The first four mornings after a storm retain 100%, 85%, 54% and 24% of the new layer. A second storm fills the remaining space. Westerly wind lays down ridges and sheltered pockets behind trunks. The deepest reach 1.32 m, three quarters of the 1.76 m standing height. Marked routes stay shallow. Ice, water, the bridge, cabin and workshop deck remain usable.

The visual reference was the [continuous trough left by a character wading through deep snow in Red Dead Redemption 2](https://gamingbolt.com/red-dead-redemption-2-tech-analysis-animations-physics-post-processing-effects-weather-systems-and-more). [Rockstar’s GDC terrain analysis](https://media.gdcvault.com/GDC%2B2021/making_horses_gdc2021.pdf#page=43) describes detecting depth for movement. The surface here is an original WebGL implementation. [Paolo Surricchio’s account of deforming snow in God of War Ragnarök](https://80.lv/articles/santa-monica-s-senior-programmer-on-how-god-of-war-ragnar-k-s-snow-system-was-made) informed the use of a firm bed under a deformable layer and extra geometry near contact.

- A 337 × 337 field stores depths in centimetres. Simulation, prediction and rendering interpolate the same four samples. The worker computes only cells it needs. The renderer fills [a texture](../src/snow-layer.ts) alongside the terrain, with slopes for lighting and a bed height for [windblown snow](../src/spindrift.ts).
- [Swept shapes](../src/snow-wake.ts) join successive poses, even between snapshots. The existing track texture holds prints, raised lips, stains and pressure. Maximum blending prevents repeated footfalls from digging through the bed. Later snow can fill old cuts.
- In fresh banks, a rolling crest forms ahead of the elf. The walls slide inward in two delayed steps as clumps tumble down the face. The cape picks up powder along the hem. A small [CPU copy of the broad cuts](../src/packed-snow.ts) lets props settle and reduces the spray on a second pass without reading pixels back from the GPU.
- Marks are local to each viewer. A new connection, a fresh day or a graphics quality change clears the history. Players agree on undisturbed depth, speed and hit tests even when one viewer missed a trail. Walking an old trench gives less spray and the same movement cost.

## Traversal

| Travel | Fraction of new snow compressed | Effect |
| --- | ---: | --- |
| Boots | 87.5% | The elf lifts the knees and leans into drifts. Bare walking speed eases from 5.6 to 2.18 m/s in the deepest snow. |
| Snowshoes | 16% | The elf stays near the surface and retains the snowshoe speed bonus. |
| Runners | 13% | Fresh powder adds up to 28% to powered speed on level ground and 16% to downhill gliding. Steering and response improve as well. |

The changes are experimental. In a 2.8 second uphill run from the same ridge, ordinary boots covered 6.4 m, snowshoes 19.9 m and a pushed sled 17.0 m. The sled benefits from grade, load and snow condition. Ice retains its own handling. The preview grants snowshoes alone. In a campaign the Walk upgrade can also contribute to speed.

## Living detail

- [The forest notes](forest.md#close-trees-in-a-snowstorm) cover the [SpeedTree wind reference](https://docs.unity.com/en-us/speedtree-modeler/10/wind-games), authored branch pivots, root anchors, new bark and needle maps and matching shadow motion. The assets and wind shaders are built in this repository.
- [Wisp Fen reeds](../src/reeds.ts) sample one 64 × 64 two-channel field. Each moving elf pushes a small group of cells sideways and ahead. Only excited cells integrate a damped spring, and the texture uploads only when the encoded displacement changes. Height weights pin the bases, the bend shortens the vertical projection, and the shadow pass follows the stalk. The design draws on [Crytek’s vertex animation](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis) and [Siegen’s work on interactive grass](https://www.cg.informatik.uni-siegen.de/en/grass-dynamics).
- [The wolf coat](wolf-fur.md) uses tapered locks attached to the moving joints. The [shells and fins research](https://people.csail.mit.edu/ericchan/bib/pdf/p227-lengyel.pdf) informed the focus on silhouette. One extra draw per close wolf on High adds the mane, cheek, tail and shoulder hairs. The geometry simplifies at 6 m and fades out by 15 m.
- [The roll and guard](../src/defense.ts) follow the room clock. The elf tucks, turns once along the dodge direction, plants the feet and recovers. A block draws the weapon up with both hands. On contact the arms recoil and sparks break off at the guard. The camera stays upright.

## Profiling

High refines a moving 3 × 3 group of 4.5 m terrain blocks. Spacing is 7.14 cm near the elf. Moving by one block reuses six of the nine buffers. Stitched edges meet the 21.4 cm base surface. Low refines a 3 × 3 group of 9 m blocks to 21.4 cm and leaves the rest coarse. [The mesh tests](../tests/snow-grid.test.ts) check triangle area, shared edges, tile crossings, buffer reuse and switching quality.

Heavy fog lets the renderer skip distant spruce batches once they fade out. A hidden draw warms the blade ribbon and loose snow, including on Low. The large shader batch starts before terrain generation so the CPU can work while the driver links the programs.

### High at 1920 × 1080

Chromium ran WebGL 2 through ANGLE and D3D12 on an RTX 4080 with 4× MSAA. Each route used 60 warm-up frames and 300 sampled frames with a fixed game clock. At a 60 Hz refresh rate, the 2,400 measured frame intervals ranged up to 16.8 ms. The combined CPU submission times were 1.50 ms at the median and 2.20 ms at the 95th percentile. GPU time was 3.04 ms at the median and 5.24 ms at the 95th percentile. Hardware, browser and resolution all affect these results.

The first two columns use the standalone build. The last two use GPU timer queries on alternating frames with matched camera poses. Each difference is the median of individual paired differences. Negative values are savings. The optimization comparison pools two runs with the browser frames swapped, against the full effects before the performance pass (`d01fdfb`). The original comparison uses one paired run against `8c8fdad`. The graphics build was `155a11e`. The later fix for the defeat screen does not enter these routes.

| Route | GPU median, ms | GPU p95, ms | Change from optimization, ms | Change from original, ms |
| --- | ---: | ---: | ---: | ---: |
| Clear workshop | 2.47 | 5.52 | −0.04 | +0.29 |
| Forest in gusts | 3.11 | 3.60 | −0.59 | +0.54 |
| Workshop in heavy snow | 2.74 | 3.45 | −1.34 | +0.22 |
| Deep drifts | 3.14 | 4.13 | −0.94 | +0.64 |
| Snowshoes | 3.32 | 5.52 | −1.14 | +0.65 |
| Sled | 4.29 | 5.36 | −0.73 | +0.46 |
| Wisp Fen | 2.24 | 4.71 | +0.05 | −0.35 |
| Wolves and guard | 2.95 | 3.32 | +0.16 | +0.28 |

On the moving sled route the largest CPU frame in those pairs fell from 6.7 to 2.7 ms. The largest Low CPU frame during the wolf and guard route fell from 25.6 to 2.6 ms. Low still showed mixed GPU costs at the small viewport. The variation between runs is substantial, especially when the GPU changes clock speed. Treat hundredths of a millisecond as indicative.

Cold startup is separate. Six fresh practice launches per build showed a median of 5.32 seconds to the first animation callback after revealing the yard. Overlapping the shader queue with terrain generation brought that to 5.10 seconds. An earlier six-run baseline on the original game took 4.61 seconds. The first few callbacks can still pause for roughly half a second as the driver finishes queued work.

### Low on software WebGL

SwiftShader used a fixed 480 × 270 viewport, the Low starting budget. These are mean presented frames per second over 300 frames per route. The production game also scales resolution in response to frame rate. These figures describe this machine and fixed resolution.

| Route | Before optimization | After optimization |
| --- | ---: | ---: |
| Clear workshop | 40.1 | 40.1 |
| Forest in gusts | 28.7 | 31.5 |
| Workshop in heavy snow | 30.0 | 35.1 |
| Deep drifts | 37.1 | 42.5 |
| Snowshoes | 38.1 | 43.9 |
| Sled | 42.1 | 47.1 |
| Wisp Fen | 48.8 | 48.7 |
| Wolves and guard | 39.2 | 39.0 |

### Reproduce the checks

```sh
pnpm build
pnpm test
pnpm test:winter
pnpm test:trees
pnpm test:wolves
pnpm test:graphics-low
```

[The two-player test](../tests/winter.mjs) reads thin strips of the High and Low track textures after each traversal. Both clients measured 223/255 pressure across the full boot trench and 41/255 at the deepest snowshoe prints. It also checks the raised edge and untouched snow beside the cut. Readback stays outside the performance samples.

The same [eight fixed routes](../tests/winter-routes.mjs) run against production builds. Use a hardware WebGL 2 browser with GPU timer queries. For a paired run set `GRAPHICS_PAIR` to an earlier build directory, then repeat with `GRAPHICS_SWAP=1`. Add `GRAPHICS_LOW=1` for Low. Run the separate SwiftShader check without pairing.

```sh
export EVIDENCE_DIR=.work/winter/profile
pnpm profile:winter dist-game winter
GRAPHICS_SOFTWARE=1 pnpm profile:winter dist-game winter-software
```
