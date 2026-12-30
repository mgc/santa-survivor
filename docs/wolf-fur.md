# Winter wolf coat

Watch the shoulders just before a bite. The long hairs rise as the wolf crouches. Shorter hair follows the brow, cheeks and moving jaw, leaving the eyes and teeth clear. The tail and ruff sway with the gait and the same gusts that move the trees.

The wolf head keeps its coat when you pick it up. Crafting a wolfskin hat removes the lower jaw and adds a brush that hangs over the cape. The ears, cheeks and brush follow the hat as it flies onto an elf or drops into the snow.

## Rendering choices

[Lengyel and colleagues](https://people.csail.mit.edu/ericchan/bib/pdf/p227-lengyel.pdf) use layered shells for volume and fins to preserve the outline. Here the [carved wolf](../art/beasts.py) already supplies the volume and casts the shadow. Small textured strips called hair cards break up the outline in **one extra draw per nearby wolf**.

[The shared coat generator](../src/hair-cards.ts) samples the original mesh by triangle area. [The wolf comb](../src/wolf-fur.ts) sets the hair direction and length. Each card inherits its root's colour, smooth normal and animated joint, following [TOTM’s animal rendering notes](https://totemgame.wordpress.com/2014/01/24/realtime-fur-rendering/). Each wolf supplies its own 18 joint transforms. The pack shares 16,825 cards at 32 bytes each and one generated 384 × 160 two-channel texture, about 686 KiB together including mipmaps. The [horse](horse-hair.md) reuses the texture.

Following [Epic’s hair card workflow](https://dev.epicgames.com/documentation/unreal-engine/creating-hair-cards-and-lods-using-hair-card-generator?application_version=5.9), broader locks carry finer flyaway hairs. The shader darkens the roots and adds a highlight along the combed fibres, informed by [NVIDIA’s discussion of hair tangents](https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-23-hair-animation-and-rendering-nalu-demo). The coat receives scene shadows. Individual hairs have no collision or shadow pass. Alpha-to-coverage softens the tips with multisampling. Single-sample rendering uses a sharper cutout.

## Cost and checks

From 3 to 6 metres the cards straighten, then drop from four triangles to two. A stable shuffle lets the renderer fade out cards across every joint together. At 15 metres and on Low, only the original model draws.

[The trophy meshes](../src/trophy-art.ts) use the same transforms for the painted pieces and their fur. Each nearby head or hat adds one draw. All copies of each item share a material and card buffers. Both items use the pack's strand texture and distance settings.

In a 1920 × 1080 yard scene on an RTX 4080 (Chromium, WebGL 2, 4× MSAA), the median added GPU time was 0.018 ms for a chase view, 0.055 ms for three wolves, 0.157 ms for a full profile and 0.211 ms for a face close-up. These are the medians of three runs of 240 matched frame pairs per view, with the coat alternately enabled and disabled. GPU timer queries measure rendering cost on this machine. Results vary with device and load.

Run `node --test tests/visitor.test.ts` to check root placement, pose independence, animation and distance transitions. After `pnpm build`, run `pnpm test:wolves` and `GRAPHICS_LOW=1 pnpm test:wolves` for the two-player encounter.

Run `node --test tests/details.test.ts` to check the coat during pickup, crafting and hat flight. After building, run `pnpm test:carcasses` and `GRAPHICS_LOW=1 pnpm test:carcasses` to check the handoff between players.
