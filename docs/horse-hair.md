# Horse coat, mane and tail

Run `pnpm preview:horse` to start day three near the horse. On High, watch the forelock as the horse grazes. Give it a berry, mount and accelerate. The mane streams back and the tail sweeps as a single brush. On Low the horse keeps its sculpted outline and joint animation.

## How the hair moves

[The sculpt](../art/horse.py) gives the tail one continuous taper and a single tip. Each ring carries one weight so the whole cross section follows the same wave. [The packer](../art/pack.mjs) stores the section and root-to-tip weight in an unused byte of the existing surface data. The packed horse is 371,816 bytes, down from 386,620.

[The horse shader](../src/horse-hair.ts) applies the same motion to the carved locks, the hair roots and the sun shadow. Wind, turns, grazing and the stride drive the motion. Only the solid model casts a shadow. It draws first so depth testing can reject strands behind it.

The [wolf](wolf-fur.md) and horse share the [card generator and strand texture](../src/hair-cards.ts). The horse adds one draw up close. Its 16,508 cards use 528,256 bytes of instance data and follow 14 joints. The strips straighten from 3 to 6 metres and drop from four triangles to two. The renderer skips strands below the opacity cutoff. The locks settle as the cards fade from 10 to 15 metres. At 15 metres and on Low the extra draw is gone.

High prepares the hidden horse and its shadow during loading. This avoids waiting for the first approach to upload the buffers and link the moving shadow program. Low skips this step.

## Measured cost

On an RTX 4080 in Chromium at 1920 × 1080 with 4× MSAA, the new horse added about **0.02 ms of GPU time per frame** from the riding camera. A close side view added 0.10 ms, the forelock 0.16 ms and the tail 0.21 ms. These timings compare the original horse from `52dd5d4` with the flowing coat in the same scene. For each view, three runs each alternated the two models in random order over 240 matched frames. The figures are the median of the three runs’ median paired differences.

Preparing the horse while loading moved 13 geometry uploads and one shadow program link out of play. Over three fresh launches of each version with flowing hair, median CPU time to submit the first distant view fell from 11.4 to 1.7 ms. The first close view fell from 8.6 to 1.4 ms. This measures draw submission on one desktop, excluding the time waiting for the display.

## Repeat the checks

The two [replay routes](../tests/winter-routes.mjs) approach a grazing horse on foot and ride down the snowy sled lane. Each feeds snapshots at 30 Hz, advances the game clock at 60 Hz, warms up for 60 frames and measures the next 300. Use the same browser and GPU for both builds.

```sh
pnpm build
pnpm profile:horse
GRAPHICS_LOW=1 pnpm profile:horse dist-game horse-low
GRAPHICS_ONLY=winter-graze,winter-horse GRAPHICS_UNCAPPED=1 FOREST_PAIRS=4 \
  pnpm test:forest:compare path/to/previous/dist-game dist-game
node --test tests/details.test.ts tests/visitor.test.ts tests/lighting.test.ts
pnpm test:horse
GRAPHICS_LOW=1 pnpm test:horse
```

The comparison saves individual runs and a pooled summary under `.work/forest/`. The GPU timer measures rendering. Frame intervals also include the browser, interface and display pacing. Check the actual canvas size in the multiplayer report since the welcome screen can switch to Low on a busy machine.
