# Campaign balance playtest

**8,640 simulated seasons** cover every crew size from one to ten, both calendars and all three difficulties. Each setup has 144 runs. Each crew size and calendar has equal weight. These are bot benchmarks. Coordinated players can stockpile, specialize, use food, assist the mill and set crossfire that the ordinary pilots never try.

| Difficulty | Calendar | Day one clear | Vacation | Beat Santa | Defeat | Still fighting |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Easy | Quick Game | 0.00% | 23.26% | 30.49% | 46.11% | 0.14% |
| Easy | 12 Days | 2.57% | 19.72% | 31.11% | 49.03% | 0.14% |
| Easy | **Combined** | 1.28% | 21.49% | 30.80% | 47.57% | 0.14% |
| Medium | Quick Game | 0.00% | 4.17% | 15.56% | 80.28% | 0.00% |
| Medium | 12 Days | 0.00% | 6.74% | 15.21% | 78.06% | 0.00% |
| Medium | **Combined** | 0.00% | 5.45% | 15.38% | 79.17% | 0.00% |
| Hard | Quick Game | 0.00% | 0.00% | 0.00% | 99.86% | 0.14% |
| Hard | 12 Days | 0.00% | 0.00% | 0.00% | 99.79% | 0.21% |
| Hard | **Combined** | 0.00% | 0.00% | 0.00% | 99.83% | 0.17% |

A fight still running at 45 simulated minutes stays unresolved. Even if all five unfinished Hard fights ended in wins, that would give 5 out of 2,880, or 0.17%. There is no time limit on the live siege.

## What the rates measure

[The season runner](../tests/season.ts) uses the [production forecast](../src/game/forecast.ts) for shifts. It issues real orders, charges finite ingredients and upgrades, settles deliveries, carries debt, and estimates travel, interruptions and machine time. It varies pace equally among learning, steady and fast crews. Four in six routes pursue both toy families, one stops at mechanical and one stays wooden. Timber choices alternate. The fast pilot can take each toy in its final 850 ms. Estimated startup and final delivery cost 14 seconds together, or 36 seconds for a pair doing the opening lift first.

A clear ledger gets Vacation. Otherwise, a fresh final bell launches the [30 Hz fight](../src/game/scripted-fight.ts) with earned upgrades and footwear. These production crews fight unarmed, dodge, slap and revive. Each seed sets a response interval of 5–12 ticks with one tick of jitter either way. The production model estimates the time lost to wildlife, so it cannot reproduce a full crew wipe before the siege. The fight uses the game’s actual damage, pathfinding, spawns and retreat checks. Every defeat in the table is a siege wipe.

The same seeds recur across presets and sizes. Each cell is a small sample, and the differences between crews matter. On Medium Quick Game, crews of three to five earned Vacation in only one or two runs each. Their extra hands helped them in the siege. Large teams also faced more guards. Use the results to compare strategies and tune the game. Human win rates remain unmeasured.

## Tests with player controls

The following checks use the room simulation with inputs at 30 Hz and stay outside the outcome table.

- **Opening.** In 60 ordinary runs on seed 301 no crew cleared the list. The Easy crews missed one to four toys. Both Hard solo attempts went down. The starting piles cover the cars and train, and a solo elf gets a car in place of the bird. An Easy pair owes 26 gifts in Quick Game or 21 in 12 Days.
- **Skilled production.** The coordinated pilot takes emerging toys immediately, saves wisps, and hauls two extra loads of wood when enough daylight remains. It played through the last bell with four, six and ten elves on both calendars at all difficulties. On Easy it earned three Vacations in six attempts. The four-player crew missed two opening gifts and caught up on both calendars. The larger crews finished the opening with just 0.37 seconds left in Quick Game and 1.37 seconds in 12 Days. Medium finished one to six short and Hard finished ten to fourteen short.
- **Gate timing.** Hard crews of two to ten tried three opening seeds on each calendar. With idle elves on patrol during production, 27 of 27 survived each calendar. Waiting until after work left 6 of 27 standing in Quick Game and none in 12 Days.
- **Browser checks.** A late join preserved the opening quota. Two clients agreed through twelve shifts, eleven upgrade votes, Vacation and replay. The shared tuning editor published across calendars. A cannon hit brought Easy Santa from 5,000 to 4,000 HP, knocked him back and started a one-minute reload. These staged checks verify the interfaces and shared state.

## Pacing and equipment

The first shift allows debt. The middle shifts keep the normal time reserve. Christmas Eve budgets estimated work at 110% and 102% of shift time on Easy (Quick Game and 12 Days), 112% on Medium and 135% on Hard. More than 100% can require advance stock or production help. The planner still checks ingredients, tools, branch access and the dusk window. Shift lengths stay at five and four minutes.

Quick Game uses base upgrade prices. The long calendar uses 120%, 130% or 140% of base by difficulty. A robot is required from day six and a console from day nine. The [Workbench](difficulty-tuning.md) exposes the final pace, solo hit and solo reinforcement interval alongside the existing settings.

| Difficulty | Solo HP | Pair HP | HP per extra elf | Hit on solo / team | Guards solo / team | Cannon share |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Easy | 1,000 | 5,000 | 900 | 30 / 30 | 1 / 2 | 20% |
| Medium | 1,200 | 7,600 | 1,250 | 52 / 130 | 2 / 4 | 12% |
| Hard | 12,000 | 24,000 | 12,000 | 160 / 160 | 3 / 6 | 4% |

Santa retreats at 16% HP. The last dawn fixes his health and whether solo protection applies. The first reinforcement check is at 14 seconds. Solo intervals are 32, 42 and 9 seconds. In co-op the interval is 14, 11 or 9 seconds divided by the standing crew count raised to 0.91, 0.80 or 1.00 respectively, capped at the dawn crew count.

## Hard feasibility

[Budget tests](../tests/hard-budget.test.ts) check two separate spending plans.

**Vacation.** On forecast seed 73, the advanced route cleared all prior debt before Christmas Eve at every size on both calendars. The test charges all final recipes, even the ones missed by the pilot. It excludes expired starter stock, emergency supplies, redwoods and stick conversions. It checks for banked wisps, allowing one final dusk pickup in Quick Game. The tightest long route uses 106 of 108 ore. The Swift Mill fits the final queue with 15 seconds outside the mill if the queue owner uses up to four consecutive ice creams, paying a pinecone, four berries and a snowball each. Solo and pairs need none for this mill bound. This establishes a resource and machine-time budget for one seed. Gathering, wrapping and surviving on that schedule remain execution challenges.

**Siege.** The pickaxe, cane, bow, shotgun, grenades, barricades, turrets and fountain cost 77 design points in Quick Game or 108 in 12 Days. An example income budget makes 16 cars on the first day and 12 on each remaining pre-finale day in Quick Game, or 12 then six a day in 12 Days. Add bows after night one. With the opening award this yields 89 or 133 points, enough for those designs, bows, bags and faster walking. The supply check includes the cars, a shared axe, pickaxe, bow and fountain, plus a shotgun, turret, barricade, two grenades and Hand Jam per elf. Ten kits need 70 ore. The cannon takes two carriers and has no purchase price.

**Ten minutes.** Hard requires 10,080 damage per elf. Four cannon hits remove 1,920 per elf in co-op. Two grenade hits remove another 340 each. Budget one turret kill per elf and one close shotgun hit for every remaining possible guard, including every reinforcement check. At 54 damage per clean blast, that takes 210–213 accurate shotgun hits per elf in co-op, or 249 solo without the cannon. At 30 Hz the 1.64 second cooldown takes 50 ticks, allowing about 360 shots per elf. This requires 58–59% of those opportunities in co-op and 69% solo. Barricades, Hand Jam and the fountain receive no damage credit. A clean boss hit downs a healthy elf.

[Equipped trials](../tests/armed.ts) staged one turret per elf, one or two barricades, a fountain, shotguns, grenades and Hand Jam, with a pre-positioned cannon in co-op. The pilot fires the cannon once, uses nearby healing and never repositions the gun. Of 20 attempts, six wiped and fourteen were still fighting after ten minutes. The closest crew dealt 44,702 of the required 90,720 damage. The damage budget shows room for a win with better aim and coordination. No ten-minute win was observed.

## Counts by crew size

Each cell gives **Vacation / beat Santa / defeat / unresolved** out of 144 attempts. The last column counts opening clears in Easy 12 Days. All other opening counts were zero in this sample.

| Elves | Easy 5 | Easy 12 | Medium 5 | Medium 12 | Hard 5 | Hard 12 | Day one |
| ---: | --- | --- | --- | --- | --- | --- | ---: |
| 1 | 25 / 32 / 87 / 0 | 35 / 45 / 64 / 0 | 8 / 13 / 123 / 0 | 16 / 25 / 103 / 0 | 0 / 0 / 144 / 0 | 0 / 0 / 144 / 0 | 0 |
| 2 | 27 / 54 / 63 / 0 | 26 / 53 / 65 / 0 | 13 / 16 / 115 / 0 | 10 / 15 / 119 / 0 | 0 / 0 / 144 / 0 | 0 / 0 / 143 / 1 | 0 |
| 3 | 31 / 58 / 54 / 1 | 26 / 61 / 56 / 1 | 1 / 27 / 116 / 0 | 10 / 16 / 118 / 0 | 0 / 0 / 144 / 0 | 0 / 0 / 144 / 0 | 7 |
| 4 | 36 / 55 / 53 / 0 | 26 / 64 / 54 / 0 | 2 / 36 / 106 / 0 | 3 / 34 / 107 / 0 | 0 / 0 / 144 / 0 | 0 / 0 / 144 / 0 | 5 |
| 5 | 34 / 51 / 58 / 1 | 27 / 42 / 74 / 1 | 1 / 24 / 119 / 0 | 5 / 21 / 118 / 0 | 0 / 0 / 144 / 0 | 0 / 0 / 144 / 0 | 3 |
| 6 | 37 / 41 / 66 / 0 | 28 / 37 / 79 / 0 | 3 / 27 / 114 / 0 | 8 / 28 / 108 / 0 | 0 / 0 / 144 / 0 | 0 / 0 / 144 / 0 | 3 |
| 7 | 33 / 45 / 66 / 0 | 29 / 45 / 70 / 0 | 7 / 26 / 111 / 0 | 10 / 29 / 105 / 0 | 0 / 0 / 143 / 1 | 0 / 0 / 143 / 1 | 3 |
| 8 | 36 / 41 / 67 / 0 | 29 / 34 / 81 / 0 | 8 / 22 / 114 / 0 | 11 / 21 / 112 / 0 | 0 / 0 / 143 / 1 | 0 / 0 / 143 / 1 | 3 |
| 9 | 38 / 33 / 73 / 0 | 29 / 38 / 77 / 0 | 9 / 20 / 115 / 0 | 12 / 17 / 115 / 0 | 0 / 0 / 144 / 0 | 0 / 0 / 144 / 0 | 3 |
| 10 | 38 / 29 / 77 / 0 | 29 / 29 / 86 / 0 | 8 / 13 / 123 / 0 | 12 / 13 / 119 / 0 | 0 / 0 / 144 / 0 | 0 / 0 / 144 / 0 | 10 |

## Reproduce

Use Node 24 and the locked dependencies. Results go to `.work/evidence` by default. Set `EVIDENCE_DIR` to keep separate runs. The combined run uses the same seed range for every setup. Medium was rerun after tuning its reinforcement interval.

```sh
SAMPLES=144 OFFSET=108 pnpm test:balance:all
pnpm test:balance:opening
pnpm test:balance:gates
pnpm test:balance:skilled
pnpm test:balance:armed
pnpm test
pnpm build
```

Use `pnpm test:balance` for five days or `pnpm test:balance:12` for twelve. Set `DIFFICULTY=medium` to run just one difficulty. The [old campaign report](campaign-balance.md) and [earlier simulation notes](simulation.md) preserve the previous baseline.
