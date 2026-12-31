# Santa Survivor · Frost on Glass

[Slumber](../santa-survivor.md#the-snowflake) takes place in the cabin between shifts. A six-armed snowflake on the window shows the designs the crew can learn together.

![Sleeping elves and warm lanterns frame a moonlit window in the cabin.](../art-direction/04-the-longest-night/workshop-research/00-cabin.png)

Keep the first two beds on either side of the glass, with the pillows against the gable. The book and candle on the nightstands frame the frosted window. Keep all six branches of the snowflake over the snow and aurora.

## The 3D room

![Slumber with two elves, the cabin window and the live upgrade tree.](dream-cabin.webp)

Run `bash scripts/art.sh cabin` to rebuild the [room and furniture](../../art/loft.py) or to refresh the sleepers after a change to the [character lab](../characters.md). The [exporter](../../art/sleepers.mjs) holds all ten default heads in a blink. [Blender](../../art/cabin.py) tapers the jaw and brings the nose tip forward slightly so the profile stays clear from the cabin camera. It also fits the nightcaps, tucks the braids behind the quilt and bakes the contact shadows.

[The cabin scene](../../src/cabin.ts) has two cameras. During play the [raised camera](../../src/camera.ts) follows the elf along and across the runner. It stops at the entrance so the elf can walk out of view. On the porch the elf faces down the steps with the wreath behind them. During Slumber, the camera frames the two beds by the window.

Both views use the same [bed assignments and footprints](../../src/game/interior.ts). Seat numbers alternate left and right from the window toward the door. A quilt, stocking and nightcap take their color from the elf’s outfit. Vacant beds and stockings are grey. Equipped trophies replace the nightcaps. Custom faces and baked heads share one pose, scaled independently of the mattress. A vertex weight lifts the quilt, embroidery and resting hands with each breath while the pillow and head stay still.

The low shelf above the chest keeps its books and candle below the order panel. The cast-iron stove stands on a tiled hearth beside the second bed. The chest is decorative. The crew stores its shared supplies at the workshop.

During play the [windows](../../src/cabin-windows.ts) follow the valley clock and weather. Slumber dims the room to 12% of its usual ambient light. Candlelight and the cool glow of the window pick out the sleeping faces. Outside, snow falls among the valley spruces beneath a clear aurora. The glass follows the snowflake’s screen size, with a higher sill in portrait mode. Reduced motion holds the Slumber camera, sleepers, candles and sky still.

Run `pnpm build` first. Use `pnpm test:cabin` to check all ten beds, automatic exit, portrait controls and shared bedtime. Run `pnpm test:dream` to capture the screen with two players and check the motion preference, voting and return to dawn.

## Reading the window

![Frost on Glass concept showing the snowflake over the window, a highlighted branch and a design panel.](frost-on-glass.png)

Use the artwork for the placement of the window, the glow along a branch and the outline around the selected design. The [unlock inventory](../santa-survivor.md#unlock-inventory) lists the names, base prices and requirements. The room’s [upgrade cost setting](../difficulty-tuning.md#what-changes-when) determines the prices shown on the window.

- **Center.** Read clockwise from the top through Wrapping, Toys, Tools, Weapons, Defenses and Mobility. The legend has three states, **Available**, **Proposed** and **Unlocked**.
- **Left panel.** Explain tomorrow’s workload and suggest purchases the team can afford. Recommend Nimbleness first, then Sled. On the final night, include a way to prepare for the fight.
- **Right panel.** Show the highlighted design’s effect, price and requirements. For a physical item, show what the crew will need to craft it at the Workbench.
- **Shared decision.** Keep the bank and each elf’s ready state visible. A purchase or refund updates everybody’s view and preserves ready votes. [Ready for dawn](../santa-survivor.md#spending-together) commits the choices once everyone agrees or the last teammate’s five-second countdown runs out.

[Art direction](../README.md#art-direction) · [Cabin and workshop](workshop-layouts/detached/README.md)
