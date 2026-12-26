# Santa Survivor build checklist

## Checkpoints

- [x] `8cd8ee5` completed the five-day game. Read the full brief and specification, ran the foundation, built the invite, workshop, upgrades, valley and siege, then compared the views with the designs. Six production runs reached all three endings and replay.
- [x] `466ab28` saved the first feedback pass and gameplay trailer before the next edits. It includes open invitations, winter recordings, a responsive score, two powder barrels, snow stains, the crowned bear, a horned Santa with three attacks, a faster tally and Dream Upgrades.
- [x] `5387317` saved the six-minute build with a working mill, accessible weapon controls, harder wolves, a faster sled, visible snowshoes, branch-only pinecones, and the optional flock on Timber Run.
- [x] `89263a1` saved the five-minute build immediately before changing any tree. That checkpoint keeps the former landmarks and their original placement.
- [x] `cdd718b` saved the five-minute game with ten harvestable trees, movable barrels, late invites, night combat and the full gallery. The game’s Cloudflare tunnel was stopped before saving this checkpoint.

## Current build

- [x] Start with the Workbench and axe recipe. Explain the difference between small trees and big oaks, show both ways to supply the mill and recommend the sled on the first night.
- [x] Guide every elf through the entire first day, including late arrivals. Congratulate the crew once when the actual order is full. Offer extra deliveries and help with gathering for tomorrow.
- [x] Share bundles at the mill until each paid job starts. Pick up the emerging toy on the first visible frame. Test two simultaneous grabs, a full belt, and overflow from the Workbench.
- [x] Animate four finishes around all five toys. Verify the wrapping rustle from two listeners, independent mute, snipping, delivery and interruptions.
- [x] Share the lobby difficulty, scale orders and enemies, require a day-three pine bird when feasible, shorten the wolf bite and increase the chance of a bear on the last two days.
- [x] End a team knockdown before the bell. Keep the camera on the fallen crew, preserve the score, test distant teammates and start again in the same room.
- [x] Check 214 rules and presentation tests, 90 full simulations, 15 unarmed fights, 45,000 order forecasts, 192 storm routes, 64 art and sound files and 154 served files.

See [the workshop playtest](evidence/workshop/README.md) for current browser runs and performance.

## Earlier build at `cdd718b`

- [x] Keep the selected paper per elf and let X dismiss the top menu without dropping anything. Test a second parcel, another elf, replay and recovery of pointer lock.
- [x] Use four minutes of daylight plus one minute of dusk. Warn about missing wisps before dusk. Require more basic deliveries from day three while a toy family stays locked and preview the change on a vote or undo.
- [x] Add two wolves at dusk from day three with a chance of a pair. Keep bites unmarked. Give all three of Santa’s attacks a one-hit knockdown and halve their timing.
- [x] Keep fallen enemies until dawn or replay, including for late arrivals. Place two barrels at Split Crown in addition to the two in the yard. Verify a shared carry, drop, pickup, placement and chain reaction.
- [x] Replace high, bare scenery trunks with low firs. Remove the colored marks and branch stubs from timber. Check both sides of the sign, the view from the mill, all ten axe prompts and the final stump on two clients.
- [x] Pass 187 rules and model tests, including the shipped trees and fallen guards. Rebuild the assets from source and verify all 148 served files against an independent install.
- [x] Run 30 controlled campaigns, 20 matched design comparisons, 15,000 order evaluations and 192 storm routes. Inspect [the measurements](docs/simulation.md).
- [x] Verify live invite changes, the six five-day campaigns and all three endings with replay.
- [x] Check frame times, review the full gallery and verify the original trailer remains intact.

The [human playtest](docs/playtest.md) remains open for a new crew to attempt an unaided delivery and decide whether to replay.

[Phase 1](evidence/phase1/README.md) is preserved. See the [earlier playtest record](evidence/full/README.md) for measurements. The prototype and foundation use 4188 and 4189. The current build uses its own output directory and [port 4191](http://127.0.0.1:4191/).
