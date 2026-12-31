# Santa Survivor · Simulation and balance

[Shift](../src/game/shift.ts) is the room's clock and authority. The files under [src/game](../src/game) are TypeScript and have no renderer, browser or transport dependency. Calling `new Shift(seed)` gives a repeatable sequence of orders, weather and encounters. An ordinary room chooses its own seed. Snapshots contain today's list and the previous ledger. They omit the seed and future offers.

> **Earlier baseline**. See the [current balance playtest](balance-playtest.md) for the six presets, commands and results. The measurements and scripts below describe the build before the opening and siege changes.

The [balance baseline](../evidence/balance.json) includes the per-day weather, opening stock, gifts owed, production, queue waits, purchases, dusk trips and times for each seed. These are scripted simulations. See [Test a build](README.md#test-a-build) for independent browser and multiplayer checks.

## The decisions behind this build

### Clock and crew

* Two to ten connected elves start immediately on unanimous Ready votes. Once the lobby is 30 seconds old, a crew of five or more can start after a five-second countdown with one undecided elf. Empty slots never vote. The room link lasts through both calendar choices, the siege and replay. Anyone can copy it with I. A new participant can join a live campaign and can vote in the current window. A filled or reserved seat is unavailable until departure or expiry. The crew size at dawn sets today’s orders, wild wisp count, predators, Santa’s starting health and minion cap. A late join or disconnect changes the count next dawn. A temporary dropout releases hands, stack and sled and loses its vote. The reserved seat keeps its belt until reconnection or expiry. Expiry drops the belt contents too. An expired seat is available to a new player. One elf can start solo, keep an existing shift going or return to the lobby alone after any ending.
* Quick Game runs for **300 seconds** with dusk in the final **60**. In 12 Days the workshop runs for **240 seconds** with dusk in the final **30**. Before Christmas Eve, the bed can end a shift early once the square is clear. Christmas Eve always runs to the bell unless the crew falls or restarts. At the bell the mill and wrapping table pause, and deliveries close. When enemies are inside the fences, the crew must defeat them or draw them outside before the tally. Completing the order leaves time to gather, stockpile, ship extras and defend the yard. A full knockdown ends the game in Defeat. The fallen crew stays in view. The shift does not settle. A standing elf with a reserved seat can still return to rescue a downed crew. The clock keeps running, and a seat that expires no longer counts. Santa’s letter arrives 2.35 seconds into the reveal. The ordinary tally lasts 5 seconds and the Christmas Eve tally lasts 6.5. In Dream Upgrades, a crew of at least two gets one shared five-second deadline when just one connected elf is unready. Purchases and refunds preserve votes and the deadline. Unanimous readiness advances immediately. The timer clears if several players become unready or only one unready elf remains connected.
* The switch from work to clearing keeps the same phase number so combat continues without a break. Other phase changes advance it. Each elf’s worker rejects stale movement and presses by sequence number, caps movement at the current carrying speed and stops applying held directions after 430 ms without input. It checks reach and line of sight against its local view of the room.
* During a campaign, one elf can confirm **Restart Game** to return everyone to the lobby. After an ending, **Play again** takes effect immediately on unanimity, or after a three-second pause and a five-second countdown with just one undecided elf in a multiplayer crew. Both timers cancel if eligibility changes. The room keeps its roster and clears the previous campaign, including scores and ready marks. The day-one clock starts only after the crew readies up again or a lone player confirms a solo start.

### Team difficulty

Everyone shares the lobby settings. Choosing Easy sets five days. Medium and Hard set twelve. Either duration can then be selected by hand. Votes are preserved. Both choices lock at dawn. Restart and replay restore Easy and five days. The room keeps its published presets and pending edits. The selector, encounters and order planner use the same [preset values](../src/game/tuning.ts). Use the [shared Workbench tuner](difficulty-tuning.md) to edit and simulate each preset. The measurements below use the defaults.

| Setting | Extra base orders | Extra dusk hunters / opening minions | Pursuit speed | Attack damage | Wolf bite | Crow strike |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Easy | None | 0 | ×1 | ×1 | 36 | 15 |
| Medium | 25%, rounded up, minimum two | 2 | ×1.14 | ×1.30 | 47 | 20 |
| Hard | 50%, rounded up, minimum three | 4–10 / 4 | ×1.28 | ×1.60 | 58 | 24 |

On Medium and Hard a wolf approaches from 2 m outside the east gate three seconds after dusk. Hard also adds a bear on the western route. Halfway through dusk, with 30 seconds left in Quick Game or 15 in 12 Days, a wolf arrives outside the north gate and starts moving two seconds later. Hard sends one wolf per three dawn seats (rounded up) to each gate. Each additional wolf starts a second later and 2 m farther back. These packs can spot elves across the courtyard. Gate arrivals use the room clock, trigger a directional howl and leave the original attack windups and parry windows intact. A higher setting also raises the reinforcement cap and damage to defenses. Difficulty leaves the three-bird roost size and the 80% roll unchanged. The figures below describe Easy unless a setting is named.

### Work and scoring

* The starter stockpile has twice the opening car count in wood plus two logs, and one berry per car. A solo opening in 12 Days adds two more logs for the car that replaces the bird. Unclaimed starter supplies expire at the first collection. Supplies already in hand, on the ground, in a sled or in storage, as well as paid work, carry over. The team wakes at the courtyard. Hands and belt slots remain distinct. Loose equipment stays where it fell.
* The Workbench is open from day one. Four sticks make one wood bundle. It checks the entire batch against the crafter’s bundle, eligible helpers’ bundles within 2.6 m of the bench and shared chest stock, in that order. A shortage spends nothing. After payment, the first item goes into a free hand and any remaining items land beside the bench. Chest shelf space never limits a batch.
* A visible bundle holds four loose units. Swinging an axe or pickaxe leaves the tool equipped. Each pickaxe strike releases one piece of ore. Hold the left mouse button, C or the right trigger to repeat a chop or pickaxe strike every 680 ms. Stowing the tool, releasing the button or losing the target stops the swings. After a 430 ms flight, anyone can press E to add the piece to a bundle. When picking up an item, an equipped tool, weapon or unwrapped Walkie Talkie goes to a free belt slot. If all slots are taken it lands beside the player. Any elf can gather sticks, stones, berries, low icicles and fallen logs. The gate offers four sticks, four stones and four logs. The farther log pile holds eight. The axe and pickaxe can be built from hand-gathered materials while those supplies last.
* The first axe strike leaves a notch facing the cutter and drops one piece. The second separates the trunk from its stump. The trunk falls toward the notch and can knock down an elf until a teammate revives them. Branches bend into the snow. Small trees land with a softer thump and a brief camera pulse within nine metres. When the trunk settles, each swing releases another piece and shortens the log. The last cut leaves the stump. Fourteen tall oaks yield sixteen logs each, including four in the clearings east of Timber Run. Spruces, signpost firs and paired birches yield four sticks per site. The Christmas tree yields four sticks while staying upright. Felling a spruce releases its remaining pinecone.
* Two empty-handed elves have one second to claim opposite handles of the saw. Both pull using the [cannon carry rules](../src/game/carry.ts). A Bearrito cannot replace a partner. The saw moves at 3.8 m/s with both pulling together before upgrades. Either elf releasing, falling or leaving sets it down.
* At a cutting site, both elves must tap the same direction (A or D) within 360 ms of one another. Either direction can start a cut. Carriers use the round trip to the coordinator to correct clock differences before comparing press times. Successive strokes at the same site must reverse direction and be at least 680 ms apart. A lone or mistimed tap briefly nudges the blade. Only a matched stroke advances the cut and progress counter. Each matched pair counts as one axe stroke on oaks and settled logs. The coordinator checks the blade position and the target on both presses. A pending press expires if the crew moves away or drops the saw.
* Three redwoods grow together in a grove marked on the map. Each has a 2.12 m trunk and yields 64 wood. Only the two-handled saw can fell one. The first matched stroke aligns the blade with the trunk. Each stroke advances the cutting edge by one tenth of the diameter. The elves swap who pushes and who pulls on each matched stroke. Setting down the saw withdraws it to the nearer edge. Progress and the cut direction stay with the tree across releases and late joins.
* On stroke ten the tree falls, releasing four loose blocks. The tree tips toward the entry side where space permits. Near the boundary it tips into the valley. Once the log settles, a single axe swing or a matched saw stroke releases four more blocks. Both tools draw from the same fifteen sections. With **Redwoods & stick crafting** set to **Can require** (the default on 12 Days Hard), the planner can count standing redwoods once a crew of at least two has crafted a saw. It can also count wood left in fallen redwoods for a solo elf.
* Equipping an axe or pickaxe activates a waypoint to the nearest unspent oak, settled redwood log or ore vein. The axe guide follows nearby small trees from the first cut through the last. J clears the guide, as does stowing the tool.
* Each map assigns one cone to a random 10% of eligible small spruces, rounded to the nearest tree. Of every five cones, one is low, three take two elves and one takes three. Use Q to lift and E to pick from the top. A crow hat or hotdog lets one elf jump to the two-elf height. Chopping the tree, shooting a cone or picking it consumes the same supply. The planner counts the walk between trees and lets pairs stay stacked while filling a bundle.
* Three silver birches in Holly Hollow and three rock ledges on the Split Crown climb hold 64 icicles. One elf can pick 40. The other two clusters hold 12 each and need a shoulder lift to pick by hand. A bow or shotgun hit drops one icicle, just like a pinecone. Felling a birch releases its remaining ice.
* The coordinator rolls once per entry within 0.86 m of a stocked high cluster. A walker has a 60% chance to bring it down. The lead shard hits after 180 ms, knocks the walker down and leaves a blood splatter. A teammate can revive the elf as usual. Every remaining piece becomes a separate pickup when it lands. Low and empty sites are safe.
* The Magic Mill accepts up to 20 waiting units and holds three finished toys. It scans past a blocked order. Each start pays for one complete unit and assigns its own serial. It draws required materials from the operator’s bundle, then from teammates within 2.6 m of the chute, then from storage. Contributors must be standing, connected, clear of solid cover and free of sleds and shoulder stacks. A waiting unit starts when supplies arrive. A player can collect the emerging toy during its final 850 ms. Earlier output takes priority. Collecting early completes the job and awards the point exactly once. Cancelling a waiting batch needs no refund. Paid jobs cannot be cancelled. Dawn resumes the remaining time on the same serial. The planner includes the next eligible automatic start when a paid job has at most ten seconds left at dawn. This protects the stock that job will claim before a player could reasonably cancel the waiting order. A completed toy, stored gift, snatch or drop always keeps its tag. The chest has 42 shelf slots in addition to pooled raw materials.
* At the mill, a synchronized saw stroke removes 640 ms from a wooden toy. A wand cast speeds up the current toy by 30% for 440 ms. Holding renews the cast without resetting the animation clock. The coordinator checks the tool, job and distance on every tick. Multiple helpers share the same speed bonus. The Swift mill shortens new cycles by 25% and the Long chute holds six finished toys.
* Paper curls up around each toy in stages with a positional rustle and a chime when it closes. The animation and sound follow the actual job, including scissor boosts and interruptions. Basic paper takes 3.2 seconds. Fancy paper takes 4 and a bag takes 0.75. The crew starts with basic paper. At dawn, E switches to the last paper the crew bought and kept that night. Tab at the table lets an elf preselect a finish with empty hands or wrap a loose toy immediately. Each seat remembers its choice across shifts and a same-tab reconnect until the next paper upgrade. A replay with the design locked resets the finish to basic. X closes the menu and restores mouse look without dropping the toy. Scissors in the carrier's belt move into hand at the table, remove 510 ms per valid click and return to a free belt slot on collection. Before the bow upgrade, a finished fold goes to the owner if nearby and able to carry it. Otherwise anyone can collect it at the table. Ribbon bows adds a green mat on the right and makes pickup manual. Take a parcel from the left with E. Deliver it or aim right and press E to start the 2.4-second bow job. Press E to collect the finished gift. Both mats can run at once.
* Stage a single wrapped gift with E or carry a full big present into the delivery circle before the bell. Each toy goes to today's matching line, then the oldest matching debt, then extras. The star tracks today’s order. On Christmas Eve and on 12 Days shifts with no new order it tracks all outstanding work. Every completed toy earns one production point at the chute. Delivering a robot adds one point and delivering a console or Walkie Talkie adds two. An extra, Fancy paper and a bow each earn one point. A gift with a bow counts as fancy. These bonuses stack, including on make-up orders and toys made on a previous day. Finishing day one earns the team one additional point even at zero output. The tally awards these points once the square is clear. Spending reduces the bank and leaves the run score intact.
* Unlock Big present under Wrapping for 6 points and craft one on the ground outside the Workbench for 8 sticks. Pack four loose toys with E. Empty-handed elves can unpack with R or lift at opposite handles within one second of each other. The two carriers use the cannon’s steering, tension and ice rules. When the centre of a full, lifted box comes within 2.75 m of the fir (40 cm inside the gold ring), its four toys enter the delivery list together. At settlement, each earns two additional copies of its production, delivery bonus and extra points, including for toys made on previous days. Order counts stay one per toy. Undelivered boxes and contents persist overnight.
* Start with the axe recipe. Each axe costs two sticks and one stone at the Workbench. Follow each snowflake line from the center outward. The first night highlights Nimbleness (4 points), which opens Sled (2 points), Cross-country skis (6 points) and Snowshoes (18 points). Skis lead to Millinery (4 points) on the middle branch. Pickaxe opens Mechanical toys, which opens Electronic toys. Sharpened candy cane opens Bone knife for 2 points, Bow and Grenade. Bone knife leads to Sword and Bow leads to Shotgun. All three ore weapons also require Pickaxe. The Magic wand also follows Pickaxe. The Defenses arm splits at Barricade. The middle branch runs through Recorder to Chocolate fountain. Wooden armor leads to Turret above it and Trap leads to Explosive barrel below. Turret and Explosive barrel also require Pickaxe. Recorder and Wooden armor cost four and eight sticks to craft, respectively.

| Recipe | Inputs | Base cycle | Assist |
| --- | --- | ---: | --- |
| Wooden car | 2 wood | 11 s | Two-handled saw or Magic wand |
| Train | 2 wood, 1 berry | 12 s | Two-handled saw or Magic wand |
| Pine bird | 2 sticks, 1 pinecone | 12 s | Two-handled saw or Magic wand |
| Mechanical robot | 1 wood, 1 ore | 15 s | Magic wand |
| Game console | 2 ore, 1 wisp | 7 s | Magic wand |
| Walkie Talkie | 4 ore, 4 sticks, 1 wisp | 7 s | Magic wand |

[Recipes and per-unit crafts](../src/game/recipes.ts), [Snowflake costs and requirements](../src/game/designs.ts), [machine timing](../src/game/machine.ts), [matching and scoring](../src/game/orders.ts) and [global tuning](../src/game/rules.ts) supply the data for both rules and interface.

### First-night mobility

The crew starts with an empty bank. Making and delivering exactly the opening order earns 6–11 points on Easy, 8–13 on Medium and 9–15 on Hard, depending on crew size. These totals include the one-point first-day award. Each extra car made and delivered adds two points.

With the default upgrade prices, Nimbleness and Snowshoes together cost 22 points. The crew needs 24 to add Sled. The table shows how many extra cars an Easy crew needs to reach each threshold after the full opening order.

| Elves | Opening points | Extra cars for shoes and Nimbleness | Extra cars for all three |
| ---: | ---: | ---: | ---: |
| 1–2 | 6 | 8 | 9 |
| 3–4 | 7 | 8 | 9 |
| 5 | 8 | 7 | 8 |
| 6–7 | 9 | 7 | 8 |
| 8–9 | 10 | 6 | 7 |
| 10 | 11 | 6 | 7 |

The twelve loose logs can supply six extra cars. For larger batches the [scripted Basic route](../tests/farming.ts) crafts an axe and cuts timber. In 100 runs with two, four, six, eight and ten elves, each crew size reached its first threshold in 180–203 seconds and its second in 205–221 seconds. The times held across five seeds and both calendars.

An Easy pair finished eight extra cars in 194 seconds and nine in 205 seconds. Twelve extras took 238 seconds on seed 301, close to the 240-second bell in 12 Days. Quick Game allows 300 seconds. These timings assume coordinated gathering, production and delivery.

### Travel and orders

The tables below describe Quick Game. For 12 Days the targets start at 3, 4, 5, 6, 5, 6, 6, 5, 6, 7, 6 and 7. The cap varies by shift. Each locked family adds one basic toy from day three, and every third day prioritizes a pine bird. Santa reserves one robot per day from day 6 and one console per day from day 9 within the target. These minimums apply even when the crew has no designs, no wisps or no time for additional orders. On Hard the budget can use the stick recipe and reachable redwoods. See [campaign balance](campaign-balance.md) for the resource model and measurements.

[The planner](../src/game/planner.ts) starts with targets of 3, 4, 6, 7 and 9. It multiplies by `(max(2, crew) / 2) ^ 0.58`, rounds and caps this base at 16. Co-op crews add one train and one pine bird to the opening car count. A solo elf gets the same number of toys as a pair, all cars and trains. From day three, each locked toy family adds two basic deliveries. The preview changes with every purchase and undo. Mechanical opens robots. Electronic opens consoles and Walkie Talkies. Regular wood orders include cars and trains. On day three, one basic slot is reserved for a pine bird, including its two sticks and a pinecone. A solo survivor needs an existing cone or bird. The game avoids demanding a lift when there is no possible partner.

Day two adds two presents for a pair and three for larger crews after difficulty rounding. Solo uses the difficulty-adjusted base with no additional toys. The planner repeats the first two or three selections from the car and train order so weather and wildlife use the same random draws as before.

With Electronic toys, from day four of Quick Game or day seven of 12 Days, the middle third of the console roll also proposes [Walkie Talkies](voice.md#walkie-talkies). The planner reserves any required robots and consoles first. It swaps optional consoles to reuse their wisp allowance, then cars or trains. It requests two to four radios, requiring banked ore for each one beyond the pair. It checks the work due today, including earlier debt the crew can fill, and allows one elf to stay at the mill while the rest gather materials. If a pair won't fit, the original order stands. This leaves the target, pine bird priority and number of random draws unchanged.

| Players at dawn | Day 2 Easy | Day 2 Medium | Day 2 Hard |
| ---: | ---: | ---: | ---: |
| 1 | 4 | 6 | 7 |
| 2 | 6 | 8 | 9 |
| 3 | 8 | 10 | 11 |
| 4 | 9 | 11 | 12 |
| 5 | 10 | 12 | 14 |
| 6 | 11 | 13 | 15 |
| 7 | 11 | 13 | 15 |
| 8 | 12 | 15 | 17 |
| 9 | 13 | 16 | 18 |
| 10 | 13 | 16 | 18 |

On Easy, the later targets depend on which toy families the crew has unlocked.

| Crew | Date | Both locked | One unlocked | Both unlocked |
| ---: | --- | ---: | ---: | ---: |
| 2 | Day 3 | 10 | 8 | 6 |
| 2 | Day 5 | 13 | 11 | 9 |
| 4 | Day 5 | 17 | 15 | 13 |
| 6–10 | Day 5 | 20 | 18 | 16 |

These are ceilings for new work. The planner shares scarce material across the remaining days, so debt or a shortage can lower them.

The planner checks each optional order alongside the work the crew can do today. It deducts manufactured toys and paid work, combines raw costs across recipes, accounts for missing harvesting tools and considers finite accessible patches, loose bundles, carried loads and storage. It estimates travel along marked trail bends, pickup and deposit time, normal mill cycles, folding and hand delivery. The planner leaves 44 seconds on Easy, 32 on Medium and 20 on Hard for uneven first loads, wildlife and scheduling. Quick Game reserves another 24 seconds per future date. In 12 Days the planner reserves five seconds per future date up to 40 seconds when adding new work.

The forecast includes the return from the Fen, the final mill cycle, wrapping and delivery. Quick Game allows at most one new wisp beyond existing stock, including earlier debt. In 12 Days, the standard dusk is too short for a fresh trip, production and delivery. Extra consoles and Walkie Talkies need banked wisps or paid toys to appear. Locked jobs and consoles waiting for wisps stay on the ledger while the crew earns points on other toys. Missed orders retain their original dates. Deliveries fill today’s line first and then the oldest debt of that kind.

As a last resort after exhausting regular options, the planner requests one car. A loose windfall near the central fork can supply missing hand-gathered materials, including the two logs for that car. It still requires a trip, keeps harvested patches empty and never provides cones, ore or wisps. The planner estimates a viable route at the start of a day. It cannot undo subsequent resource choices, prevent abandonment of supplies or erase earlier shortfalls after a crew consumes the last required resource.

An empty-handed elf runs at 5.6 m/s on the flat. The walking upgrade adds 20% of that base speed. After unlocking a design, craft each pair of snowshoes (3 sticks) or skis (2 sticks and 2 wood) at the Workbench. Press E on the landed pair to equip it and drop any previous pair. Both add 30% of base speed on snow, bringing the wearer to 8.4 m/s. Only snowshoes restore normal acceleration and braking on ice and prevent slipping on solid ice. Both pairs halve the chance of breaking through intact thin ice. Open holes remain dangerous.

The [two icy patches](../src/game/ice.ts) share their contours with the snow mesh. The Wisp Fen pond and Holly Hollow creek have the same slippery footing on level ice above the submerged terrain. Nearby players hear a creak on the first step onto either body of water. The bridge deck stays safe and its stone rails stop a slide from either side.

Skis carry momentum between strides. Release forward to steer with the camera and trim with A/D. Skis and sleds sample the same downhill grade. A skier can reach 24 m/s on a steep run. Skis raise the ordinary jump from 0.92 m to 1.06 m. The crow hat and jump boost keep their full height. Press Space during a glide to keep both horizontal velocity components until landing. Each pole plant makes a quiet crunch. The glide gets louder and higher with speed. Uphill travel shortens the glide. Pull back to brake, then release at low speed to stop on a slope. A hard impact at 13 m/s or faster throws the skier back and costs 35 HP, just like a horse crash. The skier drops the item in hand and the skis, keeping the belt. The same pair lands within reach for any elf to pick up. Glancing scrapes preserve sideways momentum.

Without snowshoes, low traction limits acceleration and braking. On solid ice the game counts three strides of actual grounded travel, including coasting. An elf who slips on solid ice keeps their items and health and sets down any teammates they were lifting. A fall interrupts a rescue. A trap stops a slide immediately. After 520 ms, new or held movement starts a 310 ms recovery. The next three steps start fresh. Jumping clears the count. Riders and elves braced on sled handles stay upright. Letting go of the handles on ice sends both the pusher and the sled sliding forward. Loaded and empty sleds carry momentum until snow slows them down. Enemies slide through turns and attack windups and keep their footing.

Wolves and bears risk breaking weak ice on each stride, including a skid during a bite. They can fall into an unoccupied opening, too. A trapped animal stops attacking and loses a quarter of its full health each second. A frost kill awards no crown. Chop the frozen carcass from the rim to recover its parts. The opening stays dangerous until dawn.

The pond and the stretches of creek north and south of the bridge [break independently](../src/game/ice-rescue.ts). On intact ice, every full grounded stride has a 20% chance of breaking through, or 5% if the elf is moving at 2 m/s or less when the foot lands. Skis and snowshoes halve those chances to 10% and 2.5%. The check uses actual velocity, so short taps on the movement keys and gentle stick tilts work the same way. Braking preserves partial progress without counting the remaining glide. Each elf uses a separate sequence of rolls so replaying an input during prediction repeats the same result. The coordinator rolls separately for each occupied handle of a shared load.

On each sheet the coordinator resolves the first fall after 120 ms of the slip animation. It compares the room times on the incoming falls and uses seat order to break a tie. The elf drops what they’re holding near the rim and stays at zero health in the hole. They cannot crawl or stand. Holding the usual revive key in reach braces a helper on the ice. A completed rescue restores 50 health and leaves the cracks and open water until dawn.

Anyone who walks, lands or slides into open water falls in immediately. While someone is in the water, other elves stop at the lip to help. The shared document keeps the opening, the latest plunge and each elf’s own exit position so a second fall cannot undo an earlier rescue.

A full sled carries sixteen loose units and two riders. Push it empty-handed with G. E loads the visible item or unloads at the chest. V mounts or dismounts. The first seated rider steers an unhitched sled when nobody is pushing. The [sled simulation](../src/game/hauling.ts) turns around the centre of the runners. The pusher follows an arc behind the bed. W follows the view, A and D trim the line, and S brakes through to reverse. Faster and heavier sleds turn more gradually.

On level, packed snow a pusher reaches 6.38 m/s before upgrades. Seated elves without a pusher can reposition an unhitched sled at 2.5 m/s, falling to 0.75 m/s on steep climbs. The runners sample the height field one metre ahead and behind. Downhill assistance blends in from a 0.5% to a 2.5% grade. At full glide both driving positions have a top speed of 26 m/s. After the initial push, acceleration on a steep packed slope tapers to 16 m/s² unloaded or 12 m/s² fully loaded. A moving sled can coast through a shallow stretch after W is released. A parked sled stays put. Braking, loss of focus and stale input cancel coasting.

A hard sled crash at 13 m/s or faster ejects both riders and the pusher. Each loses 35 HP and drops the item in hand. The sled stops at the obstacle with its load intact. For skis, sleds and horses, crossing another elf’s path at 93% of top speed or faster knocks the struck elf down to zero HP. A teammate must hold E to revive them. The collision check covers the entire distance travelled each tick and excludes the vehicle’s own crew.

[The weather calendar](../src/game/campaign.ts) starts clear in both Quick Game and 12 Days. Day 2 has a 40% chance of a storm. Day 3 has an independent 80% chance. Clear skies, fog and light snow split the remaining probability equally. From Day 4 each weather type has a 25% chance. A storm following yesterday’s storm starts at peak intensity. For a fresh storm the coordinator rolls a delay of 0–20 seconds after dawn and a separate buildup of 120–180 seconds after onset. These draws use a separate random sequence so orders, wildlife and later weather keep their original rolls. The room stores onset and peak as fractions of the shift. A custom shift that ends before the peak holds the wind strength reached at the bell.

The [new layer](winter-storm.md#weather-and-ground) reaches 1.62 m in the woods and 1.32 m on marked trails. A storm fills 81.5% of the remaining depth during the shift and the rest overnight. The first five mornings after the most recent storm retain 100%, 100%, 54%, 24% and 0% of the layer. Light snow leaves this schedule unchanged.

[Fresh snow](winter-storm.md#traversal) can add up to 28% to powered speed on level ground and 16% at full glide. It also increases the steering limit by up to 23%. The runners measure grade on the firm bed beneath the drifts. On foot, drifts over 24 cm slow elves in ordinary boots. The slowdown reaches 61% at 1.22 m. Snowshoes, skis and sled pushers avoid this penalty.

Each shift, elves on foot [break a trail](../src/game/snow-paths.ts) for the crew. A walker checks the snow 76 cm ahead, beyond the footfall just planted. A boot trench restores ordinary walking speed down its center. Sled tracks offer partial relief. Leaving the path or crossing a stretch that has filled with new snow brings the slowdown back. The benefit applies in either direction and never increases the dry walking speed limit. Paths last through the fight at the bell and Santa’s final attack. Fresh snow at dawn clears them. Each peer reconstructs paths from the positions it receives, so late arrivals start with unbroken snow.

From day three, a tame horse can pull one sled. Push into line behind the horse and press E, or use E on foot at the gap with empty hands. Press E beside the ropes to unhitch after stopping. Both horse seats, both sled seats and the full cargo bed remain available. Only the front horse rider steers while hitched. A parked team stays together overnight.

The [towing simulation](../src/game/tow.ts) follows the last 3.75 metres of the horse’s path. A damped pull takes up slack, with less grip on ice. Tight turns put the outside rope under tension and slow the pivot. The runners can slide along obstacles until the ropes reach their limit. The coordinator sends both positions in the same motion packet and saves the pair at each horse checkpoint.

A carrier needs both hands to lift a teammate. Lower the stack with Q before drawing a tool. Equipment remains available on later days. The fresh snow clears footprints, runner marks and blood each morning.

### Timber Run

The [crows](../src/game/crows.ts) have their own random sequence. Each dawn on days 2–4 in Quick Game or days 2–11 in 12 Days has an independent 80% chance of three birds. The whole crew sees the same result, including anyone who joins after dawn. A quiet morning does not influence the next roll. Visiting the ridge does not change the weather, orders or dusk animals.

Approach within 12 m of the Timber Run arch from any direction and all three lift off, calling in sequence. They take turns swooping, moving on to the next nearby elf after each pass. The first strike lands around 3.2 seconds after takeoff. Another follows about every 2.3 seconds if there is a clear path. Birds track a moving target into the dive and commit to their final course about 0.46 seconds before contact. There is no target marker. A low pass can cost one elf **15 HP**. A late change of direction, jump or dodge can save you. A melee guard turns a dive from any direction. A perfect parry releases the guard immediately. The birds return to the arch when the last elf clears the area. Crows outside the square do not delay the tally.

The [two-player browser test](../tests/crows.mjs) covers the approach, a hit and an escape. The [simulation tests](../tests/crows.test.ts) also cover shared targets, a new arrival, protection, a dropped load and replay.

### Risk and the last stand

* A wolf has 92 HP, runs at 6.05 m/s, winds up for 0.44 s and hits for 36, with 0.76 s to recover. Three bites drop a healthy elf. As a wolf closes head-on, the camera eases to one shoulder so the hat leaves the bite visible. Steering and the attack direction stay under mouse control. Each mitten hit deals 11 damage. Nine hits kill a healthy wolf. It never heals. Solo slaps cannot interrupt the bite. When a different elf lands a follow-up within 520 ms, the pair interrupts the bite and buys one second before the wolf can attack again. After missing at 60% health or below, a wolf recovers in 540 ms and winds up its next bite in 365 ms. A bear has 144 HP and moves at 3.05 m/s. Its fur limits mitten damage to 2 per hit. Its wide bite deals 52 damage, followed by 1.45 s of recovery. When the bear starts a bite at half health or less, the wind-up takes 865 ms instead of 1,150 ms. A bite already in progress keeps its original timing. Predators can pursue a runner inside the gates while within 25 m. Wolf and bear bites have no ground markers. A bear guards the mine from day two. At Timber Run the chance of a bear in place of a wolf increases from 40% to 80% from day four onward. From day three, an additional wolf appears above the mine and another chooses a trail. Half the time the latter joins an existing hunter at Split Crown, Holly Hollow or Wisp Fen. Its first move is delayed to give the pair distinct approaches. Surviving predators leave once the square is clear at or after the bell. Weather changes visibility and leaves the routes open.
* The finishing player takes the bear’s crown immediately. Any elf can then harvest a fallen bear or wolf by aiming at it and swinging an axe or sword. The body must be present before the swing starts and still in reach at contact. One chop yields a bone and one cut of the animal’s meat. Wolf meat makes a hotdog. Bear meat and a berry make a Bearrito, which doubles the four-piece carrying limit for 60 seconds.
* A wolf also yields a wolf head. Press E on a landed crow for a crow body. Millinery unlocks two Workbench recipes. One head makes a wolfskin hat (2× max health). One body makes a fancy crow hat that lets its wearer jump to pick pinecones from middle branches.
* Press E on a finished hat to wear it. Changing hats drops the previous trophy, including the bear crown, for another elf. The starting cap stays with its owner. The crown raises the carrying limit from four to five or from eight to nine with a Bearrito. Losing a bonus drops any excess. Headwear survives a knockdown, reconnect or new day. Replay restores the starting cap.
* Wolves, bears and guards fall on their sides on the local slope. The room document preserves harvestable animals and fallen crows for late arrivals. Guard falls, practice falls and blood marks use the motion stream. Bodies do not block movement or fire. Uncut wolves and bears remain harvestable through dawn and the final siege. At dawn a fallen crow becomes a loose pickup at the same spot, freeing its roost ID for the next flock. Replay clears the valley. At the 192-body limit, new falls replace the oldest guards first. Santa retreats alive.
* An ordinary drop bounces for 430 ms. Dropping from a stack, a jump or the sled adds fall time based on gravity. A drop from atop a standing six-elf column starts 8.8 m higher. A pickup has to wait for the landing.
* Left click or C swings the equipped axe or pickaxe at an enemy, fires a weapon or helps the matching machine. Against wolves, bears and tin guards an axe deals 16 damage or 23 during an opening. A pick deals 14 or 20. The candy cane and bone knife each deal 8 or 11 and a sword deals 18 or 26. One bone makes one knife at the Workbench. Against Santa the axe deals 25, the pick 22, the cane and bone knife 12 and the sword 26. The same counter bonuses apply to the first strike during an opening. Neither harvesting tool harms a friend. Left click and C also chop or mine the indicated patch when there is no target to strike. E can collect loose pieces during a fight and never swings a tool. F slaps a friend without taking health. It knocks the whole visible load loose and breaks the stack above the struck elf. Stowed items stay put. F can also trigger a barrel. Slaps repeat every 540 ms against enemies and every 1,200 ms against friends and barrels. A pair of slaps can interrupt a wolf or guard. A cane, bone knife or third sword cut can also stagger them, with 2.05 s of resistance to further weapon shoves. Bears and Santa hold their ground against melee hits. The shotgun has a close spread. Friendly hits with melee weapons and shotguns deal 45% of base damage, rounded up. Explosives damage the thrower and nearby friends.
* A grenade leaves the hand after 160 ms and flies for 300 ms plus 46 ms per metre, up to 714 ms. The simulation fixes the landing point on release and checks cover and positions on impact. Enemies within 4.45 m take 170 damage, exposed elves take 62 and defenses take 60. The metal fragments are visual. A blast can light nearby barrels.
* A fresh game has two powder barrels in the yard and two at Split Crown. With empty hands on foot, use E to carry an unlit barrel, E to set it on clear snow or X to drop it. The serial stays with the barrel as it changes hands. A lit barrel cannot be picked up. A mitten, melee weapon, projectile, enemy blow or blast can start a 2.2-second fuse. Repeated hits leave the deadline alone. Ramming the barrel on skis or with a sled at 2 m/s or more sets it off immediately, even with a lit fuse. A hard hit on horseback at 93% of top speed or faster also detonates the barrel immediately and downs both riders. Slower bumps and glancing scrapes leave the fuse alone. A skier can safely carry a barrel or back away from one. On a sled, both the runners and the handles work. The wick burns throughout the fight for the square. It pauses at tally and resumes with its remaining time at dawn or in a siege. The blast knocks down exposed elves within 5.4 m and throws them 2 m away from the barrel unless an obstacle stops them. The two seconds of protection after a revive still apply. Creatures take 120 damage and defenses take 60. Cover shields an elf even if the cover breaks. The barrels never respawn during that run.
* Unlock Explosive barrel under Defenses for 24 points after Trap and Pickaxe. Each barrel costs two ore and eight sticks at the Workbench. Take the first barrel in empty hands. Extras land near the bench. All follow the same rules as the four original barrels.
* When the barrel’s ring overlaps an exposed ore rock, it empties the vein. Each vein drops its remaining ore in a randomly placed pile nearby. Each piece counts as one pickaxe strike and can be collected after 430 ms. A grenade can light the barrel but cannot mine ore directly.
* Actual health loss sends one compact impact record with the direction of the blow. Both clients generate the same 91–132 flying droplets and mark their landings on the snow. A mitten slap, miss or protected revive leaves the snow clean. A running client retains the stains for the entire shift. A fresh connection or restored renderer rebuilds the most recent 128 impacts, including Christmas Eve impacts during a siege.
* At zero health an elf drops the visible item. On snow, tap E to pause crawling for a two-second [snow angel](../src/game/snow-angel.ts). A revive can interrupt the sweep. A nearby friend can hold E for 700 ms to revive them in place at half health with two seconds of protection. Standing elves regain 2 HP/s after 12 seconds without a hit or revive.
* A Wisp cocktail costs two berries, four wisps and two icicles. For 60 seconds, the drinker deals 50% more damage with handheld weapons, including friendly fire. Swings, throws and shots use the bonus at the moment the attack starts. Unarmed slaps, the cannon, barrels, traps and turrets keep their usual damage.
* Hold left mouse or C for up to 1.5 seconds to build draw strength. Right-click lowers the bow. Drawing reduces walking speed to 65%. The shot follows the nocked shaft at release with no hidden spread. Speed rises from 8 to 34 m/s and damage from 5 to 48 (54 against Santa, 11 against friends at full draw). Gravity is 10 m/s². A full draw can stagger a bear. The room coordinator checks the first impact along each segment of flight, including heights, and keeps embedded arrows for 30 seconds.
* At a quarter draw, the bow can track a nearby crow within 18 m. The bow and sight lead the bird using its flight path, the arrow speed and gravity. A green ring marks the predicted contact. Moving the aim away or losing a clear path breaks tracking. Once released, the arrow follows its launch angle and can miss if the bird changes course. The next draw can begin after 360 ms. [Valheim's draw mechanics](https://mimir.slackworks.com/mechanics/weapons.html) informed the speed, damage and accuracy tradeoff. This game uses a fixed draw time, visible sway that settles as you pull and a movement slowdown while you hold.
* A [snowball](../tests/snowballs.test.ts) deals 1 damage to the first elf or enemy it hits. A direct hit knocks a wolf or bear back and cancels its bite. Cover stops the throw and a snowball cannot light a barrel.
* Each shotgun blast deals 54 damage once per exposed enemy in an 8.6 m cone with a half-angle of 0.46 radians. The weapon adjusts for height. The shot records the muzzle position and contacts before knockback. Each browser uses the shot ID to draw the same expanding spray, with individual paths ending at terrain or cover. The pump starts 440 ms after the blast. The next shot is ready after 1.64 seconds.
* Wooden armor costs eight sticks at the Workbench. It protects the wearer from 25% of enemy damage after guarding, including crow dives and Santa’s attacks. Friendly fire, environmental hazards and crashes keep their normal damage.
* Each paid kit must be placed deliberately. Its footprint must clear the workshop deck. There is room for 36 defenses and six sleds. Barricades have 180 HP and block approaches until destroyed. Turrets have 85 HP. Traps pin an elf for ten seconds or until a teammate holds E nearby for 0.7 seconds. Freeing an elf does not heal the 40 damage or change the reset time. Nearby allies see health above damaged cover and a countdown while a triggered trap resets over 12 seconds. Turrets cover a 120° arc out to 15 m and deal 20 damage every 0.9 seconds without an ammunition trip. A 48 HP guard falls on the third hit. An elf must still land the final blow on Santa. Bow, shotgun and turret hits check the terrain along the shot, including the bridge crest. Face a barricade, turret or armed trap and press E to recover the kit with its original serial and remaining HP. A turret also keeps its firing cooldown. The team can craft and place more during the fight. The mill, wrapping table and deliveries stay closed through the siege.
* Each chocolate fountain has 85 HP and starts ready. A standing, injured elf within 2.5 m can face it and tap E to heal to full. The coordinator accepts only one drink at a time and starts that fountain’s 60-second refill for everyone. Drinking leaves the elf’s equipment in place and grants no revive protection.
* A clear book on Christmas Eve earns Vacation. A shortfall starts the siege with the crew standing. Santa has 3,836 HP for two elves at dawn and gains 643 HP per additional elf on Easy and Medium or 964 HP on Hard. If only one elf remains at dawn, he has 2,970 HP. He retreats alive at 16%, rounded up. A shotgun hit or a fully drawn arrow deals 54 damage to Santa. A mitten deals 4. With shotguns alone, a pair needs 60 hits. Add 10 hits per extra elf on Easy and Medium or 15 on Hard. At ten elves that makes 140 or 180 hits. Automatic defenses can bring him within a hit. An elf must drive him over the threshold. Waiting cannot win. A full knockdown at any time gives Defeat.

### Santa’s attacks

Each clean hit costs an elf 30 HP on Easy, 130 HP on Medium or 160 HP on Hard. A healthy elf can survive three hits on Easy.

| Attack | Warning | Impact | Avoidance |
| --- | --- | --- | --- |
| Arm sweep | 0.525 s | Within 3.1 m of the mark | Step clear, dodge at contact or face the blow and parry |
| Stomp | 0.700 s | Within 4.7 m of the boot | Jump over the shock or run clear. The bottom elf of a stack must clear 22 cm |
| Flaming coal | 0.785 s, including 0.35 s in flight | Within 3.8 m of impact | Leave the fixed target. New cover intercepts the throw |

Santa moves at 2.72 m/s and alternates sweep and stomp at close range. Recovery takes 0.585 s for a sweep, 0.55 s for a stomp and 0.49 s for a throw. Base damage to structures is 88, 94 and 80 respectively. His minions have 48 HP, run at 3.55 m/s and deal 24 damage after a 0.48 s wind-up. They raise one arm to warn of the swing and recover in 0.70 s. Only Santa marks his swing on the snow. After two close attacks he can throw at the farthest visible elf within 22 m. He can also throw at a retreating crew after his opening approach. Throws have a 3.2 s cooldown. Watch the bells, the raised boot, the glowing coal and the ground warning. A trap can interrupt the attack. A blast can light a barrel.

[Movement](../src/game/movement.ts), [hauling](../src/game/hauling.ts), [interactions](../src/game/interaction.ts), [damage](../src/game/damage.ts) and [enemy behavior](../src/game/combat.ts) contain the corresponding rules.

## Previous playtest

Run `pnpm test:workshop` for shared stations, `pnpm test:wipeout` for early defeat and `pnpm test:balance` for orders across all three difficulties.

The [combat playtest](wolf-combat.md) covers the follow-up timing, coordinated attacks, defense windows, five practice encounters and campaign balance checks. Use `pnpm wolf` to play and `pnpm test:balance` to repeat the controlled-clock campaigns and sieges.

### Quick Game difficulty and gate attacks

The balance suite repeats six five-day plans at each crew size from two to six. The same 30 seeds run on each difficulty. These are averages per campaign across the whole crew. Mitten presses count attacks attempted, including misses.

| Difficulty | Toys made | Mitten presses | Campaigns reaching Vacation |
| --- | ---: | ---: | ---: |
| Easy | 50.0 | 21.5 | 30/30 |
| Medium | 63.2 | 73.5 | 30/30 |
| Hard | 73.1 | 192.9 | 30/30 |

On Hard, elves between jobs protect the courier, dodge marked bites, revive fallen teammates and recover dropped parcels. The suite also runs the six plans with seven, eight, nine and ten elves on Hard. All 24 of these crews reached Vacation against three or four wolves per gate. The closest finish came with 2.97 seconds left.

In a separate comparison, the same 30 crews of two to six waited until work was finished to regroup. They could still dodge and slap during deliveries. Both builds used identical seeds, routes and timing rules for the players. A siege means that orders remained at the final bell. An interrupted handoff stopped the script before the outcome was known.

| Hard build | Vacation | Siege | Team wiped out | Interrupted handoff |
| --- | ---: | ---: | ---: | ---: |
| Before the increase (`d30cb77`) | 28 | 1 | 0 | 1 |
| After the increase (`720e2f7`) | 9 | 0 | 18 | 3 |

On the new Easy and Medium settings all 30 crews reached Vacation with the same tactics. These runs measure the cost of delaying defense. Human win rates are unknown.

Run `pnpm test:hard` for a five-day check with two browsers on the normal clock. The elves split gathering while the mill runs, meet the wolves in the square and wait for the bell each night. In one run they delivered 55 toys for 105 points and reached Vacation. The last two consoles arrived during the attacks, with about 32 seconds left on days four and five. The test also checks both players’ tallies and their return to the lobby after replay.

### Day two balance

These measurements used the game at `49d6ccf` with and without the Day 2 increase, before the tree-felling changes.

The [expedition driver](../tests/expedition.ts) played the same 90 campaigns before and after the increase, using six strategies at each crew size and difficulty. All 90 reached Vacation in both versions. Median time to the last day-two delivery rose from 119.5 to 154.2 seconds. The slowest coordinated crew still had 99.8 seconds to spare.

The extra production earned two or three more points per crew. In 13 of the 90 campaigns, the crew bought one more upgrade on the second night. The actual orders on days three through five matched the earlier runs in all 90 comparisons.

In a separate timing test, balanced crews started work 30 seconds late on day two and the courier paused for 15 seconds between deliveries. Each cell below shows the number of presents left at the bell. All five seeds in each cell agreed. The previous targets left zero outstanding in all 75 runs.

| Players | Easy | Medium | Hard |
| ---: | ---: | ---: | ---: |
| 2 | 0 | 0 | 0 |
| 3 | 0 | 0 | 0 |
| 4 | 0 | 0 | 1 |
| 5 | 0 | 1 | 2 |
| 6 | 1 | 2 | 3 |

The delayed runs used seeds 43, 171, 301, 72566 and 777. One courier handled every delivery regardless of crew size, so the delay had a larger effect on longer orders. In a separate recovery test using the same seeds and normal timing, the crew deliberately left one car unmade on day two. All 75 crews cleared it along with the new day-three orders. These scripted results measure the effect of timing and coordination. Human completion rates are still unknown.

## Earlier measurements at `cdd718b`

The following tables describe the earlier five-day build at `cdd718b`. At that time the crew purchased the axe design at night.

[The expedition driver](../tests/expedition.ts) used the normal movement, station and vote messages on a controlled 30 Hz clock. Six strategies ran at each crew size, covering mixed orders, banked wisps, mechanical toys, a delayed axe, a missed car and a crew without an axe. The scripts used no sled, free equipment or help clicks. Larger crews split some gathering tasks. They still waited for each real rule deadline and took 90 simulated seconds per upgrade vote.

All 30 runs reached Vacation. The first basic car reached the fir at 23.60 seconds. Times below are seconds since dawn. The first order and fourth-night balances come from the mixed route. The debt column uses the one-car shortfall route. The latest parcel covers all six strategies for that crew size.

| Elves | First order complete | Day two including debt | Latest parcel | Fourth night bank | Designs still locked |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 45.63 | 93.83 | 292.30 | 13 | 20 |
| 3 | 56.63 | 106.03 | 293.50 | 1 | 19 |
| 4 | 56.63 | 117.03 | 292.30 | 0 | 18 |
| 5 | 67.63 | 126.03 | 292.30 | 2 | 17 |
| 6 | 78.67 | 139.03 | 292.30 | 6 | 17 |

### The cost of skipping toy designs

[The forecast sweep](../tests/forecast.ts) checked 15,000 dates across 100 seeds, six sets of designs and five crew sizes, carrying over every previous order. It produced 216 distinct offers, with at most 28 toys due including debt. The largest predicted dusk requirement was 57.96 seconds of the available 60.

A second check played through the last vote four ways at each crew size. The first four days, stock, depletion, weather and score stayed identical within each comparison. The following results use seed 301. Mill time omits waits for supplies. The last column includes those waits and the trip to the tree.

| Crew | Designs bought | Basics | Robots | Consoles | Mill seconds | Last parcel |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 2 | Neither | 13 | 0 | 0 | 148 | 180.77 |
| 2 | Mechanical | 9 | 2 | 0 | 133 | 193.90 |
| 2 | Electronic | 10 | 0 | 1 | 122 | 286.50 |
| 2 | Both | 6 | 2 | 1 | 105 | 286.47 |
| 6 | Neither | 20 | 0 | 0 | 224 | 254.50 |
| 6 | Mechanical | 14 | 4 | 0 | 222 | 265.83 |
| 6 | Electronic | 17 | 0 | 1 | 203 | 286.60 |
| 6 | Both | 11 | 4 | 1 | 191 | 286.60 |

Buying a design cuts the number of deliveries. A crew with no spare wisps may still finish earlier by avoiding electronics. The counterplay is to bring wisps back on an earlier evening. In the two-elf banking run the chest opened with three, five and seven wisps on the last three mornings. The last parcel reached the fir at 147.30 seconds on day five. The mixed pair needed 175.77 seconds of idle mill time with jobs waiting on that date, compared with 31.90 for the pair with reserves.

### A minute of dusk

The [route check](../tests/balance.ts) used a day-four storm, ore already at the workshop, base walking speed and no mill help. The runner left the workshop at first glow, later than the prompt suggests. Each row covers 64 seeds. The 7-second console cycle and the limit of one missing wisp leave a small margin even after the longest measured trip. A detour, fight or missed handoff could consume it.

| Wisps in stock | Consoles due | Return to chest after glow | Last parcel after glow | Least time left |
| ---: | ---: | --- | --- | ---: |
| 0 | 1 | 38.10–39.33 s | 51.27–53.93 s | 6.07 s |
| 3 | 4 | 38.10–39.33 s | 51.27–53.73 s | 6.27 s |
| 4 | 4 | No trip | 36.37 s | 23.63 s |

The two larger orders included three consoles carried forward. For each crew size another two trials skipped the first four days of production, with and without Axe. Those ten crews repaid 15–20 gifts in 244.47–262.97 seconds.

Sixteen more runs unlocked both families, missed days three and four, and owed 13–18 earlier gifts. They all cleared the book with 14.23–26 seconds left. In four of them a group of six shrank to two before the fourth bell. The new crew inherited every debt. Estimates including the safety allowance rose to 301.72–325.63 seconds. The scripted pairs still finished with 19.53–19.70 seconds left. A late departure can leave human players with very little room for error.

### Moving wood and sharing a mill

The [haul test](../tests/hauls.ts) starts with equipment at the lane. With the current tree and sled controls, four walks to collect sixteen logs took 142.53 seconds including harvesting and chest unloading. One sled trip took 44.90 seconds, including a 10.27-second return with two riders.

[The mill test](../tests/workshop-pace.ts) stocked all materials first. One courier queued the work, returned to the chute, folded basic paper and made every delivery. The small mix had three cars, three trains, three robots and two consoles. The large mix had five cars, five trains, six robots and four consoles. All times are seconds from the start.

| Jobs | Help | Last toy made | Last delivery | Full chute wait |
| ---: | --- | ---: | ---: | ---: |
| 11 | None | 128.20 | 134.50 | 0 |
| 11 | Four clicks per job | 114.10 | 120.40 | 0 |
| 11 | Steady clicks | 69.07 | 95.53 | 9.43 |
| 20 | None | 233.20 | 239.50 | 0 |
| 20 | Four clicks per job | 207.60 | 213.90 | 0 |
| 20 | Steady clicks | 146.47 | 172.93 | 38.40 |

Two and six elves produced identical times for the smaller order. At one click every eight ticks, rotating helpers and simultaneous helpers also produced identical times. The shared cooldown caps their benefit. When the chute fills, a second courier is more useful.

### Extra deliveries and the fourth vote

[The pricing comparison](../tests/farming.ts) tests the original and current fixed prices on the same routes. High-output crews can earn enough to unlock every design before the fourth vote.

Stockpiling can still buy a free final morning. One pair shelved six, ten, twelve and fourteen cars and trains over the first four dates. All thirteen gifts on the final order were already made. They entered the last shift with fourteen designs locked.

### The last stand

After four empty nights and a missed fifth order, scripted crews with no weapon or defense designs forced Santa to retreat in 374.70–418.40 seconds. They could change direction, jump, slap or revive every three ticks. This is an execution test. Human reaction times, coordination and hesitation could change the outcome substantially.

A second experiment used the same two elves, purchases and materials. They took a trap, a turret, a barricade and a spare trap into the fight. The comparisons include the initial pause. With the defenses in place the fight ended earlier, but the crew also needed more revives.

| Delay | Kits left loose | Kits placed | Revives, loose / placed | Turret shots |
| ---: | ---: | ---: | ---: | ---: |
| 0 s | 418.4 s | 357.3 s | 5 / 30 | 241 |
| 9 s | 435.1 s | 313.0 s | 2 / 14 | 253 |

The [Automerge replay](../evidence/stream.json) covered 3,975.55 simulated seconds across two six-elf runs and two returns to the lobby. It sampled 119,282 updates, compared shared state after 2,108 document changes and loaded a fresh replica at every phase. Player motion, falls, blood and flashes use a separate live stream.

## What still needs people

The [gameplay checks](santa-survivor.md#playtest-checks) cover repeatable rules. Watching a new crew play reveals whether they can deliver a gift unaided, identify timber, discover the value of banked wisps and read lethal attacks. Only the players can say whether they want another run.
