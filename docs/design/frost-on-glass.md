# Santa Survivor · Frost on Glass

[Dream Upgrades](../santa-survivor.md#the-snowflake) takes place in the cabin between shifts. A six-armed snowflake on the window shows the designs the crew can learn together.

![Sleeping elves and warm lanterns frame a moonlit window in the cabin.](../art-direction/04-the-longest-night/workshop-research/00-cabin.png)

Keep the sleeping elves visible on either side of the glass. A lantern and a woodstove light the beds and leave the cool center clear for the branches.

## The 3D room

![Dream Upgrades with two elves, the cabin window and the live upgrade tree.](dream-cabin.webp)

Run `bash scripts/art.sh cabin` to rebuild the room after a change to the [character lab](../characters.md). The [exporter](../../art/sleepers.mjs) holds all ten default heads in a blink. [Blender](../../art/cabin.py) tapers the jaw and brings the nose tip forward slightly so the profile stays clear from the cabin camera. It also fits the nightcaps, tucks the braids behind the quilt and bakes the contact shadows. The mesh also stores how much light reaches each surface from the window and the warm side of the room.

[The cabin scene](../../src/cabin.ts) shares the game renderer and has its own camera. Only the cabin renders during the vote. The two lowest connected seats supply the sleepers’ profiles. The scene uses a baked head for a default face and builds a sleeping head for a customized face. Caps and quilts use the chosen clothes color. Equipped trophies replace the nightcaps. The stove stands clear of the right bed with its door facing into the room. The flame sits behind the grate and its position determines where the firelight falls. The snow falls beyond the window frame, in front of and between the same spruces used in the valley. A taller gable makes room for the tree on portrait screens. Reduced motion holds the camera, sleepers, fire and sky still.

Run `pnpm build` and `pnpm test:dream` to capture the screen with two players and check the motion preference, voting and return to dawn.

## Reading the window

![Frost on Glass concept showing the snowflake over the window, a highlighted branch and a design panel.](frost-on-glass.png)

Use the artwork for the placement of the window, the glow along a branch and the outline around the selected design. The [unlock inventory](../santa-survivor.md#unlock-inventory) lists the names, base prices and requirements. The room’s [upgrade cost setting](../difficulty-tuning.md#what-changes-when) determines the prices shown on the window.

- **Center.** Read clockwise from the top through Wrapping, Toys, Tools, Weapons, Defenses and Mobility. The legend has three states, **Available**, **Proposed** and **Unlocked**.
- **Left panel.** Explain tomorrow’s workload and suggest purchases the team can afford. Recommend Walk faster first, then Sled. On the final night, include a way to prepare for the fight.
- **Right panel.** Show the highlighted design’s effect, price and requirements. For a physical item, show what the crew will need to craft it at the Workbench.
- **Shared decision.** Keep the bank and each elf’s ready state visible. A purchase or refund updates everybody’s view and preserves ready votes. [Ready for dawn](../santa-survivor.md#spending-together) commits the choices once everyone agrees or the last teammate’s five-second countdown runs out.

[Art direction](../README.md#art-direction) · [Cabin and workshop](workshop-layouts/detached/README.md)
