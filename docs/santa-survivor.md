# Santa Survivor

**Game specification · Quick Game, 12 Days and combat practice · December 2026**

A crew of one to ten elves has five or twelve shifts to fill Santa’s orders. Make the toys, wrap them and put them under the courtyard fir. Clear the whole list by the Christmas Eve bell and the crew gets a beach vacation. Leave one gift outstanding and Santa comes to collect in person. **If every elf goes down together, the run ends immediately**, even on the first morning.

[Run](#run-structure) · [First gift](#first-gift) · [Workshop](#workshop-and-magic) · [Orders](#orders-and-deliveries) · [Forest](#forest-and-hauling) · [Scoring](#nightly-scoring) · [Slumber](#the-snowflake) · [Combat](#elves-and-damage) · [Endings](#christmas-eve) · [Controls](#controls) · [Playtests](#playtest-checks)

This spec describes the current game. The [implementation spec](santa-survivor-implementation.md) explains how it works. See [art direction](README.md#art-direction) for the visual references.

## Vision

By the fourth afternoon two elves are steering a loaded sled down a hill, one is arguing that they should go back for the glint in the forest, and nobody knows who last had the axe.

At the workshop, a wisp darts behind the glass. Ancient millstones turn. Out slides a perfectly ordinary game console. An elf hurries it to the wrapping table, adds a ribbon and gets slapped on the way to the tree. Someone else scoops it up just before the collection bell.

The last log could finish yesterday’s robot or pay for a barricade. Give the crew time to argue, then let them live with the decision.

### Design principles

- **Teach the journey in the world.** Show the next useful object, what an elf can do with it and whose hands it is in. Let friends split the job at any step.
- **Keep ordinary work useful.** A good gatherer can save a shift without knowing every recipe. Quiet stretches leave space for conversation.
- **Make danger a choice where possible.** Banking a wisp tonight can save tomorrow’s dusk trip. Finishing early leaves time for extra points, supplies or defenses.
- **Play the absurdity straight.** A wobbly tower of elves is funny because somebody needs that pinecone. A missed order is recoverable. A crew with nobody left to pick them up is in real trouble.

**The Longest Night** sets tiny, brightly dressed elves against a blue forest and a warm, working outpost. Each player has an independent, slightly raised third-person view. Keep hands, hats, threats and the route home readable. Forest sounds carry the quiet stretches. Music marks the lobby, dawn, dusk, the sleeping cabin, Santa’s arrival and the endings.

## Run structure

Choose the calendar beside the lobby difficulty. Easy starts on **Quick Game**. Medium and Hard start on **12 Days**. Any elf can then change the calendar without changing difficulty. The choice locks at the first dawn. Every calendar ends on December 24.

The times, orders, recipes, prices and combat values below use the built-in settings. At the Workbench, select **Difficulty** to [preview and edit the six shared presets](difficulty-tuning.md). **Update Game** publishes all pending edits. The current shift keeps its deadline and orders.

| Calendar | Dates | Daylight | Dusk | Total shift time | Upgrade nights |
|---|---|---|---|---|---|
| Quick Game | Dec 20–24 | 4 min | 60 s | 5 × 5 min = 25 min | Up to 4 |
| 12 Days | Dec 13–24 | 3 min 30 s | 30 s | 12 × 4 min = 48 min | Up to 11 |

Allow roughly 34 or 72 minutes with two minutes per upgrade night and the normal tallies. Clearing the square and fighting Santa can extend the game. Early bedtime can shorten it.

### Starting and joining

The lobby opens while the yard loads and the game checks for other elves. The progress bar tracks the yard. The **Connecting…** button shows that the room is still opening. You can edit your elf, open **Controls**, share an existing invite or choose the difficulty and calendar. If you find a crew, their game takes precedence over your local choices. Santa’s letter shows the selected length and ends with “If I’m one gift short, prepare to get stomped.” Arrival and ready bells distinguish a new friend from a vote.

Open **Your elf** from the pencil in your **You** tile in the lobby or from **Workbench → Character** during a shift. You start with your assigned outfit and color name. Click the name to replace it. Use the arrows to change your clothes, hair, skin, face, glasses, ears and details. Click the preview to zoom, or drag to turn. **Save elf** stores your choices in this browser and shares them with the crew on this visit and future connections. Closing the editor without saving discards the draft.

Once your elf appears, you can play in the snow before or after choosing Ready. Use **WASD** to walk, **Space** to jump and **F** to slap. You can click the yard to focus the game. The view stays on the lineup and Santa’s note remains visible. Mouse look and the right stick unlock when the shift starts. You can slap every **0.3 seconds** in the lobby. A slightly early tap queues one follow-up. Each hit takes **5 HP** from the other elf. At zero you can crawl, tap **E** on snow to make a snow angel and still choose Ready. Reviving teammates is only available during play. Everyone starts the first shift at full health, right where they ended up.

Any elf can choose the shared difficulty and calendar in the lobby. Everyone keeps their ready mark when either changes. A lone elf can choose **Start** and then **Continue**. With two or more elves, the shift starts immediately when everyone connected is ready. With five or more elves, a five-second countdown begins when just one elf is still deciding and the lobby is at least 30 seconds old. The countdown stops if two elves are undecided or the crew drops below five. **I** copies an invite that works throughout the run, including upgrades, the siege and replay. Each dawn fixes that day’s crew size for orders and danger. A late arrival can help immediately without increasing today’s quota.

A disconnected elf leaves their load behind during play. Their seat and belt are held for 30 seconds after the loss is detected. They can return in the same tab. If the seat expires, the gear drops and a new elf can join. Absent elves do not vote. If the whole crew disconnects, a visitor can host the same game after five seconds of silence while the other elves still have time to return. This requires a free seat. A returning host rejoins as a player.

| Difficulty | Day-one gifts for two, Quick / 12 Days | Increase after day one | Extra enemies at dusk / siege start | Enemy speed | Enemy damage |
|---|---:|---|---:|---:|---:|
| Easy, default | 24 / 19 | None | 0 | Standard | Standard |
| Medium | 26 / 21 | 25%, rounded up, at least 2 extra | 1–2 / 2 | +14% | +30% |
| Hard | 27 / 22 | 50%, rounded up, at least 3 extra | 2 or 4–10 / 4 | +28% | +60% |

Medium adds a hunter on the trail and Hard also adds a bear on the western trail. At dusk, a gate raid has a 60% chance on Medium or 80% on Hard. The crew hears one wolf at the east gate on a Medium raid. A Hard raid starts in the east and brings a second pack from the north halfway through dusk, with 30 seconds left in Quick Game or 15 seconds left in 12 Days. Each Hard attack sends one wolf per three elves at dawn, rounded up. A howl and a warning announce the gate and pack size. The wolves start moving a second apart and can spot elves across the square. The crew can meet it outside the fence, set traps, or regroup by the workshop.

### Morning ribbons

A ten-second ribbon welcomes the crew each morning. The clock runs during the ribbon and while reading a map or station menu. The ribbon counts down to Christmas Day. The clock shows the remaining shift time above the date and weather. At dusk, **Dusk** replaces the weather.

| Quick Game date | Morning message | What changes |
|---|---|---|
| Dec 20 | Make as many presents as you can! | Cars, trains and co-op pine birds. The guide leads you from the yard to the Workbench and out to the trees. |
| Dec 21 | Missed gifts stay on Santa’s list. | Starter piles are gone. Each elf gets one initial Workbench marker. Keep hauling from the forest. |
| Dec 22 | Watch each other’s backs at dusk. | The order prioritizes a pine bird. Advanced recipes can enter the list. More wolves hunt at dusk. |
| Dec 23 | Finish the gifts or prepare to fight. | Greater bear risk. Tonight is the last chance to buy designs. |
| Dec 24 | Santa’s coming. Watch out! | Finish today’s list and all outstanding work or face Santa with whatever the crew can muster. |

In 12 Days, the first three lessons arrive on December 13–15. Days five and eight warn the crew about tomorrow’s required toys. On Hard the tenth morning reminds the crew to save sticks for wood. Both calendars use the same final two warnings. A shift without new orders asks the crew to catch up.

Wisps and predators arrive at the start of dusk. Dusk is included in the shift time. The bell ends production and delivery. The crew must clear the square before tally. Tallies last five seconds until Christmas Eve, then 6.5 seconds. Ordinary nights are safe, even after a miss.

## First gift

Two elves on Easy Quick Game owe 11 wooden cars, 11 trains and two pine birds. Start with a car and keep the mill working. Expect unfinished gifts to carry into day two.

1. Pick up two pieces of wood in the yard with **E**. Unload at the shared chest or bring the bundle straight to the Magic Mill.
2. Use **Tab** at the mill, select Wooden Car and queue it. The wheels turn and mint-green lights swirl in the tank. While it runs, head up the lane for two sticks and a stone to make an axe.
3. As soon as the car emerges, press **E** to take it. The order still reads **0/11**.
4. At the wrapping table press **E**. Paper folds around the car. Stay nearby to receive the parcel, or leave it for a friend to collect.
5. Carry the parcel to the fir. Check the preview and press **E**. Everyone sees **1/11**.

The guide follows the actual toy, carrier or recoverable drop. If another elf takes over, the first elf can get back to gathering. Guidance stays on by default for **all of day one**, including for late joiners. **J** hides or restores it. Once the first order is complete, the ribbon congratulates the team and suggests extra gifts or gathering for tomorrow. The shift continues to the bell.

## Workshop and magic

### Station plan

The sleeping cabin stands to the left of the sled lane. The open-front workshop stands to the right. From the lane toward the fir, the deck holds the **shared chest, Workbench, Magic Mill, wrapping table and Snack bar**, all under one roof from day one. Returning sleds unload at one end. Outgoing parcels leave at the other. Press **E** at the wreath door to enter the cabin. The shift clock keeps running, and other elves can keep working outside.

### Sleeping cabin

![The elf’s own bed marked beside the window, with a teammate already asleep across the runner.](design/cabin.webp)

You arrive at the foot of the runner. Each elf has a bed with a matching quilt and stocking. Look for **Your bed** if another elf wears the same color. Unclaimed beds are grey. Press **E** at your bed to climb in. Press **E** again to get up while you wait. Walk toward the camera past the end of the runner to leave.

Before Christmas Eve, the day ends early once everyone is in bed and the square is clear. The usual scorecard, upgrade vote and dawn follow. Unfinished jobs pause as they would at the bell. The cabin closes during Santa’s siege.

The bell to the right of the door stays available during a siege. Aim at the bell and press **E**. Everyone in the valley and cabin hears the chime. The crew shares a 1.6-second cooldown.

### Snack bar

Follow the **Snack bar** pin to the red counter at the right end of the workshop. Press **E** to open the menu, or **Tab** if a pickup or snack has priority. You can keep cooking during Santa’s siege.

| Food | Ingredients for one | Effect for the elf who eats it |
|---|---|---|
| Berry Popsicle | 1 berry and 1 icicle | Move 60% faster for 30 seconds. |
| Ice Cream Cone | 1 pinecone, 4 berries and 1 snowball | Make toys and wrap presents twice as fast for 30 seconds. This includes your jobs already underway. Any work left when the timer runs out continues at normal speed. |
| Hotdog | 1 block of wolf meat | Jump high enough to pick pinecones from middle branches alone for 60 seconds. |
| Bearrito | 1 block of bear meat and 1 berry | Carry 8 materials for 60 seconds, or 9 with the bear crown. Excess materials drop beside you when either bonus ends. |
| Wisp Cocktail | 2 berries, 4 wisps and 2 icicles | Deal 50% more damage with any handheld weapon for 60 seconds. Shots keep their strength in flight. |
| Hand Jam | 1 wisp and 1 berry | Restore up to half the recipient’s maximum health. Face a wounded teammate and press **E** when their name appears, or turn away to eat it yourself. Revive a downed friend first. |

Face a fallen wolf or bear and click or press **C** with an axe or sword. One chop yields one block of meat and one bone. Anyone can harvest the carcass. Press **E** to pick up the meat and carry it to the counter or store it in the shared chest. Pick up a snowball at the pile between the cabin and the west fence. The cook can use meat and snowballs from their hand or belt, a helper’s hand at the counter or the chest shelf. After eating a hotdog or while wearing a crow hat, jump with **Space** and press **E** at the top of the jump to pick a low pinecone.

During Slumber, unlock **Bone Knife** after Sharpened Candy Cane or **Millinery** after Cross-Country Skis. The Workbench uses parts from your hand or belt, a nearby helper’s hand or the shared chest. A bone makes a knife with the same swing and knockback as the cane.

Chopping a wolf also yields a **wolf head**. Press **E** on a fallen crow to collect its **crow body**. Each part makes one hat under Millinery at the Workbench. Press **E** to wear the finished hat beside the bench. Equipping a new trophy leaves the previous one on the ground for another elf. The starting cap is your default. Hats survive revivals and stay on overnight.

| Hat | How to obtain it | While worn |
|---|---|---|
| Wolfskin Hat | Craft from 1 wolf head | 2× max health |
| Fancy Crow Hat | Craft from 1 crow body | Jump high enough to pick pinecones from middle branches alone while wearing it. |
| Bear Crown | Finish a bear or pick up a dropped crown | Carry 1 extra material |

The Snack bar charges a whole batch of up to 20 servings together. The first serving goes into your hand if it is free after payment. Pick up remaining servings from the floor. Food fits in belt slots, the chest and sleds. Drop a serving with **X** or let a teammate take it with **R**. With food equipped, press **E** when the prompt says **Eat**. Different bonuses can run together. For timed bonuses, eating the same food again resets its timer.

Learn **Recorder** after Barricade under **Defenses**. Craft it at the Workbench with **4 sticks**. Hold left mouse or **C** to play. Walking slows by 40% and after one second enemies within 90 m follow the musician, even indoors. Releasing the button ends the lure. The first outdoor note of the campaign also calls a wolf from the Wisp Fen trail. That wolf keeps hunting the musician after the music stops.

### Three-station workshop

| Station | What it consumes | What the player gets |
|---|---|---|
| Workbench | Materials for the entire selected batch, paid immediately | Wood bundles, tools, weapons, hats, defense kits or sleds. The first ordinary item goes to a free hand. Hats, two-handled saws, big presents and extras land beside the bench. |
| Magic Mill | One toy’s ingredients each time a cycle starts | A loose toy at the chute. Somebody must carry it to the table. |
| Wrapping table | One loose toy and the chosen unlimited finish | The same toy, wrapped and ready to carry to the fir. |
| Snack bar | Ingredients for the selected batch | Snacks to eat, store or share with another elf. |

**The Workbench, mill and Snack bar use “Chest + hands.”** Each sees the shared raw stock and bundles held by eligible elves within reach of that station. A carrier must be conscious, connected, clear of obstructions and off horses, sleds and shoulder stacks. A freshly requested job uses the operator’s matching materials first, then nearby helpers’ materials, then the chest. Unused materials stay with their owner. A helper can supply a missing ingredient just by walking up. Walking away takes unspent materials out of reach.

**Example.** Blue brings one stick and a stone to the Workbench. The axe is one stick short. Red walks up with a stick and a berry. Blue can now craft. Blue gets the axe, Red keeps the berry and neither elf has to visit the chest.

### Stock and jobs

- **Chest.** Unload an entire bundle with **E**. Raw materials become shared stock. Store toys, parcels and gear individually on the 42-place shelf and retrieve them by name. A full shelf still accepts raw supplies.
- **Workbench.** Choose a learned design and 1–20 units. A shortfall disables crafting and shows what is missing. Nothing is spent on a failed batch. Check the crafter’s hands **after** payment. If a bundle remains or the elf holds something else, every new item lands beside the bench. The shelf never catches overflow.
- **Mill.** Queue up to 20 waiting units, even with missing ingredients. One toy runs at a time. The first waiting recipe that can be paid starts automatically, including when a helper arrives. Cancel any waiting batch. Waiting units reserve nothing. A running unit is paid and cannot be cancelled.
- **Chute.** At three finished toys, or six with Long Chute, production waits for space. **E** takes the oldest finished toy first. If the chute is empty, the emerging toy is available during the last 0.85 seconds of its cycle. Taking it finishes that toy once. **Tab** still opens the menu.
- **Loose supplies, sleds and finished goods.** Recover them by hand or unload the sled. A station cannot reach into a sled, pick up a bundle from the snow or consume a finished gift as raw stock.

For example, queue a console while the team has ore but no wisp. A car queued behind it can start as soon as two pieces of wood are available. Bring a wisp to the mill and the console can start when the current toy is done and there is chute space.

### How many steps per present?

Single gifts follow **mill → carry → wrap → carry → deliver**. For a [big present](#big-presents), pack four loose toys in one box and skip wrapping. All costs below are per toy. There is no refining step. Both electronic toys need one wisp each.

| Toy | Design | Materials | Base cycle | Tool to assist |
|---|---|---|---:|---|
| Wooden Car | Wooden Toys | 2 wood | 11 s | Saw or Magic Wand |
| Train | Wooden Toys | 2 wood + 1 berry | 12 s | Saw or Magic Wand |
| Pine Bird | Wooden Toys | 2 sticks + 1 pinecone | 12 s | Saw or Magic Wand |
| Mechanical Robot | Mechanical Toys | 1 wood + 1 ore | 15 s | Magic Wand |
| Game Console | Electronic Toys | 2 ore + 1 wisp | 7 s | Magic Wand |
| Walkie Talkie | Electronic Toys | 4 ore + 4 sticks + 1 wisp | 7 s | Magic Wand |

Join [voice](voice.md#walkie-talkies) with **Y** and hold **T** to broadcast with an unwrapped **Walkie Talkie**. Press **1**, **2** or **3** to stow it on your belt and keep talking while you work. An elf can listen by carrying a set or standing within 5 m of one. Santa sometimes requests sets of two to four from day 4 in Quick Game or day 7 in 12 Days.

### Helping the mill

The mill works unattended. The aurora swirls above the chute even when the mill is idle. It spins faster as a toy takes shape. Mint-green ribbons swirl for wooden toys, blue and violet spirals turn for robots, and electric cyan pulses sweep through the glass for electronic toys. A glowing image of the toy turns inside the aurora at the size that fits the slot. It drops out of sight just before the doors open. The tank flashes gold when a toy is ready. The chimney stays lit while a toy is waiting.

**Swift Mill** shortens new cycles by 25%. The wheels turn faster and the aurora spins three times as fast.

**Wooden Toys.** Bring the [two-handled saw](#two-handled-saw) to the chute. Each matched stroke takes 0.64 seconds off the current toy.

**Magic Wand.** Learn the wand after Pickaxe, then craft one from a stick, a piece of ore and a wisp. Beside the mill, click or press **C** to use the wand. Hold to keep casting. While the tip sparkles, the mill makes any toy 30% faster. Multiple wands share the same bonus.

**Scissors.** Each click takes 0.51 seconds off a fold. Allow 0.22 seconds between clicks.

### Wrapping paper station

The red mat wraps one toy at a time. **E** starts the fold with the elf’s current paper. **Tab** lets an elf pick paper in advance. Choosing with a loose toy and a free mat starts that fold immediately. A manual choice stays with that elf across gifts and reconnects. When the crew unlocks new paper, everyone switches to the last paper unlocked. They can choose again.

| Finish | Fold time | Bonus when delivered |
|---|---:|---:|
| Basic Paper | 3.2 s | 0 |
| Fancy Paper | 4 s | +1 |
| Gift Bag | 0.75 s | 0 |

Starting a fold draws scissors from the elf’s belt if available. Before the crew unlocks bows, the elf who started the fold receives the parcel automatically if nearby with empty hands or scissors. Otherwise anyone can take it with **E**.

The **Ribbon Bows** upgrade adds a green mat to the right. Once unlocked, press **E** to take a gift from the red mat. Deliver it straight to the fir or turn right and press **E** to put it on the green mat. The ribbon takes **2.4 seconds** to tie. Press **E** to take the finished gift and carry it to the fir. Any elf can collect from either mat, and both mats can run at once.

A bow makes any wrapped gift fancy and adds **+1** on delivery. A bow on Fancy Paper earns **+2** in total for wrapping. A gift can have only one bow.

Keep the toy’s identity and finish through handoffs, storage, drops, slaps and recovery. Once a toy leaves the mill or table, nobody can pick it up there again.

### Building and placing defenses

Unlock a design during Slumber, pay materials for each unit at the Workbench, carry the kit to open snow, turn to aim the preview and press **E**. A blocked placement keeps the kit in hand. **X** drops an inactive kit. Leave the deck, fir, spawn area, resources and occupied ground clear. The valley holds up to 36 placed defenses and six sleds.

| Defense | Effect |
|---|---|
| Wooden Armor | Pick up with **E** to wear. Reduces damage from enemies by 25%. Can be worn with a hat and footwear. |
| Barricade | Blocks a lane and intercepts attacks until broken. 180 health. |
| Trap | Deals 40 damage and stuns enemies. Trapped elves are held for 10 seconds or until a teammate holds **E** nearby for 0.7 seconds. Resets in 12 seconds. 85 health. Face an armed trap from outside the jaws and press **E** to move it. It keeps its remaining health. |
| Turret | Fires automatically at a visible enemy in a 120° forward arc within 15 m. Deals 20 damage every 0.9 seconds. 85 health. |
| Chocolate Fountain | Face the flowing chocolate and tap E to restore full health. Each fountain serves one injured elf every 60 seconds. 85 health. |

Defenses can help against wildlife as well as Santa. They stay where placed and keep their damage. The crew can craft and place more during the siege.

## Orders and deliveries

### Morning orders

Each line asks for a specific toy and count. The crew sees the new list at dawn, alongside all unfinished lines. Larger crews get larger targets, with less work per elf. On day one, a team owes one pine bird per elf up to four. Get a lift to pick pinecones. The rest of the list splits evenly between cars and trains, with any odd slot going to a car. Solo gets no pine birds.

| Solo opening | Quick Game | 12 Days |
| --- | --- | --- |
| Easy | 7 cars, 6 trains | 6 cars, 5 trains |
| Medium | 8 cars, 7 trains | 7 cars, 6 trains |
| Hard | 8 cars, 8 trains | 7 cars, 7 trains |

Day two adds two presents for a pair and three for crews of three to ten after difficulty scaling. Solo targets on day two are four on Easy, six on Medium and seven on Hard. For a pair on Easy in Quick Game, the five base targets are **24, 6, 6, 7 and 26** with both toy families unlocked by day three.

From day four, each target can shift by one present either way with equal chances for −1, 0 and +1. Slumber shows the possible range. The planner still checks materials, time and debt before issuing the order.

From day three, each of **Mechanical Toys** and **Electronic Toys** still locked adds **two basic toys** in Quick Game or **one** in 12 Days. A pair on Easy in Quick Game therefore starts day three with a target of ten with neither, eight with one, or six with both. Each unlock also introduces its own recipe to the possible orders. Day three gives the first slot to a pine bird so the crew has a reason to climb onto one another’s shoulders.

In **12 Days**, Santa requires at least one new robot each morning from day 6 and one new console each morning from day 9. These toys count toward the preview total. They arrive even if the crew skipped a design, has no wisps or has a full backlog. Buy Pickaxe and Mechanical Toys by night 5, then Electronic Toys by night 8. Bring wisps home at dusk on day 8. Missed toys keep their original dates and can be delivered after the crew unlocks the designs.

Treat the preview as an upper bound on new work. The first shift can run over even at a steady pace. The middle shifts leave time to catch up. Save supplies and unlock faster production before the final rush. Available ingredients, already made toys, tools, outstanding orders and travel time can reduce the remaining slots or change the mix. Quick Game allows up to one missing wisp to fetch at dusk. In 12 Days, extra consoles and Walkie Talkies need banked wisps or existing toys. Every third shift prioritizes a pine bird when there’s room.

On 12 Days Hard, the order can require wood beyond the oaks and fallen logs. Bank sticks from small trees and turn four into one wood at the Workbench. A pair with a crafted saw can instead fell a redwood above Wisp Fen for 64 wood. Bring an axe to cut the fallen log. The last fallback for a completely exhausted valley is a car order with any missing basic supplies left loose on the trail. Previous debt still stands.

### The courtyard tree

For a single gift, press **E** with a wrapped parcel before the bell. The prompt shows which order it will fill. A loose toy stays in hand with a reminder to wrap it. Dropping a parcel under the tree leaves it on the snow. The fir’s branches stay in place as elves approach.

Lights climb the fir with progress. The star lights for today’s target, even if older work remains. On Christmas Eve and on catch-up shifts with no new order it waits for every obligation. The star leaves the clock, dangers and ability to work unchanged.

### Big presents

Unlock **Big Present** for **6 points** on the Wrapping branch. At the Workbench spend **8 sticks** to make one. Look for the open red box on the snow outside. Bring a loose toy and press **E** to pack it. With empty hands, **R** takes the last toy back out. The lid closes when all four toys are inside.

Two empty-handed elves stand at opposite handles and press **E** within a second of each other. Both are needed even with a strength boost. Pull together and steer as you would with the cannon. Either elf can press **E** or **X** to put the box down. You can move a partly filled box, and unfinished boxes keep their location and contents overnight.

Carry a full box most of the way inside the fir’s delivery circle before the bell. The box drops automatically onto the snow just outside the ring of smaller presents. It blocks the path until collection. All four toys count immediately, one per matching slot. Their points triple when the square is clear at collection. Four wooden toys are worth **12 points** in total, or **15** if one is an extra. A packed robot is worth **6** and a console or Walkie Talkie **9** before extra credit. The bell sets down any undelivered boxes so both carriers can fight.

### Matching and catch-up

1. **Today** gets the first matching parcel while that line is open.
2. **Make up** goes to the oldest outstanding line of that kind.
3. **Extra** applies when neither needs that toy. It can score even if a different line is short.

Yesterday the team owed one car. Today Santa asks for three. Four cars and a fancy train delivered today fill three current slots, repay yesterday’s car and earn both the extra and fancy bonuses on the train. The team could also save the train on the shelf. A delivered extra never pays a future order.

## Forest and hauling

**[Cannon](cannon.md)**. Pin Wisp Fen on the map and look just uphill from the pond. A solo elf can fire it in place or eat a Bearrito and haul it slowly for 60 seconds. For a team lift, two elves with empty hands press **E** at separate ropes within a second of each other. Up to four others can join while moving. Every elf can pull. You can drag a resting partner and steer by pulling at an angle. Walk together for speed. If the ropes start to strain, ease off before you lose your grip.

Allow about three minutes to bring it back to camp with two elves, or two minutes with **Nimbleness** and **Snowshoes**. On solid ice, three steps by a carrier without Snowshoes can bring everyone down. On intact thin ice, each carrier risks breaking through with every step. Get up and lift together again to finish crossing.

Carry the cannon toward your target to turn the barrel. Use **E** to release your rope or **X** to set it down for everyone. It stays where you leave it through the night. Stand behind the grounded cannon and press **E** to fire. The blast kills nearby creatures and knocks back Santa. It takes 20% of his maximum HP on Easy, 12% on Medium or 4% on Hard. The cannon takes a minute to reload.

### The yard runs out

Solo starts with two logs and co-op with four. Both get one berry. A car takes two logs. A train needs two logs and a berry. The rest of the order requires a trip past the gate for axe ingredients, timber and berries. Each loose log or stick pile along the trails holds up to four pieces for solo, six for two elves or eight for a larger crew. Any of these starter supplies still in the yard disappear at the first bell. Gathered goods survive. Later harvest sites are finite and keep their depletion overnight.

The [compact valley](design/map-ideas/README.md) forms a loop. Take the west gate through Holly Hollow to Split Crown, cross the ridge to Timber Run, descend past Wisp Fen and return through the east gate. Shortcuts from the ridge meet above the cabin. Red trail cloth marks the way home.

| Find | How to collect |
|---|---|
| Fallen logs, sticks, stones and berries | Tap **E** at a patch or pick up loose bundles. Carry four mixed ingredients, or eight for a minute after eating a Bearrito. The bear crown adds one to either limit. Supplies near the gate are sparse. |
| Wood | Equip an axe to mark the nearest productive oak. Four grow east of Timber Run. Aim at a tall bare trunk and click or press **C**. The first chop drops a log and leaves a notch. The second fells the tree. Chop the fallen trunk for the other fifteen logs. |
| Sticks from trees | The first chop drops a stick. The second fells the tree. Chop the fallen trunk for three more sticks. The delivery fir stays upright and gives four sticks. A felled spruce also drops its unpicked cone. |
| Ore | Equip a pickaxe to mark the nearest seam. Look for copper crowns along the Split Crown route. Each vein has 18 pieces. A hit drops one piece. A nearby barrel blast drops everything left in the vein in a loose pile. |
| Icicles | Check the white birches in Holly Hollow and the ledges on the way to Split Crown. Press **E** to pick low icicles. Lift a friend with **Q** for the high ones or shoot them down one at a time. Each walk beneath a high cluster has a 60% chance of knocking the elf down and dropping all remaining ice. Hold **E** to revive them. |
| Pinecones | One in ten small spruces has a single cone just under a branch tip. Pick low ones with **E**. Lift a friend with **Q** for the middle branches. Stack three elves for the highest cones, shoot them down or fell the tree. |
| Wisps | At dusk, follow the drifting blue lights onto the ice in Wisp Fen. Carry them home or save them for a later console. |

**Thin ice.** Even the closest wisp is out of reach from shore. Each running step on intact ice has a 20% chance of breaking it. Slow down with short taps or a gentle stick tilt to reduce that to 5%. Skis and snowshoes halve both chances. A partner can hold **E** nearby to pull you out.

Hold left mouse or **C** to keep chopping or mining the same target. **E** picks up a landed piece. Anyone can collect while the woodcutter keeps swinging. Picking up a resource with a tool equipped stows the tool in a free belt slot or drops it nearby if the belt is full.

### Two-Handled Saw

Craft a saw at the Workbench. With empty hands, take opposite handles with **E** within one second of each other. Steer together, centre the blade on a trunk or job and release the movement keys. Both tap **A** together, then **D** together, alternating sides. Either side can start. Match taps within 360 ms and leave at least 680 ms between strokes. A missed beat moves the blade without making a cut. **X** sets the saw down.

Each matched stroke counts as one axe chop on ordinary trees. Only the saw can fell the three redwoods above Wisp Fen. The tenth stroke brings the tree down and releases four blocks of wood. Once it lands, use the saw or an axe for four more blocks per cut, **64 wood** per tree.

### Carrying and riding

**Shoulders.** Start a lift standing with free hands. The bottom elf moves and can jump. The top elf needs the right stack height for the branch. A single elf can jump to reach a two-elf branch while wearing a crow hat or after eating a hotdog. **Q** lowers a stack or lets a passenger climb down. A slap breaks the stack above the victim.

**Sled.** Craft and place it like a kit. Load up to 16 units with **E**. Every ingredient in a bundle counts. Two riders fit in separate seats in addition to the cargo and pusher. **G** takes or releases the handles with empty hands. **V** boards or dismounts. The pusher steers, then the first rider takes over when the pusher lets go. Start with **W** and steer with the mouse. Use **A/D** for corrections. Downhill the pusher plants both boots and glides as fast as the riders. Release **W** to coast and keep steering. **S** brakes, then backs up. Push for speed on level ground and uphill. Steep runs give the sled time to build up to 26 m/s. A hard crash ejects the riders and pusher and leaves strapped cargo aboard. Each loses 35 HP on Easy or needs a rescue on Medium and Hard. Loaded sleds turn more slowly. Show the available actions together when targeting the sled and keep the prompts steady in motion.

With empty hands, take the last load off away from the workshop or unload straight into the chest nearby. Gear that cannot fit on the shelf stays aboard. Raw materials still unload.

**Horse.** From day three, offer a berry to the horse at Holly Hollow with **E**. The tamer chooses the shared name. Press **E** to mount or dismount. The first rider steers and the passenger can carry cargo. Brake before ice or obstacles. A head-on crash at full gallop throws both riders and drops their loads. Easy costs each rider 35 HP. On Medium and Hard, both horse riders and any passengers on a hitched sled go down and need rescuing.

**Towing.** Push a sled behind the tame horse and press **E** at the handles or beside the gap to hitch. The front horse rider steers. Both seats on the sled stay available for passengers. The horse waits with the load when the riders get off. Press **E** on foot beside the ropes to unhitch.

### Dusk is playable

The fen lights up and predators enter the valley with one minute remaining in Quick Game or 30 seconds in 12 Days. **M** shows the map, supplies and orders. When wisps are missing, the guide points to Wisp Fen 28 seconds before dusk. On days 8–11 it also checks whether the crew can cover tomorrow’s required console. Collected wisps can be saved. Unpicked lights disappear at the bell. Even with a lit star the crew can risk an encounter for another haul.

### Overnight reset

The bell pauses unfinished mill cycles and folds. If enemies are inside the courtyard fences, the game shows how many remain. Defeat them or lead them outside the gates. The guide locates the nearest threat. Combat, rescues, equipment and fuses remain active. A team wipe forfeits the shift. When the square is safe, the crew dismounts, wildlife leaves and Santa counts the shipment. Work finishing exactly at the cutoff waits. On the next workday, paid jobs resume with the time they had left. Waiting batches, output, parcels, carried goods, belts, loose items, sled cargo, remaining barrels, defenses, stock, upgrades and outstanding orders persist.

Elves regroup at full health. Fresh snow clears prints, runner marks, stains and fallen enemies. Day one starts clear. On both calendars the chance of a snowstorm is **40% on day two and 80% on day three**. Clear skies, fog and light snow split the rest evenly. From day four, all four weather types are equally likely. A blizzard builds gradually unless it also stormed yesterday, in which case it starts at full strength. Ordinary nights impose no additional losses for missed work.

## Nightly scoring

The bell closes deliveries. The score settles once the square is clear. The shipment reveal separates made toys, today’s deliveries, make-up work, extras and outstanding lines. Santa reacts to the shipment. The tally counts down to Christmas Eve, starting at four days left in Quick Game or eleven in 12 Days.

| Event | Shared points |
|---|---:|
| Complete day one, even with no output | +1 once |
| Finish a new toy, including a pickup during emergence | +1 on the day made |
| Deliver a mechanical robot | +1 on the day delivered |
| Deliver a game console or Walkie Talkie | +2 on the day delivered |
| Deliver an extra wrapped gift | +1 on the day delivered |
| Deliver a gift in Fancy Paper | +1 on the day delivered |
| Deliver a gift with a bow | +1 on the day delivered, including on Fancy Paper |
| Deliver a full big present | Two more copies of each packed toy’s production point, robot or electronic toy bonus and any extra point, even for toys made earlier |

An extra console in Basic Paper with a bow earns four delivery points. That includes two for the console, one for the bow and one for the extra. Using Fancy Paper brings the total to five. A stored toy earns its production point once. Wrapping, carrying, normal order credit and Workbench gear add no base points. Four toys made on day two, one extra delivered and two quality finishes earn **4 + 1 + 2 = 7**. The team adds seven to both its run score and spendable bank. Only the bank changes when spending.

After tally on every night before Christmas Eve, a positive balance opens **Slumber**. An empty bank skips directly to morning. Night one always opens after a completed shift. The night of December 23 is the last opportunity to spend. Christmas Eve still earns points. A wipe during a shift ends it before tally and leaves only previously settled points in the score.

## The Snowflake

**Slumber** is the screen’s title. [Frost on Glass](design/frost-on-glass.md) is the visual treatment. While the elves sleep, one six-armed snowflake on the cabin window shows the shared designs. The legend reads **Available**, **Proposed** and **Unlocked**. Select a node to see price, requirements and benefit.

The left panel shows tomorrow’s maximum new order and any unfinished toys separately. On night one it recommends **Nimbleness**, then **Sled**. Later nights show how toy designs reduce the next goal. On the final upgrade night, the crew can compare an affordable weapon or defense with a toy recipe. If neither recipe is available, the panel suggests **Swift Mill** or **Gift Bag** when affordable. Santa assumes the workshop can mill and wrap at those speeds when sizing the final rush. Buying the upgrades gives you that time advantage. Skipping them leaves points for defenses. The exact mix arrives at dawn.

In Quick Game, **Nimbleness** and **Sled** cost six points together. **Nimbleness** and **Snowshoes** cost seven solo, eight for two to four elves or nine for five to ten. Add two points for the Sled. In 12 Days, [difficulty raises each design price](difficulty-tuning.md#tuning-a-workshop-together). The dawn roster sets the shared Snowshoes price for the night, even if someone joins late.

For example, an Easy pair making seven toys in Quick Game earns eight points with the opening award. Buy Nimbleness and Snowshoes that night. Gather six sticks and craft two pairs at the Workbench. Each wearer needs to pick up a pair.

### Unlock inventory

The crew starts with **Wooden Toys, Basic Paper and Axe**. A design gives the team permission to craft any number of physical units, each paid for separately.

Follow the lines from the center of the snowflake. Each node opens the next choices along its line. At a fork either path is available once the shared node and any listed requirements on other arms are unlocked.

| Branch | Design and point price | Requirement and effect |
|---|---|---|
| Wrapping | Fancy Paper 4 · Ribbon Bows 5 · Gift Bag 3 | Each branches from Basic Paper. See [fold times and bonuses](#wrapping-paper-station). |
| Wrapping | Big Present 6 | Branches from Basic Paper. [Pack four loose toys and carry together](#big-presents). |
| Toys | Mechanical Toys 3 · Electronic Toys 4 | Mechanical Toys require Wooden Toys and Pickaxe. Learn robots before consoles and Walkie Talkies. |
| Toys | Swift Mill 16 · Long Chute 12 | Swift Mill follows Wooden Toys and shortens cycles. Long Chute follows Swift Mill and adds three output spaces. |
| Mobility | Nimbleness 4 | +20% base speed for all elves. Opens all three Mobility recipes below. |

Press **E** on a finished pair of snowshoes or skis to wear it. Each pair adds 30% of base speed on snow and keeps the wearer above drifts. The old pair drops beside the elf. Snowshoes grip solid ice. On skis, release **W** to glide, steer with the camera or **A/D** and brake with **S**. Steep descents can reach 24 m/s. Press **Space** during a glide to jump with your current momentum. A hard crash costs 35 HP. The skis and the item in your hand fall to the ground. Anyone can pick up the skis.

At top speed on skis, a sled or a horse, hitting another elf knocks them down until a teammate holds **E** to revive them.

| Workbench design | Base points | Requires | Per unit |
|---|---:|---|---|
| Big Present | 6 | Basic Paper | 8 sticks |
| Axe | Starting | — | 2 sticks + 1 stone |
| Wood | Starting | — | 4 sticks |
| Pickaxe | 2 | Axe | 1 stick + 2 stones |
| Saw | 3 | Axe | 1 wood + 2 stones |
| Scissors | 4 | Pickaxe | 1 stick + 1 ore |
| Magic Wand | 6 | Pickaxe | 1 stick + 1 ore + 1 wisp |
| Sled | 2 | Nimbleness | 3 wood + 1 stick |
| Snowshoes | 3 solo · 4 for 2–4 elves · 5 for 5–10 | Nimbleness | 3 sticks per pair |
| Cross-Country Skis | 6 | Nimbleness | 2 sticks + 2 wood |
| Millinery | 4 | Cross-Country Skis | 1 wolf head or 1 crow body, depending on the hat |
| Sharpened Candy Cane | 1 | — | 1 stick + 1 berry |
| Bone Knife | 2 | Sharpened Candy Cane | 1 bone |
| Sword | 12 | Bone Knife and Pickaxe | 1 wood + 1 ore |
| Bow | 10 | Sharpened Candy Cane | 2 sticks + 1 wood |
| Shotgun | 24 | Bow and Pickaxe | 2 wood + 3 ore |
| Grenade | 9 | Sharpened Candy Cane and Pickaxe | 1 icicle + 1 ore |
| Barricade | 1 | — | 1 wood + 1 stick |
| Wooden Armor | 4 | Barricade | 8 sticks |
| Turret | 26 | Wooden Armor and Pickaxe | 2 wood + 2 ore |
| Recorder | 2 | Barricade | 4 sticks |
| Chocolate Fountain | 4 | Recorder | 8 sticks + 4 pinecones + 4 icicles |
| Trap | 4 | Barricade | 2 sticks + 1 stone |
| Explosive Barrel | 24 | Trap and Pickaxe | 8 sticks + 2 ore |

### Spending together

Any elf can propose a purchase or undo anyone’s choice **from tonight**. A proposal spends the displayed price and can satisfy a prerequisite immediately. Undo dependents first. Undo refunds the exact price. Starting designs and previous nights are permanent for this run.

The tables show Quick Game prices. In 12 Days, prices are 120% of base on Easy, 130% on Medium and 140% on Hard. The [Workshop setting for upgrade costs](difficulty-tuning.md#what-changes-when) scales each paid design, rounded to the nearest point with a minimum of one. Changing it leaves earlier purchases and refunds at the original price.

Edits preserve ready votes. Dawn begins immediately when every connected elf is ready. If one elf in a multiplayer crew is still deciding, the room counts down five seconds. Further edits keep that deadline. The countdown stops if two or more elves are unready or the crew drops to a single unready elf. At dawn, choices lock in and unused points carry over. Recipes appear at existing stations. Physical equipment still needs to be crafted.

## Elves and damage

Each elf has 100 health, one visible load and three belt slots for gear, food or unwrapped Walkie Talkies. **R** snatches a nearby held item. **F** slaps it loose as one intact load without damaging a friend. Belt contents stay put. A successful pickup stows a held tool, weapon or radio, or drops it if the belt is full. Dropping, snatching and recovering preserve quantities and wrapping.

An injured elf leaves blood on the snow. After 12 seconds without a hit or revive, a standing elf recovers two health per second. At zero health the elf cries out, drops the load and releases the sled or stack. On snow, a downed elf can crawl or tap **E** to make a snow angel. The sweep takes two seconds and leaves a print until dawn. A friend can hold **E** for 0.7 seconds, even during the sweep, to revive them at 50 health with two seconds of protection. Rescue takes priority over nearby work.

**A full knockdown ends the campaign immediately.** A standing elf whose connection drops can still return and rescue the others while the seat is held. A disconnection alone is not a knockdown.

### Encounters

Read the eyes, shoulders, jaws and raised weapons. Bites, tin guard swings and crow dives have no ground target circles. Damage to enemies sticks even if the crew retreats. Fallen animals and guards collapse and remain visible through the encounter. Elves can walk over them.

| Threat | When and where | Easy behavior |
|---|---|---|
| Three crows | 80% chance at Timber Run on days 2–4 in Quick Game or 2–11 in 12 Days | Come within 12 m of the arch and the flock rises, caws and dives. Each hit costs 15 health. Cut sharply, jump, dodge, guard or leave the ridge. A bow or shotgun can bring down a perched or flying crow. Take a fallen crow to the Workbench to craft a hat with Millinery. |
| Workbench crows | 25% chance each morning from day 4 in Quick Game or day 9 in 12 Days, until the first attack | Approaching the Workbench brings three crows into the yard. The workshop roof shelters elves from dives. The flock stays until every standing elf has left the yard. Killing the flock also ends the encounter for the rest of the game. |
| Wolf | Dusk every day, with more hunters for larger crews and two extra from day three, sometimes paired | 92 health. A 36-damage bite can down an elf in three hits. A wounded wolf can follow a miss with a faster bite. |
| Bear | The ridge encounter has a 40% bear chance, rising to 80% from day four onward. A second hunting area has a bear from day two. | 144 health. Look for the crooked gold paper crown. Bites deal 52 damage and wind up faster at half health. |
| Tin guard | Siege, including reinforcements | 48 health. A raised arm gives 0.48 seconds’ warning before a 24-damage swing. |

### Fighting back

- **Snowballs** deal 1 damage on a direct hit. Throw one at a wolf or bear to knock it back and cancel its bite. Pick up another at the pile west of the cabin.
- **Mittens** can finish an enemy. Nine hits kill a fresh wolf. A solo elf has little room for mistakes. Two elves hitting a wolf or guard less than 0.52 seconds apart interrupt it. A slap deals just two damage to a bear.
- **Axe and pickaxe** double as deliberate melee weapons. The **candy cane** and **bone knife** trade damage for speed and knockback. Both repeat every 0.42 seconds, faster than mittens at 0.54. The **sword** cleaves and finishes a three-hit combo with a heavier blow. A slightly early tap can queue one follow-up.
- **Right-click** with a melee weapon near danger to guard for 0.9 seconds. Face a ground attacker. Guard just before contact to parry and open a counterattack. A later impact into an existing guard deals reduced damage. An overhead guard can deflect a crow from any direction.
- **Shift** dodges along the movement direction or backwards from rest. Dodge and guard require nearby danger and footing on the ground. Watch for the next attack during recovery.
- **Bow** shots follow the sight and drop with distance. Hold left mouse or **C** to draw, then release to fire. The gold ring marks full power after 1.5 seconds. A short draw is slower and hits more softly. Right-click to lower the bow. Arrows stay in the snow or your target for 30 seconds. The **shotgun** hits a short spread. A **grenade** is single-use, arcs toward the preview and bursts into fire and fragments on landing. Cover matters. Weapons and blasts can wound friends. Watch for the amber warning when aiming through a teammate.
- **Barrels** start in two pairs, one in the yard and one at Split Crown. Unlock Explosive Barrel after Trap and Pickaxe on the Defenses branch to make more at the Workbench. Carry and reposition an unlit barrel with **E**. A hit, shot, enemy strike or nearby explosion lights a 2.2-second fuse. Ramming a barrel on skis or with a sled detonates it immediately. A hard hit on horseback at full gallop also sets it off and downs both riders. Keep this a discovery in play.

## Christmas Eve

The final bell closes delivery. Once the square is safe, the crew settles the score. **Every outstanding line across the campaign** decides what happens next. There is no purchase screen after the final tally.

| Ending | Trigger | Last shot |
|---|---|---|
| **Vacation** | The list is clear at the bell, including any repaid shortfalls. | Santa congratulates the crew. Cut to the elves in deckchairs on a tropical beach. |
| **Freedom** | Work remains, but the crew drives Santa to the marked retreat threshold. | Santa flees alive up Timber Run as the crew celebrates at the barricade. |
| **Defeat** | Every elf is down at once, during any shift or the siege. | Hold on the fallen crew where they lost. An early loss shows the unfinished shift. A siege loss closes with “Santa’s reign of terror continues.” |

The crew stats appear five seconds into Vacation or Freedom, and two seconds into Defeat.

### The last stand

After a short final tally, the crew regroups at full health. The chest, Workbench, equipment, sleds and placed defenses remain useful. Toy production, wrapping and delivery are closed. Horned, Krampus-like Santa advances with tin guards. Reinforcements keep coming. Waiting him out cannot win.

Santa alternates a **sweep** and **stomp** up close and throws **flaming coal** at range. On Easy, each clean hit costs 30 HP. Solo Medium hits for 52 HP. A clean hit downs a healthy elf in Medium co-op and on Hard. Turn aside or dodge the sweep. Jump clear of the ground shock when the boot falls. Escape the marked coal blast or put solid cover in its path. A stationary shoulder stack or sled seat cannot clear the stomp.

Santa retreats at about 16% health. A pair needs 78 close shotgun hits on Easy, 119 on Medium or 374 on Hard to drive him off without other damage. Each extra elf at the last dawn adds 900, 1,250 or 12,000 HP respectively. A fully drawn arrow does as much damage to Santa as one shotgun hit. An elf must land the final blow. Keep a rescuer out of the attack.

During a campaign, any elf can open **Controls** with **H**, choose **Restart Game** and confirm **Yes** to end the run for everyone. Everyone keeps their seat and invite. **No** or **Esc** cancels the restart.

After an ending, choose **Play again** to return to the same room’s lobby. If everyone votes, including a solo player, you return immediately. When just one elf is still deciding, a five-second countdown begins after a three-second pause. It stops if two or more elves are undecided. Both options reset the lobby to Easy Quick Game and clear all ready marks. Choose a difficulty and start a fresh campaign from the lobby.

### Crew stats

Let the ending play, then read down the column under each elf’s portrait. The totals cover the whole campaign, including the last shift of an early defeat. The highest positive value in each row earns a gold star, including every tied leader.

| Stat | What counts |
|---|---|
| Presents delivered | Each toy taken to the tree. Both carriers get credit for all four toys in a big present. |
| Wood cut | Pieces of wood released by successful cuts. Both saw partners get credit. |
| Resources gathered | Fresh materials added to a bundle by hand or picked up after harvesting. Dropping a bundle and picking it up again adds nothing. |
| Damage inflicted | Enemy health taken by an elf’s hits, shots and explosions. Friendly fire and automatic defenses earn no credit. |
| Most slaps | Each slap that hits a teammate, hits an enemy or lights a barrel. Lobby slaps don’t count. |
| Longest sled ride | The longest continuous trip in metres while seated, including trips behind a horse. Pushing the sled earns no distance. |
| Horse rides | Each time an elf mounts the horse in either seat. Taking the reins when the front rider gets off continues the same ride. |
| Near deaths | Each time an elf goes down to zero health, including a fall through the ice. |
| Rescues | Successful revives, ice rescues and trap releases for teammates. |

A victory compares the team’s final run score with each participating browser’s previous best. If anyone beats their record, everyone sees **New High Score!** The first positive win counts. Each browser keeps its own highest winning score across both calendars, difficulties and rooms. **Play again** clears the crew stats and keeps those records.

### Combat practice

Practice is a separate solo or shared room. Pick a wolf, bear, guard, crow flock or Santa. Each player chooses an axe, sword, candy cane, mittens, bow, shotgun, grenade, pickaxe or bone knife. Select encounters with the arrows, gear with **1–9**, start or retry with **Enter** and return to the menu with **R**. Retries keep everyone’s selection.

Defeat the opponent, score three points against the crows or deal 1,080 damage to Santa. Each crow shot down and each dive avoided or deflected counts for one point. The practice boss fights alone and retreats after 20 shotgun hits or 20 full draws. The campaign keeps its full siege.

## Controls

Open **Controls** with **H** and use the **Input** dropdown to choose **WASD**, **Numpad** or **[Controller](README.md#controller)**. The browser saves your choice and updates the prompts. Controller mode uses the left stick to move and the right stick to aim. Press **Menu** for the full list of bindings.

| Action | WASD | Numpad |
|---|---|---|
| Move forward, left, back, right | W, A, S, D | Num 5, 1, 2, 3 |
| Jump, dodge | Space, Shift | Num 0, 4 |
| Use the target, open a station menu | E, Tab | Num 6, Enter |
| Drop the visible load or close a menu | X | Num decimal |
| Swap a belt slot with the hand | 1, 2, 3 | Num 7, 8, 9 |
| Slap, lift or lower, snatch | F, Q, R | Num +, Num −, Right arrow |
| Push or release sled, ride or dismount | G, V | Num /, Num * |
| Tame, mount or dismount the horse, hitch or unhitch a sled | E | Num 6 |
| Grab or release a cannon rope, fire from behind | E | Num 6 |
| Take a saw handle or lift a big present | E | Num 6 |
| Alternate saw strokes together while stopped | A, D | Num 1, 3 |
| Set down the cannon, saw or big present | X | Decimal |
| Use a tool, attack or help at a station | Left click or C | Same or Left arrow |
| Guard | Right click | Right click |
| Free look with a sled or trap kit, or on a sled without a bow | Hold right mouse or Z | Same |
| Open [Voice](voice.md), talk or transmit by radio | Y, T | Same |
| Map and orders, guide or clear marker | M, J | Same or Up, Down |
| Invite, controls, mute all, mute music | I, H, N, K | Same |
| Toggle fullscreen | L or the Fullscreen button in Controls | Same |
| Toggle FPS counter | P or the Show FPS button in Controls | Same |
| Change graphics quality | High or Low in Controls | Same |

**Low** shortens the view and reduces effects while keeping the HUD at full resolution. The game selects it automatically on software WebGL or after sustained slow frames on the welcome screen. Click **🥔 Low Graphics Mode** by Invite to open Controls. You can switch back there or in the acceleration warning. Only your own view changes.

Press **L** for fullscreen. The game tries to capture the mouse when play starts. Double-click to capture it again or drag to look around. **X** closes a menu and resumes the previous look mode. **Esc** releases browser capture. Pin a destination on the map to follow a specific trail or resource.

## Playtest checks

### Counting rules to test

| Try this with friends | Expected result |
|---|---|
| Make a car, drop it, have another elf wrap it and slap the carrier at the roots. | A single wrapped parcel is recoverable. Only deliberate delivery moves the order. |
| With two elves on Easy Quick Game, end day one empty-handed. Repeat with three cars, a train and a pine bird delivered in basic paper. | The first crew earns one point and owes 24 toys. The second earns six, enough for Nimbleness and then Sled, and owes eight cars, ten trains and one pine bird. Both already know Axe. |
| Leave a fancy gift on the shelf overnight, then deliver it as an extra. | Production scores on the first day. Extra and quality score on the second. |
| Leave a mill cycle and a fold unfinished at the bell. | Both resume in the morning without another charge. Neither gift counted as delivered. |
| Make up an earlier miss on Christmas Eve. Repeat with the same score and one missing car. | The clear list earns Vacation. The outstanding car starts the siege. |

### Shared actions and recovery

| Try this with friends | Expected result |
|---|---|
| Open the bench one stick short. Have a helper approach, retreat and return. | The live count and Craft button follow the helper. An unaffordable batch spends nothing. |
| Take a toy or land the last saw stroke just as it exits. Wrap and deliver it. | One toy, one payment per unit, one delivery. Neither empty station offers an invisible pickup. |
| Unlock Fancy Paper, select Basic manually, then unlock Ribbon Bows. Wrap a toy and add a bow. Unlock Gift Bag next. | Basic stays selected when bows unlock. Both mats require manual pickup. The bow earns one point on delivery. Gift Bag becomes everyone’s default at the next dawn. |
| Swing two axes at the last log. Ride home with two riders and a pusher. | One log remains to collect. Riders occupy separate seats. Releasing the handles frees the pusher. |
| Change a teammate’s proposed upgrade after one vote. Join midway through the next shift. | The ready elf stays ready and the five-second timer keeps counting down. The new elf keeps today’s target and affects tomorrow’s plan. |
| Let the last standing elf fall before the bell. Repeat during the siege. | Both end on the fallen crew. Only the siege result includes the Christmas Eve tally. |

Watch where a new pair hesitates on the first delivery. Ask which order is still owed after the first miss, who volunteered for a dusk trip, and whether the last upgrade changed the ending.

### Reference material

[The Longest Night](README.md#art-direction) · [Opening and mornings](README.md#opening-and-mornings) · [Detached workshop](design/workshop-layouts/detached/README.md) · [Valley](design/map-ideas/README.md) · [Slumber](design/frost-on-glass.md) · [Endings](design/endings/README.md)

The mill imagery draws on the [Song of Grótti](https://vsnr.org/wp-content/uploads/2021/11/Grottasongr.pdf#page=40) and the [binding of Gleipnir](https://wiki.fysik.dtu.dk/~askhl/files/The_Prose_Edda.pdf#page=34).
