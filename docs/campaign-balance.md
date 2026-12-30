# Quick Game and 12 Days

> **Earlier baseline**. See the [current balance playtest](balance-playtest.md) for the six presets, commands and results. The measurements and scripts below describe the build before the opening and siege changes.

Both calendars end on Christmas Eve. Select difficulty first, then override the length if you like. Easy defaults to Quick Game. Medium and Hard default to 12 Days. Everyone shares the settings and keeps their ready mark. Dawn locks the choices. Rooms saved before the selector keep five shifts.

| Calendar | Dates | Daylight + dusk | Full shifts | Upgrade nights |
| --- | --- | --- | ---: | ---: |
| Quick Game | Dec 20–24 | 4:00 + 1:00 | 25 min | 4 |
| 12 Days | Dec 13–24 | 3:30 + 0:30 | 48 min | 11 |

At two minutes per vote, allow about 34 or 72 minutes including tallies, plus any time spent clearing the square or fighting Santa. Sleeping early can shorten a run before Christmas Eve. The main tradeoff in 12 Days is extra time to develop the workshop against more hauling, more nights to coordinate and very little time for a round trip to the Fen at dusk.

## What changed on Hard

The shared difficulty tuning comes from the quality-of-life worktree. The comparison starts at `d30cb77`. The calendar and the larger increase in Santa’s health are changes in this branch.

| Rule | Earlier Hard | Hard on either calendar |
| --- | --- | --- |
| Extra base orders | +25%, at least 2 | +50%, at least 3 |
| Opening order for two | 5 cars, train, bird | 6 cars, train, bird |
| Enemy speed relative to Easy | +16% | +28% |
| Damage relative to Easy | +40% | +60% |
| Wolf bite / crow strike | 50 / 21 | 58 / 24 |
| Additional dusk enemies relative to Easy | 2 | 4–10, including both gate packs |
| Directed gate attacks | None | East at dusk, north halfway through |
| Opening siege minions | 4 | 6 |
| Santa HP per elf beyond two | +643 | +964 |

Each gate gets one wolf per three elves at dawn, rounded up. That means one per gate for 1–3 elves, two for 4–6, three for 7–9 and four for ten. Wolves in the same pack start a second apart. The waves appear with 60 and 30 seconds left in Quick Game, or 30 and 15 seconds left in 12 Days. The bell closes deliveries. Lead threats out of the square or defeat them to reach tally. Clearing gives no extra production time.

The [matched Quick Game comparison](simulation.md#quick-game-difficulty-and-gate-attacks) from the quality-of-life worktree shows why defense matters. In 30 runs with crews of two to six that regrouped only after finishing work, the previous build had 28 Vacations, one siege and one interrupted script. The updated build had nine Vacations, 18 wipes and three interrupted scripts. Interruptions are inconclusive. That comparison isolates the earlier difficulty increase. The current branch has a separate [test of defense timing](#when-to-defend-the-gates) on both calendars.

### Santa on Christmas Eve

Santa already scaled with the dawn roster. Hard now adds roughly 15 full-strength shotgun hits per extra elf instead of ten. The solo baseline stays at 2,970 HP, the pair stays at 3,836, and Easy and Medium keep their original scaling. He retreats at 16% health, rounded up.

| Elves | Previous HP | Hard HP | Previous fight | Hard fight |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 3,836 | 3,836 | 380.2 s | 380.2 s |
| 3 | 4,479 | 4,800 | 298.9 s | 318.3 s |
| 4 | 5,122 | 5,764 | 238.6 s | 265.8 s |
| 5 | 5,765 | 6,728 | 205.8 s | 238.0 s |
| 6 | 6,408 | 7,692 | 191.7 s | 229.9 s |
| 7 | 7,051 | 8,656 | 184.0 s | 226.0 s |
| 8 | 7,694 | 9,620 | 192.3 s | 233.4 s |
| 9 | 8,337 | 10,584 | 173.9 s | 216.2 s |
| 10 | 8,980 | 11,548 | 172.9 s | 222.8 s |

These are paired unarmed siege simulations with seed 72566, the same Hard minions and tactics, and only Santa’s HP changed. All 18 crews forced a retreat. The ten-player fight lasted about 50 seconds longer. That crew would need 180 clean 54-damage hits, up from 140.

## How 12 Days changes the work

* [Order planning](../src/game/planner.ts) starts with daily targets of 3, 4, 5, 6, 5, 6, 6, 5, 6, 7, 6 and 7. The lighter mornings ease pressure on one shared mill. Quick Game keeps 3, 4, 6, 7 and 9. Crew size and difficulty scale the targets, then supply, travel time and outstanding work constrain the actual offers.
* After the opening day, the long calendar limits the scaled base to ten toys for one or two elves and thirteen for three, before the day-two and locked-family additions. From day three each locked advanced toy family adds one basic toy in 12 Days and two in Quick Game. Every third long shift prioritizes a pine bird for multiplayer crews.
* In 12 Days, one robot per day from day 6 and one console per day from day 9 are guaranteed even during catch-up. Extra consoles and Walkie Talkies need banked wisps or existing toys. Skipping both designs leaves seven robots and four consoles due on Christmas Eve. Quick Game can require one fresh wisp.
* Only 12 Days on Hard can plan around alternate wood sources. An unused saw gives the crew another way to cover a shortfall. Buying it alone never increases the allowance for wood-heavy orders.

## Wood and the two-handled saw

The merged map contains **three** Fen redwoods. A fourth would add another 64 wood. The simulations use the trees on the map and price a fourth separately.

| Source after day one | Supply | Constraint |
| --- | ---: | --- |
| Normal oaks and loose wood | 236 wood | 14 oaks × 16 plus 12 loose |
| Small trees | 1,308 sticks | 327 trees × 4, or at most 327 wood before other recipes |
| Three redwoods | 192 wood | 64 per tree. After one saw, ordinary wood plus the three trees gives 427 net |
| Four redwoods, hypothetical | 256 wood | 491 net with ordinary wood and one saw |

Four sticks make one wood at the Workbench. A saw costs three design points, one wood and two stones. Two elves carry it to the trunk and alternate ten matched A/D strokes. An axe can then finish the fallen log. The planner counts a standing redwood only with a physical saw and two or more elves. It budgets for carrying supplies and crafting wood alongside other recipes.

A wood-heavy crew that skips both toy designs can spend two wood on each basic delivery except the scheduled birds. Excluding the eleven locked toys, the days 2–12 estimate reaches 206 wood for two elves, 258 for three, 292 for four and 298 for larger crews. At 298 the deficit is 62 wood, or 248 sticks. One redwood covers it after making the saw. Ordinary play can use far less.

On Hard, 27 of 54 crews without a saw converted sticks, up to six wood per campaign. All 27 did it on Christmas Eve. The day-ten ribbon reminds crews to save sticks. None of the Easy or Medium crews needed conversions. In two extra eight-elf runs, two elves took a saw to the Fen on day three. Both runs brought all 64 wood back in sixteen loads by day eleven. The balanced crew reached Vacation. The wooden-only crew still owed the locked toys.

| Eight-elf plan | Normal wood without / with saw | Crafted wood without / with saw | First load home on day 3 |
| --- | ---: | ---: | ---: |
| Balanced, seed 805 | 233 / 171 | 0 / 0 | 82.2 s |
| Wooden toys, seed 810 | 236 / 231 | 6 / 0 | 68.7 s |

A felled tree can change the later toy mix. The balanced route made 156 toys without the saw and 157 with it. The wooden route made 165 in both cases. The trip can occupy two elves during a busy morning. These routes assume the pair hits every stroke.

## Simulation results

Vacation means the crew delivered everything by the final bell. Freedom means Santa retreated after a shortfall. The timing columns measure seconds since dawn until the last delivery on shifts that ended with no outstanding orders. The 95th percentile shows a slow shift. It excludes unfinished shifts, including the intentionally missed day-one parcel.

| Calendar | Difficulty | Vacation | Freedom | Defeat | Median | 95th percentile | Last parcel during dusk |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Quick Game | Easy | 30/30 | 0 | 0 | 177.3 s | 282.7 s | 45/145 |
| Quick Game | Medium | 30/30 | 0 | 0 | 201.1 s | 273.2 s | 50/145 |
| Quick Game | Hard | 54/54 | 0 | 0 | 245.3 s | 272.7 s | 137/261 |
| 12 Days | Easy | 34/54 | 18 | 2 | 129.2 s | 172.5 s | 0/530 |
| 12 Days | Medium | 36/54 | 18 | 0 | 140.9 s | 195.5 s | 0/540 |
| 12 Days | Hard | 36/54 | 18 | 0 | 158.8 s | 202.9 s | 4/540 |

In 12 Days, all 18 crews per difficulty that skipped at least one toy design faced Santa. Crews that stopped at Mechanical toys owed four consoles. Crews that stayed with wooden toys owed those consoles and seven robots. All 54 crews repelled Santa. The other strategies bought both designs and banked wisps ahead of the daily console orders. Four settled shifts on Hard needed a dusk delivery.

* Both Easy defeats came on day eight for pairs on the balanced and wisp-banking routes, seeds 43 and 44.
* Six Hard crew sizes lost 20, 30 or 40 seconds every morning after day one. All 18 reached Vacation. With a 30-second delay the pair carried one gift into day eleven and the eight-elf crew carried one into day three. With a 40-second delay the six-, eight- and ten-elf crews carried one into day three. All caught up the following morning.
* The solo route buys both designs and stays up to gather wisps when needed from day eight. Sleeping early on other nights led to Vacation in three of three Easy runs, two of three Medium runs and one of three Hard runs. Staying up every night worked in one Easy run and all three Medium runs.
* The planner checks covered 45,000 Quick Game and 216,000 long-calendar offers with all previous orders left open. In 12 Days, a backlog can leave a morning free for catch-up before day 6. After that, even a full shift gets the daily minimum. The test checks that no optional orders slip through when the work exceeds the shift.

### When to defend the gates

The [gate comparison](../tests/gate-balance.ts) replays the same 30 Hard seeds with two to six elves on each calendar. Both tactics allow everyone to dodge and slap. When guarding during work, idle elves intercept enemies and revive teammates. When waiting, they start those patrols after all their tasks, including wisp trips, are done. A siege here means the final bell found a shortfall. This test stops before the boss fight.

| Calendar | Start patrols | Vacation | Siege | Wiped out |
| --- | --- | ---: | ---: | ---: |
| Quick Game | During work | 30 | 0 | 0 |
| Quick Game | After work | 2 | 4 | 24 |
| 12 Days | During work | 20 | 10 | 0 |
| 12 Days | After work | 11 | 10 | 9 |

The guarding rows repeat the corresponding crews in the main sample. The two delayed-defense rows add 60 runs. This comparison uses the current driver for all four groups. It handles missed bells and contested chest handoffs, including the case where a teammate has already used the ingredients. It records a defeat only when the entire crew goes down.

In 12 Days three of the nine delayed-defense wipes came on day two during the wisp-banking route. The other six occurred on days 8–11. With either defense schedule, all ten sieges came from crews that skipped a required toy design.

### Reproduce the results

Run `pnpm test:balance`, `pnpm test:balance:12` and `pnpm test:balance:gates`. The JSON files are `balance.json`, `balance-12.json` and `balance-gates.json` in `.work/evidence/` unless `EVIDENCE_DIR` is set. For the browser check, run `pnpm build` and `pnpm test:calendar`. It advances the clock and stages presents to check all twelve shifts, eleven votes, the final tally and replay on two clients.

A separate real-clock check with two browser clients played the opening shift of 12 Days on Hard. The pair delivered eight toys in 144.3 seconds. Both saw dusk with 30 seconds left and the north attack with 15 left. They reached the first vote at full health. The [five-day browser run](simulation.md#quick-game-difficulty-and-gate-attacks) on the shared Hard tuning delivered 55 toys for 105 points and reached Vacation.

The [expedition](../tests/expedition.ts) drives game inputs at 30 ticks per simulated second. Each crew size tries six routes covering upgrades, wisp banking, delayed purchases, a deliberate order shortfall and wooden toys. Quick Game covers 2–6 elves on Easy and Medium and 2–10 on Hard. The [12-day suite](../tests/balance-12.ts) covers 2–10 on every difficulty. Extra [redwood](../tests/redwood-route.ts), [solo](../tests/solo-balance.ts), delayed-start and siege runs are separate from the table.

These scripts know the routes, send couriers early, collect sticks ahead of time and use free elves to guard deliveries on Hard. Their outcomes show what coordinated crews can achieve. Human win rates remain unknown.
