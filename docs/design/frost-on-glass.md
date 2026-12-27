# Santa Survivor · Frost on Glass

[Dream Upgrades](../santa-survivor.md#the-snowflake) takes place in the cabin between shifts. A six-armed snowflake on the window shows the designs the crew can learn together.

![Sleeping elves and warm lanterns frame a moonlit window in the cabin.](../art-direction/04-the-longest-night/workshop-research/00-cabin.png)

Keep the sleeping elves visible on either side of the glass. The lanterns light the beds and leave the cool center clear for the branches.

## The 3D room

![Dream Upgrades with two elves, the cabin window and the live upgrade tree.](dream-cabin.webp)

[The Blender model](../../art/cabin.py) includes the timber loft, stove, lantern, two hairstyles and an embroidered quilt. Run `bash scripts/art.sh cabin` to rebuild the model. The mesh stores ambient occlusion and visibility of the warm side light and the window. The renderer uses these values for soft contact shadows as the fire flickers.

[The cabin scene](../../src/cabin.ts) shares the game renderer and has its own camera. Only the cabin renders during the vote. The two lowest connected seats set the caps, quilts, hair and skin. The snow falls beyond the window frame, in front of and between the same spruces used in the valley. A taller gable makes room for the tree on portrait screens. Reduced motion holds the camera, sleepers, fire and sky still.

Run `pnpm build` and `pnpm test:dream` to capture the screen with two players and check the motion preference, voting and return to dawn.

## Reading the window

![Frost on Glass concept showing the snowflake over the window, a highlighted branch and a design panel.](frost-on-glass.png)

Use the artwork for the placement of the window, the glow along a branch and the outline around the selected design. The [unlock inventory](../santa-survivor.md#unlock-inventory) gives the live names, prices and requirements.

- **Center.** Read clockwise from the top through Wrapping, Toys, Tools, Weapons, Defenses and Mobility. The legend has three states, **Available**, **Proposed** and **Unlocked**.
- **Left panel.** Explain tomorrow’s workload and suggest purchases the team can afford. Start with the sled. On the final night, include a way to prepare for the fight.
- **Right panel.** Show the highlighted design’s effect, price and requirements. For a physical item, show what the crew will need to craft it at the Workbench.
- **Shared decision.** Keep the bank and each elf’s ready state visible. A purchase or refund changes everybody’s view and clears ready votes. [Ready for dawn](../santa-survivor.md#spending-together) commits the crew’s choices when everyone agrees.

[Art direction](../README.md#art-direction) · [Cabin and workshop](workshop-layouts/detached/README.md)
