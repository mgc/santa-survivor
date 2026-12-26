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
* A shift lasts **540 seconds**, with dusk in the final **180**. Completing the order leaves time to gather, stockpile, ship extras and defend the yard. A full wipe ends the shift early. A standing elf with a reserved seat can still return to rescue a downed crew. The clock keeps running, and a seat that expires no longer counts. Santa’s letter arrives 2.35 seconds into the reveal. The ordinary tally lasts 8 seconds and the Christmas Eve tally lasts 6.5. Dream Upgrades waits for unanimous connected readiness, including a renewed vote after any edit. There is no timer that buys or skips a design for an idle teammate. An idle player can disconnect.
* Every transition advances a phase number. Each active connection also has a strictly increasing message sequence. The room rejects stale movement and presses, caps movement at the current carrying speed and stops applying held directions after 430 ms without input. Station and combat decisions use authoritative positions and line of sight.
* Every ending uses a unanimous replay vote. The room retains its roster and starts a new calendar, stock, equipment, site supplies, weather sequence, score, bank, tracks, placements and order book.

### Work and scoring

* The starter stockpile has twice the opening car count in wood plus two logs, and one berry per car. Unclaimed starter supplies expire at the first collection. Supplies already in hand, on the ground, in a sled or in storage, as well as paid work, carry over. The team wakes at the courtyard. Hands and belt slots remain distinct. Loose equipment stays where it fell. Installing the Workbench nudges any object left in its empty bay clear of the new collision box.
* A visible bundle holds four loose units. A chop or mining stroke requires the equipped tool, stows it in an open belt slot and puts up to four units in hand. Any elf can gather sticks, stones, pinecones, berries, icicles and fallen logs. The axe and pickaxe can always be built from hand-gathered materials while those supplies last. Holly Hollow has pinecones for a two-elf lift. The tall spruce at Timber Run has four optional branches, one each for stacks of three through six elves. Each exposes four cones at the corresponding height. Only the top elf may pluck them. Ground supplies need a free-standing elf. The planner ignores high items. Essential sites work at ground level.
* The Magic Mill accepts up to 20 waiting units and holds three finished toys. It scans past a blocked order. Each start pays for one complete unit and assigns its own serial. Cancelling a waiting batch needs no refund. Paid jobs cannot be cancelled. Dawn resumes the remaining time on the same serial. The planner includes the next eligible automatic start when a paid job has at most ten seconds left at dawn. This protects the stock that job will claim before a player could reasonably cancel the waiting order. A completed toy, stored gift, snatch or drop always keeps its tag. The chest has 42 shelf slots in addition to pooled raw materials.
* Click or press C with a matching tool to remove 320 ms from the running job. The rate cap is one boost every 220 ms across the crew. A boost requires reach, a clear facing direction and the active serial. The server discards leftover progress on completion. The Swift mill shortens new cycles by 25% and the Long chute holds six finished toys.
* Basic paper takes 3.2 seconds. Fancy paper takes 4, ribbon takes 2.4 and a bag takes 0.75. E starts a basic fold. The table menu offers the other finishes. Scissors in the carrier's belt move into hand at the table, remove 510 ms per valid click and return to a free belt slot on collection. A finished fold goes to the owner if nearby and able to carry it. Otherwise anyone can collect it at the table.
* Only wrapped gifts staged with E before the bell count. Each goes to today's matching line, then the oldest matching debt, then extras. The star tracks today on the first four days and all outstanding work on the fifth. Every completed toy earns one production point at the chute. An extra earns one and a qualifying fancy or ribbon delivery earns one, including a fancy extra. Finishing day one earns the team one additional point even at zero output. All points settle once at the bell. Spending reduces the bank and leaves the run score intact.
* Night one can fund Axe. It always costs one point. An axe costs two sticks and a stone per copy. Sled is a separate two-point design after Axe. Pickaxe opens Mechanical and Electronic as independent purchases. The first equipment design installs the Workbench. Buying another design leaves it in place. The 24 paid designs cost 355 points altogether. The farming comparison below explains the change.

| Recipe | Inputs | Base cycle | Assist |
| --- | --- | ---: | --- |
| Wooden car | 2 wood | 15 s | Saw |
| Berry train | 2 wood, 1 berry | 17 s | Saw |
| Pine bird | 2 sticks, 1 pinecone | 17 s | Saw |
| Mechanical robot | 1 wood, 1 ore | 21 s | Screwdriver |
| Game console | 2 ore, 1 wisp | 24 s | Soldering iron |

[Recipes and per-unit crafts](../src/game/recipes.ts), [Snowflake costs and requirements](../src/game/designs.ts), [machine timing](../src/game/machine.ts), [matching and scoring](../src/game/orders.ts) and [global tuning](../src/game/rules.ts) supply the data for both rules and interface.

### Travel and orders

[The planner](../src/game/planner.ts) starts with paired targets of 3, 4, 7, 9 and 11. It multiplies by `(crew / 2) ^ 0.58`, rounds and caps at 20. A crew with Axe usually gets cars and trains after the opening shift. The hand-only fallback is a pine bird. From day three, committed toy designs add robots and consoles.

Every candidate is checked alongside all earlier shortfalls. The planner deducts manufactured toys and paid work, combines raw costs across recipes, accounts for missing harvesting tools and considers finite accessible patches, loose bundles, carried loads and storage. It estimates travel along marked trail bends, pickup and deposit time, normal mill cycles, folding and hand delivery. A 95-second allowance protects against uneven first loads, wildlife and scheduling. It reserves another 22 seconds per future date. It only accepts as many missing wisps as a single return bundle can carry and the dusk window can support at the committed cycle time. A mismatched or impossible candidate can give way to a simpler line.

As a last resort after exhausting regular options, a loose windfall beside the central fork can supply missing hand-gathered materials for a bird. It requires a trip, keeps harvested patches empty and never provides ore or wisps. The planner estimates a viable route at the start of a day. It cannot undo subsequent resource choices, prevent abandonment of supplies or erase earlier shortfalls after a crew consumes the last required resource.

A full sled carries sixteen loose units and two riders. Push it empty-handed with G. E loads the visible item or unloads at the chest. V mounts or dismounts. The first seated rider steers when nobody is pushing. The same terrain height field controls slopes, acceleration and scenery. The sled runs at 6.25 m/s on the flat, up to 13.5 m/s downhill. A loaded sled turns more slowly. A carrier needs both hands to lift a teammate. Lower the stack with Q before drawing a tool. Equipment remains available on later days. The fresh snow clears footprints, runner marks and blood each morning.

### Risk and the last stand

* A wolf has 54 HP, moves at 4.27 m/s, winds up for 0.78 s and deals 15 damage. Bears are slower, have more health and wind up for 1.31 s before a wider 29-damage strike. Predators can pursue a runner inside the gates while within 25 m. The collection bell clears them. Weather changes visibility and leaves the routes open.
* An ordinary drop bounces for 430 ms. Dropping from a stack, a jump or the sled adds fall time based on gravity. A drop from atop a standing six-elf column starts 8.8 m higher. A pickup has to wait for the landing.
* F slaps a friend without taking health. It knocks the whole visible load loose and breaks the stack above the struck elf. Stowed items stay put. F also repels creatures, hurts Santa and can trigger a barrel. The candy cane knocks enemies back, the sword sweeps a group, the bow reaches 26 m, the shotgun has a close spread and a grenade is single-use. Friendly weapon hits deal 45% of base damage, rounded up. Explosives damage the thrower and nearby friends.
* A fresh game has two powder barrels in the yard. A mitten, melee weapon, projectile, enemy blow or blast can start a 2.2-second fuse. Repeated hits leave the deadline alone. The wick pauses with work at the bell and resumes with its remaining time at dawn or in a siege. Anyone in the open within 5.4 m risks 44 damage. Creatures take 120 and defenses take 60. Cover shields an elf even if the cover breaks. The barrels never respawn during that run.
* Actual health loss sends one compact impact record with the direction of the blow. Both clients generate the same 91–132 flying droplets and mark their landings on the snow. A mitten slap, miss or protected revive leaves the snow clean. A running client retains the stains for the entire shift. A fresh connection or restored renderer rebuilds the most recent 128 impacts, including the end of day five in a siege.
* At zero health an elf drops the visible item and crawls. A nearby friend's E has priority and revives in place at 50 HP with two seconds of protection. Standing elves regain 2 HP/s after 12 seconds without a hit or revive.
* Each paid kit must be placed deliberately. Its footprint must clear the workshop deck. There is room for 36 defenses and six sleds. Barricades have 180 HP and block approaches until destroyed. Turrets have 85 HP. Nearby allies see health above damaged cover and a countdown while a triggered trap resets over 12 seconds. Turrets cover a 120° arc out to 15 m, firing once per 1.2 s without an ammunition trip. Bow, shotgun and turret hits check the terrain along the shot, including the bridge crest. Placed defenses are fixed and have no repair action. The team can craft and place more during the fight. The mill, wrapping table and deliveries close after the fifth collection.
* A clear book on day five earns Vacation. A shortfall starts the siege with the crew standing. Santa's health scales as `round(6500 × max(1.5, crew at dawn) ^ 0.89)`. He retreats alive at 16%, rounded up. Automatic defenses can bring him within a hit. An elf must drive him over the threshold. Waiting cannot win. Everyone down together during the siege gives Defeat.

### Santa’s attacks

| Attack | Warning | Impact | Avoidance |
| --- | --- | --- | --- |
| Arm sweep | 1.34 s | 32 damage within 2.93 m of the mark | Step past the circle |
| Stomp | 1.72 s | 36 within 4.5 m of the boot | Jump over the shock or run clear. The bottom elf of a stack must clear 22 cm |
| Flaming coal | 1.98 s, including 0.8 s in flight | 28 within 3.65 m of impact | Leave the fixed target. New cover intercepts the throw |

Santa alternates sweep and stomp at close range. After two close attacks he can throw at the farthest visible elf within 22 m. He can also throw at a retreating crew after his opening approach. Throws have an 8.5 s cooldown. Watch the bells, the raised boot, the glowing coal and the ground warning. A trap can interrupt the attack. A blast can light a barrel.

[Movement](../src/game/movement.ts), [hauling](../src/game/hauling.ts), [interactions](../src/game/interaction.ts), [damage](../src/game/damage.ts) and [enemy behavior](../src/game/combat.ts) contain the corresponding rules.

## What the scripts measured

The [expedition driver](../tests/expedition.ts) ran six five-day campaigns per crew size using the same movement, pickup, station and vote messages the room processes. One hauler and one maker worked. The extra seats voted and were available to fend off nearby wildlife. No sled, speed clicks, object grants, teleports or early bells were needed in these 30 runs. Shifts ran the full fixed-step calendar under a simulated clock. Each ordinary vote used 90 seconds after the 8-second tally.

The six routes covered a mixed build, saving wisps, a mechanical build, delaying Axe, leaving a car owed and playing entirely without Axe. All 30 cleared their ledger by the fifth cutoff. Every run deliberately pursued the objectives. The scripts measure feasibility. They cannot predict a group's chance of winning. Here the mixed build banks points when it reaches an unaffordable design on its priority list. The pair, for example, kept 14 while saving for the 16-point Swift mill.

| Elves | First order finished | One-car debt cleared by day-two quota finish | Latest delivery in any run | Mixed build's unspent bank after night four | Designs left | Unarmed siege |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 58.30 s | 124.43 s | 484.20 s | 14 | 20 | 429.9 s |
| 3 | 73.30 s | 141.77 s | 459.10 s | 0 | 18 | 395.5 s |
| 4 | 73.30 s | 153.47 s | 483.60 s | 1 | 17 | 378.0 s |
| 5 | 88.33 s | 162.43 s | 484.57 s | 7 | 17 | 444.4 s |
| 6 | 103.33 s | 181.43 s | 504.93 s | 12 | 17 | 371.0 s |

* The scripted first parcel reached the tree in 28.27 s. The pair completed a normal second day in 102.47 s. Skipping Axe yielded four hand-gathered birds in 102.90 s. That route became more demanding as nearby loose sites ran out.
* In a [controlled comparison](../tests/campaign.test.ts), the same three-car opening paid four points to a pair and to a crew joined by four more elves during the day. A fourth car on the shelf raised the payout to five. Delivering it as a basic extra raised the payout to six. Neither choice credited tomorrow's order.
* The mixed pair started day four with two ore. It spent 280.70 s on day three with queued work and an idle mill, mostly waiting for dusk. A separate pair that had saved three wisps started day three with only 7.77 s of mill waiting. These are different seeds. Use the matched storm fixture below to isolate the effect of stored wisps.
* In an isolated [haul fixture](../tests/hauls.ts), four hand hauls of 16 logs total took 136.00 s. One sled haul of the same 16 logs took 27.96 s with two riders on the return. The loaded downhill leg took 9.10 s and the four-log walk took about 16.0 s. This comparison begins with equipment at the lane and includes loading and unloading.
* [Storm fixtures](../tests/forecast.ts) ran twelve seeds each with zero, two and four stored wisps, two consoles owed, two newly requested, enough ore and no speed upgrades. With no saved wisp the final console reached the tree 150.53–151.37 s after first glow despite the pursuing wolf. With two or four saved, the last delivery landed at 99.90 s. Two saved wisps let the mill work during the trip. Four saved removed that trip.
* A separate debt exercise left all four earlier dates unpaid. At seed 3 the pair recovered 25 gifts with hand supplies by 502.17 s. With Axe it recovered 26 by 448.40 s. Another 15,000 planner evaluations used 100 seeds, six committed design sets and five crew sizes. They kept every earlier order outstanding. All 15,000 produced a nonempty list inside the modeled budgets.
* [The separate siege script](../tests/scripted-fight.ts) used all seats, no weapon designs and no defenses. Three-tick decisions followed the strike telegraphs, prioritized revives, attacked minions and maneuvered around Santa. All five party sizes reached Freedom. The unit tests also cover an idle wipe, retreat without killing Santa, replay, contested gear, serial preservation and exact bell boundaries.
* [Pickup and landing checks](../tests/rules.test.ts) cover a loaded sled parked over a dropped parcel, an elf standing above it and free approaches beside each static obstacle. [Night transitions](../tests/campaign.test.ts) cover all eight supplies across hands, sled cargo and snow, a vote after the entire crew went down and a 30-minute wait for an idle seat. Paid work stayed frozen until that seat disconnected. [Planner checks](../tests/planner.test.ts) include building the Workbench over an item and a barricade occupying the proposed emergency supply spot.

### One mill with two and six players

The [workshop comparison](../tests/workshop-pace.ts) isolates the time spent making and moving gifts. It starts on day five with exact materials, unlocked designs and three tools per helper. Blue queues, takes, wraps in basic paper and walks to the tree for every toy. The 11-gift list has three cars, three trains, three robots and two consoles. The 20-gift list has five cars, five trains, six robots and four consoles. Consoles run first. Both crew sizes made the same 11-gift delivery times. The table gives time from the start of the fixture through the last staging.

| Tool use | 11 gifts · 2 or 6 elves | Accepted strokes | 20 gifts · 6 elves | Accepted strokes |
| --- | ---: | ---: | ---: | ---: |
| Let the mill run | 213.70 s | 0 | 388.70 s | 0 |
| Four strokes per job | 199.60 s | 44 | 363.10 s | 80 |
| Solder the consoles only | 187.60 s | 82 | 336.53 s | 164 |
| Help every job | 111.43 s | 355 | 198.20 s | 655 |

Steady help means one aimed press every eight server ticks, or 3.75 per second. On the 20-gift run the mill finished at 175.50 s. Carrying and wrapping the remaining toys took another 22.70 s. With a clear aisle beside the mill, rotating the five helpers by job gave each of them 127–132 strokes and the same finish time. All five clicking in unison took 3,275 presses to get the same 655 accepted strokes. The shared cooldown protects the pace even when several friends own tools. A human session can test whether short bursts or changing helpers feel comfortable. See `pace` in the [balance report](../evidence/full/balance.json).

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
| Deliver 11 extras, prioritize ribbon | 165 · 0 → 1 → 5 | 184 · 0 → 0 → 5 | 204 · 0 → 0 → 5 |
| Push ribbon volume further | 240 · 0 → 0 → 4 | 211 · 0 → 0 → 5 | 231 · 0 → 0 → 4 |

At 100 points, a four-elf ribbon team could buy everything with four extra cars per day. Increasing costs for powerful tools, mill upgrades, Snow shoes, weapons and defenses brought the total to 175. Four and six seats could still clear the tree by delivering eleven extra cars a day. The last row pushes further. The pair shipped 11, 18, 20 and 20 extra cars across the first four shifts. Four and six seats shipped 11, 14, 14 and 14. The six-elf version staged its last extra with 14.90 seconds to spare on the fourth day. All three reached Vacation. Under the final prices, the pair still had to forgo Electronic toys, Screwdriver, Soldering iron and Turret. These strategies test heavy output. They do not establish an upper bound.

**Current pricing.** Axe stays at one point. The first eleven other designs use their listed prices, the next six add six points apiece and the final six add 24 apiece. Dream Upgrades previews the full price and shows approaching increases. Each purchase keeps its price across votes. An undo returns exactly what that elf spent. The next choice fills the cheapest available slot so earlier refunds never reprice another elf’s choice. A purchase that loses a simultaneous race across a price boundary needs a new quote. The [network race test](../tests/race.ts) exercises that case. The raw report gives every purchase under `farming.former`, `farming.flat` and `farming.current`.

**How much time can stockpiling buy?** A separate pair shelved five extra cars and five extra trains daily without unlocking new toy families. Of 20 toys on the shelf at the fifth dawn, eight matched seed 301's order for eleven. On seed 300 the shelf covered all eleven. The team still had to carry, wrap and stage each one, taking 124.40 s and earning no new production points.

**Can a crew repay two whole advanced days?** Sixteen further campaigns earned both toy families, skipped the third and fourth dates, then faced 16–21 earlier gifts plus the new order. The runs included zero or three saved wisps and four cases in which a six-elf team shrank to two before the last vote. All cleared the ledger. The tightest pair finished in a storm at 529.90 s, leaving 10.10 s of margin. A missed route or prolonged fight could readily change that outcome.

### Does siege preparation matter?

In the [paired preparation test](../tests/prepared.ts), two elves earned all defense designs, gathered materials, built four kits and left one car outstanding. The work took 421.60 s on day five. Both variants carried the spare trap into the siege. One placed all four kits with E, including that final trap during the fight. The other used X at the same spots. Both had identical raw stock, score and no weapon designs.

| When the elves engaged | Loose kits | Placed defenses | Turret shots | Trap triggers |
| --- | ---: | ---: | ---: | ---: |
| Immediately | 450.7 s | 444.9 s | 8 | 0 |
| After holding for 12 seconds | 457.6 s | 328.0 s | 250 | 1 |

All four trials reached Freedom. Times include the initial hold. Charging past the defenses left little time in the turret's arc. Waiting let the attackers reach the lane trap and break the barricade. A separate [combat check](../tests/combat.test.ts) confirms automatic hits stop one point above retreat.

## What still needs people

Give a fresh pair only the invite link. Record when they first find the woodpile, chest, chute, paper and roots, and the time of their first unaided delivery. Ask which choices they would undo, whether the pressure arrives too late and how much downtime they spent planning or making optional gifts. Watch whether anyone voluntarily takes the sled out again, risks another wisp or starts another campaign. The automated timings cannot answer those questions.

