# Graphics lab

[Open the comparison](../evidence/graphics/index.html) · [Walk around in 3D](#walk-around-in-3d) · [Low mode](#low-graphics-mode) · [Rendering notes](#how-the-light-reaches-a-pixel) · [Measurements](#measurements) · [Reproduce the comparison](#reproducing-the-comparison) · [TODO](#todo)

What can we light ahead of time? The sun always points in the same direction and the workshop stays put. Its roof disappears as the camera passes through it. The elves move, the snow takes footprints and the tree lights up one delivery at a time. The lab uses that split to give metal, wool, ice and needles distinct responses to light while keeping the moving parts responsive.

On High the renderer reflects the crew, Santa’s coat and moving lights in the workshop ice. Lanterns cast short shadows across the trail, and the cannon and Santa’s coal light the snow. The northern lights keep their original colours and motion. The gallery and measurement tables below preserve the earlier comparison.

## Compare the scenes

Open `evidence/graphics/index.html` in a browser after cloning. GitHub shows the HTML source. The viewer reads its images and charts from adjacent files, so you can also copy the whole `evidence/graphics` folder and open it offline. You need neither a running game nor a GPU benchmark.

- Drag the divider over the brass gears and curved glass in [Aurora engine](../evidence/graphics/index.html#mill). Try **B**, **S** and **A** for before, split and after.
- In [Rune pool](../evidence/graphics/index.html#fen), follow the inscriptions into the broken reflections. Double-click a detail to magnify it on both sides.
- In [Last delivery](../evidence/graphics/index.html#star), press **Z** to inspect the lights on the branches. **F** expands the image and **Esc** returns to the gallery.
- Use the arrows to switch scenes. With the divider focused, arrows move it and **Shift** plus an arrow changes scenes. Bookmark any scene using the address bar.
- Open **Benchmark** for the 18 routes. Expand **Frame by frame** to compare the two traces on a common scale. Choose a run pair, drag across a plot or jump to either peak. An interval ends at the start of the selected frame. For a CPU stall, look at the previous callback too.

![Six elves in embroidered capes facing the long, snow-covered workshop roof](../evidence/graphics/frames/yard-after.webp)

## Walk around in 3D

The [playground](../lab/) lets you move the camera and switch renderers in the same scene. By default it loads the game just before the first lighting changes (`d4b3ecb` in the current history). Pass another local commit to compare with that revision instead. Both versions must have compatible scene builders. The historical version predates the cannon. Use `5ef3d7c` to see it on both sides.

```sh
pnpm install --frozen-lockfile
node scripts/graphics-playground.mjs 5ef3d7c
```

Open `graphics-playground.html` directly in a WebGL 2 browser. The file contains the reference renderer, your working copy and both sets of assets. Open the controls guide to check the reference commit.

- **WASD** walks the elf. Drag to look around. Scroll or pinch to zoom. On touchscreens use the thumbstick to walk.
- **Q** switches the renderer. **1** selects the original and **2** selects the lab. Both use the same camera and character position.
- **←** and **→** cycle through 21 presets. Alongside the gallery’s 14 views, try **Workshop ice**, **Santa on ice**, **Lantern trail**, **Powder flash**, **Spruce walk**, **Christmas tree** and **Santa attacks**. In both fights, **C** follows Santa’s face and **J** jumps. In **Powder flash**, **F** replays the shot. All three scenes support quarter speed with **T**.
- In **Santa attacks**, choose **Attack pose** to pause at one of eight moments. Try **Release** and press **C** to inspect the horns. On touchscreens, tap **Step** in either paused fight or the cannon view. To open a pose directly, append its frame number to the address, as in `graphics-playground.html#duel-319`.
- Change the time of day or weather in the toolbar. **Space** pauses, **.** advances a paused scene by 1/60 second, **R** resets the scene and **H** hides the controls.

The playground calls the scene builders directly. It shares the camera, walking physics and preset world state, and omits sound, networking and the game HUD. The second context loads on first use and takes extra memory. Only the selected renderer draws. Both canvases request multisampling. The browser determines the sample count. The live meter gives a short local reading. The [recorded comparison](#measurements) uses two separate production builds.

## Low graphics mode

Press **H** and use **Graphics → High / Low** beside the input selector. The same buttons appear on the graphics acceleration warning. In Low, click **🥔 Low Graphics Mode** by Invite to open Controls. Quality is local to the player. The game keeps the room, camera, simulation, inventory and clock running through a switch. Local tracks in the snow clear when the footprint buffer changes size.

[Startup](../src/main.ts) checks the renderer on the game's WebGL 2 context before preparing the scene. Known software renderers start in Low. A generic name gets the normal High start. After a one-second warmup the [frame counter](../src/graphics.ts) needs two consecutive one-second windows below 20 FPS on the visible welcome screen to switch. Resizing, hiding the tab or changing phase restarts the sample. A slow fight cannot automatically switch a High player to Low.

Automatic choices expire on reload so enabling acceleration can restore High. Choosing Low explicitly saves the preference in this browser. Choosing High clears it and prevents another automatic switch in this session. Browsers that disable WebGL 2 entirely still need to enable it and reload.

| Rendering work | High | Low |
|---|---|---|
| 3D view | Window size at up to 1.35× device scale | One sample per pixel, starting at the pixel count of 480 × 270 |
| Visibility | 295 m far plane and weather haze | Fog from 21 to 40 m and a 41 m far plane |
| Forest | Full trees and distant cards | The existing spruce cards at all distances, with foreground cutaways |
| Models and terrain | Original index buffers and near snow detail | Fewer triangles from the same vertices, with coarser snow and ice |
| Lighting | Sun shadows, ice reflections and material detail | Baked lighting, reduced surface shading, small contact shadows and visible ice edges |
| Effects | Snowfall, delivery tree wires and lights | No falling snow or light strings, with delivery progress lights and attack cues retained |

Only Low adjusts its pixel budget while playing. Two seconds below 25 FPS step the resolution down. Six seconds above 48 FPS step it up. The range is equivalent to 256 × 144 through 864 × 486, preserving aspect ratio and leaving the HUD at native resolution. The optional `/check/` page holds the resolution fixed for each measurement and starts again when quality changes.

The [Low renderer](../src/low-graphics.ts) loads with the first Low request. It uses the existing meshoptimizer dependency once to select smaller triangle lists. It treats moving costume panels separately and leaves the source geometry for tree cutting and atlas baking intact. High reuses the original buffers, textures, fog and multisampled canvas. There are no extra model or texture downloads.

### Testing Low

Build with `pnpm build` first. `pnpm test:graphics` checks the warning, automatic fallback, override and recovery. `pnpm test:graphics-low` runs Chromium with `--disable-gpu` and records 8.5-second frame samples in a private room and a Santa drill. Look in `.work/evidence/graphics-low/` for screenshots and `frames.json`. The reported drawing size is the size at the end of each sample. Set `GRAPHICS_HEIGHT=720` for a smaller window or use `GRAPHICS_LOW=1 pnpm test:practice` to check Low on an accelerated browser.

## How the light reaches a pixel

### Carved wood, metal and felt

[The asset builder](../art/craft.py) preserves pigment identity through tinting, wear and bevels. It writes ambient visibility, perceptual roughness and metalness into one normalized four-byte vertex attribute. This borrows the [glTF metallic/roughness convention](https://github.khronos.org/glTF-Tutorials/gltfTutorial/gltfTutorial_010_Materials.html). The custom attribute is specific to this renderer. A generic glTF viewer will show the vertex paint.

[The surface shader](../src/surface.ts) retains the existing camera cutaways, sun, fog and cloth deformation. It uses a GGX microfacet distribution, a correlated Smith visibility approximation and Schlick Fresnel. Metal takes its reflection color from the base pigment. Wool has a broad response and grazing sheen. Normal derivatives widen a narrow highlight when it would span less than a pixel. The edge tints, fabric sheen and highlight roll-off remain artistic choices.

In the gaps between gear teeth, ambient occlusion reduces the reflected environment. A horizon test rejects reflections that a perturbed normal sends down through the surface. At low incident angles the visible sky fraction narrows the cone of direct light. These are inexpensive approximations to [specular occlusion in Filament](https://google.github.io/filament/main/filament.html) and [micro-shadowing in HDRP](https://docs.unity3d.com/Packages/com.unity.render-pipelines.high-definition@17.0/manual/Override-Micro-Shadows.html).

![Wood grain, brasswork, the glass cylinder and the fire at the workshop](../evidence/graphics/frames/mill-after.webp)

The workshop keeps its long, uninterrupted center roof. Raised star embroidery follows the elves’ capes. A narrow band runs around the base of each hood, leaving the pointed ends bare. The coopered powder barrel has individually shaped staves. The iron hoops follow the staves, with studs and a warning plate on each side. The deck shader changes the wood grain at the edges of 51 planks. The engine has a ribbed enamel dome, brass straps, turning marks and rolled rims. Those additions share its existing mesh. The response to the lanterns uses the average light direction for the angle of the reflection and the strength of that direction for its intensity. The gallery shows the earlier flame panel. On the current mill, green doors swing open to reveal the toy and two turning gears. Light from the glass follows the aurora’s color. The broad ribbons turn three times faster with Swift Mill. Snow and fine streaks drift separately to keep them from flickering at high speed.


The [winter mask](../art/krampus.py) uses two light sources inside the eyes. The bake tests which surfaces can see the glow and stores ambient occlusion on the hood, coat, arms and boots. A ray cast into the wool places the raised stitches along the changing radius of the coat. The horn rings and bell rims catch the same sky as the workshop fittings. In **The siege**, the enemies hold their poses. **Santa attacks** in the playground shows the jaw, wrists and tongue in motion.

![The winter mask and two wind-up guards in front of the workshop](../evidence/graphics/frames/watch-after.webp)

Along the trail, the [guideposts](../src/guideposts.ts) have a copper cap, cross-braced glass and a flame that leans with the wind. The lantern tints the bracket and the wood below it. Stitch marks live beside the rune in the cloth texture, so both filter out together at a distance.

### Model and texture delivery

The [packer](../art/pack.mjs) keeps the existing Meshopt path with 15-bit position and 10-bit normal quantization. This matters for the many small bevels along the roof and curved bodies of the elves. [PlayCanvas’s mesh compression guide](https://developer.playcanvas.com/user-manual/graphics/meshes/compressed-meshes/) explains how Meshopt works on buffer views and why image compression is a separate decision.


An [early texture study](../evidence/graphics/compression.csv) compared lossless PNG and WebP with two KTX2 encodings. The test used KTX-Software 4.4.2, ETC1S quality 255 and UASTC quality 3 with Zstandard level 18. Error is the root mean square difference across used channels after decoding the base level to RGBA8, on a 0–255 scale. The six maps include the **earlier** needle and workshop textures. Their sizes changed as the artwork evolved.

| Encoding | Six maps, bytes | Wind and wood error | Water error | Needle error |
| --- | ---: | ---: | ---: | ---: |
| PNG | 1,758,566 | 0 | 0 | 0 |
| **Lossless WebP** | **1,127,114** | **0** | **0** | **0** |
| KTX2 ETC1S | 313,760 | 14.371 | 18.240 | 4.323 |
| KTX2 UASTC | 876,415 | 4.244 | 2.950 | 0.851 |

KTX2 includes mip levels except for the probe. The browser generates mipmaps for the other formats. A KTX2 path could save additional resident texture memory, but needs a [transcoder](https://threejs.org/docs/pages/KTX2Loader.html). Here the UASTC transfer saving over WebP was only 250,699 bytes before adding that decoder.

The channels hold unrelated data, such as wave slope and focused light. An error can move a highlight or change the silhouette of a branch. Lossless WebP preserved every sampled value and required no extra decoder in the game. [The study script](../tests/texture-study.mjs) can repeat the comparison with changed textures.

### Reflections, bounced light and water

The original asset pipeline already baked Cycles ambient occlusion and indirect diffuse light into parts of the architecture. It uses eight samples for occlusion and 24 samples with up to three bounces for the indirect pass. The lab saves the occlusion term separately for shading and adds ray-based bakes for metals, water and woodland.

- [Workshop reflections](../art/reflection.py) use a Blender bounding volume hierarchy (BVH) over the actual shell and lamp geometry. The first surface along each of 384 × 192 directions determines the radiance group. The bake filters that panorama at roughness 0.26, 0.47 and 0.68, integrating the GGX lobe over every visible texel. Each source direction contributes in proportion to its angular area and the cosine of incidence. A periodic convolution along each row evaluates all longitudes together. An earlier 512-sample estimate left noise in the broad highlights, which also inflated the compressed probe from 9,724 to 21,218 bytes in that test. The resulting 128 × 192 texture stores independently adjustable lamp, snow and sky contributions. This applies the [prefiltered environment principle](https://threejs.org/docs/pages/PMREMGenerator.html) to the small room. Brass surfaces use a box projection for parallax. The cylinder reflects the room as it curves. Off-camera beams stay in the reflection. Moving elves and changed furniture do not appear in this static probe.
- [Forest light](../art/landmarks.py) uses 48 cosine-weighted sky rays per vertex and a 2.5 m reach through the assembled evergreen crown. Snow and needles share the resulting shade. Each nearby spray uses two triangles with a generated needle texture, alpha-to-coverage on multisampled canvases and a threshold otherwise. The rounded snow pillows and the needle cores each end in a single shared point. That closes the dark holes in the earlier open rings and saved 46,340 bytes in the landmarks pack. Gusts move the tips of individual sprays, with the heavy snow staying on the stiff branches. Six centimetres of local padding cover the maximum bend. The middle mesh keeps solid silhouettes. The distant 16-view impostor system and its existing transition distances stay in place. Bark uses two projections of the same relief map. A transmission term lets light through the fine sprays.

The [yard light volume](../src/lamp-light.ts) combines 12 emitters at load time. Each cell of a 128 × 32 × 48 RGBA8 texture stores an average direction and square-root encoded energy. A single filtered lookup lets moving clothing and tools pick up the same light as the workshop wood. This approximates direct local light. The volume cannot trace moving occluders or separate every overlapping light direction. One additive draw supplies the depth-tested halos of 48 bulbs. The cutaway and upgrade state gate their visibility.

**The tree changes with each delivery.** The [wire layout](../src/tree-wire.ts) places 195 bulbs on the branches. For every nearby vertex the [tree bake](../art/grove.py) checks the lights within 1.2 m, estimating intensity from range and angle. It traced 109,707 rays through the mesh to reject lights hidden behind branches. The two strongest visible sources survive as two pairs of bytes in `_BULBS`, each recording a lamp number and its contribution. Of 57,502 packed vertices, 8,176 receive light and 7,353 receive two contributions. All 195 bulbs appear in the data. The [shader](../src/yule.ts) compares the stored numbers against the current length of the lit string. Light spreads across the branch tips as the orders come in and turns red in the siege. The four-byte budget limits how many lamps can overlap.

At Wisp Fen and Holly Hollow, [the texture generator](../art/paint.mjs) refracts 4,194,304 parallel rays through a periodic wave field using Snell’s law. It distributes their energy onto a receiver 1.4 m below the surface. The two slope channels and the focused light travel together in the [water shader](../src/trails.ts). The original slate-blue reflections and sharp silver glints dominate the surface. The fine wave pattern breaks up the reflected lines. Refraction into the gravel and caustics contribute most near the shallow banks, fading at grazing angles. The moving caustics approximate one depth and light direction. [GPU Gems on caustics](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-2-rendering-water-caustics) discusses why this restricted class of water lighting is tractable.

A second [water bake](../art/water.py) casts four rays per texel into each stone, its inlay and the bridge from both banks. The same projected glyph that lights the granite appears on the moving water. The shader intersects the reflected viewing ray with local planes of the three stones or the near face of the arch. This holds up when the original object is off screen. The silhouettes and inscriptions are accurate from the front, while side views trade some parallax for speed. Moving players do not appear in the reflection.

![Rune stones and broken reflections at Wisp Fen](../evidence/graphics/frames/fen-after.webp)

At dusk, [Marshfire](../src/marshfire.ts) draws the wild wisps’ halos and drifting particles in one instanced draw. Their positions and flicker also drive the light on nearby surfaces and the reflections on the ice. Picking up a wisp removes all three effects in the same frame.

### Snow and air

[Horizon-based ambient occlusion](https://developer.nvidia.com/rendering-technologies/horizon-based-ambient-occlusion-plus) estimates how much of the surrounding hemisphere is blocked. The lab applies that geometric idea to the game’s height field offline. [The bake](../art/horizon.mjs) scans 32 azimuths and 19 distances against the terrain and fixed obstacle heights. Each sector measures the blocked angle relative to the local slope. At load time, one byte per terrain vertex tints the snow. This stays stable across tile seams, camera moves and objects leaving the screen. The grid cannot resolve an overhang or a moving boot. Hand-authored contact shapes and the existing moving atlas supply the tight shadows.

[The snow surface](../src/snow.ts) keeps the original layers of windblown powder, broken crust and small ice grains. I tried smoother gradients, which made the ground look shallow. Restoring the sharper grain and rotating the stroke along the windward lip brought back the relief. The sun scatters through open powder and blue-violet skylight reaches the furrows. Screen derivatives fade the glints as they become smaller than a pixel. The current stamp’s alpha lets clean snow skip four footprint samples. Lantern pools and the pattern cast by the cabin window share the contact map. [Low-sun haze](../src/air.ts) uses viewing angle, distance, weather and time of day in the existing material pass. It cannot form individual shafts behind a moving branch.

[Falling snow](../src/light.ts) uses the same field of lamps and sun depth texture. Each particle samples the lighting once. The derivative of its falling and fluttering motion sets the direction and length of its streak on screen. Nearby flakes soften as they approach the lens. The storm draws 4,800 particles in one call. Snow and the siege draw 1,780.

[The two chimneys](../src/chimneys.ts) now share one instanced draw. The vertex shader computes the paths of 36 puffs and 12 sparks from their age, emitter and the wind. The CPU no longer positions individual billboards each frame.

![Gusts across the cabin door and a diamond of light falling on snow](../evidence/graphics/frames/hearth-after.webp)

### Edges of needles and distant trees

Close needles and fading trees use alpha-to-coverage. The alpha selects which multisample locations receive color. The renderer was also leaving that value in the canvas alpha channel. Compositing the result over a bright page could add the page color along those edges. With the old canvas at 1920 × 1080, the forest view had 332,014 pixels below full opacity. The difference was particularly clear against a white background.

[The renderer](../src/canvas.ts) explicitly requests an opaque WebGL 2 drawing buffer. This keeps coverage and the transparent offscreen atlases intact. The forest view now has zero partially transparent canvas pixels. A [browser regression test](../tests/graphics-playground.mjs) freezes the treeline at the arch and compares screenshots with black and white behind it. The results match byte for byte. Tree distance fades are constant within each triangle, and centroid interpolation keeps texture coordinates inside narrow needle tips at multisampled edges. Subpixel geometry and the fading between tree models can still shimmer in motion.

## Why the cost stays low

- [Scene visibility](../src/scenery-view.ts) tests the camera and the moving shadow volume separately. A tree behind the eye can still cast into the view. Sweep its bounding sphere along the sun direction and intersect the allowable interval with each plane. Leave room for camera travel, lens changes, rotation and the edge of the shadow filter. Draw closer trees first within each batch and upload only the active instances.
- [Crew rendering](../src/elf.ts) collects rigid limbs after inverse kinematics. Six instanced meshes cover thighs, shins, boots, snowshoes, sleeves and forearms. The current renderer adds separate left and right mitten batches. A player needing a combat stencil uses the original draw path. Flexible cloth keeps its own transforms.
- [Wind-up guards](../src/guard-ranks.ts) share four draws for the bodies, feet and two sets of arms of up to 16 live rigs. Putting the mirror transform on one batch preserves winding. Eyes, contact shadows, fallen actors and extra rigs keep their own controls.
- [Flying and embedded arrows](../src/archery.ts) share instanced batches of 96 shafts. More batches are added as needed. Arrows stuck in the same head or body share one transform calculation per frame.
- [Sled tow ropes](../src/traces.ts) use a sphere around the four curve control points, padded for the bindings. The first camera pass that sees a changed rope rebuilds its vertices and normals. Later passes reuse that geometry until the pose changes.
- The [visibility check](../tests/graphics-visibility.mjs) compares raw images with scenery culling enabled and disabled, keeping the detail thresholds and shaders fixed. Use it after changing a bound or a culling rule, then check turns and cutaways in motion.
- [Sun meshes](../art/shadows.mjs) reuse the existing vertex buffers. Separate reduced index lists now cover the mill, garland and deck too. The renderer disables color writes and shrinks the unused color attachment from RGBA8 to R8. It takes the initial drawing buffer size into account when allocating the depth texture. At five million pixels or above it uses 3840² instead of 3072², capped by the hardware texture limit. The allocation survives resizes for the life of the scene. [Shadow filtering](../src/air.ts) on the painted meshes and snow uses a separable 3×3 kernel. The four hardware depth comparisons combine neighbouring weights, following [Ignacio Castaño’s bilinear PCF method](https://www.ludicon.com/castano/blog/articles/shadow-mapping-summary-part-1/). Fractional coordinates can cover 16 depth texels. Removing the screen-space rotation stopped the moving grain around boots and branches. A nine-lookup 5×5 tent softened those edges further but took longer on the GPU in five test scenes at 4K. Backlit faces skip this lookup.
- [Render setup](../src/scene-draw.ts) skips hidden branches of the scene graph and separates the depth materials for ordinary meshes, instanced geometry and coverage masks. This preserves the renderer’s cached shader settings across a draw sequence. On a development build, instrumenting Three’s program selection showed 23 calls in one six-player yard frame before this change and 4 after, with 18 dropping to 2 in the forest. Preparing the shadow and contact shaders with their real render targets removed a first-visit stall on a forest route. The capture harness also counts shader links after loading.
- A three-component 16-bit normal with an eight-byte stride was unexpectedly expensive in this browser. The final [loader](../src/models.ts) binds all four lanes, including the existing padding. The shader still reads three. Each shipped vertex uses eight bytes for normals in place of twelve.
- Chrome tracing showed a pause while the [navigation arrow](../src/client/day.css) turned at the edge of the screen. Chromium spent around 21 ms flushing a raster job and 39 ms swapping buffers in one diagnostic trace. That frame took under 2 ms to submit from JavaScript. The arrow now rotates on its own layer, and the moving prompt keeps its label on the plaque’s existing layer. These changes preserve the prompt and its drop shadow.
- I tried two forms of shadowed light shafts. As the [PlayCanvas volumetric fog guide](https://developer.playcanvas.com/user-manual/graphics/posteffects/cameraframe/volumetric-fog/) explains, sample count, resolution and temporal filtering all affect quality and cost. Eight ray steps per shaded pixel introduced grain near the canopy and took roughly 0.7–0.8 ms extra GPU time on two development routes. Sampling the sun depth on two grids of vertices reduced the additional cost to 0.06–0.15 ms in a 4K trial, but brightened the treetops too much. A single radial grid was harder to distinguish from ordinary haze. I kept the original key light and the cheaper angular haze. The direction of the visible disc in the sky differs from the direction of the shadow light. The final game adds no fullscreen pass.

### Shadow detail and frame submission

The narrow, stable filter left room for more shadow detail. At 3840 × 2160 the larger map resolves the thin reeds around the pond and the shadows under the boots. In an early sweep of 4,800 uncapped frames per variant, a 3072² map gave 400.58 FPS, 3584² gave 396.77 FPS and 3840² gave 394.12 FPS. The larger choice still fits inside the original estimated depth and color budget. I excluded 4096² because the same pair of textures would need 80 MiB. These exploratory runs used an earlier night preset. The final comparison below includes the fully illuminated tree.

A browser trace caught a separate source of pauses. In an early 1080p run one callback took 74 ms. Chromium spent 72.71 ms in `CommandBufferProxyImpl::WaitForGetOffset`, while a buffer swap on the GPU process took 68.06 ms. The GPU timer query for the scene read only 1.29 ms. A fast shader can still sit behind a long queue.

The [draw hook](../src/scene-draw.ts) calls `gl.flush()` to submit pending work every frame at five million pixels or more and for 120 frames after a change in drawing-buffer area. Below the threshold it submits explicitly every fourth frame once warm. There is no completion wait, pixel readback or skipped draw. [MDN’s WebGL guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) explains that an animation callback normally supplies a flush boundary. The additional hint is a measured choice for this workload.

The dispatch experiment gave different results at different resolutions. In early uncapped 4K tests, explicit submission every frame reduced long intervals. At 1080p, submitting every frame cost throughput. Discarding the depth and stencil attachments or adding a second flush between the shadow pass and the scene gave no consistent advantage.

## Techniques evaluated for a different renderer

| Technique | Decision for this build |
| --- | --- |
| Runtime ray tracing, path tracing and RT global illumination | These can solve visibility, reflections and diffuse bounce for changing objects. [Three GPU Pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) demonstrates a browser implementation with a software BVH and progressive accumulation. Moving players, a chase camera, animated snow and roof cutaways give very little stable accumulation time here. The shipped WebGL 2 path does its expensive ray work offline. |
| BLAS and TLAS | In a [two-level acceleration structure](https://developer.nvidia.com/blog/best-practices-for-using-nvidia-rtx-ray-tracing-updated/), bottom-level structures hold geometry and a top level places instances. The lab’s Blender BVHs are ordinary offline trees. There is no runtime BLAS/TLAS dependency. |
| Screen-space reflections (SSR) | [Screen-space ray marching](https://doc.babylonjs.com/features/featuresDeepDive/postProcesses/SSRRenderingPipeline/) relies on available screen depth and color. The cabin cutaway and the off-camera portion of the lake are particularly poor inputs. The workshop uses the baked probe and the water projects the baked faces of the nearby landmarks along reflected rays. |
| Screen-space HBAO | The height-field bake above covers the broad stationary occlusion. This avoids a camera-depth pass, a per-pixel horizon search and blur. A screen-space method could capture more contact under temporary props. |
| SVGF and temporal denoising | [SVGF](https://research.nvidia.com/labs/rtr/publication/schied2017spatiotemporal/) uses temporal accumulation, estimated luminance variance and a spatial wavelet filter for sparsely sampled indirect lighting. The lab has no stochastic indirect buffer. Adding history, motion vectors and rejection for newly revealed pixels would solve a problem the offline bakes already avoid. |

## Measurements

The gallery compares the original game at `41ec316` with the graphics lab at `96e7110`. These snapshots predate later character changes. The two builds used their own frozen lockfiles. Chromium ran on a GeForce RTX 4080 through ANGLE and D3D12 on WSL. Results describe this one configuration.

### 1080p uncapped replay

| Across all 18 routes | Original | Graphics lab |
| --- | ---: | ---: |
| Frames per build | 21,600 | 21,600 |
| Throughput | 441.99 fps | 511.35 fps |
| Frame interval, p95 | 6.0 ms | 4.0 ms |
| Frame interval, p99 | 12.6 ms | 7.9 ms |
| Intervals over 25 ms | 24 | 2 |
| Longest interval | 80.1 ms | 45.3 ms |
| Median CPU time | 1.10 ms | 1.00 ms |
| Median GPU time | 0.826 ms | 0.901 ms |
| GPU time, p95 | 2.128 ms | 1.497 ms |

Throughput rose **15.7%** across the pooled frames. The GPU took slightly longer on a typical frame, while its 95th percentile fell by 0.631 ms. CPU and GPU work overlap, so adding their medians cannot explain frame rate. Uncapped playback measures how quickly the browser can submit the replay. It cannot predict display pacing, live multiplayer performance or performance on another device.

The [replay harness](../tests/forest-benchmark.mjs) supplies a fixed seed, a 60 Hz simulation clock and a snapshot every other tick. The game draws its interface during timing. Four fresh browser pairs alternate which build goes first, with Chromium’s frame limit and GPU vertical sync disabled. Each pass covers 14 two-metre walks from the gallery cameras plus the forest lane, ridge, ascent and sled descent. Each route warms up for 60 frames and records 300. The siege route differs from the separate animated Santa fight.

FPS divides the total frames by elapsed callback intervals. Percentiles use the nearest rank over the pooled samples, including outliers. CPU time measures wall time around the game callback, including driver waits. WebGL timer queries measure submitted GPU work asynchronously. The [per-run CSV](../evidence/graphics/runs.csv), [summary](../evidence/graphics/summary.json) and [raw samples](../evidence/graphics/samples.zip) let you inspect the spread.

### What gets submitted

The [capture harness](../tests/graphics-lab.mjs) counts WebGL draws and triangles, including instances and the shadow pass. It also records allocations. The default framebuffer had four samples in both builds. At 1080p both allocated a 3072² DEPTH_COMPONENT24 texture. At 4K the lab allocated 3840². The spare attachment changed from RGBA8 to R8. The counts below were the same at both sizes. Every view submitted fewer draws and fewer triangles.

These are individual frames at the start of each short route. The interface is hidden for captures. The viewer encodes both sides at the same WebP settings without cropping, grading or compositing new lighting. A separate process collects timings without wrapping the draw calls.

| Camera | Calls, original → lab | Triangles, original → lab |
| --- | ---: | ---: |
| Six-player yard | 459 → 317 | 1,802,738 → 1,587,111 |
| Aurora engine | 262 → 229 | 1,885,967 → 1,557,320 |
| Rune pool | 131 → 120 | 985,915 → 852,962 |
| Timber Run | 222 → 191 | 1,850,831 → 1,308,789 |
| Sum of 14 cameras | 3,852 → 3,188 | 23,178,393 → 19,517,355 |

The production directory grew from **33,768,288 to 34,700,956 bytes** before HTTP compression, an increase of 0.89 MiB. The seven material and lighting maps cost 639,452 bytes more than the original paint texture. The eight model packs grew by 229,820 bytes combined. The game download excludes the gallery, playground and lab reports.

| Resource | Change |
| --- | ---: |
| Sun depth map and spare color attachment at 1080p, 72 → 45 MiB | −27 MiB |
| Same pair at 4K, 72 → 70.31 MiB | −1.69 MiB |
| Ground contact map, including mip levels | +3 MiB |
| Lamp volume | +0.75 MiB |

These are storage estimates for individual resources. The two shadow rows are alternatives and assume four bytes of storage for 24-bit depth. The estimates exclude other changes to geometry, staging memory, framebuffers and driver overhead. The horizon image is decoded on the CPU. A player’s peak memory cannot be inferred by adding these rows.

## Reproducing the comparison

The packaged [model checks](../evidence/graphics/models.txt), [asset hashes](../evidence/graphics/assets.sha256), [rebuild log](../evidence/graphics/reproducibility.txt) and [release manifest](../evidence/graphics/release.json) describe a recorded build. All 91 asset hashes match `85bf99c`. The cabin, cast, kit, landmarks, mill and shore models have changed since then.

`pnpm verify:evidence` checks the saved measurements and documentation links offline. It also compares the current assets with those hashes, so a model change can fail that check even when the links pass. To run only the link check, use `node --test --test-name-pattern="local documentation links" tests/evidence.mjs`. For the full checks, install dependencies and Playwright Chromium and run the following from the repository root.

```sh
pnpm verify:evidence
pnpm test:graphics-viewer
```

To rebuild the report from saved captures, point `node tests/graphics-report.mjs INPUT OUTPUT` at the directory holding `gallery/`, `native/` and `uncapped/`. Use a fresh output directory. The raw sample ZIP contains timing and draw data. Regenerating the gallery also needs the source PNG files.

For a new comparison in the current history, use `5ef3d7c` and `d935a0d` as the two revisions and supply the same IDs to the report generator. The archived commands below require both historical revision IDs, which are absent from the rewritten history. The original run used Node 24.24.0 and pnpm 10.34.10. The [launcher](../scripts/browser.sh) expects a hardware WebGL 2 context with timer queries, Chromium, Xvfb and the WSL D3D12 driver. Other systems may need different browser launch settings.

```bash
set -eo pipefail
pnpm install --frozen-lockfile
mkdir -p .work
lab=$(mktemp -d .work/graphics.XXXXXX)
for rev in 41ec3164d358832261b40a8b5c5134bea6a35001 96e7110e7946279d9016f999c47fe23b6e74680e; do
  dir="$lab/${rev:0:7}"
  mkdir "$dir"
  git archive "$rev" | tar -x -C "$dir"
  (cd "$dir" && pnpm install --frozen-lockfile && pnpm build)
done
export GRAPHICS_HOME="$lab"
for group in stills uncapped; do
  bash scripts/graphics-lab.sh "$lab/41ec316/dist-game" "$lab/96e7110/dist-game" "$group"
done
node tests/graphics-report.mjs "$lab" "$lab/report"
```

Open `$lab/report/index.html`. For model and texture changes, see [rebuilding assets](README.md#rebuild-assets).

## Santa fight

The [replay](../tests/forest-benchmark.mjs) supplies the same 30 Hz snapshots for the approach, sweep, stomp and throw. It advances the simulation at 60 steps per second on both renderers. In six alternating pairs on an RTX 4080, uncapped 1080p throughput rose from 343.09 FPS at `5ef3d7c` to 381.05 FPS at `d935a0d`. Median CPU time fell from 2.4 to 1.9 ms and GPU time from 1.010 to 0.858 ms. The biggest gain in isolation came from aligning the [costume data](../src/mantle.ts) to four bytes per vertex.

The lab had six intervals over 25 ms, all in the first 27 measured frames. With a yard walk before the same fight, the long intervals fell on the yard and both fights had none. At 60 Hz both builds held 60 FPS in the fight at 1080p and 4K, with a worst interval of 16.8 ms. The earlier 4K walks showed more missed refreshes in the lab, so report display pacing separately.

Use `bash scripts/graphics-lab.sh BEFORE AFTER duel` with two production folders, then run the `yard-duel` group to check the effect of the starting scene.

## TODO

- [x] Profile the [uncapped Santa fight](#santa-fight) and check the eight attack poses in the playground.
- [ ] If the renderer changes again, use the [comparison driver](../scripts/graphics-lab.sh) to check refresh-limited 1080p and 4K pacing, adjacent-frame controls, live sessions and fresh starts. Keep the earlier 12-view study separate from this 14-view gallery.
- [ ] Revisit the texture study after changing the needle atlas or the workshop probe. Check the outlines of the spruces in motion, especially against the bright snow. Use the `visibility` group to compare culling at the gallery cameras and along the longer routes.
