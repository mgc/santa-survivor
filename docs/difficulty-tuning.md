# Tuning a workshop together

Walk up to the Workbench during a campaign, press **E** or **Tab**, and select **Difficulty** to open **Tune Difficulty**. Anyone in the room can edit and publish. The game clock keeps running.

![Upgrade pricing in the Workshop tab with a proposed 140% cost beside the live 100% price, Snowflake branches and yard supplies](difficulty-tuning/upgrade-pricing.png)

In **Workshop**, adjust **Upgrade costs** to preview prices in Dream Upgrades. The dashed lines mark live prices. Select a branch to see the cost of each design.

Quick Game starts at 100%. In 12 Days the defaults are 120% on Easy, 130% on Medium and 140% on Hard. The percentage applies separately to each design. Snowshoes use the dawn crew size before rounding. Changing the preview crew updates the price, branch totals and simulated purchases. Each elf still needs three sticks per pair.

| Snowshoes unlock | Quick Game, all levels | Easy 12 Days | Medium 12 Days | Hard 12 Days |
| --- | ---: | ---: | ---: | ---: |
| Solo | 3 | 4 | 4 | 4 |
| 2–4 elves | 4 | 5 | 5 | 6 |
| 5–10 elves | 5 | 6 | 7 | 7 |

At 140%, **Bone knife** on Weapons goes from 2 to 3 points and **Millinery** on Mobility goes from 4 to 6. The materials you need to craft a knife or hat stay the same.

## Try a change

1. Pick Easy, Medium or Hard, then 5 or 12 days. These are six independent presets. Switching between them here only changes your view.
2. Select a day in the order chart. Change the base toy count or cap with the slider or enter an exact number. Gold fields show the live value. Click that value to undo a single edit.
3. Try different preview crews, toy designs and work speeds. When the planner can require extra wood, **Workshop** lets you compare a two-person saw with crafting from sticks. Solo crews use sticks. These choices stay local.
4. Choose **Simulate** to compare the draft with the current game for that preset. Compare how often the crew clears its backlog, which days run close to the bell, and how long an unarmed crew lasts against Santa.
5. Select the unsaved change count to review all edits, including other players’ changes. Select a row to jump to its setting. **Update Game publishes the whole list across all six presets.**

The editing count shows who has the window open. Hover over it to see their presets. A name beside a field means someone else has it focused. If two people edit the same number at once, Automerge chooses a common value. Check the shared draft before applying it.

**Discard preset edits** clears the shared proposal only for the selected preset. **Use defaults** proposes the built-in values for that preset. It takes **Update Game** to make them live. Closing the window keeps the draft available, including after a replay in the same room.

## What changes when

| Setting | Effect |
| --- | --- |
| Orders, shift and dusk length | The next dawn uses the new values. Today's clock, issued orders and outstanding deliveries stay intact. Day 1 piles are set when a campaign starts. |
| Day 4 onward · ± toys | The planner draws a whole number between the negative and positive limits, including zero. The default is ±1. Set it to zero for fixed targets. |
| Toy recipes and mill timing | The next job to start uses the new numbers. A paid job keeps its ingredients and finish time. |
| Upgrade costs | New Snowflake purchases use the percentage in Workshop. Each paid design rounds to the nearest point with a minimum of one. Free designs stay free. Undo refunds the price paid, even after a price change. |
| Redwoods & stick crafting | The planner may count redwoods or four sticks per wood when preparing orders. Players can always use either route. |
| Wildlife and wisps | New spawns use the updated settings. Current enemies stay in place. Speed and damage apply to ongoing combat. |
| Gate raids | One roll at dusk covers every enabled gate. Medium defaults to 60% and Hard to 80%. Easy disables both gates. |
| Workbench crows | The default chance is 25% at dawn starting on day 4 of Quick Game or day 9 of 12 Days. Once the flock arrives, changing the chance cannot trigger another attack that game. |
| Santa | Health and retreat update together, preserving damage already dealt. The next reinforcement check uses the new cap and schedules the following check at the new interval. |

Day one uses the scaled target as the total before the minimum increase. Solo takes half the pair target, rounded up, plus one. Keep at least two slots for solo and three for co-op. Co-op assigns one slot per elf to pine birds, up to four, and reserves at least one car and one train. The other slots split evenly between cars and trains. The yard supplies the ingredients for one car in solo or a car and a train in co-op, with one train’s worth of berries in either case. Changing the target alone does not enlarge the piles.

The time reserve and small crew caps apply on the middle shifts. **Christmas Eve pace** limits the estimated work as a percentage of shift time, using Swift mill and Gift bag as the reference for new jobs. This keeps the final vote from adding work just because the crew bought a faster mill or quicker wrapping. The actual forecast uses the crew’s purchases. Existing jobs keep their remaining time. The ingredient and dusk checks still apply. Above 100%, crews may need advance stock, early pickups or help at the mill.

Solo Santa uses separate health, damage and reinforcement settings. A single surviving teammate keeps the co-op rules. The [playtest report](balance-playtest.md) covers the six built-in presets.

## Reading the forecast

The chart shows one example season starting from a fresh valley. Its colored stacks show the orders for each day. In 12 Days, Santa reserves one robot per day from day 6 and one console per day from day 9, even at 0% share or with the designs locked. Time, tools, supplies and earlier debt limit the remaining slots. The dashed lines show how the corresponding live totals differ. In the price chart, hover over a purchased upgrade to see which night the crew bought it.

The supply graph compares use, including tools, against starting patches and daily wisp spawns. Extra trees are shown separately. Starter piles expire after day one. If the valley runs out, the planner can leave emergency bundles along the trail for a final basic order. The chart reports these separately and the simulation counts seasons that needed them. Distances, tools, dusk windows and lifting requirements can limit how much of the supply a crew can use.

The forecast runs 48 matched seeds for the selected draft and live rules. It uses the game's order planner, recipes, paths, mill, scoring and upgrade prices. Runs account for finite supplies and carry unfinished toys forward. Pace varies by crew and day. Combat interruptions and travel time are estimates. **All orders filled** means the crew finishes its entire ledger by the last bell, assuming the players survive the shifts. These counts describe the model and do not measure player win rates.

The **Upgrade timing** table shows the purchase order, scaled prices, mean purchase night and how often each design was affordable before the last shift. Crews save for the next listed design before buying anything below it. The mean excludes crews that never bought the design.

A separate 30 Hz siege test uses the game's actual combat code. The same scripted unarmed crew jumps, dodges, slaps and revives in each comparison, with a 750-second limit. This test runs even when all the simulated crews earned Vacation. The forecast worker never uses the room's random seed or changes the current game.

## Automerge fields

The [setting definitions](../src/game/tuning.ts) specify defaults, valid keys and integer ranges. The [shared editor](../src/coop/tuning.ts) stores sparse numeric overrides under `difficultyTuning` and pending differences under `proposedDifficultyTuning`. Each contains a map for each preset, such as `hard-12`. Missing or invalid values inherit the built-in setting, and each missing proposal inherits its live value. Existing room documents without either map start on the same defaults.

For example, these two edits to Hard over 12 days would raise upgrade prices by 25% and set day 8's base to six toys once published.

```json
{
  "proposedDifficultyTuning": {
    "hard-12": { "upgradeCostPercent": 125, "target8": 6 }
  }
}
```

Change individual fields in the existing maps so concurrent edits to other settings merge. Publishing updates the live leaves and clears the observed proposals in one Automerge change. A concurrent edit the publisher has not received remains a draft when it arrives. Presence and local preview controls stay outside the saved settings.

Run `pnpm test` for rule and merge coverage. Run `pnpm build` and `pnpm test:tuning` for the two-editor workflow and a third player joining late. The [campaign balance suites](simulation.md) exercise the longer input-driven campaigns.
