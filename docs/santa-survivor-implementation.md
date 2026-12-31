# Santa Survivor · Implementation specification

This spec covers the campaign and combat practice on `main`. Run commands from the repository root. The Git tag `last-colyseus` preserves the earlier server-based version.

Read the [game specification](santa-survivor.md) for gameplay rules, costs, tuning and controls.

[Runtime](#runtime) · [Replication](#replication-and-ownership) · [Simulation](#simulation-and-calendar) · [Workshop](#workshop-and-inventory) · [World](#movement-harvesting-and-combat) · [Presentation](#presentation) · [Build and tests](#build-and-verification)

## Runtime

The deployable is a static Vite site. Each desktop browser runs a Three.js/WebGL 2 view and an independent TypeScript simulation in a module Web Worker. The workers sync through an Automerge Repo using Subduction over WebSocket. One participating browser coordinates shared time and world events. The relay transports documents and transient messages. It runs no Santa Survivor rules.

```text
Browser tab
  Main thread     input → Session                 snapshots → HUD + Three.js
                             ↓                        ↑
  Web Worker              openPeer ↔ Shift ↔ mutable World
                             ↕
                 Projection + MotionStream
                             ↕
                 Automerge Repo / Subduction
                             ↕
                 WebSocket relay ↔ other tabs
```

| Boundary | Responsibility |
|---|---|
| [index.html](../index.html), [start.ts](../src/start.ts), [main.ts](../src/main.ts) | Show the mobile trailer or load the desktop game. Boot the renderer, report loading progress, prepare the scene, join the room, collect input, receive snapshots and run the display loop. |
| [src/client/](../src/client/) | Map physical keys and pointer gestures to actions. Manage prompts, menus, guides, camera-relative controls, local prediction and night screens. |
| [src/coop/session.ts](../src/coop/session.ts), [worker.ts](../src/coop/worker.ts) | Bridge the page and worker. Handle startup, commands, snapshots, blocked actions, dropped and restored connections and shutdown. |
| [src/coop/peer.ts](../src/coop/peer.ts) | Open the document and Presence session, schedule ticks, elect a coordinator, handle seats and relay changes. Node integration tests call the same `openPeer` entry point. |
| [src/game/](../src/game/) | Simulate a mutable, serializable `World` using plain TypeScript. Keep renderer, DOM, Automerge and socket dependencies outside the rules. |
| [src/scene.ts](../src/scene.ts) | Turn snapshots, display poses and time into the yard, workshop, characters, effects and ending shots. |

### Joining and reconnecting

1. An invite carries its ID in `#<document-id>` and takes precedence over the saved room. Without a fragment, `?new` and `?practice` create separate rooms. Otherwise [invite.ts](../src/client/invite.ts) uses the last successful campaign ID in `localStorage`, scoped to the deployment directory. It keeps seat IDs in `sessionStorage` with a Web Lock where available so duplicating a tab cannot steal a live seat. A fragment change reloads the page.
2. `Session.open` sends room, seat ID, relay URL and practice flag when the worker signals ready. `openPeer` creates or finds a version-1 `GameDoc`. Initial connection and document lookup have a 15-second timeout. A failed lookup never creates a replacement. Once a live crew is detected, admission can take up to 12 seconds. **Retry invite** reuses the tab's seat ID for that room, including before the first successful join.
3. [LobbyPreview](../src/client/lobby.ts) shows the lobby controls during model loading. The page polls a WebGL fence during the initial warm-up so the yard can fade in behind the controls without blocking input on the first draw. The worker checks the room in parallel. Existing invites work immediately. Local difficulty and solo choices stay in the page until the first admitted snapshot. Only the player who opens a fresh lobby can apply them, and solo still requires one connected elf. Joining a crew discards the choices. The page records the room and seat only after admission.
4. Presence heartbeats run every second. The coordinator admits up to ten players, including held seats. When a seat opens, a new player must send fresh presence before taking it. The coordinator waits for confirmation or motion before granting reconnect protection. A missing presence expires after roughly five seconds. Disconnect clears ready state, releases a live attachment and drops the held item during play. The optional `reservedUntil` map records each disconnected seat’s 30-second deadline in wall time. A return before expiry reuses the seat and belt. Expiry drops remaining gear and frees the slot.
5. A socket interruption stops local ticks and clears queued commands. The adapter retries, and the page suspends prediction until new snapshots arrive. If the coordinator disappears, the lowest active occupied seat can take over. [Reopen](../src/coop/reopen.ts) cancels a visitor’s election on live seated presence, motion, a document change or relay loss. The visitor listens for five continuous seconds, or two if the last check-in is over five minutes old. Only prepared visitors can win. Returning seats have priority, then the lowest seat ID wins once stable for two seconds.
6. The coordinator writes `activeAt` every five seconds. A recent campaign stays protected for 35 seconds after that check-in, covering the next check-in and the seat reservation. During protection the winner can take a free seat and continue the saved campaign. One change records the coordinator, roster, remaining seat deadlines and check-in. A full room waits for a seat to expire. A missing or unusable timestamp gives the campaign the full protection window from arrival.
7. Only a deserted lobby or an expired campaign can become a fresh lobby. The elected visitor replaces the game collections together, advances the round, and keeps the document ID, difficulty, calendar and both live and proposed tuning. These decisions rely on peers seeing the same relay traffic. A network partition can make absence indistinguishable from everyone leaving.

The browser uses a memory storage adapter. Gameplay needs neither IndexedDB nor a separate game server. Players who join [voice](voice.md#connections-and-privacy) also use WebRTC. This is online co-op for trusted friends. Anyone with access to the document can modify it. A relay may retain the document. The game offers no durable save or seamless recovery guarantee when the whole crew leaves.

## Replication and ownership

### What crosses the network

| Path | Data and owner |
|---|---|
| Automerge document | `world` holds phase and deadlines, order baselines, staged parcels, economy, stations, durable player fields, dropped items, defenses, sled attachments and cargo, and scheduled events such as crow flights and grenade impacts. `calendar` carries freeze and reinforcement times. |
| [Difficulty settings](difficulty-tuning.md#automerge-fields) | `difficultyTuning` holds live overrides and `proposedDifficultyTuning` holds shared drafts. [The editor](../src/coop/tuning.ts) merges changes by field and publishes pending edits across presets in one document change. |
| Automerge counters and claims | Per-ingredient counters record net stock changes. Per-enemy counters accumulate inflicted damage. A serial-to-seat map resolves contested held items. Harvest events record source, unique drop ID and available count. Initial sled placement is keyed separately. |
| Automerge presence | Each seat publishes its saved [elf profile](../src/game/profile.ts) at join, reconnect and Save. Peers validate names and trait indices before rendering. Seat IDs distinguish identical outfits. Presence also carries the selected difficulty preset and focused field, `pose1` support and, on victory, previous personal bests for the current round. |
| Ephemeral motion | Each seat sends its own pose, aim and action times. A driver includes the unhitched sled transform. Guests send steering inputs for shared loads and the horse. The coordinator sends their motion, enemy poses, attack state, free sleds and periodic time and health corrections. Guests can relay hit impulses. Flashes, blood and falls are transient. |
| [Voice signaling](../src/coop/voice.ts) | Ephemeral room broadcasts carry voice session IDs, radio state, WebRTC offers, answers and ICE candidates. The [WebRTC mesh](../src/client/voice-mesh.ts) carries audio directly between browsers. |
| Local worker messages | `input` carries motion. `press` carries one action. `profile`, `tune`, `tuningView`, `voice` and `best` handle the editor, tuning, voice and records. `practice` controls a drill. `snap` gives the page a complete local view each tick. The [snapshot encoder](../src/coop/snapshot.ts) sends a full first frame each round and can omit unchanged patches, timber, stats, tuning and event lists on later frames. The session [restores them in message order](worker.md#what-changed). |

[Projection](../src/coop/state.ts) converts mutable objects into plain data, compares with its previous snapshot and applies only changed fields and list edits to the Automerge proxy. When the serialized world matches, it reuses the previous copy and still checks counters, claims and calendar changes. Movement, the continuously advancing clock and passive healing alone do not grow document history. On receipt, it reconstructs mutable state, retains compatible live poses and repairs claims. An elf’s numeric serial range is partitioned by time and seat so peers can create items locally.

[MotionStream](../src/coop/motion.ts) sends changed poses only, with a full refresh every 1.5 seconds and on transitions or membership changes. Packets carry sender, round and increasing tick. Reject stale ticks and wrong rounds. A short queue bridges a packet that beats its round change. Early poses for enemies and sled drivers are applied when the corresponding entity or attachment arrives. The coordinator’s time corrects clock offsets larger than 200 ms.

[Compact poses](../src/coop/pose-wire.ts) replace the field names of a complete player pose with a fixed array order. Each peer uses `pose1` only while every visible peer, including loading visitors, advertises support and every connected seat has presence. Otherwise it sends the named `pose` object. Both formats decode before the usual round and tick checks. An explicit `undefined` can clear a previous value. Changing the field order requires a new version. [The relay test](../tests/pose-relay.ts) exercises fallback and recovery.

### What each peer decides

- Each worker applies its own inputs and ordinary interactions locally, including crafting, queueing and upgrade edits. This keeps the interaction responsive. The coordinator advances calendar transitions, timed machine completions, wildlife, fuses and unoccupied sleds. It also resolves competing requests for shared loads, horse seats and the bow mat.
- A purchase checks the supplies or quoted price visible on that replica. Payments and grants are applied together locally. **Two concurrent purchases can spend the same last resource** before their changes meet. Counters merge deltas and displayed stock is floored at zero. There is no global transaction, rollback or consensus step. The same limitation matters for competing edits during a partition.
- The coordinator role reduces duplicate time-based events. It does not guarantee identical in-flight attacks, cosmetic effects or AI decisions after failover. Late joiners get shared state and fresh movement updates. Historical particles and tracks are local.

## Simulation and calendar

[World](../src/game/world.ts) stores current state. [Shift](../src/game/shift.ts) owns control pads, random draws, calendar transitions, combat and the flock. [rules.ts](../src/game/rules.ts) centralizes tuning in milliseconds, metres and health points.

A worker schedules 30 Hz steps against a monotonic clock and bounds catch-up after tab suspension. Each tick processes membership and local commands, steps the world, computes motion and document changes, publishes them and sends the page its snapshot. `Shift.advance` also runs before actions so expired timers and the bell are resolved at action time.

Movement and actions carry `round`, a sequence number and yaw. Validate seat, round, ordering and numeric fields. Ignore stale or repeated actions. Idle movement expires after 430 ms. Except when entering `clearing`, changing phase increments the round and clears votes, pending attacks and input state. Dusk is a flag within `working`.

| From | Transition |
|---|---|
| `waiting` | The coordinator accepts an explicit `solo` action with exactly one connected elf. With two or more, unanimity starts the shift immediately. With at least five, a five-second countdown begins when just one elf is undecided and the lobby is at least 30 seconds old. Difficulty changes set the recommended calendar. A separate campaign action sets 5 or 12 days until the first dawn. The world persists both choices. Old snapshots without a calendar use 5 days. |
| A terminal phase | On unanimity or after three seconds plus a five-second countdown with one undecided elf in a multiplayer crew, reset the campaign and return to `waiting` in the same room. Preserve seats, clear votes and restore Easy Quick Game. Starting day one requires a separate lobby decision. Both screens share a replicated `readyDeadline` that clears if the vote or crew no longer qualifies. |
| Any ongoing campaign phase | Any player can confirm **Restart Game**. The coordinator accepts a request matching the current round and returns everyone to `waiting`. Replacing the campaign collections together keeps concurrent edits from the previous game out of the fresh lobby. Room metadata, tuning and seats persist. |
| `working` | Dawn sets `dayCrew`, the deadline and `shiftDuskMs` using the active preset. The default dusk starts with 60 seconds left in Quick Game or 30 in 12 Days. Populate wisp sites and spawn wildlife. The second Hard raid starts halfway through dusk. At cutoff, finish work strictly before the deadline, clear starter and wisp sites and pause jobs. If the square is safe, settle once and enter `tally`. Otherwise enter `clearing`. |
| `clearing` | Keep the current round, poses, combat and rescues active. The bell still closes production and deliveries. When no living enemy or flying crow is inside the yard fences, release attachments and settle once. Only the job timers pause during this fight. |
| `tally`, before Christmas Eve | A positive bank opens `snowflake`. Otherwise advance directly to morning. In `snowflake` the coordinator commits at unanimity or after five seconds with one unready member of a multiplayer crew. The shared `deadline` tracks this countdown. |
| `tally`, Christmas Eve | Empty `tally.missing` selects `vacation`. Otherwise enter `siege`, stand the crew up and schedule reinforcements. |
| `working`, `clearing` or `siege` | If all held seats are down and someone is connected, capture the fallen crew and enter `defeat`. Check this before Santa’s retreat can select `freedom`. |

Morning preserves hands and packs while restoring players at spawn. Extend unfinished mill, fold and bow deadlines by the frozen interval. Adjust burning barrel fuses on return to play. Clear daily production, shipment, blood and corpses. The siege restores the crew but keeps collection closed.

### Orders and progression

- [campaign.ts](../src/game/campaign.ts) supplies the two calendars, lobby defaults, shift lengths, dusk windows and December dates. Keep the networking code, displays and rule tests on the same clock.
- [planner.ts](../src/game/planner.ts) scales each calendar’s day base by the dawn roster, applies limits for the shared mill, then applies [difficulty](../src/game/difficulty.ts). The long calendar also limits hauling for small crews. Day one adds a train and a bird for co-op. Solo 12 Days replaces the bird with a car and supplies two extra logs. Solo Quick Game falls back to a mix of cars and trains when the budget rejects the lift. Day two adds two toys for pairs or three for larger crews. From day three each locked toy family adds two basics in Quick Game or one in 12 Days. A bird gets priority on day three and every third day thereafter. See the [balance report](campaign-balance.md) for the two schedules.
- In 12 Days, `requiredToys` reserves a daily robot from day 6 and a daily console from day 9. `workForToday` excludes unmade toys blocked by locked designs or missing wisps from the estimate. All orders stay on the shared ledger until delivered.
- `budget` checks the available work and proposals against unmade units, paid work, recoverable supplies, replacement tools, path lengths, lifting, mill time, handling and the dusk window. The planner can substitute or trim optional lines. A fallback can put missing basic materials on the trail. Estimates depend on the crew’s subsequent choices.
- [orders.ts](../src/game/orders.ts) shares `match` between preview and staging. During play, replication stores progress before today’s staged gifts plus a map of gifts keyed by toy ID. With Big present unlocked, `stageIndex` records delivery order so the correct toy gets the extra bonus. On read, sort by that index and then toy ID to break ties. Apply each match once. `settle` captures a tally, adds earned points to score and bank, then collection clears the staged list.
- [designs.ts](../src/game/designs.ts) holds prerequisites and base prices. `priceFor` applies the active preset’s percentage to new purchases. `chosenPrices` preserves the amount to refund. `owned` and `chosen` separate committed designs from tonight’s choices. A stale quote can be rejected, dependent purchases block undo and edits preserve votes and the active countdown. Commit order sets the newest paper default.

### Campaign results

[Stats](../src/game/stats.ts) follow each participating seat ID across dawn and the siege. The [projection](../src/coop/state.ts) stores six additive counters per elf so a delayed arrow and a local melee hit can both count. Every peer observes sled paths from runner positions. Only the coordinator saves a new longest ride on dismount or at the end of play. Resetting the campaign replaces the stats map, isolating any late edits.

On victory, [HighScore](../src/client/high-score.ts) reads `santa-survivor:high-score` from local storage and retains the previous value for the same win in session storage. [Session](../src/coop/session.ts) sends that value to the worker. [Presence](../src/coop/peer.ts) shares it for this round only. [Results](../src/client/results.ts) can start the celebration when a lower record arrives, even after the table is visible. A ready vote never repeats it.

## Workshop and inventory

### From a button to an item

1. [interaction.ts](../src/game/interaction.ts) resolves a target from reach, facing, obstructions, hand contents and phase. Revive comes first. `stationAt` also lets Tab open a menu when E would collect an item. The HUD uses the same selectors as the simulation.
2. [menus.ts](../src/client/menus.ts) builds the station view. For the mill and bench, `stationSupplies` supplies both the visible counts and shortage calculations. The map and chest show actual chest stock. [guide.ts](../src/client/guide.ts) checks whether the carrier is already in the pool before counting their bundle toward a tool or toy.
3. The page sends a design and quantity. `Shift.press` validates the action, then resolves the station again against current state. [machine.ts](../src/game/machine.ts) rechecks ownership and quantity, then checks supplies against the [crafting recipe](../src/game/recipes.ts) or the [active toy recipe](../src/game/tuning.ts). The UI’s enabled state alone never authorizes a purchase.
4. `stationSupplies(s, station, operator)` copies chest stock, then checks each carrier’s eligibility and line of sight. For the mill and Workbench, carriers must be connected, alive, within 2.6 m and off mounts, sleds and shoulder stacks. Each eligible bundle contributes once. The operator moves to the front of the carrier list. `spend` removes only matching ingredients in order, retains the identity of partial bundles, clears exhausted ones and debits the remainder from the chest.
5. `craft` checks the **whole batch** before payment. Ordinary gear goes to the crafter if their hand is now empty. Overflow and hats get distinct serials and reachable landing points. `settleLoadCrafts` lets the coordinator recheck room for each saw or big present before charging a guest. `start` at the mill checks **one unit** of the first affordable waiting batch. An automatic start without an operator uses nearby carriers in iteration order, then chest stock.

For example, a guest crafting an axe with a stick and a stone can consume a helper’s stick. The resulting change replaces the guest’s bundle with an axe, removes only that stick from the helper’s bundle and updates item claims. There is no intermediate deposit. [The browser regression](../tests/workshop.mjs) watches the open menu update and checks the result on both views.

### Machine timing and identity

- `mill.queue` holds waiting batch IDs, kinds and remaining quantities. `mill.running` holds one paid toy’s own ID, duration, finish time and last assist. `mill.output` is ordered oldest first. `start` checks the hopper and cutoff, debits once and decrements the waiting quantity. The mill can skip an unaffordable batch.
- `emerging` opens the same 850 ms pickup window used by the prompt and conveyor. `takeToy` removes older output first. Otherwise it completes the emerging serial. `finishJobs` handles normal timed completion and starts eligible work at the previous finish time, including when time jumps.
- `fold` moves the actual toy out of a hand and records its owner, finish, deadline and optional scissors slot. `collectFold` returns the wrapped serial through the normal pickup path. `boost` validates the held tool, aim, target ID and both cooldowns before shortening a deadline. [paper.ts](../src/client/paper.ts) stores the local choice with the latest unlocked finish in session storage so a new unlock supersedes the preference.
- The `ribbon` design enables a second mat and manual collection from both mats. `settleBow` lets the coordinator accept one placement or pickup for the named gift. The separate `tying` job shares the fold clock and ice cream rules. Its completion sets `toy.bow` and leaves the underlying paper intact. Old `wrap: 'ribbon'` gifts keep their single bonus.
- [items.ts](../src/game/items.ts) distinguishes a raw bundle, gear, a toy with optional wrapping and a reference to a live barrel. [drops.ts](../src/game/drops.ts) handles flight, valid landing, auto-stow and release. [inventory.ts](../src/game/inventory.ts) handles belt swaps, snatches, shelf storage and kit placement. A toy keeps its ID from paid cycle through delivery.

### Concurrent completion at the chute

A guest can race the coordinator’s timer by pressing E during emergence or finishing a toy with a screwdriver or soldering iron. Two identical serials would share one rendered model while leaving a second pickup target.

A guest publishes an early hand claim while retaining the document’s running-job baseline, or publishes a shortened deadline for a boost. The coordinator settles timed output and promotion of the next job. During reconciliation, prefer a serial already outside the mill or staged for delivery, discard duplicate chute entries without reordering unrelated toys, clear already delivered folds and account for a claimed running toy once. Persist repairs so late joins see the same result. [coop-mill.test.ts](../tests/coop-mill.test.ts) exercises both races, takeover, late joins and previously duplicated output.

## Movement, harvesting and combat

| System | Implementation |
|---|---|
| Terrain and movement | [terrain.ts](../src/game/terrain.ts) defines a shared heightfield, deck, routes and bounds. [yard.ts](../src/game/yard.ts) defines station positions, seeded trees, resource patches and nearby obstacles. [movement.ts](../src/game/movement.ts) applies acceleration, surface and load modifiers, gravity, collision and line-of-sight checks. Snowshoes prevent solid-ice slips. Skis and snowshoes halve the per-stride chance of breaking intact thin ice. Open holes remain hazardous. North is negative Z. |
| Carcasses | The room document keeps each harvestable body by kind and ID across shifts until pickup or chopping. At dawn a fallen crow becomes a loose item with the previous day’s serial before the next flock reuses its roost. [carcasses.ts](../src/game/carcasses.ts) checks reach and aim. Only the coordinator turns a chop into drops. Meat keeps the animal ID through cooking. Bones, wolf heads and crow bodies keep their IDs when crafted into knives or hats. A crow body has a unique ID for its roost and day. |
| Hats and footwear | [wearables.ts](../src/game/wearables.ts) resolves pickups on the coordinator and drops the previous item in the same step. Each elf owns one pair in `footwear`. Ski gliding uses the downhill grade shared with sleds. [crown.ts](../src/crown.ts) flies the new hat to the animated head. The active entry in `world.crowns` affects carrying capacity, walking speed or jump height. The crow hat and the hotdog share the same high jump and pinecone reach check. |
| Harvesting | A click identifies the aimed site. Recheck the tool, target and cooldown at execution. E never initiates a tool strike. The coordinator processes axe strokes in [felling.ts](../src/game/felling.ts). The first strike fixes the notch direction and drops a piece. The second starts a fall without consuming a piece. [timber.ts](../src/game/timber.ts) uses the dimensions of the standing tree to simulate trunk contact and share the landing pose. Once settled, each log cut removes one piece. `GameDoc.cuts` retains per-strike IDs after pickup. Projection reconstructs depletion in merged order and prunes drops beyond the available count. |
| Shared loads | The [cannon](cannon.md#room-ownership), [two-handled saw](../src/game/saw.ts) and [big present](../src/game/big-present.ts) share [grips and steering](../src/game/carry.ts). The coordinator checks the load revision and each request. Saw taps use timestamps adjusted for clock skew before the worker batches inputs. The coordinator matches taps against the same tree, log or mill job. |
| Horse and towing | The coordinator resolves [horse](../src/game/horse.ts) requests and moves the horse from the front rider’s input. It sends the [hitched sled](../src/game/tow.ts) in the same motion packet. Peers check the horse revision before applying it. |
| Shoulder stacks and sleds | [hauling.ts](../src/game/hauling.ts) derives stack poses from the base elf and seat positions from the sled. For an unhitched sled the pusher steers, followed by the first rider. A free sled coasts on the coordinator. Diff sled rows in place. Reconcile both ends of each attachment, keep two distinct valid riders and one pusher, and dismount losing claims. Sweep the runners between steps for barrel impacts. |
| Combat | [duel.ts](../src/game/duel.ts) holds contact, recovery, dodge and guard windows. [slap.ts](../src/game/slap.ts) rechecks a named target at impact. [damage.ts](../src/game/damage.ts) resolves swings, ranged targets, friendly fire, downing, fuses, grenade travel and blast occlusion. Stains and shrapnel are presentation effects. |
| Enemies | [combat.ts](../src/game/combat.ts) and [navigation.ts](../src/game/navigation.ts) control pursuit, timed attacks, defenses and waves. [crows.ts](../src/game/crows.ts) uses a separate seeded roll and a shared flight function for rendering and contact. Santa starts with 2,970 HP for a solo elf or 3,836 for a pair. Each additional elf at dawn adds 643 HP on Easy and Medium or 964 on Hard. Retreat is `ceil(maxHP × 0.16)`. |
| Practice | [practice.ts](../src/game/practice.ts) uses `Sparring`, a `Shift` subclass with restricted actions and trial scoring. `Practice` resets the encounter and reapplies each seat’s kit. It shares the combat code while replacing the campaign outcome test. |

## Presentation

**Input and prediction.** [keys.ts](../src/client/keys.ts) maps physical keys and prompts for the saved WASD, Numpad or Controller layout. In Controller mode, [gamepad.ts](../src/client/gamepad.ts) polls the browser once per focused frame, filters stick drift and detects presses and releases. [gamepad-menu.ts](../src/client/gamepad-menu.ts) navigates the visible menu. Gameplay uses the same movement, camera and action paths as keyboard and mouse. Losing focus or disconnecting cancels held actions, including a drawn bow.

`main.ts` requests mouse capture when play starts on a keyboard layout. If the ready gesture has expired, it waits for movement input. A double-click in the yard requests capture again. Menus suspend capture until dismissal. Escape or a browser unlock cancels the preference. Closing a menu does not drop the item or trigger an attack.

[Prediction](../src/client/prediction.ts) replays unacknowledged inputs through `walk`, smooths small corrections and interpolates remote elves. Seats and stacks follow their support. Committed dodges avoid double movement. [camera.ts](../src/camera.ts) follows the displayed elf. A new round or reconnect clears stale inputs and visual state.

The yard stays empty until the room confirms a seat. Each player sees their own elf appear first at their starting position. The [crew portrait](../src/lobby.ts) frames the original lineup while elves move. The lobby uses a fixed view even when players drag or move the right stick. Clicks on the yard can safely focus the window. The first shift enables mouse and controller look as the camera moves behind the local elf. Lobby slaps have a 100 ms windup and a 300 ms cooldown. A tap in the final 100 ms queues one follow-up against the same target. The attacker rechecks reach at contact and sends the hit over the ephemeral motion stream. Each client shows the flinch and plays the sound when the mitten reaches the target. The coordinator applies 5 HP of damage once and publishes the same contact time with the new health so the reaction never plays twice. Knockouts use the usual scream and crawl. The first shift keeps each roaming elf’s pose and velocity, restores full health, clears action timers and starts the campaign clock. [Arrival effects](../src/arrivals.ts) use frame time so a change of room clock cannot skip the reveal. A late join during play leaves the cloud at the arrival point. Reduced motion skips the pan and puffs.

**World and art.** [models.ts](../src/models.ts) loads Meshopt-compressed GLBs, shares materials and batches static meshes. [scripts/art.sh](../scripts/art.sh) builds the painted assets and Blender models, packs and validates them. Runtime files ship in `public/`. [factory.ts](../src/factory.ts), [goods.ts](../src/goods.ts) and [folding.ts](../src/folding.ts) animate machinery, serial-keyed props and folds from job state. Footprints, runner marks and [snow angels](../src/game/snow-angel.ts) use a local render target. A snow angel sends its starting pose as a motion activity. A lost WebGL context releases controls while the worker continues. Restoration rebuilds local graphics state.

**HUD, sound and endings.** [hud.ts](../src/client/hud.ts) routes lobby, morning ribbon, day prompts, menus, tally, upgrades and replay. [snowflake.ts](../src/client/snowflake.ts) shows the shared design state and recomputes next-day recommendations. [tally.ts](../src/client/tally.ts) animates an already settled result. The cabin covers the valley during upgrades. `holiday.ts`, `endings.ts` and `aftermath.ts` frame the beach, retreat and fallen crew. [audio.ts](../src/audio.ts) and `effects.ts` mix sounds from events and spatial state. [score.ts](../src/score.ts) selects music by phase and elapsed time. See [asset credits](../THIRD_PARTY.md).

- [x] **Profile the uncapped Santa fight.** The [sweep, stomp and coal throw](../lab/encounter.js) originally fell from 358 FPS (`c65f61b`) to 313 FPS (`dfb570c`). The [follow-up study](graphics.md#santa-fight) isolated the costume vertex layout and camera queries. The current comparison on an RTX 4080 improved from 343 to 381 FPS uncapped at 1080p over 1,800 frames per build. Both builds held 60 FPS at 1080p and 4K over 1,200 frames each.

## Build and verification

Use Node 24 and pnpm 10.34.10. Scripts are defined in [package.json](../package.json). See the guides to [starting a room](README.md#start-a-room), [checking graphics](README.md#check-graphics) and [hosting the game](README.md#deploy-to-a-static-host-or-cdn). [Simulation and balance](simulation.md) covers controlled runs and measured results.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` builds and serves `dist-game/` on loopback port 4210. Open `/` for a campaign or `/?practice` for a drill. The default WebSocket endpoint is `wss://subduction.sync.inkandswitch.com`. For isolated local play run `pnpm sync` in another terminal and build with `VITE_SYNC_URL=ws://127.0.0.1:4199 pnpm dev`. The local relay keeps its state in memory.

| Check | Coverage |
|---|---|
| `pnpm test` | Node rule, guide, planner, prediction, combat and Automerge merge tests. `tests/simulation.ts` provides controlled-clock scenarios. |
| `pnpm build` | Type-check, bundle the page and ES worker, emit WebAssembly and license notices. Build before running individual browser suites. |
| `pnpm test:race` | Live replicas on a private relay exercise concurrent station use, pickups, refunds, joins and replay. |
| `pnpm test:rooms` | Timed relay tests cover silent takeovers, live replies and reservation deadlines. Chromium exercises saved rooms, early choices and an offline host rejoining after takeover. |
| `pnpm test:coop` | Rebuild, run races, ten-seat reservation tests, campaign projection checks and mixed-version movement tests, then run compiled browser workers against an isolated relay. |
| `EVIDENCE_DIR=.work/workshop-check pnpm test:workshop` | Two Playwright views verify the pooled Workbench, mill handoff, folding sound, overflow and pickup. The staged browser fixture runs production peers in Node to control placement and time. |
| `pnpm test:static` | Check the ZIP, installability, campaign, practice and offline retry at root and nested mount paths. |

For browser checks install Playwright Chromium and use the project’s Xvfb launcher where the script calls for it. Staged tests in [browser-game.mjs](../tests/browser-game.mjs) and [fixture.ts](../tests/fixture.ts) provide setup controls outside the shipped client.

**Installation.** The [manifest](../public/manifest.webmanifest) uses the deployment directory for its start URL, default app ID and scope. This keeps invites out of launcher shortcuts. Run `node scripts/app-icons.mjs` to crop the tab and launcher icons from the smirking elf in the [expression sheet](../evidence/characters/expressions.jpg). The [service worker](../public/sw.js) handles failed navigations to the game with a retry page. It leaves asset loading, live room state and relay traffic alone.

**Publishing.** [scripts/static.mjs](../scripts/static.mjs) builds with a relative asset base into `dist/` and produces `santa-survivor.zip`. The static build accepts a secure `wss://` override at build time. Serve the contents of `dist/` with WebAssembly support. `pnpm run deploy:worker` publishes those files and the [analytics Worker](analytics.md) via [Wrangler](../wrangler.jsonc). Cloudflare hosts the assets. The browser Web Worker runs the simulation and the Subduction relay handles synchronization.
