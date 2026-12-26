# Santa Survivor · Simulation and balance

[Shift](../src/game/shift.ts) is the room's clock and authority. The files under [src/game](../src/game) are TypeScript and have no renderer, browser or transport dependency. Calling `new Shift(seed)` gives a repeatable sequence of orders, weather and encounters. An ordinary room chooses its own seed. Snapshots contain today's list and the previous ledger. They omit the seed and future offers.

## Run the checks

From the project directory, with Node 24 and the locked dependencies installed, run the following.

```sh
pnpm test
EVIDENCE_DIR=evidence/full pnpm test:balance
```

The [raw measurements](../evidence/full/balance.json) include the per-day weather, opening stock, gifts owed, production, queue waits, purchases, dusk trips and times for each seed. These are scripted simulations. See the main README for independent browser and multiplayer checks.

## The decisions behind this build

### Clock and crew

* Two to six connected elves must each mark Ready. Empty slots never vote. The room link lasts through all five days, the siege and replay. Anyone can copy it with I. A new participant can join a live campaign and can vote in the current window. A filled or reserved seat is unavailable until departure or expiry. The crew size at dawn sets today’s orders, wild wisp count, predators, Santa’s starting health and minion cap. A late join or disconnect changes the count next dawn. A temporary dropout releases hands, stack and sled and loses its vote. The reserved seat keeps its belt until reconnection or expiry. Expiry drops the belt contents too. A permanent departure frees the slot. One elf can keep an existing shift going. A fresh campaign or replay needs at least two.
* A shift lasts **360 seconds**, with dusk in the final **120**. Completing the order leaves time to gather, stockpile, ship extras and defend the yard. A full wipe ends the shift early. A standing elf with a reserved seat can still return to rescue a downed crew. The clock keeps running, and a seat that expires no longer counts. Santa’s letter arrives 2.35 seconds into the reveal. The ordinary tally lasts 8 seconds and the Christmas Eve tally lasts 6.5. Dream Upgrades waits for unanimous connected readiness, including a renewed vote after any edit. There is no timer that buys or skips a design for an idle teammate. An idle player can disconnect.
* Every transition advances a phase number. Each active connection also has a strictly increasing message sequence. The room rejects stale movement and presses, caps movement at the current carrying speed and stops applying held directions after 430 ms without input. Station and combat decisions use authoritative positions and line of sight.
* Every ending uses a unanimous replay vote. The room retains its roster and starts a new calendar, stock, equipment, site supplies, weather sequence, score, bank, tracks, placements and order book.

### Work and scoring

* The starter stockpile has twice the opening car count in wood plus two logs, and one berry per car. Unclaimed starter supplies expire at the first collection. Supplies already in hand, on the ground, in a sled or in storage, as well as paid work, carry over. The team wakes at the courtyard. Hands and belt slots remain distinct. Loose equipment stays where it fell. Installing the Workbench nudges any object left in its empty bay clear of the new collision box.
* A visible bundle holds four loose units. A chop or mining stroke requires the equipped tool, stows it in an open belt slot and puts up to four units in hand. Any elf can gather sticks, stones, berries, icicles and fallen logs. The gate offers four sticks, four stones and four logs. The farther log pile holds eight. The axe and pickaxe can be built from hand-gathered materials while those supplies last.
* Every wild pinecone grows above a single elf’s reach. Even jumping fails. Use Q to stand on a teammate, then E to pluck cones. Holly Hollow and three higher sites each supply 16 to a pair. The tall spruce at Timber Run has four more branches, one for each stack of three through six elves. Each exposes four cones to the top elf. Ground supplies need a free-standing elf. The planner budgets both elves’ time for a lift and ignores branches above the crew’s reach. A lone remaining elf can still use a cone someone already collected.
* The Magic Mill accepts up to 20 waiting units and holds three finished toys. It scans past a blocked order. Each start pays for one complete unit and assigns its own serial. Cancelling a waiting batch needs no refund. Paid jobs cannot be cancelled. Dawn resumes the remaining time on the same serial. The planner includes the next eligible automatic start when a paid job has at most ten seconds left at dawn. This protects the stock that job will claim before a player could reasonably cancel the waiting order. A completed toy, stored gift, snatch or drop always keeps its tag. The chest has 42 shelf slots in addition to pooled raw materials.
* Click or press C with a matching tool to remove 320 ms from the running job. The rate cap is one boost every 220 ms across the crew. A boost requires reach, a clear facing direction and the active serial. The server discards leftover progress on completion. The Swift mill shortens new cycles by 25% and the Long chute holds six finished toys.
* Basic paper takes 3.2 seconds. Fancy paper takes 4, ribbon takes 2.4 and a bag takes 0.75. E starts a basic fold. The table menu offers the other finishes. Scissors in the carrier's belt move into hand at the table, remove 510 ms per valid click and return to a free belt slot on collection. A finished fold goes to the owner if nearby and able to carry it. Otherwise anyone can collect it at the table.
* Only wrapped gifts staged with E before the bell count. Each goes to today's matching line, then the oldest matching debt, then extras. The star tracks today on the first four days and all outstanding work on the fifth. Every completed toy earns one production point at the chute. An extra earns one and a qualifying fancy or ribbon delivery earns one, including a fancy extra. Finishing day one earns the team one additional point even at zero output. All points settle once at the bell. Spending reduces the bank and leaves the run score intact.
* Night one can fund Axe. It always costs one point. An axe costs two sticks and a stone per copy. Sled is a separate two-point design after Axe. Pickaxe opens Mechanical and Electronic as independent purchases. The first equipment design installs the Workbench. Buying another design leaves it in place. The 24 paid designs cost 355 points altogether. The farming comparison below explains the change.

| Recipe | Inputs | Base cycle | Assist |
| --- | --- | ---: | --- |
| Wooden car | 2 wood | 11 s | Saw |
| Berry train | 2 wood, 1 berry | 12 s | Saw |
| Pine bird | 2 sticks, 1 pinecone | 12 s | Saw |
| Mechanical robot | 1 wood, 1 ore | 15 s | Screwdriver |
| Game console | 2 ore, 1 wisp | 14 s | Soldering iron |

[Recipes and per-unit crafts](../src/game/recipes.ts), [Snowflake costs and requirements](../src/game/designs.ts), [machine timing](../src/game/machine.ts), [matching and scoring](../src/game/orders.ts) and [global tuning](../src/game/rules.ts) supply the data for both rules and interface.

### Travel and orders

[The planner](../src/game/planner.ts) starts with paired targets of 3, 4, 7, 9 and 11. It multiplies by `(crew / 2) ^ 0.58`, rounds and caps at 20. A crew with Axe usually gets cars and trains after the opening shift. The hand-only fallback is a pine bird. From day three, committed toy designs add robots and consoles.

Every candidate is checked alongside all earlier shortfalls. The planner deducts manufactured toys and paid work, combines raw costs across recipes, accounts for missing harvesting tools and considers finite accessible patches, loose bundles, carried loads and storage. It estimates travel along marked trail bends, pickup and deposit time, normal mill cycles, folding and hand delivery. A 54-second allowance protects against uneven first loads, wildlife and scheduling. It reserves another 26 seconds per future date. It only accepts as many missing wisps as a single return bundle can carry and the dusk window can support at the committed cycle time. A mismatched or impossible candidate can give way to a simpler line.

As a last resort after exhausting regular options, the planner requests one car. A loose windfall near the central fork can supply missing hand-gathered materials, including the two logs for that car. It still requires a trip, keeps harvested patches empty and never provides cones, ore or wisps. The planner estimates a viable route at the start of a day. It cannot undo subsequent resource choices, prevent abandonment of supplies or erase earlier shortfalls after a crew consumes the last required resource.

An empty-handed elf runs at 5.6 m/s on the flat. The walking upgrade adds 20% of that base speed. Snowshoes add another 30% of the base on snow and appear on the team’s boots.

A full sled carries sixteen loose units and two riders. Push it empty-handed with G. E loads the visible item or unloads at the chest. V mounts or dismounts. The first seated rider steers when nobody is pushing. The same terrain height field controls slopes, acceleration and scenery. The sled runs at 6.85 m/s on the flat, up to 13.5 m/s downhill. A loaded sled turns more slowly. A carrier needs both hands to lift a teammate. Lower the stack with Q before drawing a tool. Equipment remains available on later days. The fresh snow clears footprints, runner marks and blood each morning.

### Timber Run

The [crows](../src/game/crows.ts) have their own random sequence. Each dawn on days two, three and four has an independent 50% chance of three birds. The whole crew sees the same result, including anyone who joins after dawn. A quiet morning does not influence the next roll. Visiting the ridge does not change the weather, orders or dusk animals.

Approach within 10.2 m of a roost on the northern ridge and all three lift off, calling in sequence. They take turns swooping, moving on to the next nearby elf after each pass. The first strike lands around 3.2 seconds after takeoff. Another follows about every 2.3 seconds if there is a clear path. Birds track a moving target into the dive and commit to their final course about 0.46 seconds before contact. There is no target marker. A low pass can cost one elf **15 HP**. A late change of direction or jump can save you. Run back through the arch and the birds return to the trees when the last elf has cleared the ridge. The bell ends the encounter.

The [two-player recording](../evidence/full/crows/crows.webm) covers the approach, a hit and an escape. The [simulation tests](../tests/crows.test.ts) also cover shared targets, a new arrival, protection, a dropped load and replay.

### Risk and the last stand

* A wolf has 92 HP, runs at 6.05 m/s, winds up for 0.55 s and hits for 36. Three bites drop a healthy elf. As a wolf closes head-on, the camera eases to one shoulder so the hat leaves the bite visible. Steering and the attack direction stay under mouse control. Six mitten hits can kill the wolf, but a solo slap cannot interrupt the bite. A second elf can knock the wolf back with a follow-up within 520 ms. Bears are slower, have more health and wind up for 1.31 s before a wider 29-damage strike. Predators can pursue a runner inside the gates while within 25 m. The collection bell clears them. Weather changes visibility and leaves the routes open.
* An ordinary drop bounces for 430 ms. Dropping from a stack, a jump or the sled adds fall time based on gravity. A drop from atop a standing six-elf column starts 8.8 m higher. A pickup has to wait for the landing.
* Left click or C swings the equipped axe or pickaxe at an enemy, fires a weapon or helps the matching machine. Axes deal 25 damage and picks deal 22. Neither harvesting tool harms a friend. Left click and C also chop or mine the indicated patch when there is no target to strike. E can still harvest during a fight. F slaps a friend without taking health. It knocks the whole visible load loose and breaks the stack above the struck elf. Stowed items stay put. F also repels creatures, hurts Santa and can trigger a barrel. The candy cane knocks enemies back, the sword sweeps a group, the bow reaches 26 m, the shotgun has a close spread and a grenade is single-use. Friendly weapon hits deal 45% of base damage, rounded up. Explosives damage the thrower and nearby friends.
* A fresh game has two powder barrels in the yard. A mitten, melee weapon, projectile, enemy blow or blast can start a 2.2-second fuse. Repeated hits leave the deadline alone. Ramming the barrel with a moving sled at 2 m/s or more sets it off immediately, even with a lit fuse. This works both on the runners and at the handles. The wick pauses with work at the bell and resumes with its remaining time at dawn or in a siege. Anyone in the open within 5.4 m risks 44 damage. Creatures take 120 and defenses take 60. Cover shields an elf even if the cover breaks. The barrels never respawn during that run.
* Actual health loss sends one compact impact record with the direction of the blow. Both clients generate the same 91–132 flying droplets and mark their landings on the snow. A mitten slap, miss or protected revive leaves the snow clean. A running client retains the stains for the entire shift. A fresh connection or restored renderer rebuilds the most recent 128 impacts, including the end of day five in a siege.
* At zero health an elf drops the visible item and crawls. A nearby friend's E has priority and revives in place at 50 HP with two seconds of protection. Standing elves regain 2 HP/s after 12 seconds without a hit or revive.
* Each paid kit must be placed deliberately. Its footprint must clear the workshop deck. There is room for 36 defenses and six sleds. Barricades have 180 HP and block approaches until destroyed. Turrets have 85 HP. Nearby allies see health above damaged cover and a countdown while a triggered trap resets over 12 seconds. Turrets cover a 120° arc out to 15 m, firing once per 1.2 s without an ammunition trip. Bow, shotgun and turret hits check the terrain along the shot, including the bridge crest. Placed defenses are fixed and have no repair action. The team can craft and place more during the fight. The mill, wrapping table and deliveries close after the fifth collection.
* A clear book on day five earns Vacation. A shortfall starts the siege with the crew standing. Santa's health scales as `round(6500 × max(1.5, crew at dawn) ^ 0.89)`. He retreats alive at 16%, rounded up. Automatic defenses can bring him within a hit. An elf must drive him over the threshold. Waiting cannot win. Everyone down together during the siege gives Defeat.

### Santa’s attacks

| Attack | Warning | Impact | Avoidance |
| --- | --- | --- | --- |
| Arm sweep | 1.05 s | 44 damage within 3.1 m of the mark | Step past the circle |
| Stomp | 1.4 s | 47 within 4.7 m of the boot | Jump over the shock or run clear. The bottom elf of a stack must clear 22 cm |
| Flaming coal | 1.57 s, including 0.7 s in flight | 40 within 3.8 m of impact | Leave the fixed target. New cover intercepts the throw |

Santa moves at 2.72 m/s and alternates sweep and stomp at close range. Recovery takes 1.17 s for a sweep, 1.1 s for a stomp and 0.98 s for a throw. His minions have 48 HP, run at 3.55 m/s and deal 18 damage after a 0.68 s wind-up. After two close attacks he can throw at the farthest visible elf within 22 m. He can also throw at a retreating crew after his opening approach. Throws have a 6.4 s cooldown. Watch the bells, the raised boot, the glowing coal and the ground warning. A trap can interrupt the attack. A blast can light a barrel.

[Movement](../src/game/movement.ts), [hauling](../src/game/hauling.ts), [interactions](../src/game/interaction.ts), [damage](../src/game/damage.ts) and [enemy behavior](../src/game/combat.ts) contain the corresponding rules.

## What the scripts measured

The [expedition driver](../tests/expedition.ts) ran six five-day campaigns per crew size using the same movement, pickup, station and vote messages the room processes. One hauler and one maker worked. A third elf could help with branches, fruit and wisps and a fourth could split a large logging order. Everyone voted. No sled, speed clicks, object grants, teleports or early bells were needed in these 30 runs. Shifts ran the full fixed-step calendar under a simulated clock. Each ordinary vote used 90 seconds after the 8-second tally.

The six routes covered a mixed build, saving wisps, a mechanical build, delaying Axe, leaving a car owed and playing entirely without Axe. All 30 cleared their ledger by the fifth cutoff. Every run deliberately pursued the objectives. The scripts measure feasibility. They cannot predict a group's chance of winning. Here the mixed build banks points when it reaches an unaffordable design on its priority list. The pair, for example, kept 14 while saving for the 16-point Swift mill.

| Elves | First order finished | One-car debt cleared by day-two quota finish | Latest delivery in any run | Mixed build's unspent bank after night four | Designs left | Unarmed siege |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 45.63 s | 93.83 s | 331.10 s | 14 | 20 | 402.7 s |
| 3 | 56.63 s | 106.03 s | 315.87 s | 0 | 18 | 404.9 s |
| 4 | 56.63 s | 117.03 s | 330.37 s | 1 | 17 | 370.4 s |
| 5 | 67.63 s | 126.03 s | 331.17 s | 7 | 17 | 424.8 s |
| 6 | 78.67 s | 139.03 s | 340.50 s | 12 | 17 | 490.2 s |

* The scripted first parcel reached the tree in 23.60 s. The pair completed a normal second day in 81.83 s. A pair with no Axe made four birds in 75.67 s, including the shoulder lift. The same pair delivered eleven birds in 194.47 s on day five.
* In a [controlled comparison](../tests/campaign.test.ts), the same three-car opening paid four points to a pair and to a crew joined by four more elves during the day. A fourth car on the shelf raised the payout to five. Delivering it as a basic extra raised the payout to six. Neither choice credited tomorrow's order.
* The mixed pair spent 186.50 s on day three with queued work and an idle mill, mostly waiting for dusk. A pair that had saved three wisps saw only 7.17 s of waiting. These are different seeds. The matched storm fixture below isolates the effect of stored wisps.
* In a [haul fixture](../tests/hauls.ts), four hand hauls of 16 logs total took 125.80 s. One sled haul of the same 16 logs took 26.29 s with two riders on the return. The loaded downhill leg took 8.60 s and the four-log walk took 14.77 s. Both crews began with equipment at the lane. Totals include harvesting, loading and unloading.
* [Storm fixtures](../tests/forecast.ts) ran twelve seeds each with zero, two and four stored wisps, two consoles owed, two newly requested, enough ore and no speed upgrades. With no saved wisp the final console reached the tree 107.13–107.93 s after first glow despite the pursuing wolf. Two saved wisps let the mill work during the trip for a finish in 74.43–76.13 s. Four saved removed the trip and cut the time to 59.40 s.
* A separate debt exercise left all four earlier dates unpaid. At seed 3 the pair recovered 16 gifts with hand supplies by 283.07 s. With Axe it recovered 22 by 285.77 s. Another 15,000 planner evaluations used 100 seeds, six committed design sets and five crew sizes. They kept every earlier order outstanding. All 15,000 produced a nonempty list inside the modeled budgets. There were 422 distinct lists and up to 32 gifts due including debt.
* [The separate siege script](../tests/scripted-fight.ts) used all seats, no weapon designs and no defenses. Three-tick decisions followed the strike telegraphs, prioritized revives, attacked minions and maneuvered around Santa. All five party sizes reached Freedom. The unit tests also cover an idle wipe, retreat without killing Santa, replay, contested gear, serial preservation and exact bell boundaries.
* [Pickup and landing checks](../tests/rules.test.ts) cover a loaded sled parked over a dropped parcel, an elf standing above it and free approaches beside each static obstacle. [Night transitions](../tests/campaign.test.ts) cover all eight supplies across hands, sled cargo and snow, a vote after the entire crew went down and a 30-minute wait for an idle seat. Paid work stayed frozen until that seat disconnected. [Planner checks](../tests/planner.test.ts) include building the Workbench over an item and a barricade occupying the proposed emergency supply spot.

### One mill with two and six players

The [workshop comparison](../tests/workshop-pace.ts) isolates the time spent making and moving gifts. It starts on day five with exact materials, unlocked designs and three tools per helper. Blue queues, takes, wraps in basic paper and walks to the tree for every toy. The 11-gift list has three cars, three trains, three robots and two consoles. The 20-gift list has five cars, five trains, six robots and four consoles. Consoles run first. Both crew sizes made the same 11-gift delivery times. The table gives time from the start of the fixture through the last staging.

| Tool use | 11 gifts · 2 or 6 elves | Accepted strokes | 20 gifts · 6 elves | Accepted strokes |
| --- | ---: | ---: | ---: | ---: |
| Let the mill run | 148.50 s | 0 | 267.50 s | 0 |
| Four strokes per job | 134.40 s | 44 | 241.90 s | 80 |
| Solder the consoles only | 133.33 s | 48 | 237.20 s | 96 |
| Help every job | 98.73 s | 246 | 176.13 s | 452 |

Steady help means one aimed press every eight server ticks, or 3.75 per second. On the 20-gift run the mill finished at 149.67 s. Carrying and wrapping the remaining toys took another 26.46 s. With a clear aisle beside the mill, rotating the five helpers by job gave each of them 90–92 strokes and the same finish time. All five clicking in unison took 2,260 presses to get the same 452 accepted strokes. The shared cooldown protects the pace even when several friends own tools. A human session can test whether short bursts or changing helpers feel comfortable. See `pace` in the [balance report](../evidence/full/balance.json).

### Repeated extras and the price change

The [farming script](../tests/farming.ts) plays the same 28 full campaigns at each of three sets of prices. Two elves handle travel and production. The team fills the order and adds cheap cars each day through night four. A storage team shelves the surplus and retrieves matches on later dates. The ribbon team prioritizes quality and sticks with wooden toys until the last vote. The mixed team buys both advanced families before ribbon. These scripts continue past unaffordable designs to try cheaper alternatives.

The table uses seed 301. Each cell gives the **score through night four** followed by **unbought designs** at the original 100-point total, the 175-point flat prices and the current 355-point total. Awards stayed identical in these runs.

| Strategy | 2 elves | 4 elves | 6 elves |
| --- | ---: | ---: | ---: |
| Store 4 extra cars daily | 35 · 14 → 14 → 14 | 41 · 12 → 15 → 15 | 49 · 10 → 13 → 13 |
| Deliver 4 basic extras | 56 · 8 → 14 → 14 | 66 · 6 → 12 → 12 | 77 · 3 → 9 → 11 |
| Deliver 4 extras, prioritize ribbon | 88 · 2 → 7 → 11 | 107 · 0 → 4 → 8 | 127 · 0 → 2 → 7 |
| Deliver 4 extras, mixed tech | 80 · 4 → 8 → 11 | 97 · 1 → 5 → 9 | 127 · 0 → 2 → 6 |
| Deliver 6 extras, prioritize ribbon | 110 · 0 → 5 → 8 | 129 · 0 → 2 → 7 | 149 · 0 → 1 → 6 |
| Deliver 6 extras, mixed tech | 110 · 0 → 4 → 8 | 129 · 0 → 2 → 6 | 149 · 0 → 1 → 6 |
| Deliver 7 then 11 extras daily with ribbon | 157 · 0 → 1 → 6 | 176 · 0 → 0 → 5 | 196 · 0 → 0 → 5 |
| Push ribbon volume further | 196 · 0 → 0 → 5 | 203 · 0 → 0 → 5 | 193 · 0 → 0 → 5 |

At 100 points, a four-elf ribbon team could buy everything with four extra cars per day. At 175, four and six seats could still clear the tree by delivering seven extras on the first day and eleven each day thereafter. The last row pushes further. The pair shipped 7, 17, 16 and 13 extra cars across the first four shifts. Four seats shipped 7, 14, 14 and 14. Six seats shipped 7, 13, 11 and 8. All three reached Vacation. Under the final prices each still passed up Screwdriver, Soldering iron, Trap, Turret and Sled. These strategies test heavy output. They do not establish an upper bound.

**Current pricing.** Axe stays at one point. The first eleven other designs use their listed prices, the next six add six points apiece and the final six add 24 apiece. Dream Upgrades previews the full price and shows approaching increases. Each purchase keeps its price across votes. An undo returns exactly what that elf spent. The next choice fills the cheapest available slot so earlier refunds never reprice another elf’s choice. A purchase that loses a simultaneous race across a price boundary needs a new quote. The [network race test](../tests/race.ts) exercises that case. The raw report gives every purchase under `farming.former`, `farming.flat` and `farming.current`.

**How much time can stockpiling buy?** A pair shelved extra cars and trains, three of each on day one, then five, five and six of each, without unlocking new toy families. On seed 301, nine of the 20 toys on the shelf at the last dawn matched the eleven gifts due. On seed 300 the shelf covered all eleven. The team still had to carry, wrap and stage them, taking 109.27 s and earning no new production points.

**Can a crew repay two whole advanced days?** Sixteen further campaigns earned both toy families, skipped the third and fourth dates, then faced 16–20 earlier gifts plus the new order. The runs included zero or three saved wisps and four cases in which a six-elf team shrank to two before the last vote. All cleared the ledger. The tightest pair finished in a storm at 342.43 s, leaving 17.57 s of margin. A missed route or prolonged fight could readily change that outcome.

### Does siege preparation matter?

In the [paired preparation test](../tests/prepared.ts), two elves earned all defense designs, gathered materials, built four kits and left one car outstanding. The work took 243.70 s on day five. Both variants carried the spare trap into the siege. One placed all four kits with E, including that final trap during the fight. The other used X at the same spots. Both had identical raw stock, score and no weapon designs.

| When the elves engaged | Loose kits | Placed defenses | Turret shots | Trap triggers |
| --- | ---: | ---: | ---: | ---: |
| Immediately | 402.7 s | 373.2 s | 54 | 0 |
| After holding for 12 seconds | 406.1 s | 298.7 s | 239 | 1 |

All four trials reached Freedom. Times include the initial hold. Charging past the defenses left little time in the turret's arc. Waiting let the attackers reach the lane trap and break the barricade. A separate [combat check](../tests/combat.test.ts) confirms automatic hits stop one point above retreat.

## What still needs people

Give a fresh pair only the invite link. Record when they first find the woodpile, chest, chute, paper and roots, and the time of their first unaided delivery. Ask which choices they would undo, whether the pressure arrives too late and how much downtime they spent planning or making optional gifts. Watch whether anyone voluntarily takes the sled out again, risks another wisp or starts another campaign. The automated timings cannot answer those questions.

