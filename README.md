# Santa Survivor

Two to six elves share one workshop on December 20–24. Make the toys on the board, wrap them, then put them under the fir before the bell. Miss a line and it comes back tomorrow. On Christmas Eve, either the crew goes on vacation or Santa comes to collect.

[Play locally](http://127.0.0.1:4191/) · [Christmas Eve gameplay](evidence/full/review/christmas-eve.mp4) · [Timber Run](evidence/full/review/timber-run.mp4) · [Offline gallery](evidence/full/review/index.html) · [Daily logs](evidence/full/review/index.html#catchup/log/5/110) · [Verification and captures](evidence/full/README.md) · [Tuning and balance](docs/simulation.md) · [First-session observation sheet](docs/playtest.md)

![Four elves in the upgraded workshop](evidence/full/scenes/upgraded.png)

## Start a room

Use Node 24, pnpm 10.34.10 and desktop browsers with WebGL 2, a keyboard and a mouse. All runtime assets are in this repository. From the project directory run

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

1. Open [the yard](http://127.0.0.1:4191/) once. Each visit to the root creates a **new** private room.
2. Click **Invite**. Copy the selected address manually if the browser blocks clipboard access. Open the whole address, including the `#` and room ID, in each friend's browser or separate profile on this computer.
3. Wait for everyone to appear in the roster. Each loaded elf clicks **Ready**. Two to six can start. Empty seats never vote. Keep the link to invite replacements.

The server listens on loopback only. No tunnel or public service starts. The client derives the WebSocket address from the page origin and supports HTTP/WS and HTTPS/WSS. A loopback invite works on the server computer. Use `PORT=4192 pnpm start` and set the same `PORT` for tests if 4191 is taken. `pnpm dev` builds once and starts. Builds go into `dist-game/`, separate from the foundation on 4189 and prototype on 4188.

Allow about **53 minutes** for five nine-minute shifts with two minutes per night, plus any siege. Talk as long as you need at the Snowflake. Daylight keeps running while you browse a station or map.

## The first parcel

* Follow the wood cue in the courtyard. Tap **E** twice at the starter logs. Take the load to the chest at the left end of the deck and press **E**. Each wooden car costs two logs. Gather more while the mill works.
* Stand at the glowing **Magic Mill**, open **Tab**, choose the quantity and queue wooden cars. An empty bench bay on day one is normal. A lit chimney signals a toy waiting in the chute.
* With empty hands, use **E** to take one loose toy. Carry it right to the wrapping table. **E** folds basic paper. Stay for the parcel, take it to the big fir and press **E** when the preview shows the right order. Only a staged parcel counts.
* Check **M** before the bell. A match fills today's line first, then the oldest matching debt. Anything else is extra. Finishing early leaves daylight for gathering and extra deliveries. The starter patches close after day one.
* At night, inspect the shipment. Each new toy earns one point at the chute. Extras and fancy or ribbon deliveries earn a point each. Day one adds one even if empty. Click a Snowflake node to see its effect, price and dependencies. Spend the shared bank, undo tonight's purchases in reverse dependency order, then all click Ready. Any edit clears the votes. Score stays earned.
* **Axe** always costs one point. Your first eleven other designs use base prices. The next six add six points each and the last six add 24 each. The window shows the full price. If two purchases cross a price change, review the new quote before buying. Undo restores the exact amount.
* Axe installs the Workbench. Bring two sticks and one stone to stock, then craft an axe there. Unlocking a design teaches the recipe. Each elf still needs a physical tool. Gather fallen wood by hand if you skip Axe.

## Controls

| Input | Use |
| --- | --- |
| WASD, Space | Move relative to the camera, jump with your load |
| Drag, click, Esc | Drag to look, click the canvas to capture the mouse, Esc to release or close |
| E | Revive first, otherwise use the action shown at your target. Gather, unload, take, wrap, deliver or place |
| Tab | Open the nearby station, even with an item ready in the chute. Choose paper at the wrapping table |
| 1, 2, 3 | Stow, equip or swap a tool or weapon. A free belt slot makes room for an axe or pickaxe after a stroke |
| X | Drop the visible item or whole bundle. A loose kit stays inert |
| F, R | Slap or fight at close range, snatch from a carrier with empty hands |
| Q | Lift a standing friend, set the stack down or climb down. Build a stack of up to six |
| G, V | Push a sled with empty hands, ride it, repeat to leave. Steer with WASD. E loads or takes cargo and unloads at the chest |
| Captured left click or C | Aim and fire, swing a weapon, help the current mill job with a matching tool or snip at the table. Press once per stroke |
| M, J | View map, stock and orders, pin a destination, toggle or clear guidance |
| H, N | Open help, toggle sound. Effects unlock on a user gesture |

Head west for Holly Hollow and the Split Crown mine, or pass the cabin for the two uphill shortcuts. Timber Run is on the ridge. For high pinecones, use **Q** to lift a friend in Holly Hollow. The red bows on a tall spruce at Timber Run mark optional branches for stacks of three to six. Pick from the top with **E**. Climb down for supplies on the ground. Follow red cloth home. Dusk begins with **3:00** left. Only then can you collect wild wisps at Wisp Fen through the east gate. Bank any spares in the chest. Each console uses one. Watch for pursuing animals even after the star lights.

The camera rises when you carry a defense or sled kit. Turn to aim the preview, then press **E** to place it. A blocked placement keeps the item. A damaged barricade or turret shows its remaining health nearby. A sprung trap shows when it will reset. Watch for red ground warnings. An exclamation mark at the aim ring and an amber name tag warn when someone could take friendly fire. The grenade’s dashed circle shows where it would explode. Cover can block a shot or bring a blast closer. Barrels can set off other barrels. A fallen elf can crawl. A friend can revive them to half health. If all fall, the shift closes early.

Clear every obligation by the final cutoff to earn **Vacation**. Any remaining shortfall brings a siege. Drive Santa down to the marked retreat threshold for **Freedom**. If everyone falls together in the fight, the crew suffers **Defeat**. All connected players can vote to start over together in the same room.

### If someone loses connection

The server drops their visible load, releases riders and stacks, and clears their vote. Their seat and belt are reserved for 60 seconds. The client retries automatically. A refresh in the same tab can use the saved session token. After expiry the belt drops too and the seat opens. If the only standing elf loses connection, the others can crawl and wait for that elf to return. The bell keeps its deadline. If the reservation expires with everyone still down, the shift ends early or the crew loses the siege. Unplugging one player leaves the workshop, jobs, clock, score and debts intact. A solo survivor can continue an existing run. Starting a new one requires two. Rooms live in server memory. A full server restart or expiry of an empty room ends the run. An expired link or full room gives a visible message.

## Code map

* [Game rules](src/game/) run directly in TypeScript without a browser, socket or renderer. [Rules](src/game/rules.ts), [recipes](src/game/recipes.ts) and [designs](src/game/designs.ts) hold timings, inputs, prices and the dependency graph. [Planner](src/game/planner.ts) budgets combined lines, debts, inventory, travel and production at dawn. [Simulation notes](docs/simulation.md) explain the defaults, exceptions and measured limits.
* [Workshop](src/workshop.ts) hosts one private Colyseus room per crew at 30 Hz. The room checks message sequence and phase through [Shift](src/game/shift.ts). [Frames](src/wire.ts) send changed fields and poses between full snapshots. Each new phase or roster change starts with a snapshot. The next snapshot goes out on the first tick at or beyond four seconds. Clients with queued writes over 128 KiB skip deltas until a full resync. [Prediction](src/client/prediction.ts) reconciles local movement and smooths the other elves.
* Follow one action from [keyboard or pointer](src/main.ts) through [target selection](src/game/interaction.ts) to [delivery](src/game/orders.ts). Both views receive the same tagged parcel and matching line. [Day HUD](src/client/day.ts), [guide](src/client/guide.ts), [tally](src/client/tally.ts) and [scene](src/scene.ts) read these authoritative results.
* [Terrain](src/game/terrain.ts) and [yard](src/game/yard.ts) establish the paths, elevation, resources and collisions used by elves, sleds and scenery. [Camera](src/camera.ts), [rigs](src/elf.ts), [mill](src/factory.ts) and [endings](src/endings.ts) animate the crew and equipment in WebGL 2.

## Test a build

Run `pnpm test`, `pnpm test:race`, `pnpm test:seats`, `pnpm test:stream`, `pnpm test:balance` and `pnpm validate` without the game running or alongside it. Run the race and seat checks sequentially as they each start a room on 4194. The seat check waits a minute for a real reservation to expire. Then it disconnects the entire group and verifies all six can reconnect. The stream check reconstructs each update for two simulated six-player runs in one room. The balance script is a seeded simulation. Results go to `evidence/full/`.

With the built game running, `pnpm test:release` makes a separate copy of the sources in `.work/`, installs dependencies from the local pnpm cache using the frozen lockfile, builds again and checks every served file against both builds. It includes the optional graphics check if built. The [release manifest](evidence/full/checks/release.json) lists file sizes and hashes. This check requires an initial `pnpm install --frozen-lockfile` on the same machine.

For the browser tests, install Chromium with `pnpm exec playwright install chromium` and have Xvfb, xauth and the Chromium system libraries available. Use the built game and leave `pnpm start` running in another terminal. Tests use separate Playwright browser contexts. Run suites in sequence. The fixture server is isolated on 4195, or 4395 for HUD. Override its port with `TEST_PORT`.

| Command | What it checks |
| --- | --- |
| `pnpm test:browser` | Real invite, opening delivery, contested parcel, audio, orbits and lift |
| `pnpm test:relay` | Three players start, two join while a loose car lies at the roots. Follow its guide and tag through wrapping, a slap, recovery, a deliberate drop and delivery |
| `pnpm test:controls` · `pnpm test:crew` · `pnpm test:graphics` | Pointer and keyboard, clipboard fallback, connection recovery, four and six seats, seventh refusal, expired invite and software/WebGL fallback |
| `pnpm test:latency` | Two browsers, real invite and first handoff with 32–48 ms synthetic delay each way, then a movement timeout during a 1.4 s stall |
| `pnpm test:context` | Force a WebGL interruption in one of two browsers, restore the view, then try reloading and recovering a dropped load |
| `NIGHT_MS=120000 pnpm test:campaign` | Five normal shifts in two browsers with an ordinary shared vote, through Vacation and replay |
| `NIGHT_MS=120000 pnpm test:recovery` | Empty day one, hand-crafted axe, three makeups, voting refresh, withheld robot and full unarmed siege |
| `NIGHT_MS=120000 pnpm test:catchup` | Set aside a ribbon robot and a wisp. Use both on Christmas Eve and settle the old debt |
| `PROFILE_CLIENTS=1 NIGHT_MS=120000 pnpm test:quartet` | Four players, traps, three bows and a shotgun. Bank wisps, leave a robot owing, return with a wolf, spend the valley’s last log on a barricade and fight |
| `PROFILE_CLIENTS=1 NIGHT_MS=120000 pnpm test:holiday` | A fresh four-player run with the same purchases. Pay for the overdue robot, deliver the last console and reach the beach |
| `NIGHT_MS=120000 pnpm test:party` | All five dates in six browsers. Delay Axe, share a full sled, leave one toy unfinished and watch three placed defenses |
| `pnpm test:landmarks` | Gather from all four regions in three browsers, including high pinecones with a lift |
| `pnpm test:hud` · `pnpm test:corners` · `pnpm test:framing` · `pnpm test:edges` | Fixture interaction, fits, cutaways, camera and visibility in the yard and at the valley boundary |
| `pnpm test:scenes` | Fixtures for the empty first day, upgraded workshop, endings and replays across crew sizes |
| `pnpm test:trails` · `pnpm test:rescue` | Fixture routes in both directions, loaded returns, dusk console, wolf and rescue at the chute |
| `pnpm test:aim` | Both sides of the shotgun spread, a barrel hit, a grenade throw near friends, a clear throw and the cabin wall |
| `pnpm test:field` | Fixture weapons, defenses, friendly fire, barrel, crawl, revive, sled and stack |
| `pnpm test:christmas` | Two four-browser late-shift fixtures. Spend the last log on a robot or a barricade, recover and deliver the console, then live with the outcome |
| `pnpm test:skirmish` | A fixture reaches the shortfall, then the crew fights at actual speed. Replay and try waiting |
| `pnpm test:perf` · `pnpm test:regions` · `pnpm test:panel` | Warmed frame intervals in a moving six-elf crew and siege, four trail checks, graphics panel |

The six full campaigns use the regular server. `NIGHT_MS` delays the last Ready vote to the specified elapsed time after the bell. Omit it for faster voting. It cannot change the shift clock. For a four- or six-player playthrough, set `PROFILE_CLIENTS=1` to sample each Chromium client after garbage collection at each dawn and again on replay. These optional measurements exclude GPU memory. Test-only clock and setup methods live in [fixture.ts](tests/fixture.ts) and never run on the game server.

Reports and unaltered browser images default to `evidence/full/<suite>/`. To preserve a run use a **different** output folder for each suite, such as `EVIDENCE_DIR=.work/second/yard pnpm test:browser`. The earlier [Phase 1 evidence](evidence/phase1/README.md) documents the two-player prototype and the old parity test at `playable-prototype`. That test deliberately compared One Shift rules and is retired from the current checks.

### Review gameplay

Install FFmpeg with libx264 and AAC support for video and motion review.

```sh
CAPTURE_MOTION=1 pnpm test:browser
pnpm review:motion
pnpm test:descent
pnpm review:descent
pnpm test:film
pnpm review:film
pnpm review
```

The first pair saves full opening WebMs and stride, handoff and lift strips. The descent pair records two browsers in `.work/timber/` and exports [the continuous sled ride](evidence/full/review/timber-run.mp4) from Red’s point of view. The film test records fresh four-player audio and video in `.work/recordings/`. The film review cuts the two choices at normal speed, retaining each camera's game mix. The last command builds the [offline viewer](evidence/full/review/index.html) and still comparison sheets after the relevant suites. It can use the supplied design tree at `../docs` or a `DESIGN_DIR` override. Without that tree it skips sheets requiring references. Pass `REVIEW_PARTIAL=1` to skip any missing gameplay frames. The game and its tests run independently of these external studies.

In a full campaign, click **Daily log**. Each row is one nine-minute shift. Select a date or a mark on the timeline to see the order, carryover, dawn stock, exact parcel tags, packaging, night purchases and unspent bank. Change campaigns with the log open to compare the same date.

Run `pnpm test:gallery` in Playwright Chromium to check video seeking, daily logs, keyboard controls and layout from the local HTML file. Run `pnpm verify:evidence` to check the supplied record offline. This reads the complete set of reports, checks campaign ledgers against the parcel tags, verifies replay and performance statistics, checks the local asset hashes and follows links to the original images. It expects the full gallery with the design comparisons and all six campaigns with two-minute votes. Direct partial, experimental or faster runs to another directory to preserve that set.

### Check graphics

The launchers use GPU-PV on supported WSL systems. Set `GPU_MODE=gpu` to require it, or `GPU_MODE=cpu` to exercise software rendering. A dismissible warning identifies known software renderers. In Chrome, check `chrome://settings/system`, enable graphics acceleration and relaunch between sessions. If WebGL 2 fails to start, follow the recovery prompt and reload. If the browser loses its 3D context during play, movement stops. The clock continues. A restored view keeps the session and clears local footprints. If the view stays frozen, the recovery panel offers to reload this tab. Your held bundle will drop in place.

Run `pnpm build:check` **after** the normal build to add [the optional frame check](http://127.0.0.1:4191/check/) to the same server. A normal rebuild removes it. It creates a separate room, measures full and half drawing-buffer dimensions for the same view, restores resolution and offers a copyable local report. FPS counts rendering callbacks. The gap readings compare server updates with their arrival in this tab. For comparable frame tests, close other game tabs and let video recording finish first.

### Rebuild assets

The supplied GLBs, paint texture and cached WAVs are ready to play. To regenerate them, put Blender 4.5 LTS and Python 3 on your path, then run

```sh
pnpm art
pnpm art:audio
pnpm validate
pnpm build
```

[The art script](scripts/art.sh) runs background Blender with a private configuration, packs each of eight models with Meshopt, then decodes and validates them. To rebuild a single file run e.g. `bash scripts/art.sh shore`. [Foley](art/foley.py) edits the fifteen new local stereo Sound sources and keeps the five foundation effects. See [credits and licenses](THIRD_PARTY.md) and [asset checksums](evidence/full/checks/assets.sha256).
