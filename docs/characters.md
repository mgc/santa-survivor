# Elf faces for Santa Survivor

[Open the offline studio](../evidence/characters/index.html) · [See six expressions](../evidence/characters/expressions.jpg) · [See the crew in the yard](../evidence/characters/row-simple.jpg) · [Inspect Red in a GLB viewer](../evidence/characters/Red-Idle-Sequence.glb)

The simplified elves wear their hats low again. The cheeks taper to a small chin just above the scarf. The nose comes to a soft point in profile. Two flat shapes form each eye and a single stroke makes the mouth. The eyes open wide for alarm. At rest the brows do most of the work.

![Red at rest with the original face, the previous animated face and the simplified face](../evidence/characters/faces.jpg)

In the studio, switch **A** between **Original** and **Previous**. **B** shows the simplified face throughout. The original has a fixed expression. Both animated versions blink, glance sideways and react to the same cues.

## Earlier character study

The films, lobby screenshots and performance comparisons below show the first animated design.

[Watch the room fill and empty](../evidence/characters/waiting.mp4) · [Watch the game reactions](../evidence/characters/events.mp4) · [Watch Red and Blue](../evidence/characters/alibi.mp4) · [Watch 17 seconds](../evidence/characters/elves.mp4)

**Keep the movement system and build the face separately.** I would spend $0 on generation for the current cast. The clearest improvement came from giving the brows room under the brim, letting the eyes lead a head turn, and making the ears lift or sag. It survives a turn to profile, keeps the existing hat and cape in motion and leaves the mittens on the toy.

![Red in the graphics lab and with the new expressive head, in the same studio](../evidence/characters/comparison.jpg)

The first character study started from the December 27, 2026 graphics-lab build, `c65f61b`. The [original art](art-direction/04-the-longest-night.png) guided the second pass. Dark beady eyes sit under crooked brows, the mouth pulls up on one side, and the ears stick out well beyond the cap. Each of the six elves has slightly different features.

All six heads were built locally. No project files went to a generation service, no account was created and no credits were spent. I checked public documentation, creator reports, code and model metadata. I did not commission a competing elf, so the comparison only covers our own assets.

## In the game

The game has [ten default profiles](../src/game/profile.ts). The six-elf images below show the earlier cast. To check a custom face in play, use the lobby pencil or **Workbench → Character**, then **Save elf**. Compare the [sleeping face](design/frost-on-glass.md#the-3d-room) during Dream Upgrades and the [portrait](../src/client/elf-portrait.ts) in the results table.

![Six elves face the camera between Santa’s letter and the roster](../evidence/characters/lobby-6.jpg)

The [solo view](../evidence/characters/lobby-1.jpg) keeps the original cabin, sun and workshop in frame. The camera moves back a little as [a friend joins](../evidence/characters/lobby-2.jpg), then higher and farther back as more elves arrive. Compare [the original six-player view](../evidence/characters/lobby-before.jpg) or [watch the camera move](../evidence/characters/waiting.mp4). The elves face the initial camera and gather in a shallow arc around your spawn. You can walk, jump and slap while the camera stays on the lineup. When the shift starts, the camera eases behind your elf wherever you ended up and you can look around.

| Situation | What the player sees |
| --- | --- |
| Waiting | Mostly rest, occasional blinks, a smirk or grin with 4.7–9.8 seconds of rest between gestures, and a rare wink with at least 45 seconds between winks. |
| A wolf, bear, minion, airborne crow or boss enters view | Brief alarm, then worry. The elf follows the threat with the eyes and head. Terrain and cover can interrupt the look. |
| Another player comes close and looks back | The elf turns slightly, then winks, grins or smirks. The observer’s camera yaw and position approximate attention. |
| Mill, bench or wrapping table | Focus when working. Doubt when a job stalls, a request fails or the wrapping table is occupied. |
| A kill or a delivered present | The attacker smirks for about 1.5 seconds. Successful delivery gives the delivering elf a grin for about 1.9 seconds. Automatic defenses get no player credit. |
| Combat and endings | Damage and immediate danger can interrupt a smile. Attacking, guarding and chopping look focused. Defeat closes the eyes, freedom and vacation get a grin. |

The [reaction reel](../evidence/characters/events.mp4) uses staged events and close cameras. The game chooses every expression in it. Use `pnpm dev` in this worktree to try the changes locally. The renderer uses the lighter faces everywhere in the game. [How it works and what it costs](../characters/README.md)

## What to look for

Open the HTML in a WebGL 2 browser. Pause at **1.06 s** to see a blink without losing the smile, **1.6 s** for the raised ears and **2.4 s** for worry, **3.2 s** for doubt and **7.53 s** for a wink. Try **Carry** and rotate to profile. In **Chase**, the tip of the cap communicates the turn even when the eyes disappear. Space toggles playback, 1–6 changes elf, arrows turn the camera and double-click resets it. **Save GLB** exports B with the selected action and expression.

The studio holds the body solver, lighting, camera and clock constant. The outdoor images below use the actual game scene and shaders. I staged the other five players so some face the camera during a normal chase shot. The lineup and close-up use custom cameras.

| Camera | Graphics lab | Detailed faces | Lighter faces |
| --- | --- | --- | --- |
| Chase | [Original](../evidence/characters/chase-lab.jpg) | [Detailed](../evidence/characters/chase-study.jpg) | [Light](../evidence/characters/chase-light.jpg) |
| Six elves | [Original](../evidence/characters/row-lab.jpg) | [Detailed](../evidence/characters/row-study.jpg) | [Light](../evidence/characters/row-light.jpg) |
| Late shift | [Original](../evidence/characters/dusk-lab.jpg) | [Detailed](../evidence/characters/dusk-study.jpg) | — |
| Close-up | [Original](../evidence/characters/close-lab.jpg) | [Detailed](../evidence/characters/close-study.jpg) | — |

![Six distinct expressions in front of the workshop](../evidence/characters/row-study.jpg)

The [studio sequence](../evidence/characters/elves.mp4) and [short scene](../evidence/characters/alibi.mp4) use directed performances and the more detailed head. The game reacts to events in the room. Its lighter head preserves the original number of draw calls in the [six-player chase](../evidence/characters/yard.json).

## What recent WebGL developers used

I looked for implementations with a game or reproducible code and a specific explanation of character production. The coding-model credits are the creators’ accounts. A working game shows feasibility. It does not tell us how many generations failed, what the creator spent or how well it ran on other machines.

| Project | Evidence | What I would borrow |
| --- | --- | --- |
| [KAGE](https://github.com/tohid-ab/kage-blade-of-night-anime), Astra 6.3, December | Its [art notes](https://github.com/tohid-ab/kage-blade-of-night-anime/blob/90ae2dbd832e7d1890ce0b2e3883bd8c96494cd9/ART.md) distinguish generated title illustrations from in-game geometry. [Three.js motion code](https://github.com/tohid-ab/kage-blade-of-night-anime/blob/90ae2dbd832e7d1890ce0b2e3883bd8c96494cd9/src/motion.js#L109-L158) animates head, lids and ponytail separately. | Give each elf a readable reaction and secondary motion. Judge it from gameplay footage, since the key art can look quite different. |
| [3d-fps](https://github.com/cktang88/3d-fps), Astra 6.3 + Claude Opus 5.6, December | The [credits](https://github.com/cktang88/3d-fps/blob/a8ae6dc11cb0cd89e75b234fda37de2d0987c499/README.md) identify downloaded bodies and retargeted Quaternius clips. [Bot animation](https://github.com/cktang88/3d-fps/blob/a8ae6dc11cb0cd89e75b234fda37de2d0987c499/src/game/bots/Character.js) adds foot locks, arm IK and hit reactions. | Use library motion for rhythm. Let the game determine the exact hand and foot positions. |
| [Eclipse Tokyo](https://discourse.threejs.org/t/eclipse-tokyo-3d-sword-action-game-by-vibe-coding/98612), Claude, December | The developer built skinned bodies, faces, clothing and animation in code. They report devoting roughly a third of 31 verification scripts to anatomy. [Project source](https://github.com/shim0114/eclipse-tokyo) | Test a limited number of important shapes from several angles. Procedural modeling can work, but the authoring effort is real. |
| [Long Wind](https://github.com/jbang2004/long-wind), Claude Opus 5.5, autumn | [Play](https://jbang2004.github.io/long-wind/) · [Credits](https://github.com/jbang2004/long-wind/blob/2f0755c275ecfc43472fdcab95c6f30922493926/CREDITS.md). The author used Tripo characters, retargeted Mixamo motion and corrected arms, wrists and feet with inverse kinematics. Tripo credit use was explicitly authorized there. | A generated body is viable when someone budgets for retargeting and fixes. |
| [Grandma GTA](https://github.com/andyhuo520/grandma-gta), Claude Code, October | [Play](https://andyhuo520.github.io/grandma-gta/) · [Actor code](https://github.com/andyhuo520/grandma-gta/blob/dbf0dc568b7d332d444694a899d8986e693fc8d8/src/actor.js). Tripo P2, texturing, retopology, Mixamo-compatible rigs, preset actions, compression and two-bone hand placement for handlebars. | Check a short arm against an actual sled handle. Measure the contact frame of a punch before attaching effects. |
| [Throw Hands](https://github.com/AndrewYin04/throwhands), Claude Code, October | The [character notes](https://github.com/AndrewYin04/throwhands/blob/0c323c59e5c301b7829b8a91ca2b2f9bf5cf416d/web/public/characters/README.md) explain how the developers paired free Quaternius bodies with one motion file, kept translations only at root and pelvis, and tinted costumes. | For a full-body redesign, try one shared rig and six outfits before generating six unrelated skeletons. |

Two other useful examples address different questions. Meng To's [Rain Hollow write-up](https://github.com/MengTo/Skills/blob/main/RAIN-HOLLOW.md) and [Astra 6.3 credit](https://github.com/MengTo/Skills#rain-hollow) show how to study a short reference video and reconstruct the grip, release and impact in Three.js. Edgegap's [Relic Rumble](https://github.com/edgegap/netcode-sample-fal-relic-rumble) documents a working **fal → Meshy → separate walk/run GLBs → Three.js** pipeline. It reports going from about 3.5 MB to 1.3 MB per character. It lists several coding agents, so I would not attribute that sample to a specific one.

## What the exported files contain

I read the JSON chunks of public GLBs and the local model files with [this inspector](../characters/inspect.mjs). The table gives declared file bytes, triangles summed across mesh primitives once, distinct skin joints and animation clips. It excludes instance repeats, runtime controls, separate files and shadow passes. No external game meshes are included here.

| Asset | Bytes | Triangles | Joints | Clips | Morph targets |
| --- | ---: | ---: | ---: | ---: | --- |
| [Our entire cast pack](../public/models/cast.glb), including shared parts and the car | 387,224 | 97,704 | 0 | 0 | None |
| [Simplified Red](../evidence/characters/Red-Idle-Sequence.glb), one uncompressed portable export | 953,604 | 19,432 | 0 | 1 | Six mouth and ear shapes, ten eye and brow shapes |
| [Grandma GTA lead](https://github.com/andyhuo520/grandma-gta/blob/dbf0dc568b7d332d444694a899d8986e693fc8d8/assets/chars/ama.glb) | 5,116,308 | 10,000 | 65 | 25 | None |
| [3d-fps fallback body and motion](https://github.com/cktang88/3d-fps/blob/a8ae6dc11cb0cd89e75b234fda37de2d0987c499/public/assets/models/characters/soldier.glb) | 3,094,592 | 11,104 | 78 | 50 | None |
| [Throw Hands fighter](https://github.com/AndrewYin04/throwhands/blob/0c323c59e5c301b7829b8a91ca2b2f9bf5cf416d/web/public/characters/th-male_light.glb) | 558,740 | 14,318 | 65 | 0 | None |
| [Throw Hands animation library](https://github.com/AndrewYin04/throwhands/blob/0c323c59e5c301b7829b8a91ca2b2f9bf5cf416d/web/public/characters/th-animations.glb) | 3,106,976 | 0 | No skin | 28 | None |
| [Relic Rumble blue raider](https://github.com/edgegap/netcode-sample-fal-relic-rumble/blob/5b5551224c12d244531d80d936ec94a7ea198fe9/client/assets/raider-blue.glb) | 1,353,412 | 10,761 | 24 | 1 | None |
| [fal Meshy rigging example](https://fal.ai/models/meshy/rigging), rigged character | 4,101,580 | 31,094 | 24 | 1 | None |
| [Same example](https://fal.ai/models/meshy/rigging), walking character | 4,081,596 | 31,094 | 24 | 1 | None |

A morph target is an alternate shape blended into a mesh. A rig can also use bones, textures or custom shaders to move a face. Absence of morphs alone cannot rule those out. In these external samples there were **zero weight animation channels** and no joints with obvious eye, brow, jaw, lip or cheek names. A model that walks in a service preview still needs to demonstrate a blink, gaze shift and smile in the downloaded file.

## Workflow choices and cost

These are advertised USD rates checked December 27, 2026. A model price covers the listed operation. It excludes concept art, alternative attempts, cleanup and integration. [fal bills against prepaid credit](https://fal.ai/docs/documentation/model-apis/pricing), so the first cash outlay can differ from per-result cost.

### No new spending

1. **Best fit for this game.** Keep the game-specific body. Sculpt the head on stable topology, paint the cheeks and eyes, author the face shapes, then drive the weights and neck from local game state. This branch does it in TypeScript and Three.js. An artist can instead use [Blender shape keys and glTF export](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html). [MCP for Blender](https://github.com/ahujasid/mcp-for-blender) is a way to control Blender. It can also call generators. The choice that matters here is which parts of the character remain editable.
2. **Best free full-body comparison.** Start with [Quaternius base bodies](https://quaternius.com/packs/universalbasecharacters) and the [animation library](https://quaternius.com/packs/universalanimationlibrary.html). Fit different boots, mittens and capes to one skeleton. Retarget one run and one cheer. Keep the license shipped with the exact pack. The [current QAL](https://quaternius.com/license.html) permits use in completed games and restricts standalone redistribution. The Throw Hands team documented CC0 files in its own downloads. Treat an exportable model viewer differently from a completed game.
3. **Best face-first alternative if the style can change.** Make one elf in [VRoid Studio](https://vroid.com/en/studio), edit the expression presets, export VRM and test the [three-vrm expression manager](https://github.com/pixiv/three-vrm/blob/dev/packages/three-vrm-core/examples/expressions.html). Its humanoid rig and stylized face give an immediate comparison. Matching the carved toy aesthetic and translating the materials back into the game would take work. Check [VRoid's terms for preset items](https://vroid.com/en/studio/guidelines) and any third-party clothing.
4. **Free motion or rigging.** [Mixamo](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) needs an Adobe ID and a neutral biped. Remove the long hat, loose cape and props first. Retarget in Blender, bake an in-place clip and restore the accessories on sockets. For faces, [CaptureForge](https://github.com/H0wZy/captureforge) can turn a posed facial rig into shape keys and drive them from video. The game needs only a few readable reactions, so motion capture is optional.
5. **Local image-to-mesh.** [TripoSR](https://github.com/VAST-AI-Research/TripoSR) is MIT-licensed and cites about 6 GB VRAM. Test a clean front view for silhouette, then rebuild lids, mouth and joint loops before rigging. The available GPU reported about 16 GB. [TRELLIS.2](https://github.com/microsoft/TRELLIS.2) specifies 24 GB for its standard setup. [Hunyuan3D 2.0](https://github.com/Tencent-Hunyuan/Hunyuan3D-2) lists 6 GB for shape and 16 GB including textures, but its [territorial limits](https://github.com/Tencent-Hunyuan/Hunyuan3D-2/blob/main/LICENSE) explicitly include outputs. That makes it a poor fit for a worldwide web release. None of these inference pipelines was run here.

### Hosted options worth distinguishing

| Route | What it buys | Decision |
| --- | --- | --- |
| [Tripo Studio](https://www.tripo3d.ai/product-doc/studio/getting-started/pricing-credits) | 200 free credits per month. The guide limits free 3D export to H2.5. Its [character workflow](https://www.tripo3d.ai/blog/choose-ai-3d-character-tool-games-animation) separates body weights from facial work. | A disposable visual test only. Check export availability before generating. For a usable body, export rigged FBX, inspect the shoulder and wrist bends in Blender and add the face there. |
| [Tripo H3.1](https://fal.ai/models/tripo3d/h3.1/image-to-3d/api) or [P2](https://fal.ai/models/tripo3d/p2/image-to-3d/api) via fal | H3.1 costs $0.20 for shape or $0.30 with standard texture. P2 costs $1.10 with standard texture and offers quad topology. These prices cover the mesh. | Judge an untextured turntable first. Quads alone do not guarantee loops around the eyelids or elbows. |
| [Meshy T2 via fal](https://fal.ai/models/meshy/t2/image-to-3d/api) | $0.20 for shape, $0.60 textured, $0.80 textured and rigged with basic walk/run, $0.92 with an extra action. The endpoint advertises separated parts. | My first paid **body** test if the silhouette needs a redesign. Keep the cape off. Reuse our face. |
| [Meshy 7.5 via fal](https://fal.ai/models/meshy/v7.5/image-to-3d/api) | $1.20 with 2K textures, $0.40 more for low poly, $0.20 for rigging and $0.12 per action. Total $1.92 with one action. | Consider it if a clean high-detail reference exists. The [rigging guide](https://docs.meshy.ai/en/webapp/guides/3d-model/rigging) directs custom facial work to an external tool. |
| [MetaPerson facial rig beta](https://avatarsdk.com/facial-rig/) | The vendor offers stylized humanoids, ARKit facial controls and GLB, VRM or FBX. Body plus face is 25 + 15 coins. The smallest listed pack costs **$6** for 75 coins, enough for one such character. | My first paid **face** test only if its samples show a close stylistic match. It cannot rig our existing head or one made by Tripo. Verify the [chosen export and license](https://avatarsdk.com/image-to-3d/) before paying. |

**Tripo's free tier deserves care.** [Section 5.2.1](https://www.tripo3d.ai/terms) describes public-by-default free outputs with broad permanent reuse rights, excluding uploaded originals from that waiver. Upgrading later does not undo it. The [free-plan help](https://www.tripo3d.ai/help/billing/free-plan-features-and-trial-information) says non-commercial, while the [credit guide](https://www.tripo3d.ai/product-doc/studio/getting-started/pricing-credits) mentions attribution. These disagree. Keep distinctive production designs out of the free service and get the applicable terms confirmed before shipping. Check fal's own model terms separately.

## A one-character trial that would justify spending

Use a new original elf, a plain background, orthographic front and side views, empty mittens, arms apart, separate boots and a neutral face. Describe a short wool coat, a high folded brim, beady eyes, a sly asymmetric smile and long mobile ears. Model the drooping tail of the hat, cape and carried toy separately. Lock the reference and camera between attempts.

1. Reject a poor silhouette or an unusable export immediately. Rotate through front, profile and back. Check hands fused to hips, the shadow under the brim, hidden eye whites painted onto the skin and the reverse of the ears.
2. Test the file in isolation with `node characters/inspect.mjs candidate.glb`. Inspect actual morph names, joints, textures and clips. If a face is promised, make one eye close, point the gaze sideways, then blink during a grin. Preserve vertex order once facial targets exist.
3. Use [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) and a per-character [AnimationMixer](https://threejs.org/docs/pages/AnimationMixer.html) for imported skeletons. Our [model registry](../src/models.ts) extracts geometries and reapplies game materials. It will lose an imported hierarchy if used as the entire integration. Keep a separate skinned root, normalize sole height and facing to local −Z, let movement own world translation, and solve hands and feet after sampling the clip.
4. Run with the car, push the sled, turn, dodge, cheer and fall. Compare all ten seats in sun, shadow and dusk. Check cloth, combat outlines and shadow depth too. Use the same input and freeze at contact.
5. **Buy no batch until one character wins a blind comparison** at both lobby and gameplay size, keeps its hands on the prop, survives the rear view, and comes with usable rights. If it wins only in a still image, keep the local head and spend the effort on acting.

[Implementation, measurements and reproduction](../characters/README.md)
