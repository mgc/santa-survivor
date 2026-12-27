# Santa Survivor · Automerge co-op

[Documentation and art direction](docs/README.md) · [Game specification](docs/santa-survivor.md) · [Implementation specification](docs/santa-survivor-implementation.md)

## Deploy to a static host or CDN

Use Node 24 and pnpm 10.34.10. For a host that builds from Git, set the build command to `pnpm build:static` and the publish directory to **`dist`**. To build locally, run

```sh
pnpm install --frozen-lockfile
pnpm build:static
```

Publish the **contents of `dist/`** or use `santa-survivor.zip` with a host that extracts uploads. The same files work at the site root or a directory such as `/games/santa/`. Serve `index.html` as the directory index and redirect directory URLs to a trailing slash. Room IDs live in the URL fragment so no routing rules are needed.

- Use HTTPS. Serve `.wasm` as `application/wasm`, `.js` as `text/javascript` and `.webmanifest` as `application/manifest+json`. Enable Brotli or gzip for JavaScript, CSS and WebAssembly.
- Cache hashed files in `assets/` as immutable. Revalidate `index.html` and unversioned files, including models, images and sounds.
- Browsers connect directly to the [public Subduction relay](https://automerge.org/docs/tutorial/network-sync/) by default. If you set a Content Security Policy, allow `wss://subduction.sync.inkandswitch.com` in `connect-src`, same-origin workers and WebAssembly execution. The public service is experimental. For production, set `VITE_SYNC_URL` to your own `wss://` Subduction relay **before building**.

Run `pnpm preview:static` to [preview the build locally](http://127.0.0.1:4211/). With Playwright Chromium installed, `pnpm test:static` rebuilds the ZIP and checks the campaign, practice, installability and offline retry at two mount paths using a temporary local relay.

### Publish to Cloudflare Workers

Run `pnpm run deploy:worker` from this directory to rebuild and publish the current working tree, including uncommitted changes, to [Santa Survivor](https://santa-survivor.mgcrocker.workers.dev/). Wrangler uploads only `dist/`. The account and Worker name are in `wrangler.jsonc`. No Git push is needed.

- To check the build and Wrangler configuration without publishing, run `pnpm run deploy:worker --dry-run`.
- On a new machine or after logging out, run `pnpm exec wrangler login --device --scopes account:read user:read workers_scripts:write` and authorize in Cloudflare. Run `pnpm exec wrangler deployments list` to check access.
- After publishing, open the [campaign](https://santa-survivor.mgcrocker.workers.dev/) or [practice room](https://santa-survivor.mgcrocker.workers.dev/?practice) and press **I** to share the room.

## Combat practice

Run `pnpm wolf` and open the [practice room](http://127.0.0.1:4210/?practice). Play solo or press **I** to invite a friend. Click a tab or use **← / →** to choose the shared encounter. Choose your gear by clicking a button or pressing **1** Axe, **2** Sword, **3** Candy cane, **4** Mittens, **5** Bow, **6** Shotgun, **7** Grenade or **8** Pickaxe. **Enter** starts or retries the fight. **R** returns everyone to the menu, keeping each player's selection. A spent grenade leaves you in mittens until you retry.

| Encounter | What to watch for |
| --- | --- |
| Wolf | Watch the eyes and shoulders. A late parry gives the axe time to counter. Nine mitten hits will finish a fresh wolf. |
| Bear | Watch both front paws. Two bites can down you. Mittens deal just 2 damage per slap. The next wind-up gets shorter at half health. |
| Minion | Watch the raised arm. The swing lands in 480 ms. Turn it aside, or land two slaps together to interrupt it. |
| Crows | Score three points at Timber Run. Shoot a crow with a bow or shotgun, or avoid a dive by dodging, jumping, turning or guarding. |
| Santa | Deal 1,080 damage with 20 shotgun hits, 40 arrows or a mix of attacks. Evade or parry his sweep, jump the stomp and run out of the coal mark. Practice isolates the boss. The campaign keeps the full siege and reinforcements. |

Move with **WASD** and aim with the mouse. **Click** or press **C** to attack. Tap **F** to slap. A slightly early tap queues one follow-up against the same enemy. Mittens repeat every 540 ms and the candy cane every 420 ms. Damage sticks when you retreat. Slaps from two different players less than 520 ms apart interrupt wolves and tin guards. Spread out so you don't hit a friend. **E** revives a fallen teammate.

Tap **Shift** to dodge along your movement direction or backward from rest. **Right-click** with a melee weapon to guard for 600 ms. Face the attacker and time the guard just before contact to parry. Strike while the target is exposed for bonus damage. See the [combat notes and playtest prompts](docs/wolf-combat.md) for the timing and balance checks.

## Campaign

Two to six elves share one workshop on December 20–24. Make the toys on the board, wrap them, then put them under the fir before the bell. Miss a line and it comes back tomorrow. On Christmas Eve, either the crew goes on vacation or Santa comes to collect.

[Play locally](http://127.0.0.1:4210/) · [Latest playtest](evidence/workshop/README.md) · [Gameplay trailer](evidence/full/review/santa-survivor-trailer.mp4) · [Winter in the yard · 2-player video with sound](evidence/full/review/winter-in-the-yard.mp4) · [Christmas Eve gameplay](evidence/full/review/christmas-eve.mp4) · [Timber Run](evidence/full/review/timber-run.mp4) · [Offline gallery](evidence/full/review/index.html) · [Daily logs](evidence/full/review/index.html#holiday/log/5) · [Verification and captures](evidence/full/README.md) · [Tuning and balance](docs/simulation.md)

![Four elves in the upgraded workshop](evidence/full/scenes/upgraded.png)

## Start a room

Use Node 24, pnpm 10.34.10 and desktop browsers with WebGL 2, a keyboard and a mouse. All runtime assets are in this repository. From the project directory run

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

1. Open [the yard](http://127.0.0.1:4210/) once. Each visit to the root creates a **new** room.
2. Click **Invite** or press **I**. Copy the selected address manually if the browser blocks clipboard access. Open the whole address, including the `#` and room ID, in each friend's browser or separate profile on this computer.
3. Choose a team difficulty. Everyone sees the same setting, and changing it clears ready marks. Easy is the default. A replay keeps your selection.
4. When at least two elves appear, each one clicks **Ready**. Up to six can play. Empty seats never vote.

The same link works throughout the game. Friends can drop in on a working shift, join a decision in Dream Upgrades, help in the siege or vote for a replay. Use **I** to copy it again. Orders, wildlife and Santa’s strength use the number of elves at dawn. They adapt next morning. At six occupied or reserved seats a visitor can wait and retry with the same link.

The default build connects directly to the [public Automerge community relay](https://automerge.org/docs/tutorial/network-sync/) at `wss://subduction.sync.inkandswitch.com`. It is an experimental service for development and demos. Shared documents can persist on the relay. Keep sensitive information out of rooms.

`pnpm start` serves the static build on loopback port 4210. `pnpm dev` rebuilds before starting. If using port forwarding, forward only the website port. No local WebSocket port is required. To play across computers, each browser needs access to the website and the public relay. If the players have different local site addresses, open the same room by copying the invite's hash fragment onto each player's own site URL.

### Install Santa Survivor

Click the **ⓘ** beside **Controls** in the waiting room to see the build, source code and recent changes. Choose **Install Santa Survivor** there when offered, or use your browser’s install menu.

The app requests fullscreen at launch. If it opens in a window, press **L**. Launching the app starts a fresh room. Use the original invite to rejoin friends, or the **Combat practice** shortcut for a drill. Both modes need a connection. If you launch offline, reconnect and select **Try again** to reopen the same address.

### Using a different relay

Override `VITE_SYNC_URL` **at build time** to use another Subduction endpoint. For a local-only session, run `pnpm sync` in a separate terminal, then run `VITE_SYNC_URL=ws://127.0.0.1:4199 pnpm dev` on the same computer as your browsers. The local helper stores documents in RAM until it exits.

For a [static deployment](#deploy-to-a-static-host-or-cdn), use a secure WebSocket endpoint. The relay must support document sync and ephemeral messages. Its service name must match its WebSocket host, including a non-default port.

A room link contains its document ID. Anyone with the ID and relay access can modify shared state. Use it with trusted players. Each tab remembers only its seat ID in session storage. The site only serves static files. Peers exchange the document and live updates through the relay.

Allow about **33 minutes** for five shifts with two minutes between each pair of days, plus any siege. Each shift has four minutes of daylight and a final minute of dusk. Take as long as you need on **Dream Upgrades**. Daylight keeps running while you browse a station or map.

## Choose a difficulty

| Level | Opening cars for two | Daily base goal | Extra enemies at dusk and at the start of the siege | Enemy speed | Enemy damage |
| --- | ---: | --- | ---: | ---: | ---: |
| Easy | 3 | Standard | 0 | Standard | Standard |
| Medium | 4 | +12.5% | 1 | +8% | +20% |
| Hard | 5 | +25%, at least two more | 2 | +16% | +40% |

Goal increases round up. The planner checks whether the crew can make the order with its remaining time and supplies. Hard also leaves less time for mistakes. A wolf can down a healthy elf with two bites on Hard.

## The first parcel

* Every elf gets the guide for all of day one, including anyone who joins late. Press **J** to hide it or bring it back. On day two, a one-time marker points out the Workbench. Reach the bench or press **J** to clear it. From then on, **J** turns the guide on or off. Follow the wood marker in the courtyard. Tap **E** twice at the starter logs. Take the load to the chest at the left end of the deck and press **E**. Each wooden car costs two logs. Gather more while the mill works.
* Stand at the glowing **Magic Mill**, open **Tab**, choose the quantity and queue wooden cars. You can also carry supplies straight to the mill. When each toy starts, it uses what you and nearby teammates are holding first, then takes the rest from the chest. A waiting job can start as soon as a carrier arrives. Listen for a steady whirr and the ticking of gears. They speed up with a helper’s saw. A lit chimney signals a toy waiting in the chute.
* Use **E** as soon as the toy starts coming out of the mill. A held tool moves to the belt or drops beside you if all three slots are full. Carry it right to the wrapping table. Use **Tab** to choose paper, even before you bring a toy. With a toy in hand the choice starts wrapping immediately. When you unlock new paper, **E** uses it automatically for everyone. Each elf can choose a different finish with **Tab** until the next paper upgrade. Watch and listen for the paper folding around the toy. Stay for the parcel, take it to the big fir and press **E** when the preview shows the right order. Only a staged parcel counts.
* Check **M** before the bell. A match fills today's line first, then the oldest matching debt. Anything else is extra. When the crew fills the first order, a ribbon congratulates everyone. Keep making gifts for extra points or gather supplies for tomorrow. The starter piles disappear after day one. Supplies in the shared chest stay put.
* At night, inspect the shipment. Each new toy earns one point at the chute. Extras and fancy or ribbon deliveries earn a point each. Day one adds one even if empty. In **Dream Upgrades**, click a node on the snowflake to see its effect, price and dependencies. Spend the shared bank, undo tonight's purchases in reverse dependency order, then all click Ready. Any edit clears the votes. Score stays earned.
* The first eleven paid designs use base prices. The next six add six points each and the last six add 24 each. The window shows the full price. If two purchases cross a price change, review the new quote before buying. Undo restores the exact amount.
* The **Workbench** and **axe** recipe are available at the start. Bring two sticks and one stone straight to the bench to make an axe. The bench uses your bundle first, then nearby elves’ bundles, then chest stock. You need enough for the whole batch. If your hands are free after crafting, you take the first item. Any other gear lands beside the bench. On the first night, the game suggests a sled for two points. Build it using three wood and one stick.
* The third day calls for at least one **pine bird**. Carry two sticks and a pinecone to the mill. Have a friend lift you with **Q** so you can pick the cone with **E**.
* Starting on day three, each toy family still locked adds two basic deliveries to the morning plan. For a pair on Easy on day three, the starting targets are ten with neither design, eight with one, or six with both. Review the next target while voting. Old debts, available supplies and time can change the final list.

## Controls

### Left-handed numpad

Open **Controls** in the lobby or press **H** and switch on **Left-handed numpad**. This browser remembers your choice. You can leave Num Lock on or off. Use the mouse as usual and the physical keypad for these actions.

| Keypad | Action |
| --- | --- |
| 5, 1, 2, 3 | Move forward, left, back, right |
| 6, Enter | Interact, open a station |
| 0, 4 | Jump, dodge |
| Decimal | Drop an item or close a menu |
| 7, 8, 9 | Select one of three belt slots |
| +, − | Slap, lift or lower a friend |
| /, * | Push or ride a sled, repeat to leave |

On the separate arrow keys, **←** attacks, **→** snatches, **↑** opens the map and **↓** toggles guidance. **C**, **M** and **J** also work. In combat practice, choose a weapon with **Num 1–8** and start with **Num Enter**. Movement and combat keys take over during the fight.

### Standard keyboard and mouse

| Input | Use |
| --- | --- |
| WASD, Space | Move relative to the camera, jump with your load |
| Drag, click, Esc | Drag to look, click to capture the mouse, Esc to release browser capture |
| E | Revive first, otherwise use the action shown at your target. Gather, unload, take, wrap, deliver or place |
| Tab | Open the nearby station, even with an item ready in the chute. Choose paper at the wrapping table |
| 1, 2, 3 | Stow, equip or swap a tool or weapon. Picking up an item automatically stows the held tool or leaves it on the ground if the belt is full |
| X | Close the open menu and resume your previous look mode. In the yard, drop the visible item or whole bundle |
| F, R | Slap or fight at close range, snatch from a carrier |
| Right-click, Shift | Guard with a melee weapon or dodge when enemies are close. An overhead guard can turn aside a crow from any direction |
| Q | Lift a standing friend, set the stack down or climb down. Build a stack of up to six |
| G, V | G takes or releases the handles with empty hands. V takes or leaves one of two seats. The pusher steers with WASD. When the pusher lets go, the first rider steers. E loads or takes cargo and unloads at the chest |
| Left click or C | Chop or mine, swing at a foe in reach, use a weapon, help the current mill job with a matching tool or snip at the table. Your first click also captures the mouse |
| M, J | View map, stock and orders, pin a destination, toggle or clear guidance |
| I | Copy the current room invite at any point |
| H | Open help, fullscreen and audio settings |
| L | Toggle fullscreen in the lobby, campaign or practice. You can also click **Fullscreen** in Controls. |
| N, K | Toggle all audio with N or only the score with K. Each browser remembers its own settings |

The lobby plays quiet music over forest sounds. If your browser pauses audio, click **Enable sound** or press a key. A bell marks a new arrival and a higher note marks a ready vote. Listen for the wolf pack at dusk. Music enters briefly at dawn, rises as the bell approaches, softens during Dream Upgrades and swells with Santa’s attacks. Most of a shift leaves room for the wind, falling snow, bird calls and workshop sounds. See the [field recordings and music credits](THIRD_PARTY.md).

Head west for Holly Hollow and the Split Crown mine, or pass the cabin for the two uphill shortcuts. Timber Run is on the ridge. Look for a big oak with a tall, bare trunk to chop with an axe. Equipping an axe points you to the nearest oak that still has logs. A pickaxe points to the nearest ore vein. Press **J** to clear the marker. Click or press **C** to chop one log at a time or mine one piece of ore. Smaller trees each yield four sticks, one per swing. Your tool stays equipped between swings. Once a piece lands, anyone can press **E** to pick it up. The first pickup stows your tool. You can carry four pieces at once. Sixteen cuts fell an oak. The Christmas tree and trees supporting pinecone branches give sticks but stay standing. All pinecones grow on branches. Pin a two-elf branch on the map at Holly Hollow, either uphill bend or Timber Run. Face another elf with empty hands and press **Q**. The red bows on the tall spruce at Timber Run also mark branches for stacks of three to six. Pick from the top with **E**. Climb down for supplies on the ground. Follow red cloth home. Dusk begins with **1:00** left. Only then can you collect wild wisps at Wisp Fen through the east gate. Leave early for the Fen, gather as dusk falls and bank any spares in the chest. Each console needs one wisp and seven seconds in a standard mill. The morning plan asks for at most one fresh wisp beyond those already available. Watch for pursuing animals even after the star lights.

On days two through four, each morning has an **80% chance** of three crows roosting in the spruces above Timber Run. One arrow or shotgun hit kills a perched or flying crow for the rest of the day. Face the bird to aim. Your weapon tracks its height automatically. Listen for a caw and watch the wings fold. You can dodge, jump, turn sharply or guard. Each swoop can take **15 health** on Easy. There’s no mark on the snow. Head back down the trail to shake them off.

The camera rises when you carry a defense, sled kit or barrel. Turn to aim the preview, then press **E** to place it. A blocked placement keeps the item. There are two barrels in the yard and two at Split Crown. Approach an unlit one on foot and use **E** to move it. **X** drops it at your feet.

A damaged barricade or turret shows its remaining health nearby. A sprung trap shows when it will reset. An exclamation mark at the aim ring and an amber name tag warn when someone could take friendly fire. The grenade arcs toward the dashed circle and explodes on landing. Lead moving targets and leave room for friends to get clear. Cover can block a shot or bring a blast closer.

From day three, two extra wolves roam at dusk. The chance of a bear at Timber Run doubles to 80% on days four and five. Some hunt in pairs. Watch the animals’ shoulders and jaws to anticipate a bite. A wounded elf leaves blood on the snow. A fallen elf can crawl and a friend can revive them to half health. If everyone falls, the run ends immediately in **Defeat**, even on day one. The camera settles on your fallen crew. Only points earned before this shift count. Defeated animals and guards fall where they die. You can walk over them until the next dawn or replay.

Clear every obligation by the final cutoff to earn **Vacation**. Any remaining shortfall brings a siege. Watch the horns and feet. Dodge the arm sweep, jump as the raised boot comes down, and run out of the marked circle when Santa winds up a flaming lump of coal. A barricade can stop a throw. Any of those attacks can drop a healthy elf in one hit. Keep a rescuer clear of the blow. Drive Santa down to the marked retreat threshold for **Freedom**. Bring friends. A pair needs 60 shotgun hits between them, and each extra elf at dawn adds just ten hits. Six elves can drive him back with 100 hits in total. Two arrows equal one shotgun hit against Santa. Other weapons and defenses count toward the same goal. If everyone falls together in the fight, the crew suffers **Defeat**. All connected players can vote to start over together in the same room.

### If someone loses connection

The WebSocket adapter retries automatically. After roughly five seconds without presence updates, the coordinator releases the absent elf’s carried load and holds their belt and seat for 60 seconds. A same-tab reload can reclaim that seat. If the coordinator leaves, the lowest remaining active seat takes over. Live positions come from the last received updates. In-flight attacks and AI choices can change during handoff. The clock keeps running. Starting a fresh campaign still requires two players.

The design favors immediate local actions. Simultaneous hits and stock changes add up, contested tools have one winning owner, and parcels are counted by serial. Multi-step actions such as consuming shared stock while starting two jobs are best effort. Concurrent spending can overdraw supplies. There is no rollback or consensus protocol for network partitions.

## Code map

* [Game rules](src/game/) run directly in TypeScript without a browser, socket or renderer. [Rules](src/game/rules.ts), [recipes](src/game/recipes.ts) and [designs](src/game/designs.ts) hold timings, inputs, prices and the dependency graph. [Planner](src/game/planner.ts) budgets combined lines, debts, inventory, travel and production at dawn. [Simulation notes](docs/simulation.md) explain the defaults, exceptions and measured limits.
* Each [Web Worker](src/coop/worker.ts) runs a [peer](src/coop/peer.ts) that advances its own elf at 30 Hz. The pusher’s worker moves the sled and seats both riders. The first rider’s worker takes over when the handles are free. One elected peer runs wildlife, world timers, the mill, explosives and unoccupied sleds. [Prediction](src/client/prediction.ts) smooths remote players and bridges local worker ticks.
* The [Automerge document](src/coop/state.ts) stores shared game data. Local edits are applied immediately and synchronized through Subduction. [Motion](src/coop/motion.ts) broadcasts changed poses and short-lived effects. Complete poses refresh every 1.5 seconds and on joins. Player and enemy coordinates stay out of document history.
* Follow one action from [keyboard or pointer](src/main.ts) through [target selection](src/game/interaction.ts) to [delivery](src/game/orders.ts). Both views receive the same tagged parcel and matching line. [Day HUD](src/client/day.ts), [guide](src/client/guide.ts), [tally](src/client/tally.ts) and [scene](src/scene.ts) read the local simulation state.
* [Terrain](src/game/terrain.ts) and [yard](src/game/yard.ts) establish the paths, elevation, resources and collisions used by elves, sleds and scenery. [Camera](src/camera.ts), [rigs](src/elf.ts), [mill](src/factory.ts) and [endings](src/endings.ts) animate the crew and equipment in WebGL 2.

## Test a build

Run `pnpm test` for the game rules and Automerge merge tests. Install Chromium with `pnpm exec playwright install chromium` if needed. Then run `pnpm test:coop`. It builds the game and runs the following checks with private, in-memory relays where needed.

* `pnpm test:race` exercises duplicate input, contested pickups, simultaneous spending, stale quotes, refunds, late arrivals, reconnects and rescue.
* `pnpm test:seats` fills all six seats, waits for a real 60-second reservation to expire and checks that players can reclaim their seats after a disconnect.
* `pnpm test:stream` runs two six-player campaigns. It compares shared state after each document change and loads a fresh replica at every phase.
* `node tests/coop.mjs` runs the built workers in Chromium. It covers movement, late joins, coordinator departure, six seats, simultaneous hits, practice reset, shared sled rides and steering handoffs.

For a longer live check, `pnpm test:open-house` plays five full shifts with a changing crew. It takes about 34 minutes. These multiplayer reports default to `.work/`. The seeded balance simulation (`pnpm test:balance`) and asset validation (`pnpm validate`) also run independently of the site.

With the built game running via `pnpm start`, `pnpm test:release` rebuilds from a separate copy using the frozen lockfile and the local pnpm cache. It compares every served file with both builds, including the optional graphics check if present. Use the same `PORT` for both commands if you override 4210. Run `pnpm test:static` to check the downloadable archive at the site root and under a nested path.

### Browser checks and recordings

Run `pnpm build` before these suites. They use Playwright Chromium, Xvfb, xauth and the Chromium system libraries. The [browser harness](tests/browser-game.mjs) starts its own static preview and loopback relay on free ports. Live checks run the built Web Workers. For staged scenes the [fixture](tests/fixture.ts) runs the same peer code in Node so it can set positions or advance the clock. Those controls stay out of the shipped game.

| Command | What it checks |
| --- | --- |
| `pnpm test:lobby` | Delay model downloads and room creation. Check the loading bar, lobby audio, invitation, ready cues and transition into day one |
| `pnpm test:browser` | Real invite, opening delivery, contested parcel, audio, orbits and lift |
| `pnpm test:relay` | Three players start, two join while a loose car lies at the roots. Follow the tagged car through a slap and recovery. Carry two logs directly to the mill and check that all five guides stay on after two deliveries |
| `pnpm test:day-one` | Join before and after the goal. Check the team celebration, an extra of the wrong type, guidance through dusk and the one-time Workbench marker on day two |
| `pnpm test:controls` · `pnpm test:numpad` · `pnpm test:crew` · `pnpm test:graphics` | Pointer and keyboard, clipboard fallback, connection recovery, four and six seats, seventh refusal, expired invite and software/WebGL fallback |
| `pnpm test:mouse` | Dismiss station menus with mouse and keyboard, resume mouse look, recover from a denied capture, strike a wolf with an axe, pick and bow, then use clicks to chop and mine |
| `pnpm test:details` | Inspect snowshoes in motion, the fixed canopy, the mill hatch, stacked cargo, hand placement and ramming a barrel from both sled positions |
| `pnpm test:workshop` | Two browsers share difficulty, compete for an emerging toy, hear the paper folding, swap tools with a full belt and chop a small tree for sticks |
| `pnpm test:folding` · `pnpm test:aftermath` | Wrapping from both sides, scissors, teammate pickup, defeats on different terrain, late joins and replay |
| `pnpm test:mill-sound` | Listen from two locations, help a running job and verify the machine falls silent. Uses FFmpeg and ffprobe to index the recording and check its streams |
| `pnpm test:latency` | Two browsers with 32–48 ms of delay each way. Check remote turns, a local stop during a 1.4 s stall and agreement after traffic resumes |
| `pnpm test:context` | Force a WebGL interruption in one of two browsers, restore the view, then try reloading and recovering a dropped load |
| `pnpm test:wipeout` | Two players fill part of the Medium order, face a wolf on the real clock, lose before the first bell and replay |
| `pnpm test:hard` | Five shifts from a two-player Hard lobby using the normal controls and clock |
| `NIGHT_MS=120000 pnpm test:campaign` | Five normal shifts in two browsers. Visit the northern clearing in spare time, vote together, reach Vacation and replay |
| `NIGHT_MS=120000 pnpm test:recovery` | Empty day one, hand-crafted axe, three makeups, voting refresh, withheld robot and full unarmed siege |
| `NIGHT_MS=120000 pnpm test:catchup` | Set aside a ribbon robot and a wisp. Use both on Christmas Eve and settle the old debt |
| `PROFILE_CLIENTS=1 NIGHT_MS=120000 pnpm test:quartet` | Four players, traps, three bows and a shotgun. Bank wisps, leave a robot owing, return with a wolf, spend the valley’s last log on a barricade and fight |
| `PROFILE_CLIENTS=1 NIGHT_MS=120000 pnpm test:holiday` | A fresh four-player run with the same purchases. Pay for the overdue robot, deliver the last console and reach the beach |
| `NIGHT_MS=120000 pnpm test:party` | All five dates in six browsers. Delay the sled until night two, share a full load, leave one toy unfinished and watch three placed defenses |
| `pnpm test:landmarks` | Gather from all four regions in three browsers, including high pinecones with a lift |
| `pnpm test:hud` · `pnpm test:corners` · `pnpm test:framing` · `pnpm test:edges` | Fixture interaction, fits, cutaways, camera and visibility in the yard and at the valley boundary |
| `pnpm test:scenes` | Fixtures for the empty first day, upgraded workshop, endings and replays across crew sizes |
| `pnpm test:trails` · `pnpm test:rescue` | Fixture routes in both directions, loaded returns, dusk console, wolf and rescue at the chute |
| `pnpm test:aim` | Both sides of the shotgun spread, a barrel hit, a grenade throw near friends, a clear throw and the cabin wall |
| `pnpm test:field` | Fixture weapons, defenses, friendly fire, barrel, crawl, revive, sled and stack |
| `pnpm test:trees` | Both elves see all ten harvestable oaks. Compare the lane and trail signs, then cut four loads to leave a stump |
| `pnpm test:relocate` · `pnpm test:nightfall` | Both carriers move the same Split Crown barrel, test a chain reaction, preview the next order, see a hunting pair, watch enemies fall and check a late arrival and the next dawn |
| `pnpm test:open-house` | Live Automerge peers reuse one link for five real shifts, including creator departure, late arrivals, an ending and replay |
| `pnpm test:invite` | The same invite across six screens, a late vote, siege, replay, full-room retry and a real seat timeout |
| `pnpm test:practice` | All eight kits, weapon impacts, grenade retries and two players switching encounters in the practice room |
| `pnpm test:krampus` | Two angles on a sweep, a jump over the stomp and a coal impact. The feedback test tries the dodge |
| `pnpm test:feedback` · `pnpm test:stains` | Two views of the combat, barrel and sound cues, plus snow stains through graphics recovery, reconnect and dawn |
| `pnpm test:powder` | Simultaneous fuses and explosions at full size on six clients. Add `BARREL_PAIR=1` to measure two on the same GPU |
| `pnpm test:crows` | Two players at Timber Run. Check perches, caws, unmarked dives, 15-health hits at rest and at a run, a dodge, the return to the roost and a quiet morning. Time both views during ten seconds of attacks |
| `pnpm test:woodcutters` | Run the six-player logging trip on a seeded morning with three crows. Two elves take a full sled through the arch while a third mines ore. All six must agree on the damage and final stock |
| `pnpm test:wolves` · `pnpm test:sky` · `pnpm test:dream` | Animal attacks, crown, skyline in different directions, tally timing, reduced motion and Dream Upgrades |
| `pnpm test:christmas` | Two four-browser late-shift fixtures. Bring a wisp back past a wolf pair on each shore, spend the last log on a robot or a barricade and recover a dropped console |
| `pnpm test:skirmish` | A fixture reaches the shortfall, then the crew fights at actual speed. Replay and try waiting |
| `pnpm test:perf` · `pnpm test:regions` · `pnpm test:panel` | Warmed frame intervals in a moving six-elf crew and siege, four trail checks, graphics panel |

The full campaign scripts use the browser workers and a private relay. In the four pair campaigns, Red’s browser logs the actual starts of the field recordings, the score’s fade times and its peak gain per cue. The `sound` section of each report uses seconds from the first cue. `NIGHT_MS` delays the last Ready vote to the specified elapsed time after the bell. Omit it for faster voting. It cannot change the shift clock. For a four- or six-player playthrough, set `PROFILE_CLIENTS=1` to sample each Chromium client after garbage collection at each dawn and again on replay. These optional measurements exclude GPU memory.

Reports and unaltered browser images default to `evidence/full/<suite>/`. To preserve a run use a **different** output folder for each suite, such as `EVIDENCE_DIR=.work/second/yard pnpm test:browser`. The earlier [Phase 1 evidence](evidence/phase1/README.md) documents the two-player prototype and the old parity test at `playable-prototype`. That test deliberately compared One Shift rules and is retired from the current checks.

### Review gameplay

The [latest playtest](evidence/workshop/README.md) shows the new workshop, difficulty settings and early defeat. The trailer and gallery below preserve the earlier build from `cdd718b`.

[Compare the tall trees](evidence/full/review/index.html#trees) before and after the change, [follow a barrel](evidence/full/review/index.html#relocate) through both players’ hands or [inspect dusk](evidence/full/review/index.html#nightfall) from the vote to the next dawn. Still images and daily logs show the new five-minute shifts. Earlier films, including the trailer, preserve their original recordings and timing.

[Watch a crow attack](evidence/full/crows/crows.webm) with the music muted or [compare the two players’ views](evidence/full/review/index.html#crows). The private room advances to the second morning. The approach, chase and escape use the regular controls in real time.

[Hear the mill](evidence/full/review/index.html#mill) from Red’s position in a [continuous recording](evidence/full/mill-sound/mill-sound.webm) with the music switched off, or [step through the arm’s reach](evidence/full/review/index.html#flywheel). The two jobs run back to back. Compare [the pusher and the cargo](evidence/full/review/index.html#hauling), [hitting a barrel](evidence/full/review/index.html#collision), [boot and tree clearance](evidence/full/review/index.html#footwear) and [the first swing after a menu](evidence/full/review/index.html#mouse).

Install FFmpeg with libx264 and AAC support for video and motion review.

[The trailer](evidence/full/review/santa-survivor-trailer.mp4) opens the gallery. Use **Jump to a scene** under the film for an individual action. The address updates to that shot, so you can bookmark the [pinecone](evidence/full/review/index.html#trailer/pine-cone), [bear attack](evidence/full/review/index.html#trailer/bear) or [Santa’s entrance](evidence/full/review/index.html#trailer/arrival). Enable English captions in the player for sound cues. A [WebVTT file](evidence/full/review/santa-survivor-trailer.vtt) accompanies the MP4. The trailer records player views from the built game. An isolated test room provides the starting places, supplies and time of day. Playwright drives the crew with their usual keys, clicks and camera controls. Most shots hide the interface. The edit adds titles and the original game score over the player's own Web Audio effects.

Run `pnpm test:trailer` with FFmpeg and ffprobe to check the trailer offline. It verifies the MP4’s identity, timing, picture, sound, loudness and complete decode against the shot list.

To record on the workspace GPU, build the game, then run `pnpm record:trailer` and `pnpm review:trailer`. Recording uses GPU-PV, a private Xvfb screen, FFmpeg with X11 capture and a private relay. The title plates use C059 from URW Base 35 and DejaVu Sans. Allow several GB in `.work/trailer/` for 1920 × 1080 source footage, time codes, sound and cuts. Set `TAKE_DIR` on both steps to choose another directory. Re-record one take by name, for example `pnpm record:trailer orchard`. Use `CUT_ONLY=1 pnpm review:trailer` to assemble a smaller preview. See the [take plan](tests/trailer/plan.mjs), [capture code](tests/trailer/lens.mjs) and [finished shot list](evidence/full/review/santa-survivor-trailer.json). To leave the supplied trailer intact, set a separate `EVIDENCE_DIR` on the final review command.

For the unmodified player views and the other three films, run these steps in sequence.

```sh
CAPTURE_MOTION=1 pnpm test:browser
pnpm review:motion
pnpm test:reel
pnpm review:reel
pnpm test:descent
pnpm review:descent
pnpm test:film
pnpm review:film
pnpm review
```

The first pair saves full opening WebMs and stride, handoff and lift strips. The reel test records both players and their audio in `.work/feedback-reel/` and exports [Winter in the yard](evidence/full/review/winter-in-the-yard.mp4). The descent pair records two browsers in `.work/timber/` and exports [the continuous sled ride](evidence/full/review/timber-run.mp4) from Red’s point of view. The film test records fresh four-player audio and video in `.work/recordings/`. The film review cuts the two choices at normal speed and raises the game audio by 4 dB with a limiter. The sled clip raises the quieter forest recording by 10.5 dB. The three exports check the start times, frame counts and stereo tracks using ffprobe. The last command builds the [offline viewer](evidence/full/review/index.html) and still comparison sheets after the relevant suites. It reads the [art references](docs/README.md#art-direction) from this repository’s `docs/` directory. Set `DESIGN_DIR` to use a different reference folder. If the folder lacks a `design/` subdirectory, the script skips comparisons that need artwork. Pass `REVIEW_PARTIAL=1` to skip any missing gameplay frames.

In a full campaign, click **Daily log**. Each row is one five-minute shift. Select a date or a mark on the timeline to see the order, carryover, dawn stock, exact parcel tags, packaging, night purchases and unspent bank. On days two to four, the Timber Run entry records whether a flock was present and whether it attacked. Change campaigns with the log open to compare the same date.

Run `pnpm test:gallery` in Playwright Chromium to check video seeking, daily logs, keyboard controls and layout from the local HTML file. Run `pnpm verify:workshop` to check the [current playtest](evidence/workshop/README.md) offline. Run `pnpm verify:evidence` to check the archived gallery. This reads the complete set of reports, checks campaign ledgers against the parcel tags, verifies replay and performance statistics, checks the local asset hashes and follows links to the original images. It expects the full gallery with the design comparisons and all six campaigns with two-minute votes. Direct partial, experimental or faster runs to another directory to preserve that set.

### Check graphics

The launchers use GPU-PV on supported WSL systems. Set `GPU_MODE=gpu` to require it, or `GPU_MODE=cpu` to exercise software rendering. A dismissible warning identifies known software renderers. In Chrome, check `chrome://settings/system`, enable graphics acceleration and relaunch between sessions. If WebGL 2 fails to start, follow the recovery prompt and reload. If the browser loses its 3D context during play, movement stops. The clock continues. A restored view keeps the session and clears local footprints. If the view stays frozen, the recovery panel offers to reload this tab. Your held bundle will drop in place.

Run `pnpm build:check` **after** the normal build to add [the optional frame check](http://127.0.0.1:4210/check/) to the same server. A normal rebuild removes it. It creates a separate room, measures full and half drawing-buffer dimensions for the same view, restores resolution and offers a copyable local report. FPS counts rendering callbacks. The gap readings compare simulation ticks with their arrival in this tab. For comparable frame tests, close other game tabs and let video recording finish first.

### Rebuild assets

The supplied GLBs, paint texture, WAVs and MP3s are ready to play. To regenerate them, put Blender 4.5 LTS, Python 3 and FFmpeg with libmp3lame on your path, then run

```sh
pnpm art
pnpm art:audio
pnpm validate
pnpm build
```

Run `pnpm test:art` to rebuild the models, textures and audio in a fresh temporary directory and compare 64 files with the shipped copies. The release check also covers the static WebP images for the lobby letter and morning banner.

[The art script](scripts/art.sh) runs background Blender with a private configuration, packs each of eight models with Meshopt, then decodes and validates them. To rebuild a single file run e.g. `bash scripts/art.sh shore`. [Foley](art/foley.py) trims, levels and encodes the new effects, field recordings and music. The five foundation effects are already edited. See [credits and licenses](THIRD_PARTY.md) and [asset checksums](evidence/workshop/checks/assets.sha256).
