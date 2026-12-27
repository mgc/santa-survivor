# Santa Survivor · Playtest and development notes

This review groups decisions from ten project conversations. The [game spec](santa-survivor.md) gives the current rules. The [implementation spec](santa-survivor-implementation.md) covers the code, synchronization, tests and release process.

## Gameplay decisions

| Area | What the crew experiences |
|---|---|
| [Opening and mornings](santa-survivor.md#run-structure) | Santa’s letter sets the stakes in the ready room. The crew shares a difficulty and can invite friends throughout the run. New arrivals affect tomorrow’s goals. Each five-minute shift includes a minute of dusk. Give players a ten-second ribbon, full first-day guidance, a celebration at quota and a day-two Workbench marker. |
| [Workshop](santa-survivor.md#workshop-and-magic) | Keep all three stations and the chest under the roof from day one. Axe is a starting design. Craft overflow lands beside the bench. Take the first visible toy, wrap it at the table and deliver it by hand. Newly unlocked paper becomes everyone’s default. Individual overrides last until the next unlock. |
| [Orders and upgrades](santa-survivor.md#the-snowflake) | Scale orders by crew and difficulty. Ask for a pine bird on day three when feasible. Each locked advanced toy family adds two basics from day three. Recommend Sled first, explain the next order in plain language and offer affordable combat gear and a recipe on the last night. |
| [Gathering and hauling](santa-survivor.md#forest-and-hauling) | Connect four compact areas with loops. Guide an equipped axe to an oak and a pickaxe to ore. Click for one loose drop, then press E to collect. Small trees give sticks and pinecones need shoulders. Pickup stows tools or drops them when the belt is full. Keep two distinct sled seats and a reliable release. |
| [Combat](santa-survivor.md#elves-and-damage) | Keep solo fights dangerous. Nine mitten hits can kill a wolf, coordinated slaps interrupt and bears take only two damage per slap. Read bites, guard swings and dives from movement. Give players a fast cane, a 600 ms guard, directional dodges, movable barrels and arcing grenades. Enemies cannot heal. Crows have an 80% chance on days 2–4. Keep extra dusk wolves and late bears. |
| [Outcomes](santa-survivor.md#christmas-eve) | A full wipe ends the run. Frame the fallen elves. Clearing the list earns the beach. Otherwise the crew faces Santa’s sweep, stomp and flaming coal. Driving him away earns Freedom. The 20-shot or 40-arrow target belongs to practice. The campaign scales with crew size and includes guards and reinforcements. |

**Workbench and mill.** Both draw from the operator’s bundle, then eligible nearby helpers, then the chest. The Workbench charges for the full batch at once. The mill pays at the start of each toy.

## Thread-by-thread review

| Conversation topic | Player experience | Engineering, presentation and operations |
|---|---|---|
| Invisible presents | A toy leaves its station once. Empty stations offer no hidden pickup. | Reproduce the early pickup and final saw stroke races. Reconcile serials, protect the next debit and regression-test both. |
| Worktree status and cleanup | No rule change. | Inspect branches and commits, retire obsolete experiments and preserve the active checkouts. |
| Browser client comparison and migration | Keep responsive local actions, accepting occasional contention in a trusted group. | Preserve the Colyseus version by tag, consolidate the Automerge branch, remove the old transport and migrate multiplayer checks. |
| Combat | Tune every enemy and kit through practice, then carry the fighting rules into the campaign. Revise harvesting, paper defaults, sled controls and left-handed play. | Add practice loadouts and retries, weapon sounds, grenade arc and fragments, saved numpad controls and prompt remapping. |
| Automerge | Friends can move, fight, harvest, board together and hand over steering. | Browser workers, in-memory replicas, WebSocket relay, transient movement, merged cuts and seats, connection troubleshooting and profiling. Profiling suggestions are separate from shipped features. |
| Static hosting | Keep a shareable campaign and practice entry point. | Build portable static assets, host them on Cloudflare and publish through Wrangler. |
| Implementing | Complete the five-day loop, tune pacing and difficulty, add late joins, improve workshop handoffs, guidance, combat, rescue and early defeat. | Loading progress, lobby bells, weather and sky polish, forest ambience, timed music, machine sounds and animation, mouse capture, crown, snowshoes, cargo display, stains, bodies and trailer capture. |
| Dream Upgrades panel | Explain tomorrow’s workload, recommend useful purchases and show the final fight option. | Compare nights in screenshots, shorten labels, simplify the legend and update recommendations with the bank. |
| Opening screen | Establish the deadline and threat without revealing the endings. | Select the letter treatment and animated daily ribbon. Trim lobby copy and fit later wording changes. |
| Visuals | Raised third-person camera, separate cabin and workshop, connected valley and distinct outcomes. | Use [The Longest Night](README.md#art-direction), the frosted window and three covered stations. Frame the beach, retreat and fallen crew for each outcome. |

Checkpoint requests, temporary tunnels, deployments and evidence capture describe how a version was tested or shared. They do not add campaign rules.
