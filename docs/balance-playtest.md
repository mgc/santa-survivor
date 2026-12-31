# Campaign balance playtest

**12,960 simulated seasons** cover every crew size from one to ten, both calendars and all three difficulties. Each setup has 216 runs. Each crew size and calendar has equal weight. These are bot benchmarks. Coordinated players can stockpile, specialize, use food, assist the mill and set crossfire that the ordinary pilots never try.

| Difficulty | Calendar | Day one clear | Vacation | Beat Santa | Defeat | Still fighting |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Easy | Quick Game | 1.30% | 22.69% | 30.51% | 46.71% | 0.09% |
| Easy | 12 Days | 2.31% | 21.20% | 31.57% | 47.13% | 0.09% |
| Easy | **Combined** | 1.81% | 21.94% | 31.04% | 46.92% | 0.09% |
| Medium | Quick Game | 0.00% | 4.63% | 15.37% | 80.00% | 0.00% |
| Medium | 12 Days | 0.00% | 5.79% | 15.00% | 79.21% | 0.00% |
| Medium | **Combined** | 0.00% | 5.21% | 15.19% | 79.61% | 0.00% |
| Hard | Quick Game | 0.00% | 0.00% | 0.00% | 99.86% | 0.14% |
| Hard | 12 Days | 0.00% | 0.00% | 0.00% | 99.86% | 0.14% |
| Hard | **Combined** | 0.00% | 0.00% | 0.00% | 99.86% | 0.14% |

A fight still running after 45 simulated minutes stays unresolved. Even if every unfinished Hard fight ended in a win, that would be 6 out of 4,320 games, or 0.14%. There is no time limit on the live siege.

## What the rates measure

[The season runner](../tests/season.ts) uses the [production forecast](../src/game/forecast.ts) for shifts. It issues real orders, charges finite ingredients and upgrades, settles deliveries, carries debt, and estimates travel, interruptions and machine time. It varies pace equally among learning, steady and fast crews. Four in six routes pursue both toy families, one stops at mechanical and one stays wooden. Timber choices alternate. The fast pilot can take each toy in its final 850 ms. Estimated startup and final delivery cost 14 seconds together, or 36 seconds for a pair doing the opening lift first.

A clear ledger gets Vacation. Otherwise, a fresh final bell launches the [30 Hz fight](../src/game/scripted-fight.ts) with earned upgrades and footwear. These production crews fight unarmed, dodge, slap and revive. Each seed sets a response interval of 5–12 ticks with one tick of jitter either way. The production model estimates the time lost to wildlife, so it cannot reproduce a full crew wipe before the siege. The fight uses the game’s actual damage, pathfinding, spawns and retreat checks. Every defeat in the table is a siege wipe.

The same seeds recur across presets and sizes. Each cell is a small sample. On Medium Quick Game, crews of three to five earned Vacation in six, one and two runs respectively. Those crews beat Santa in 40, 53 and 37 runs. The comparison is most useful for tuning the game. Human win rates remain unmeasured, and coordinated teams have more options than the pilots use.

**Price check** — We replayed the same production seeds with the old 18-point base price for Snowshoes. The new price let 122 additional Easy crews, 117 additional Medium crews and 147 additional Hard crews buy Snowshoes. Among crews that bought them, the mean purchase moved from night 4.5 to 3.4 on Easy, 4.3 to 3.3 on Medium and 4.2 to 3.4 on Hard. Every opening order and delivery count stayed the same.

**Last vote comparison** — In 379 Quick Game solo runs, the pilot first bought Swift mill or Gift bag on the last night. We replayed each with the same debt and random rolls, setting aside the points for that purchase and any later purchases. All 379 final orders matched. The upgrades made the difference between a siege and Vacation in 19 of 110 Easy runs and 5 of 130 Medium runs. None of the 139 Hard pilots reached Vacation either way. No purchase turned a clear ledger into a miss. Other crews generally bought their production upgrades earlier. A [separate test](../tests/planner.test.ts) checks three rolls in all 60 setups with and without the mill and bag.

## Tests with player controls

These checks use room inputs at 30 Hz and stay outside the outcome table.

- **Opening** — All 60 crews on seed 301 crafted an axe, cut 16 to 46 logs and made at least one delivery. Only Easy solo on 12 Days cleared the opening. Medium solo on 12 Days and both Hard solo attempts went down. Solo starts with two logs and one berry. Co-op gets four logs and one berry. The [supply test](../tests/difficulty.test.ts) verifies that scavenging every loose log and converting every loose stick still leaves a shortfall in all 60 setups.
- **Exploring** — In eight Easy solo trials, the pilot left the workshop after two, four, six or eight deliveries, went out the north gate and returned. It caught up by the end of day two in all eight. With just two deliveries, the new orders on day two were one toy in Quick Game and zero in 12 Days. The remaining work came from day one.
- **Skilled production** — With four, six and ten elves on both calendars, a coordinated pilot collected emerging toys, banked wisps and stocked wood ahead. All six Easy crews missed four to six opening gifts, caught up by day two and earned Vacation. Medium crews finished two to five short. Hard crews finished seven to twelve short. The ten-elf Hard crew on 12 Days bought Nimbleness, Snowshoes and Pickaxe on night one and reached the final bell seven gifts short. At the old Snowshoes price, the same crew on the same seed wiped on day two.
- **Gate timing** — Hard crews of two to ten tried three opening seeds on each calendar. Patrolling while working kept 27 of 27 crews alive on each calendar. Waiting until after work left 15 of 27 standing in Quick Game and three in 12 Days.
- **Browser checks** — One solo elf made an axe, chopped four logs and delivered a car and a train using normal controls. A late join preserved the opening quota. Two clients agreed through twelve shifts, eleven upgrade votes, Vacation and replay. The shared tuning editor published across calendars. A staged cannon hit brought Easy Santa from 5,000 to 4,000 HP and started a one-minute reload.

## Daily plans for one, two and five players

Run `pnpm test:balance:plans` to regenerate `.work/evidence/crew-plans.csv` and `.work/evidence/crew-plans.json`. The [generator](../tests/crew-plans.ts) checks all 459 daily budgets across 18 setups and three routes. Each row shows new orders, earlier debt, total due by toy, deliveries, points earned, purchases at their actual prices and the remaining bank. There is no vote after the last day. Clearing the final ledger earns Vacation even on the siege route.

Day one is fixed. Later mixes are examples from the steady forecast on seed 73. The planner adjusts them for debt, available supplies, unlocked designs and the daily roll. Live room seeds and travel times differ. The forecast pays for tools and footwear and checks the cost and prerequisites of each unlock. Crafting and placing combat equipment take additional materials and time. The siege check diverts remaining resources at the last dawn to a bow, a barricade and two grenades per elf, or six grenades for Medium solo. Where unlocked it also checks one shotgun per player, one turret and one fountain. These resources would then be unavailable for final gifts.

| Difficulty | Crew | Quick Game opening | 12 Days opening | Minimum hits on Santa | Full arrows or close blasts |
| --- | ---: | --- | --- | --- | ---: |
| Easy | 1 | 7 cars · 6 trains | 6 cars · 5 trains | 5 cannon hits | 16 |
| Easy | 2 | 11 cars · 11 trains · 2 pine birds | 9 cars · 8 trains · 2 pine birds | 5 cannon hits | 78 |
| Easy | 5 | 12 cars · 11 trains · 4 pine birds | 9 cars · 8 trains · 4 pine birds | 5 cannon hits | 120 |
| Medium | 1 | 8 cars · 7 trains | 7 cars · 6 trains | 6 grenades | 19 |
| Medium | 2 | 12 cars · 12 trains · 2 pine birds | 10 cars · 9 trains · 2 pine birds | 7 cannon hits | 119 |
| Medium | 5 | 13 cars · 12 trains · 4 pine birds | 10 cars · 9 trains · 4 pine birds | 7 cannon hits | 177 |
| Hard | 1 | 8 cars · 8 trains | 7 cars · 7 trains | 21 cannon hits | 187 |
| Hard | 2 | 13 cars · 12 trains · 2 pine birds | 10 cars · 10 trains · 2 pine birds | 21 cannon hits | 374 |
| Hard | 5 | 13 cars · 13 trains · 4 pine birds | 10 cars · 10 trains · 4 pine birds | 21 cannon hits | 934 |

**Workshop route** — Craft the free axe with two sticks and one stone. Prioritize Pickaxe, Mechanical toys and Electronic toys. Buy Nimbleness and save for Swift mill, then add Gift bag and Snowshoes as funds allow. In 12 Days, secure the robot recipe by night five and bank a wisp at dusk on day eight for the console requirement.

**Explore route** — Unlock Nimbleness and Snowshoes first, then the advanced toys and Swift mill. In 17 of the 18 examples the first night pays for the footwear design. Hard solo in 12 Days is one point short and buys it on night two. Budget three sticks and a trip to the Workbench per pair. The next order arrives before the crew can craft the gear. The forecast charges the crew for the sticks, collection trips and time at the bench.

**Siege route** — Start with Nimbleness and Pickaxe. In Quick Game, a solo elf can stay with wooden toys. Other crews buy both advanced toy families for points and ore routes. Buy Sharpened candy cane, Bow, Grenade and Barricade. Unlock Recorder for Chocolate fountain. Crews saving for Turret first unlock Wooden armor. Add Shotgun when affordable. Full arrows match close shotgun blasts against Santa. The bow also lets solo players shoot down high ingredients. Hand Jam needs one wisp and one berry.

**Last vote** — In the Easy solo Quick Game example, the Workshop pilot saves ten points by night three and earns nine more on day four. With 19 points and both advanced recipes, it can spend 16 on Swift mill and three on Gift bag. The six cars, four robots and one console rolled at dawn take 99.75 seconds of full mill cycles instead of 133. That saves 33.25 seconds. The 18-point defense kit includes Sharpened candy cane (1), Bow (10), Barricade (1), Recorder (2) and Chocolate fountain (4). Those designs still need crafting. The pilot can see the order ceiling before voting, but only learns the mix at dawn. The [last vote test](../tests/campaign.test.ts) checks both purchases and both endings. The CSV includes two alternative shopping lists based on the bank before that vote. In all 54 examples, either full list fits but both together would cost too much. Players can mix individual purchases.

**Hit counts** — The minimum counts perfect direct impacts from full HP to retreat, on either calendar. Each hit was checked against the game's damage and victory logic with Santa placed in the line of fire. Misses, guards, barrel chains and automatic damage are excluded. Turrets can help, but a player must finish. One cannon shot per minute means at least four, six or twenty minutes from first shot to last on Easy, Medium and Hard. On Medium solo, six grenades at 170 damage each beat seven cannon shots at 144 each. A direct hit with a full arrow or close shotgun blast deals 54.

**Budgeted fights** — On fight seed 301 we staged the gear the Siege route could afford in all 60 setups. Each crew used bows or shotguns, two grenades per player, at most one turret, up to two barricades and a fountain when unlocked. They left the cannon at the fen. The trial isolates combat even for forecasts that finished every gift. It stays outside the season win rates.

| Difficulty | Quick Game victories within 10 min | 12 Days victories within 10 min |
| --- | --- | --- |
| Easy | 2–10 players | 2–10 players |
| Medium | 4–9 players | 2–10 players |
| Hard | None | 2 players |

On Medium and Hard in 12 Days, crews of six to ten used bows. After eleven shifts their advanced toys had spent 77–81 of the valley’s 108 ore. After reserving two grenades per elf and one turret, they lacked ore for a shotgun per elf. Bows need wood and sticks. Teams planning a fully equipped siege can deliberately make fewer electronics. See the [Hard budget](#hard-feasibility) for that alternative.

## Pacing and equipment

The first shift allows debt. The middle shifts keep the normal time reserve. Christmas Eve budgets estimated work at 110% and 102% of shift time on Easy (Quick Game and 12 Days), 113% on Medium and 135% on Hard. For new jobs the planner budgets the final rush at Swift mill and Gift bag speeds, so buying those upgrades leaves the crew extra time. Actual work uses the purchased upgrades. More than 100% can require advance stock or production help. The planner still checks ingredients, tools, branch access and the dusk window. Shift lengths stay at five and four minutes.

Snowshoes cost 3 points solo, 4 with two to four elves and 5 with five to ten before [calendar and difficulty adjustments](difficulty-tuning.md). Quick Game uses base upgrade prices. The long calendar uses 120%, 130% or 140% of base by difficulty. A robot is required from day six and a console from day nine. The [Workbench](difficulty-tuning.md) exposes the final pace, solo hit and solo reinforcement interval alongside the existing settings.

| Difficulty | Solo HP | Pair HP | HP per extra elf | Hit on solo / team | Guards solo / team | Cannon share |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Easy | 1,000 | 5,000 | 900 | 30 / 30 | 1 / 2 | 20% |
| Medium | 1,200 | 7,600 | 1,250 | 52 / 130 | 2 / 4 | 12% |
| Hard | 12,000 | 24,000 | 12,000 | 160 / 160 | 3 / 6 | 4% |

Santa retreats at 16% HP. The last dawn fixes his health and whether solo protection applies. The first reinforcement check is at 14 seconds. Solo intervals are 32, 42 and 9 seconds. In co-op the interval is 14, 11 or 9 seconds divided by the standing crew count raised to 0.91, 0.80 or 1.00 respectively, capped at the dawn crew count.

## Hard feasibility

[Budget tests](../tests/hard-budget.test.ts) check two separate spending plans.

**Vacation** — On forecast seed 73, the advanced route cleared all prior debt before Christmas Eve at every size on both calendars. The test charges all final recipes, even the ones missed by the pilot. It excludes expired starter stock, emergency supplies and redwoods. On the long route the crew can cut saplings with its axe and spend four sticks per missing log, up to eight logs. It checks for banked wisps, allowing one final dusk pickup in Quick Game. The Swift Mill fits the final queue with 15 seconds outside the mill if the queue owner uses up to four consecutive ice creams, paying a pinecone, four berries and a snowball each. Solo and pairs need none for this mill bound. This establishes a resource and machine-time budget for one seed. Gathering, wrapping and surviving on that schedule remain execution challenges.

**Siege** — The pickaxe, cane, bow, shotgun, grenades, barricades, Wooden armor, turrets, Recorder and fountain cost 83 design points in Quick Game or 117 in 12 Days. A separate income budget counts four cars and four trains on day one. In Quick Game it counts 15, 14 and 14 cars on the next three days. In 12 Days it counts seven cars per day on days two to four, then six per day through day eleven. Tie Ribbon bows from day two. With the opening award this yields at least 95 or 135 points, enough for those designs, Ribbon bows, Gift bag and Nimbleness. It checks the cost of producing these gifts independently of the live order mix and gives no credit for extras. The supply check includes the cars, a shared axe, pickaxe, bow and fountain, plus a shotgun, turret, barricade, two grenades and Hand Jam per elf. Ten kits need 70 ore. The cannon is free. One elf can fire it at Wisp Fen. Moving it usually takes two elves. A Bearrito lets one elf move it slowly for a minute.

**Ten minutes** — Hard requires 10,080 damage per elf. Four cannon hits remove 1,920 per elf in co-op. Two grenade hits remove another 340 each. Budget one turret kill per elf and one close shotgun hit for every remaining possible guard, including every reinforcement check. At 54 damage per clean blast, that takes 210–213 accurate shotgun hits per elf in co-op, or 249 solo without the cannon. At 30 Hz the 1.64 second cooldown takes 50 ticks, allowing about 360 shots per elf. This requires 58–59% of those opportunities in co-op and 69% solo. Barricades, Hand Jam and the fountain receive no damage credit. A clean boss hit downs a healthy elf.

[Equipped trials](../tests/armed.ts) staged one turret per elf, one or two barricades, a fountain, shotguns, grenades and Hand Jam, with a pre-positioned cannon in co-op. The pilot fires the cannon once, uses nearby healing and never repositions the gun. Of 20 attempts, six wiped and fourteen were still fighting after ten minutes. The closest crew dealt 44,702 of the required 90,720 damage. The damage budget shows room for a win with better aim and coordination. No ten-minute win was observed.

## Counts by crew size

Each cell gives **Vacation / beat Santa / defeat / unresolved** out of 216 attempts. The last column counts Easy opening clears on each calendar. No Medium or Hard crew cleared day one in this sample.

| Elves | Easy 5 | Easy 12 | Medium 5 | Medium 12 | Hard 5 | Hard 12 | Easy day one, 5 / 12 |
| ---: | --- | --- | --- | --- | --- | --- | ---: |
| 1 | 35 / 52 / 129 / 0 | 47 / 75 / 94 / 0 | 13 / 27 / 176 / 0 | 20 / 46 / 150 / 0 | 0 / 0 / 216 / 0 | 0 / 0 / 216 / 0 | 13 / 12 |
| 2 | 41 / 78 / 97 / 0 | 42 / 79 / 95 / 0 | 22 / 22 / 172 / 0 | 13 / 20 / 183 / 0 | 0 / 0 / 215 / 1 | 0 / 0 / 215 / 1 | 15 / 2 |
| 3 | 53 / 84 / 78 / 1 | 41 / 90 / 84 / 1 | 6 / 40 / 170 / 0 | 14 / 29 / 173 / 0 | 0 / 0 / 216 / 0 | 0 / 0 / 216 / 0 | 0 / 7 |
| 4 | 50 / 87 / 79 / 0 | 39 / 96 / 81 / 0 | 1 / 53 / 162 / 0 | 3 / 48 / 165 / 0 | 0 / 0 / 216 / 0 | 0 / 0 / 216 / 0 | 0 / 5 |
| 5 | 47 / 73 / 95 / 1 | 46 / 65 / 104 / 1 | 2 / 37 / 177 / 0 | 7 / 28 / 181 / 0 | 0 / 0 / 216 / 0 | 0 / 0 / 216 / 0 | 0 / 2 |
| 6 | 51 / 62 / 103 / 0 | 47 / 58 / 111 / 0 | 5 / 40 / 171 / 0 | 10 / 40 / 166 / 0 | 0 / 0 / 216 / 0 | 0 / 0 / 216 / 0 | 0 / 2 |
| 7 | 50 / 65 / 101 / 0 | 49 / 64 / 103 / 0 | 6 / 35 / 175 / 0 | 12 / 41 / 163 / 0 | 0 / 0 / 215 / 1 | 0 / 0 / 215 / 1 | 0 / 2 |
| 8 | 56 / 61 / 99 / 0 | 50 / 54 / 112 / 0 | 15 / 32 / 169 / 0 | 14 / 28 / 174 / 0 | 0 / 0 / 215 / 1 | 0 / 0 / 215 / 1 | 0 / 6 |
| 9 | 53 / 52 / 111 / 0 | 49 / 56 / 111 / 0 | 13 / 28 / 175 / 0 | 15 / 25 / 176 / 0 | 0 / 0 / 216 / 0 | 0 / 0 / 216 / 0 | 0 / 6 |
| 10 | 54 / 45 / 117 / 0 | 48 / 45 / 123 / 0 | 17 / 18 / 181 / 0 | 17 / 19 / 180 / 0 | 0 / 0 / 216 / 0 | 0 / 0 / 216 / 0 | 0 / 6 |

## Reproduce

Use Node 24 and the locked dependencies. Results go to `.work/evidence` by default. Set `EVIDENCE_DIR` to keep separate runs. The combined run uses the same seed range for every setup.

```sh
SAMPLES=216 OFFSET=108 pnpm test:balance:all
pnpm test:balance:report
pnpm test:balance:opening
pnpm test:balance:plans
EVIDENCE_DIR=.work/evidence/all-crews pnpm test:balance:plans --all
pnpm test:balance:gates
pnpm test:balance:skilled
pnpm test:balance:armed
pnpm test
pnpm build
```

The report reads the recorded seasons, verifies production and writes `outcomes.csv` with the matched vote counts. The extended plans command checks all 1,530 daily budgets and writes `crew-combat.json` for all 60 fights.

Use `pnpm test:balance` for five days or `pnpm test:balance:12` for twelve. Set `DIFFICULTY=medium` to run just one difficulty. The [old campaign report](campaign-balance.md) and [earlier simulation notes](simulation.md) preserve the previous baseline.
