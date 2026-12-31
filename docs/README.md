# Santa Survivor

**Play** · [Campaign](#campaign) · [Start a room](#start-a-room) · [Difficulty](#choose-a-difficulty) · [First parcel](#the-first-parcel) · [Controls](#controls) · [Combat practice](#combat-practice)

**Develop** · [Run locally](#run-locally) · [Code map](#code-map) · [Testing](#test-a-build) · [Rebuild assets](#rebuild-assets) · [Deployment](#deploy-to-a-static-host-or-cdn) · [Art direction](#art-direction)

| Guide | What to look up |
|---|---|
| [Game specification](santa-survivor.md) | Both calendars, station rules, recipes, orders, upgrades, combat, endings and controls |
| [Proposal · Santa’s Christmas contract](design/christmas-contract.md) | Santagrams, the workshop board, Santa’s nightly verdict and spending Spirit in Slumber |
| [Character lab](characters.md) | [Elf viewer](../evidence/characters/index.html), [waiting room](../evidence/characters/lobby-6.jpg), game reactions, workflow research and [profiling](../characters/README.md#performance) |
| [Implementation specification](santa-survivor-implementation.md) | Browser simulation, Automerge synchronization, rendering, testing and publishing |
| [Balance playtest](balance-playtest.md) | Outcomes for one to ten elves, both calendars, opening pressure and Hard resource checks |
| [Difficulty tuning](difficulty-tuning.md) | Edit the six shared presets, compare forecasts and publish changes from the Workbench |
| [Graphics lab](graphics.md) | [Interactive comparison](../evidence/graphics/index.html), rendering techniques and 18-route timing results |
| [Combat playtest](wolf-combat.md) | Guard and dodge timing, weapon comparisons and encounter checks |
| [Valley atlas](procedural-valleys.md) | Explore maps and test trails, gates and terrain |
| [Cannon](cannon.md) | How to lift, steer and fire it, plus the rules for sharing one load across the room |
| [Proximity voice](voice.md) | Microphone controls, [one-way audio checks](voice.md#if-only-one-player-can-hear), hearing range and snowy forest acoustics |
| [Game analytics](analytics.md) | Privacy settings, team sizes, return rates, local preview and private Cloudflare deployment |

## Campaign

Up to ten elves share one workshop in the run-up to Christmas. Make the toys on the board, wrap them, then put them under the fir before the bell. Miss a line and it comes back tomorrow. On Christmas Eve, either the crew goes on vacation or Santa comes to collect.

Choose a campaign next to **Team difficulty** in the lobby. Dusk is part of the shift.

Each campaign gets a new valley. Share your room invite to bring everyone to the same map. You keep the same trails, landmarks and gates until you restart or play again. Explore other layouts in the [valley atlas](procedural-valleys.md).

| Campaign | Dates | Shift | Dusk | Scheduled play | With two minutes per upgrade vote |
|---|---|---|---|---|---|
| Quick Game | Dec 20–24 | 5 min | Last 60 s | 25 min | About 34 min |
| 12 Days | Dec 13–24 | 4 min | Last 30 s | 48 min | About 72 min |

See the [campaign balance report](balance-playtest.md) for the Hard changes, resource costs and simulated results.

Clearing the square and a possible siege take extra time. During **Slumber**, a five-second countdown starts when only one teammate is still choosing. Daylight keeps running while you browse a station or map.

[Play on santa.horse](https://santa.horse/) · [Combat practice](https://santa.horse/?practice) · [Screenshots and test baselines](../evidence/README.md)

![Four elves in the upgraded workshop](../evidence/workshop.png)

## Start a room

Open the game in a desktop browser with WebGL 2. Play with a keyboard and mouse or a [controller](#controller).

Phones and tablets show the [trailer](../public/santa-survivor-trailer.mp4) without downloading the game. Tap play to watch it inline. Open the same invite on a computer to join the room.

1. Open [santa.horse](https://santa.horse/) to create a room or return to your last campaign on this site. If a friend sent you an invite, open that link to join their room.
2. Click **Invite** or press **I** and send friends the entire link, including the `#` and room ID. If the browser blocks clipboard access, copy the selected address manually.
3. Choose the team difficulty, then adjust the campaign if you like. Easy selects Quick Game. Medium and Hard select 12 Days. Everyone sees both settings and keeps their ready mark when either changes. New games start on Easy.
4. If you’re on your own, click **Start** and then **Continue**. Friends can join later. With two to ten elves, click **Ready up**. The last player clicks **Ready & start** to begin immediately. With five or more elves, a five-second countdown begins when just one elf is still deciding and the lobby has been open for 30 seconds.

To customize your elf, click the pencil beside **You** in the lobby. During a shift, press **Tab** at the Workbench and choose **Character** to open the same editor. Pick a look and a display name, then choose **Save elf**. This browser remembers your elf and shares it each time you connect.

**Play in the snow** as soon as you join. Walk with **WASD**, jump with **Space** and slap with **F**. The camera stays on the lineup until the shift starts. You can click in the yard to focus the game safely. A lobby slap costs the other elf **5 HP**. Tap again for another swing every **0.3 seconds**. Fallen elves can crawl, tap **E** (**X** on a controller) for a snow angel, hold to keep sweeping and ready up. Everyone starts day one where they are, with full health. On a controller, use the left stick to walk, **RB** to slap and **Y** to ready up while roaming. Use the D-pad and **A** to select lobby buttons.

The same link works throughout the game. Friends can drop in on a working shift, join a decision during Slumber, help in the siege or vote for a replay. Use **I** to copy it again. Orders, wildlife and Santa’s strength use the number of elves at dawn. They adapt next morning. At ten occupied or reserved seats a visitor can wait and retry with the same link.

The progress bar tracks the yard loading. While **Connecting…** spins, you can edit your elf, open **Controls**, copy an existing invite or choose a difficulty and campaign. When the room opens, the snow clears and the button changes to **Start** if you’re alone. With friends, you can mark yourself ready. A crew you join keeps its own settings. If your friends are already playing, you join their game.

If nobody answers for five seconds and there’s a free seat, a new player can host a recent game and keep it going. Reload the original tab to reclaim your seat and belt. If all ten seats are held, wait for one to open or choose **New Room**. Once a deserted game’s reconnect time runs out, the next crew gets a fresh lobby with the same link, difficulty and campaign length.

To start over during a campaign, press **H** for **Controls** and choose **Restart Game**. Any player can select **Yes** to end the game for everyone. The crew returns to the same lobby with the same invite and seats. Choose the settings and ready up for day one. **No** or **Esc** keeps the game going.

Choose **New Room** in the lobby, on the results screen or in **Controls** (**H**) for a separate invite. The other players stay in their room. A successful campaign join becomes your new default. Practice and failed joins leave it unchanged. On a different device, open the full invite once.

**Returning from `workers.dev`?** Your browser remembers rooms separately on each site. To open an existing room on `santa.horse`, replace just the hostname in your invite. Keep the `#` and room ID. To reclaim your seat during a game, reload the original tab.

The default build connects directly to the [public Automerge community relay](https://automerge.org/docs/tutorial/network-sync/) at `wss://subduction.sync.inkandswitch.com`. It is an experimental service for development and demos. Shared documents can persist on the relay. Keep sensitive information out of rooms.

### Install Santa Survivor

Click the **ⓘ** beside **Controls** in the waiting room to see the build, source code and recent changes. Choose **Install Santa Survivor** there when offered, or use your browser’s install menu.

The app requests fullscreen at launch. If it opens in a window, press **L**. Launching the app returns to your last campaign room when available. Use the **Combat practice** shortcut for a separate drill. Both modes need a connection. If you launch offline, reconnect and select **Try again** to reopen the same address.

### Run locally

Use Node 24 and pnpm 10.34.10. All runtime assets are in the repository. Run all commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open [the local yard](http://127.0.0.1:4210/) and follow the [room instructions](#start-a-room) from step 2.

`pnpm start` serves the static build on loopback port 4210. `pnpm dev` rebuilds before starting. If using port forwarding, forward only the website port. No local WebSocket port is required. To play across computers, each browser needs access to the website and the public relay. If the players have different local site addresses, open the same room by copying the invite's hash fragment onto each player's own site URL.

### Using a different relay

Override `VITE_SYNC_URL` **at build time** to use another Subduction endpoint. For a local-only session, run `pnpm sync` in a separate terminal, then run `VITE_SYNC_URL=ws://127.0.0.1:4199 pnpm dev` on the same computer as your browsers. The local helper stores documents in RAM until it exits.

For a [static deployment](#deploy-to-a-static-host-or-cdn), use a secure WebSocket endpoint. The relay must support document sync and ephemeral messages. Its service name must match its WebSocket host, including a non-default port.

A room link contains its document ID. Anyone with the ID and relay access can modify shared state. Use it with trusted players. The browser keeps the last room ID in local storage and each tab keeps its own seat ID in session storage. Peers exchange the document and live updates through the relay.

On `santa.horse`, open **Controls** during play and turn off **Share game statistics** to opt out of [milestone analytics](analytics.md). The game uses a random browser ID to count returning players. Other hosts can serve the static archive without the analytics Worker.

## Choose a difficulty

The numbers in this guide use the built-in settings. During a campaign, open **Workbench → Difficulty** to [edit and simulate the six presets together](difficulty-tuning.md). **Update Game** applies every pending change in the room.

| Level | Day-one gifts for two, Quick / 12 Days | Goal increase after day one | Extra dusk hunters | Minions at siege start | Enemy speed | Enemy damage |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Easy | 24 / 19 | Standard | 0 | 2 | Standard | Standard |
| Medium | 26 / 21 | +25%, at least two more | 1 or 2 | 4 | +14% | +30% |
| Hard | 27 / 22 | +50%, at least three more | 2 or 4–10 | 6 | +28% | +60% |

On **Easy solo**, Quick Game opens with **7 cars and 6 trains**. In 12 Days you owe **6 cars and 5 trains**. A pair in Quick Game owes 11 of each and two pine birds. Co-op crews can lift a teammate to reach the pinecones. Solo faces half as many guards when Santa arrives.

**Start with a car.** The yard has two logs for solo, four for co-op and one berry. The first shift is a stretch. Bring in what you can before nightfall. Unfinished orders carry forward, and unused starter piles disappear.

Use the middle days to catch up and prepare for Christmas Eve. See [daily plans for one, two and five players](balance-playtest.md#daily-plans-for-one-two-and-five-players) for opening mixes, unlocks and Santa hit counts. In Quick Game, the upgrades during Slumber cost the base prices below. On 12 Days, designs cost 120% of base on Easy, 130% on Medium and 140% on Hard, rounded per design.

Goal increases round up. The planner checks whether the crew can make the order with its remaining time and supplies. Hard also leaves less time for mistakes. A wolf can down a healthy elf with two bites on Hard.

Each dusk has a **60% chance** of a gate raid on **Medium** and an **80% chance** on **Hard**. Listen for a howl at the east gate. If that gate is closed, the wolves come through the south gate. Medium sends one wolf. On Hard, the pack has one wolf per three elves counted at dawn, rounded up. A second pack of the same size arrives through the north gate halfway through dusk. That leaves 30 seconds in Quick Game or 15 seconds in 12 Days. On quiet days both gates stay clear of raiders. Four elves face two wolves at each gate, a second apart. Leave someone in the square to defend the tree while a courier brings back wisps.

## The first parcel

* Every elf gets the guide for all of day one, including anyone who joins late. Press **J** to hide it or bring it back. On day two, a one-time marker points out the Workbench. Reach the bench or press **J** to clear it. From then on, **J** turns the guide on or off. Follow the wood marker in the courtyard. Tap **E** twice at the starter logs. Take the load to the chest at the left end of the deck and press **E**. Each wooden car costs two logs.
* Follow the lane between the buildings. Grab **two sticks and one stone** near the gate and take them to the **Workbench**. Make an axe, then head past the gate to chop an oak. Press **E** to collect the logs. Each train needs two logs and one berry. Look west for more berries.
* Stand at the glowing **Magic Mill**, open **Tab**, choose the quantity and queue a toy. You can also carry supplies straight to the mill. When each toy starts, it uses what you and nearby teammates are holding first, then takes the rest from the chest. A waiting job can start as soon as a carrier arrives. Listen for a steady whirr and the ticking of the flywheels. Two elves can speed up wooden toys by using the two-handled saw at the chute. Learn **Magic Wand** after Pickaxe and craft it with a stick, a piece of ore and a wisp. Beside a running mill, click or press **C** to use the wand. Hold to keep the mill making any toy 30% faster. A lit chimney signals a toy waiting in the chute.
* Use **E** as soon as the toy starts coming out of the mill. A held tool moves to the belt or drops beside you if all three slots are full. Carry it right to the wrapping table. Use **Tab** to choose paper, even before you bring a toy. With a toy in hand the choice starts wrapping immediately. When you unlock new paper, **E** uses it automatically for everyone. Each elf can choose a different finish with **Tab** until the next paper upgrade. Watch and listen for the paper folding around the toy. After unlocking **Ribbon Bows**, press **E** to take the parcel from the red mat. Deliver it now or turn right and use **E** to put it on the green mat. When the bow is tied, use **E** to pick it up. Take the parcel to the big fir and press **E** when the preview shows the right order. Only a staged parcel counts.
* Check **M** before the bell. A match fills today's line first, then the oldest matching debt. Anything else is extra. When the crew fills the first order, a ribbon congratulates everyone. Keep making gifts for extra points or gather supplies for tomorrow. The starter piles disappear after day one. Supplies in the shared chest stay put.
* **Clear the square.** The bell closes deliveries. If enemies are still inside the courtyard fences, defeat them or draw them through a gate. Follow the marker to the nearest one. Keep at least one elf standing until the square is safe to earn this shift’s points.
* At night, the point values pop up above the opened presents. Each new toy earns one point at the chute. Delivering a robot adds one point and delivering a console or Walkie Talkie adds two. Extras, Fancy Paper and bows each earn one more point on delivery. These bonuses stack. Day one adds one even if empty. During **Slumber**, click a node on the snowflake to see its effect, price and dependencies. Spend the shared bank and undo tonight’s purchases in reverse dependency order. Each undo refunds the price paid. Your **Ready** vote stays on when someone changes an upgrade. Dawn starts as soon as everyone is ready. When just one teammate is still choosing, a five-second countdown starts. A solo player can take as long as they need.
* **Big Present** lets two elves skip wrapping. Spend 6 points on the Wrapping branch and 8 sticks at the Workbench. Pack four loose toys with **E**, then [lift the box together](santa-survivor.md#big-presents) and carry it into the fir’s circle. Each toy counts once toward orders and earns triple points. Walk around the box until collection.
* Follow each snowflake line from the center out. Start with **Nimbleness** for four points, then spend two more to unlock the **Sled**. Craft it with three wood and one stick. **Nimbleness** also opens **Snowshoes** for 3–5 points and **Cross-Country Skis** for 6. For advanced toys, unlock **Pickaxe**, then **Mechanical Toys**, then **Electronic Toys**.
* **Walkie Talkies** cost **4 ore, 4 sticks and 1 wisp each** at the Magic Mill once you learn Electronic Toys. Join [Voice](voice.md#walkie-talkies) with **Y**. With an unwrapped set in hand or on your belt, **hold T** to reach everyone carrying or within 5 m of another set. Leave one at the workshop for the crew. Santa can order two or more from day 4 in Quick Game or day 7 in 12 Days.
* Follow the **Snack bar** pin to the red counter at the right end of the workshop. Press **E** to cook or **Tab** if your hands are full. The Snack bar stays open during Santa’s siege.
* Follow the **Cabin** pin and press **E** at the wreath door. Follow the runner to **Your bed** and press **E** to climb in or get back out. Before Christmas Eve, the day ends early when everyone is in bed and the square is clear. Walk back toward the camera past the end of the rug to leave. The cabin closes during Santa’s siege.
* Face the **bell** to the right of the wreath door and press **E** to ring it. Everyone hears the chime, even inside the cabin or across the valley. The bell also works during a siege.
* Hold a snack and press **E** when the prompt says **Eat**. A berry and an icicle make a **berry popsicle** that lets you **move 60% faster for 30 seconds**. A pinecone, four berries and a snowball make an **ice cream cone** for **double toy making and wrapping speed for 30 seconds**.
* Face a fallen wolf or bear with an **axe** or **sword**. Click or press **C** once to chop the carcass, then **E** to pick up each item. Both yield one block of meat and one **bone**. Unlock **Bone Knife** for 2 points after Sharpened Candy Cane during Slumber. One bone makes one knife at the Workbench. It fights just like the cane.
* A wolf also yields a **wolf head**. Press **E** to pick up a fallen crow for its **crow body**. Unlock **Millinery** for 4 points after Cross-Country Skis and take the parts to the Workbench. One head makes a **wolfskin hat** for **2× max health**. One crow body makes a **fancy crow hat**. Wear it to jump high enough to pick pinecones from middle branches on your own.
* Press **E** to wear a finished hat beside the bench. The elf who finishes a bear [gets its crown](../evidence/bear-crown.mp4) immediately and can carry **one extra material**. Changing hats drops your previous trophy for another elf. Your starting cap stays with you. Hats stay on through dawn.
* Cook one block of **wolf meat** into a **hotdog** for 60 seconds of high jumps. Press **Space** below a pinecone on a middle branch, then **E** near the top of the jump to pick one on your own.
* Take the **bear meat** to the Snack bar or store it in the chest. Combine one block with one berry to make a **Bearrito**. It lets you carry **eight materials** for 60 seconds, or nine with the crown. Any excess lands beside you when a bonus ends.
* Combine two berries, four wisps and two icicles at the Snack bar for a **Wisp Cocktail**. Press **E** to drink it. Every weapon you wield deals **50% more damage for 60 seconds**. A second drink restarts the timer.
* Mix one wisp and one berry for **Hand Jam**. Face an injured elf nearby and press **E** when you see their name to heal them. Turn away to eat it yourself. Each serving restores up to **half their maximum health**. You keep the jam at full health. Hold **E** to revive a downed elf first.
* The **Workbench** is open from the start. Bring two sticks and one stone to make an **axe**, or turn **four sticks into one wood**. The bench uses your bundle first, then nearby elves’ bundles, then chest stock. You need enough for the whole batch. If your hands are free after crafting, you take the first item. Any other items land beside the bench.
* Save two logs and one berry for the **train**. For the **pine bird**, carry two sticks and a pinecone to the mill. Have a friend lift you with **Q** so you can pick the cone with **E**, or shoot one down. Day three calls for another pine bird.
* Starting on day three, each locked toy family adds two basic deliveries in Quick Game or one in 12 Days. For a pair on Easy in Quick Game on day three, the starting targets are ten with neither design, eight with one, or six with both. Review the next target while voting. Old debts, available supplies and time can change the final list.
* From day four, the target has equal chances of dropping by one present, staying the same or rising by one. Slumber shows the range. The planner still respects required toys and crew limits.
* In **12 Days**, Santa requires at least **one robot every day from day 6** and **one console every day from day 9**. Buy Pickaxe and Mechanical Toys by the end of night 5, then Electronic Toys by the end of night 8. Orders arrive even if the designs are locked. Missed toys stay on the list until you deliver them.
* On **12 Days Hard**, the oaks can run out. Save sticks from smaller trees to craft wood at the Workbench. Four sticks make one wood. Or buy the two-handled saw design, spend one wood and two stones at the bench, then pin **Redwoods** on the map and carry the saw there together. Each of the three trees yields 64 wood.

## Controls

Open **Controls** in the lobby or press **H**. Choose **WASD**, **Numpad** or **Controller** from the **Input** dropdown. Your browser remembers the choice. If you previously enabled the left-handed keypad, it starts on **Numpad**.

**3D audio (HRTF)** starts on. With headphones you can hear other elves, footsteps and machinery around you as you turn the camera. Switch it off in **Controls** for left/right stereo. Your browser remembers the setting, and you can change it during a call.

Use **Graphics → Low** in Controls to reduce rendering work without leaving your room. The HUD and menus stay sharp as the 3D view adjusts its resolution. Choose **High** to restore the full view. The browser remembers a manual Low setting until you select High. Press **P** to check the frame rate.

### Controller

Use HTTPS or localhost and a controller that the browser recognizes with a [standard gamepad mapping](https://www.w3.org/TR/gamepad/#remapping). Focus the game, press a controller button and check for **Controller connected** in Controls. The first press can wake the controller. Release the sticks after switching windows or closing a menu. If the controller disconnects, you can keep playing with WASD and the mouse.

The prompts use Xbox button names. On a PlayStation layout, **A / B / X / Y** correspond to **cross / circle / square / triangle**. In menus, use the D-pad or left stick to move, **A** to select and **B** to go back. **LB** and **RB** step through all available buttons.

| Controller | Action |
| --- | --- |
| Left stick, right stick | Move, look and aim. Push the left stick farther to run faster. |
| A, B | Jump, drop |
| X, Y | Use or hold to rescue, open a station or choose paper |
| RT, LT | Attack or help, guard or parry. Hold RT to draw a bow and release to shoot. LT cancels. |
| LB, RB | Dodge, slap |
| Left stick click (L3), right stick click (R3) | Lift or lower a friend, snatch |
| D-pad ←, ↑, → | Stow or swap gear in slots 1, 2, 3 |
| Hold D-pad ↓ and press X or Y | Push or ride a sled. Repeat to leave. Centre the left stick to glide downhill and pull back to brake. |
| Hold D-pad ↓ and press A or B | Toggle guidance, copy an invite |
| View, Menu | Map and orders, Controls. In combat practice, View resets the fight. |

### Numpad

You can leave Num Lock on or off. Use the mouse as usual and the physical keypad for these actions.

| Keypad | Action |
| --- | --- |
| 5, 1, 2, 3 | Move forward, left, back, right |
| 6, Enter | Interact, open a station |
| 0, 4 | Jump, dodge |
| Decimal | Drop an item or close a menu |
| 7, 8, 9 | Select one of three belt slots |
| +, − | Slap, lift or lower a friend |
| /, * | Push or ride a sled, repeat to leave |

On the separate arrow keys, **←** attacks, **→** snatches, **↑** opens the map and **↓** toggles guidance. **C**, **M** and **J** also work. In combat practice, choose a weapon with **Num 1–9** and start with **Num Enter**. Movement and combat keys take over during the fight.

### Standard keyboard and mouse

| Input | Use |
| --- | --- |
| WASD, Space | Move relative to the camera, jump with your load |
| Drag, double-click, Esc | A six-second reminder appears at the start of day one unless you’re in fullscreen. The game tries to capture the mouse when play starts. Double-click in the yard to capture it again. Esc releases it. You can also drag to look around |
| E | When downed on snow, tap for one snow angel or hold to keep sweeping. Hold for 0.7 seconds to revive a fallen elf or free a trapped teammate. Tap to gather, unload, take, wrap, deliver, place, heal a friend with Hand Jam or drink |
| Tab | Open the nearby station, even with an item ready in the chute. Choose paper at the wrapping table |
| 1, 2, 3 | Stow, equip or swap gear, food or an unwrapped Walkie Talkie. Picking up an item stows what you’re holding or drops it if the belt is full |
| X | Close the open menu and resume your previous look mode. In the yard, drop the visible item or whole bundle |
| F, R | Slap or fight at close range, snatch from a carrier |
| Right-click, Shift | Hold right-click to brace a melee weapon. An overhead guard can turn aside a crow from any direction. When enemies are close, press Shift to roll the way you’re moving or backward from rest |
| Hold right mouse or Z | Free look while holding a sled or trap kit, pushing a sled or riding a sled without a bow in hand. On a controller, hold LT and turn the right stick. Placement and steering stay fixed as you look around. Release to return |
| Q | Lift a standing friend, set the stack down or climb down. Build a stack of up to ten |
| G, V | G takes or releases the handles with empty hands. V takes or leaves one of two seats. The pusher steers, or the first rider if the handles are free. Press W and steer with the mouse. Release W downhill to glide. A and D adjust your line. S brakes, then reverses. E loads or takes cargo and unloads at the chest |
| Left click or C | Hold to keep chopping or mining the same target. Tap to swing at a foe, use a weapon, help the mill or snip at the table. Your first click also captures the mouse |
| M, J | View map, stock and orders, pin a destination, toggle or clear guidance |
| I | Copy the current room invite at any point |
| H | Open help, fullscreen and audio settings |
| L | Toggle fullscreen in the lobby, campaign or practice. You can also click **Fullscreen** in Controls. |
| P | Show or hide the FPS counter in the lobby, campaign or practice |
| Y, T | Open [Voice](voice.md) with Y. Hold T to broadcast with a Walkie Talkie. Otherwise hold T to talk or tap T to mute an open mic |
| N, K | Toggle sound output with N or only the score with K. The mic has its own mute. Each browser remembers its sound settings |

On either calendar the chance of a snowstorm is **40% on Day 2 and 80% on Day 3**. Two storms in a row mean a full blizzard at dawn. The next morning, drifts cover the marked trails and can reach the elf’s face in the woods. The snow [starts settling at dawn](winter-storm.md#weather-and-ground) three days after the last storm. That’s Day 5 after a Day 2 storm alone, or Day 6 if it also storms on Day 3.

In boots you’ll slow down and push a trench through the deepest patches. **Follow another elf’s tracks** to keep your speed, or take the same path home. Fresh snowfall gradually fills the trench.

[Proximity voice](voice.md#what-carries-across-the-valley) carries up to **150 m** in clear weather and **70 m in a full storm**. Press **Y** to check the range. Clear-day sound and range return as soon as the storm ends, even in deep drifts. Stay within **3 m** for clear speech or use a **Walkie Talkie** to reach the workshop from the summits during a storm.

After **Nimbleness**, Quick Game lets you unlock **Snowshoes** for 3 points solo, 4 with two to four elves or 5 with five to ten. **Cross-Country Skis** cost 6. See [12 Days prices](difficulty-tuning.md#tuning-a-workshop-together) for the longer calendar. Each elf needs a pair from the Workbench. Snowshoes cost **3 sticks**. Skis cost **2 sticks and 2 wood**. Press **E** to wear a finished pair. Click **Remove**, press **B** or hold D-pad down and press **RB** to take it off. Your elf sits down briefly and gets back up with the pair on the ground. Switching drops your old pair for a teammate and keeps your hat and belt in place.

Snowshoes and skis keep you near the surface and add 30% of base speed on snow. Release **W** on skis to coast. Steer with the camera or **A/D** and press **S** to brake. A glide lasts a few metres on level snow and can reach 24 m/s downhill. On skis, **Space** gives you a slightly higher jump and keeps your forward speed. A **sled** builds up to 26 m/s on steep slopes and turns more easily in fresh snow.

A hard crash throws you off and drops the item in your hand. **Skis** cost 35 HP on every difficulty. Press **E** to put them back on. **Horse and sled crashes** cost 35 HP on Easy. On Medium and Hard, everyone aboard goes down, including the sled pusher and passengers in a towed sled. Strapped cargo stays aboard. A teammate hit at top speed also goes down. Hold **E** beside a fallen elf to revive them.

Look for blue ice in the yard and in meadows. Its location varies between valleys. **Snowshoes** give you traction on ice. Without them, your elf slips and slides on their seat after about three steps. **Hold a movement key to get up** and take a few more steps. You keep your health and whatever you’re carrying. Aim a sled before you reach the ice, since it coasts a long way. Enemies can skid past you, too.

At dusk, blue wisps drift over the ice at Wisp Fen, sometimes near the middle. Even the closest one takes a few steps to reach. Bring a partner who can pull you out.

**Listen for creaking at Wisp Fen and the river crossing.** The pond and each side of the creek by the bridge can break once a day. Each running step on intact ice has a **20%** chance of breaking it. Tap the movement keys or tilt the left stick gently. Moving slowly cuts the risk to **5%** per step. Skis and snowshoes halve those odds to **10%** and **2.5%**. Release movement to brake. An elf who breaks through drops what they’re holding and freezes in place. Get close and **hold E** to pull them out with half health. The cracks and the hole stay until dawn. Anyone who steps or slides into the opening needs another rescue. Steer around it, jump clear or take the bridge.

The lobby plays quiet music over forest sounds. If your browser pauses audio, click **Enable sound** or press a key. A bell marks a new arrival and a higher note marks a ready vote. Listen for the wolf pack at dusk. Music enters briefly at dawn, rises as the bell approaches, softens during Slumber and swells with Santa’s attacks. Most of a shift leaves room for the wind, falling snow, bird calls and workshop sounds. See the [field recordings and music credits](../THIRD_PARTY.md).

The count by **Invite** includes everyone connected, even elves inside the cabin. To find a dropped tool or weapon, turn toward it. Gold labels show its name and distance. Follow the edge arrows, then press **E** to pick it up. A two-handled saw needs a partner on the other handle.

Unlock **Wooden Armor** under Defenses for 4 points after Barricade. Craft it from **8 sticks** at the Workbench. Press **E** to put it on, even with your hands full. Armor reduces damage from enemies by 25% and stays on overnight alongside your hat and footwear.

Learn **Recorder** after Barricade under **Defenses**. Craft it at the Workbench with **4 sticks**. Hold the left mouse button or **C** to play. Each press starts one of three shuffled carols. The whole crew hears the same tune, which loops until release. You walk 40% slower immediately. After one second, enemies within 90 metres follow you. Release to stop luring them. The first outdoor note of the campaign calls a wolf from the Wisp Fen trail. Even a quick tap starts that hunt, and the wolf keeps following you after you stop.

Read the signs by each open gate or check the map for a route to Holly Hollow, Split Crown or Timber Run. Look for a big oak with a tall, bare trunk to chop with an axe. Equipping an axe points you to the nearest oak or fallen redwood that still has wood. A pickaxe points to the nearest ore vein. Press **J** to clear the marker. Hold **left mouse**, **C** or the controller’s **right trigger** to repeat swings at that tree, fallen log or vein. Release to stop.

**Use the two-handled saw together.** Unlock it for 3 points, then craft one at the Workbench with 1 wood and 2 stones. Find it on the snow in front of the bench. With empty hands, stand at opposite ends and press **E** within a second of each other. Steer together with **WASD**, just like the [cannon](cannon.md). Bring the middle of the blade to a trunk. Release the movement keys and agree on a starting side. Both tap **A** together, then **D** together, or start with **D** and reverse. On the numpad use **1** and **3**, or use **left** and **right** on the D-pad. Call the rhythm out loud. You have 360 ms to match each other, and the saw needs 680 ms between strokes. On a missed beat, the blade nudges sideways and springs back without cutting. An oak takes two matched strokes to fell. Either elf can press **X** to set it down.

**Find the three redwoods.** Press **M** and pin **Redwoods**. Look for wide reddish trunks. Felling one takes ten synchronized strokes with the two-handled saw. One elf pulls while the other pushes, then they swap on the next matched stroke. If you set the saw down, the tree keeps your progress. The tenth stroke drops four blocks. Once the log settles, chop it alone with an axe or keep sawing together. Each cut releases four more blocks, **64 wood** in all.

On ordinary trees, the first chop cuts a notch and drops one piece. The second fells the tree. Once it lands, chop the fallen trunk for the rest. An oak yields sixteen logs in total. A smaller tree yields four sticks. The Christmas tree gives sticks and stays standing. A felled spruce drops its cone if it still has one. Look for three copper plates rising out of the dark rock. Each pickaxe strike releases one of the vein’s 18 pieces. A barrel blast that reaches the vein knocks all the remaining ore into a pile nearby. Anyone can press **E** to pick up a landed piece. The first pickup stows your tool. You can carry four pieces at once, or eight for a minute after eating a Bearrito.

Look just under the branch tips of small spruces. About **one in ten** carries a single pinecone. Pick low ones with **E**. For a higher cone, lift a teammate with **Q** and let them pick. Stay stacked to move between trees. A crow hat or hotdog lets you jump for cones that take two elves. Stack three elves for the highest cones, shoot them down or chop the tree. The stock button marks a search area and narrows it to a branch when you get close.

**Icicles** hang from white birches in Holly Hollow and rock ledges on the climb to Split Crown. Pick the low ones with **E**. For a high cluster, stand to one side, lift a friend with **Q** and let the rider pick. Each trip directly underneath carries a 60% chance of a collapse. The ice knocks the walker down and scatters across the snow. Hold **E** beside the fallen elf to revive them.

You can also **shoot down pinecones and icicles** at any height. Aim a bow at a cone or icicle cluster or face it at close range with a shotgun. Look for a mint ring. Each hit knocks one piece loose. Press **E** to pick it up after it lands.

Follow the **Outpost** signs home. Dusk begins with **1:00** left in Quick Game or **0:30** in 12 Days. Only then can you collect wild wisps at Wisp Fen. Pin the Fen on the map to find the right gate. Leave early, gather as dusk falls and bank any spares in the chest. Each console or Walkie Talkie needs one wisp and seven seconds in a standard mill. Quick Game can ask for one fresh wisp. In 12 Days, bank a wisp by the end of day 8 for the first guaranteed console. Watch for pursuing animals even after the star lights.

On days 2–4 in Quick Game or days 2–11 in 12 Days, each morning has an **80% chance** of three crows roosting on the arch at Timber Run. They can attack from any direction within 12 metres of the arch. One arrow or shotgun hit kills a perched or flying crow for the rest of the day. With the bow, draw and aim near a bird. A green ring shows where the arrow should meet it. Release while the ring is green. The shotgun adjusts for height automatically. Listen for a caw and watch the wings fold. You can dodge, jump, turn sharply or guard. Each swoop can take **15 health** on Easy. There’s no mark on the snow. Head back down the trail to shake them off.

A separate flock can attack the **Workbench once per game**. Each dawn from day four in Quick Game or day nine in 12 Days has a **25% chance** until the attack starts. Approaching the bench brings in three crows. The flock hunts throughout the yard. Step under the workshop roof for cover. The birds circle until someone comes back out. Shoot them down or get every standing elf outside the yard to end the raid.

Teammate names stay visible across the valley, even when you hide the guide. When a teammate gets hurt, a health bar appears to the right of their name. Your own appears alone above your head. Each bar flashes once per hit and disappears at full health. Arrows at the edge of the screen point toward offscreen teammates to either side or ahead of you. Teammates behind you have no arrows. Beyond 8 metres, the labels also show the distance.

**Ride a horse from day 3.** Find the chestnut horse grazing in the meadow at Holly Hollow. Carry a berry, face the horse and press **E**. Press **Name** to accept the suggested name, or click the text box to enter your own. Press **E** again to ride. Once tame, the horse keeps a horseshoe label and the same direction arrows as teammates, with no map pin.

A second horse with a dark coat may appear in a different clearing on day four. Each horse can carry two elves and tow its own sled.

The first rider steers with the mouse and **A/D**. Hold **W** to accelerate to 14 m/s, tap **Space** to spur, or hold **S** to brake and back up. A second elf can ride with a full bundle or a parcel. Press **E** to get off with your load. If the driver leaves, the passenger takes the reins.

**Hitch a sled.** Push it directly behind a tame horse with **G**. When the runners stop, press **E** at the handles or stand beside the gap with empty hands and press **E**. Mount from the side to steer. The sled follows on two ropes and still holds 16 items and two passengers. Use **E** at the cargo bed to load or unload. The horse waits while hitched. To unhitch, stop and press **E** on foot beside the ropes.

**Brake before the ice.** The horse can slide sideways through turns and keep moving after you let go or dismount. Snowshoes only help on foot. At full gallop, a head-on collision makes the horse whinny and bounce back. Riders drop their items. They lose 35 HP on Easy and need rescuing on Medium or Hard. Press **E** to recover dropped items. An unhitched horse grazes and wanders near the stopping point after a few seconds alone. Enemies can scare it away.

The camera rises when you carry a defense, sled kit or barrel. Turn to aim the preview, then press **E** to place it. A blocked placement keeps the item. There are two barrels in the yard and two at Split Crown. Approach an unlit one on foot and use **E** to move it. **X** drops it at your feet. When a fuse lights, get outside the ring or behind cover. The blast knocks down even a full-health elf.

Unlock **Explosive Barrel** on the Defenses branch for 24 points after Trap and Pickaxe. Craft the same barrels found in the yard for **2 ore and 8 sticks** each at the Workbench. Set one down with **E**. Hit it with **F** or a weapon to start its 2.2-second fuse. A blast can also break open nearby ore veins.

Unlock **Turret** after Wooden Armor and Pickaxe. A turret fires a small cannonball every 0.9 seconds. Each impact deals 20 damage to one target. Three shots drop a guard. A damaged barricade or turret shows its remaining health nearby. Traps catch enemies and elves, including the elf who set the trap. Stepping on one costs 40 health and pins you for 10 seconds. A teammate can free you early by standing nearby and holding **E** for 0.7 seconds. Jump over the jaws or walk around them. Face a barricade, turret, unlit barrel or trap from a safe step away. Press **E** to pick it up and **E** again to place it. Moving a turret keeps its firing cooldown. Wait for a sprung trap to reset first (12 seconds). Moving a defense preserves any damage.

**CHOCOLATE RAIN!** Unlock **Chocolate Fountain** for 4 points after Recorder on the middle branch of Defenses. Bring 8 sticks, 4 pinecones and 4 icicles to the Workbench, carry the kit into the yard and place it with **E**. When the chocolate is flowing, face the fountain and tap **E** to restore full health. Each fountain takes 60 seconds to refill for the whole crew. An elf at full health leaves the drink ready.

Snowballs are piled between the cabin and the west fence. Face the pile and press **E** to take one. Aim as you would with the bow, then click or press **C** to throw. Snowballs fly fast, burst into powder on impact and deal 1 damage on a direct hit. A hit knocks a wolf or bear back and interrupts its attack. You can keep coming back for more.

An exclamation mark at the aim ring and an amber name tag warn when someone could take friendly fire. The grenade arcs toward the dashed circle and explodes on landing. Lead moving targets and leave room for friends to get clear. Cover can block a shot or bring a blast closer.

From day three, two extra wolves roam at dusk. The chance of a bear at Timber Run doubles to 80% from day four onward. Some hunt in pairs. Watch the animals’ shoulders and jaws to anticipate a bite. A wounded elf leaves blood on the snow. A fallen elf can crawl or tap **E** on snow to make a snow angel. A single angel takes two seconds and leaves a print until dawn. Hold **E** to stay on your back and keep sweeping. Release to finish the current sweep and roll back over. A friend can revive them to half health even during the sweep. If everyone falls, the run ends immediately in **Defeat**, even on day one. The camera settles on your fallen crew. Only points earned before this shift count. Defeated animals and guards fall where they die. You can walk over them. Uncut wolves and bears stay where they fell overnight. Pick up fallen crows and loose parts there in the morning. A new game clears them.

Clear every obligation by the final cutoff to earn **Vacation**. Any remaining shortfall brings a siege. Santa can enter through any open gate. Watch the horns and feet. Dodge the arm sweep, jump as the raised boot comes down, and run out of the marked circle when Santa winds up a flaming lump of coal. A barricade can stop a throw. On Easy, each clean hit costs 30 HP. Solo Medium hits for 52 HP. A clean hit downs a healthy elf in Medium co-op and on Hard. Keep a rescuer clear of the blow. Drive Santa down to the marked retreat threshold for **Freedom**. Bring friends. A pair needs 78 close shotgun hits on Easy, 119 on Medium or 374 on Hard to drive him off without other damage. Each extra elf at the last dawn adds 900, 1,250 or 12,000 HP respectively. A fully drawn arrow does as much damage to Santa as one shotgun hit. An elf must land the final blow. If everyone falls together in the fight, the crew suffers **Defeat**. All connected players can vote to start over together in the same room.

### Crew stats

Vacation and Freedom play for five seconds. Defeat holds for two. Then compare all nine stats under each elf’s portrait. The highest values light up in gold and earn a star, one row at a time. Ties share the star, and all-zero rows stay plain. Hover over a row label for the [counting rules](santa-survivor.md#crew-stats).

On **Vacation** or **Freedom**, this browser remembers your highest winning run score across rooms and campaigns. Each player shares their previous best with the crew at victory. If the team beats even one of those records, everyone sees **New High Score!** A tie keeps the old record.

### If someone loses connection

The WebSocket adapter retries automatically. After roughly five seconds without presence updates, the coordinator releases the absent elf’s carried load and holds their belt and seat for 30 seconds. A same-tab reload can reclaim that seat. If the coordinator leaves, the lowest remaining active seat takes over. If everyone drops, a new visitor with a free seat can take over after five seconds of silence. The original host returns as a player. A handoff keeps the remaining reconnect time and the game clock keeps running. Live positions come from the last received updates. In-flight attacks and AI choices can change during handoff.

Click **Play again** to return to the lobby. If everyone votes, you return immediately. If just one elf is still deciding, a five-second countdown begins after a three-second pause. It stops if two or more elves are undecided. You keep the same room link and seats. Choose a difficulty again, then ready up together or select **Start** to play solo.

The design favors immediate local actions. Simultaneous hits and stock changes add up, contested tools have one winning owner, and parcels are counted by serial. Multi-step actions such as consuming shared stock while starting two jobs are best effort. Concurrent spending can overdraw supplies. There is no rollback or consensus protocol for network partitions.

## Combat practice

Open [combat practice on santa.horse](https://santa.horse/?practice). Play solo or press **I** to invite a friend. Click a tab or use **← / →** to choose the shared encounter. Choose your gear by clicking a button or pressing **1** Axe, **2** Sword, **3** Candy Cane, **4** Mittens, **5** Bow, **6** Shotgun, **7** Grenade, **8** Pickaxe or **9** Bone Knife. **Enter** starts or retries the fight. **R** returns everyone to the menu, keeping each player's selection. A spent grenade leaves you in mittens until you retry.

| Encounter | What to watch for |
| --- | --- |
| Wolf | Watch the eyes and shoulders. A late parry gives the axe time to counter. Nine mitten hits will finish a fresh wolf. |
| Bear | Watch both front paws. Two bites can down you. Mittens deal just 2 damage per slap. The next wind-up gets shorter at half health. |
| Minion | Watch the raised arm. The swing lands in 480 ms. Turn it aside, or land two slaps together to interrupt it. |
| Crows | Score three points at Timber Run. Shoot a crow with a bow or shotgun, or avoid a dive by dodging, jumping, turning or guarding. |
| Yard raid | Score three points against the Workbench flock. Duck under the workshop roof to take cover, then step outside to draw the next dive. |
| Santa | Deal 1,080 damage with 20 shotgun hits, 20 fully drawn arrows or a mix of attacks. Evade or parry his sweep, jump the stomp and run out of the coal mark. Practice isolates the boss. The campaign keeps the full siege and reinforcements. |

Move with **WASD** and aim with the mouse. **Click** or press **C** to attack. Tap **F** to slap. A slightly early tap queues one follow-up against the same enemy. Mittens repeat every 540 ms. The candy cane and bone knife repeat every 420 ms. Damage sticks when you retreat. Slaps from two different players less than 520 ms apart interrupt wolves and tin guards. Spread out so you don't hit a friend. Hold **E** for 0.7 seconds beside a fallen teammate to revive them.

Tap **Shift** to dodge along your movement direction or backward from rest. Face an attacker and **right-click** with an axe, pickaxe, sword, candy cane or bone knife to block for 900 ms. The shield shows how much time is left. Block just before contact to parry, then strike while the target is exposed for bonus damage. See the [combat playtest notes](wolf-combat.md) for the timing and balance checks.

### Local practice and weapon previews

Run `pnpm wolf` and open the [practice room](http://127.0.0.1:4210/?practice).

Run `pnpm preview:bow` for [bear practice](http://127.0.0.1:4270/?practice&bow) or [crow practice](http://127.0.0.1:4270/?practice&bow=crows). Both use the standard public Automerge relay. Forward only port 4270 if the browser runs on a different machine. Press **Enter** to start. Hold left mouse or **C** until the sight closes and turns gold. Release to shoot or right-click to cancel.

For [shotgun practice](http://127.0.0.1:4270/?practice&shotgun), press **Enter** and click or tap **C** to fire. Line up several targets inside the 8.6 m spread and keep friends clear. The [shotgun demo](../evidence/shotgun/shotgun-demo.mp4) shows the expanding cone and the pump action after each blast.

The [bow demo](../evidence/bow/bow-demo.mp4) compares a quick shot with a full draw, then shows arrows striking snow and all three flying crows. Listen for the string at release and the shaft vibrating on impact. The [Valheim bow controls](https://valheim.gamecore.wiki/en/items/bows/) inspired the draw and cancel actions. Here, a full draw takes 1.5 seconds. A stronger draw steadies the aim and increases speed, damage and impact volume.

## Code map

* [Game rules](../src/game/) run directly in TypeScript without a browser, socket or renderer. [Rules](../src/game/rules.ts), [recipes](../src/game/recipes.ts) and [designs](../src/game/designs.ts) hold timings, inputs, prices and the dependency graph. [Planner](../src/game/planner.ts) budgets combined lines, debts, inventory, travel and production at dawn. [Simulation notes](simulation.md) explain the defaults, exceptions and measured limits.
* Each [Web Worker](../src/coop/worker.ts) runs a [peer](../src/coop/peer.ts) that advances its own elf at 30 Hz. The pusher’s worker moves an unhitched sled. The first rider’s worker takes over when the pusher lets go. The coordinator runs the horse and [hitched sled](../src/game/tow.ts) together, along with wildlife, world timers, the mill, explosives and free sleds. [Prediction](../src/client/prediction.ts) smooths remote players and bridges local worker ticks.
* The [Automerge document](../src/coop/state.ts) stores shared game data. Local edits are applied immediately and synchronized through Subduction. [Motion](../src/coop/motion.ts) broadcasts changed poses and short-lived effects. Complete poses refresh every 1.5 seconds and on joins. Player and enemy coordinates stay out of document history.
* Follow one action from [keyboard or pointer](../src/main.ts) through [target selection](../src/game/interaction.ts) to [delivery](../src/game/orders.ts). Both views receive the same tagged parcel and matching line. [Day HUD](../src/client/day.ts), [guide](../src/client/guide.ts), [tally](../src/client/tally.ts) and [scene](../src/scene.ts) read the local simulation state.
* [Terrain](../src/game/terrain.ts) and [yard](../src/game/yard.ts) establish the paths, elevation, resources and collisions used by elves, sleds and scenery. [Camera](../src/camera.ts), [rigs](../src/elf.ts), [mill](../src/factory.ts) and [endings](../src/endings.ts) animate the crew and equipment in WebGL 2.

## Test a build

Run `pnpm preview:saw` for a [two-elf saw playtest](http://127.0.0.1:4278/). Invite a teammate before you ready up. Both elves start at the Workbench with the design unlocked and enough materials in the chest for one saw. Open **Tab** to craft it. The first oak is just beyond the north gate.

Run `pnpm preview:redwoods` for the [redwoods playtest](http://127.0.0.1:4280/). Invite a teammate before readying up. Both elves start at the handles of a crafted saw. Lift together and walk forward to the nearest redwood. Stop and alternate **A** and **D** together for ten strokes. After it lands, press **X** to set down the saw and **1** to equip the axe in your belt.

Run `pnpm preview:horse` for a [Holly Hollow playtest](http://127.0.0.1:4268/). Choose **Start** and **Continue** for solo play, or use **Invite** before starting. The horse waits beside a parked sled on day 3. The first elf starts with a berry and the other elves get four logs each. Press **E** to tame the horse, then walk to the gap and press **E** to hitch. The regular campaign still starts on day 1.

Run `pnpm preview:carcasses` for two local shortcuts. Each link creates a fresh room you can share with **I**.

* [Hunt and craft](http://127.0.0.1:4282/#carcasses) starts with Bone Knife and Millinery unlocked. Face the wolf with your axe, or equip the sword in slot 1. There’s a bear and a loose crown to the left, a fallen crow to the right and a Workbench on the porch ahead.
* [Try Slumber](http://127.0.0.1:4282/#millinery) starts at the vote with points for every design. A bone, a wolf head and a crow body are on the chest shelf for the morning.

Run `pnpm preview:wisps` for a [Wisp Fen playtest](http://127.0.0.1:4286/#fen). Start on the bank at dusk with five lights and an intact pond. Use **I** to invite a rescuer. Reopen the #fen link for fresh ice.

Run `pnpm preview:recorder` to try the [workbench recipe](http://127.0.0.1:4274/#music) or [lure wildlife into the cabin](http://127.0.0.1:4274/#recorder). Start outdoors with the recorder to test the [first note](http://127.0.0.1:4274/#hunt) or [play to a wolf already at the Fen](http://127.0.0.1:4274/#fen).

Run `pnpm preview:kitchen` for a [Snack bar playtest](http://127.0.0.1:4272/#kitchen). Start at the Snack bar with empty hands. The chest has supplies for all six recipes, including wisps, pinecones, snowballs and both kinds of meat. Each visit to the shortcut creates a new room. Use [the lobby](http://127.0.0.1:4272/) to start with normal supplies. This preview uses the same Automerge relay as the main game. Forward just the website port and share the **Invite** link from inside the game.

Run `pnpm preview:sled` for a private [Timber Run](http://127.0.0.1:4264/#push) with sixteen logs. Switch between pushing and riding, or choose **Empty sled** to compare them on the flat. Click to capture the mouse or drag to look. Press **R** to restart the run. The [steering demo](../evidence/sled/steering.mp4) shows the same course.

Run `pnpm test` for the game rules and Automerge merge tests. Install Chromium with `pnpm exec playwright install chromium` if needed. Then run `pnpm test:coop`. It builds the game and runs the following checks with private, in-memory relays where needed.

* `pnpm test:race` exercises duplicate input, contested pickups, simultaneous spending, stale quotes, refunds, late arrivals, reconnects and rescue.
* `pnpm test:seats` fills all ten seats, waits for a real 30-second reservation to expire and checks that players can reclaim their seats after a disconnect.
* `pnpm test:stream` runs two six-player campaigns. It checks every local render snapshot, compares shared state after each document change and loads a fresh replica at every phase.
* `node tests/pose-relay.ts` checks compact movement messages, fallback when an older tab joins and recovery after it leaves.
* `node tests/coop.mjs` runs the built workers in Chromium. It covers movement, late joins, coordinator departure, six seats, simultaneous hits, practice reset, shared sled rides and steering handoffs.

See the [ten-player playthrough profile](playthrough-performance.md) for traffic, worker CPU and frame timings in the yard, Wisp Fen, a loaded sled ride and Santa’s siege. Run `pnpm build` and then `pnpm profile:playthrough` for a fresh local campaign.

Run `pnpm profile:startup` to [measure the loading bar](startup-performance.md), including transfers, GPU waits, the first room snapshot and early frames.

[The Hard siege profile](siege-performance.md) covers geometry, shaders, a recorded fight and ten-player rooms. Run `pnpm profile:siege` for deterministic simulation timings, or `DIFFICULTY=hard SEATS=10 STRESS=1 DRAWS=1 GPU_TIMERS=1 pnpm profile:playthrough` for a crowded live campaign.

Run `pnpm profile:worker` to [measure local snapshot and garbage collection costs](worker.md) in Chromium. The profiler builds its own test bundle.

For a longer live check, `pnpm test:open-house` plays five full shifts with a changing crew. It takes about 34 minutes. These multiplayer reports default to `.work/`. The [seeded balance simulations](balance-playtest.md) (`pnpm test:balance`, `pnpm test:balance:12` and `pnpm test:balance:gates`) and asset validation (`pnpm validate`) also run independently of the site.

With the built game running via `pnpm start`, `pnpm test:release` rebuilds from a separate copy using the frozen lockfile and the local pnpm cache. It compares every served file with both builds, including the optional graphics check if present. Use the same `PORT` for both commands if you override 4210. Run `pnpm test:static` to check the downloadable archive at the site root and under a nested path.

### Browser checks and recordings

Run `pnpm build` before these suites. They use Playwright Chromium, Xvfb, xauth and the Chromium system libraries. The [browser harness](../tests/browser-game.mjs) starts its own static preview and loopback relay on free ports. Live checks run the built Web Workers. For staged scenes the [fixture](../tests/fixture.ts) runs the same peer code in Node so it can set positions or advance the clock. Those controls stay out of the shipped game.

| Command | What it checks |
| --- | --- |
| `pnpm test:hrtf` | Compare HRTF and stereo in ten Low graphics clients with simulated open mics, 90 incoming voice paths and a running mill |
| `pnpm test:voice` | Three browsers check WebRTC audio, microphone permission, mute, reconnect, distance, the cabin, snow damping, tree reflections and Walkie Talkies |
| `pnpm test:tuning` | Edit shared difficulty presets, simulate a season, verify Dream prices and refunds and join a room with a pending draft |
| `pnpm test:deferred-views` | Delay cabin, Dream Upgrades and beach downloads, check fades, sound requests and recovery |
| `pnpm test:results` | Compare two browsers’ personal bests on both victories, check shared leaders, replay and the ten-elf layout |
| `RATE=1 PROGRAMS=1 pnpm profile:results fen fen` | [Profile the first solo fall at dusk and its replay](results-performance.md#solo-fall-at-wisp-fen), including shader compiles and first uses |
| `pnpm profile:results` | [Measure the final tally, ending, awards and replay vote](results-performance.md) in one foreground Chromium tab with nine peers at 6× CPU slowdown |
| `pnpm test:calendar` | Choose either campaign in two browsers and check the dates, 30-second dusk, eleven upgrade votes, Vacation, replay and a full lobby with a controlled clock |
| `pnpm test:lobby` | Delay model downloads and room creation. Check the progress bar, lobby layout, early elf edits, controls, solo start, difficulty, audio, invites and movement into day one |
| `pnpm test:elf-editor` | Check private drafts, saving, blocked storage, duplicate outfits and automatic profile sharing across rooms |
| `pnpm test:browser` | Real invite, opening delivery, contested parcel, audio, orbits and lift |
| `pnpm test:relay` | Three players start, two join while a loose car lies at the roots. Follow the tagged car through a slap and recovery. Carry two logs directly to the mill and check that all five guides stay on after two deliveries |
| `pnpm test:day-one` | Join before and after the goal. Check the team celebration, an extra of the wrong type, guidance through dusk and the one-time Workbench marker on day two |
| `pnpm test:rooms` | Concurrent arrivals, five-second takeovers, repeated host losses, reservation expiry, early lobby choices, saved rooms, New Room and practice isolation |
| `pnpm test:controls` · `pnpm test:numpad` · `pnpm test:crew` · `pnpm test:graphics` | Pointer and keyboard, clipboard fallback, connection recovery, four to ten seats, eleventh refusal, invalid invite and software/WebGL fallback |
| `pnpm test:gamepad` | A simulated standard gamepad in Chromium checks the input selector, menus, movement, co-op, archery, reconnection and practice. |
| `pnpm test:mouse` | Dismiss station menus with mouse and keyboard, resume mouse look, recover from a denied capture, strike a wolf with an axe, pick and bow, then use clicks to chop and mine |
| `pnpm test:recorder` | Two players hear the recorder start and stop, lure a wolf into the cabin and hear a directional howl when the trail wolf starts hunting the musician |
| `pnpm test:footwear` | Unlock both recipes, craft and swap pairs, then check gliding, braking, pole sounds, crash recovery, sled collisions, reviving a teammate and a barrel blast from two browsers. |
| `pnpm test:details` | Inspect snowshoes in motion, the fixed canopy, the mill’s animated tank, stacked cargo, hand placement and ramming a barrel from both sled positions |
| `pnpm test:ice` | Check two falls and recoveries, the movement prompt and landing sounds, a loaded sled coasting across the yard and a wolf sliding through a bite in two browsers |
| `pnpm test:fen` | Check creaking ice, the break, an interrupted rescue, a second plunge into the same hole and the crossing in two browsers. Set `FEN_HOST=1` to swap roles |
| `pnpm test:hollow` | Repeat both rescues north and south of the bridge, swap player roles and check the stone rails |
| `pnpm test:cabin` | Ten seats share the room, find the last bed in portrait mode, wake up, walk out and settle the day together |
| `pnpm test:kitchen` | Two players gather ingredients, share the Snack bar, store wolf meat, try each food bonus, then get in and out of their own beds and finish the day together |
| `pnpm test:workshop` | Two browsers share difficulty, compete for an emerging toy, hear the paper folding, swap tools with a full belt and chop a small tree for sticks |
| `pnpm test:big-present` | Two elves unlock, craft, pack and deliver one box. Check its size, position and triple score on both screens |
| `pnpm test:folding` · `pnpm test:aftermath` | Wrapping from both sides, scissors, teammate pickup, defeats on different terrain, late joins and replay |
| `pnpm test:mill-sound` | Listen from two locations, help a running job and verify the machine falls silent. Uses FFmpeg and ffprobe to index the recording and check its streams |
| `pnpm test:latency` | Two browsers with 32–48 ms of delay each way. Check remote turns, a local stop during a 1.4 s stall and agreement after traffic resumes |
| `pnpm test:graphics-low` | Turn off GPU acceleration in Chromium and record frame intervals in a solo room and Santa practice |
| `pnpm test:context` | Force a WebGL interruption in one of two browsers, restore the view, then try reloading and recovering a dropped load |
| `pnpm test:wipeout` | Two players fill part of the Medium order, face a wolf on the real clock, lose before the first bell and replay |
| `pnpm test:hard` | Use the normal controls and clock to share gathering, fill orders and defend both gates through all five shifts in a two-player Hard lobby |
| `NIGHT_MS=120000 pnpm test:campaign` | Five normal shifts in two browsers. Visit the northern clearing in spare time, vote together, reach Vacation and replay |
| `NIGHT_MS=120000 pnpm test:recovery` | Empty day one, hand-crafted axe, five makeups, voting refresh, withheld robot and full unarmed siege |
| `NIGHT_MS=120000 pnpm test:catchup` | Set aside a ribbon robot and a wisp. Use both on Christmas Eve and settle the old debt |
| `PROFILE_CLIENTS=1 NIGHT_MS=120000 pnpm test:quartet` | Four players, traps, three bows and a shotgun. Bank wisps, leave a robot owing, return with a wolf, spend the valley’s last log on a barricade and fight |
| `PROFILE_CLIENTS=1 NIGHT_MS=120000 pnpm test:holiday` | A fresh four-player run with the same purchases. Pay for the overdue robot, deliver the last console and reach the beach |
| `NIGHT_MS=120000 pnpm test:party` | All five dates in six browsers. Delay the sled until night two, share a full load, leave one toy unfinished and watch three placed defenses |
| `pnpm test:landmarks` | Gather from all four regions in three browsers, including high pinecones with a lift |
| `pnpm test:hud` · `pnpm test:corners` · `pnpm test:framing` · `pnpm test:edges` | Fixture interaction, fits, cutaways, camera and visibility in the yard and at the valley boundary |
| `pnpm test:scenes` | Fixtures for the empty first day, upgraded workshop, endings and replays across crew sizes |
| `pnpm test:trails` · `pnpm test:rescue` | Fixture routes in both directions, loaded returns, dusk console, wolf and rescue at the chute |
| `pnpm test:aim` | Both sides of the shotgun spread, a barrel hit, a grenade throw near friends, a clear throw and the cabin wall |
| `pnpm test:field` | Fixture weapons, defenses, friendly fire, barrel, snow angel, crawl, revive, sled and stack |
| `pnpm test:yard-items` | Two players test trap damage and sounds, timed rescues, chest labels, a direct snowball hit and a guest crafting and lighting a barrel |
| `pnpm test:fountain` | Two players unlock, craft and place a chocolate fountain, then take turns drinking across a shared refill |
| `pnpm test:qol` | Guest healing, wood crafting, pinecones, repeated harvesting, gear markers, blocking, free look and live crew count |
| `pnpm test:clearing` | Two elves face a blocked bedtime, the guest clears the square and both earn the robot bonus. A later team wipe preserves only the earlier score |
| `pnpm test:trees` | Both elves see all fourteen harvestable oaks. Compare the lane and trail signs, then cut four loads to leave a stump |
| `pnpm test:relocate` · `pnpm test:nightfall` | Both carriers move the same Split Crown barrel, test a chain reaction, preview the next order, see a hunting pair, watch enemies fall and check a late arrival and the next dawn |
| `pnpm test:open-house` | Live Automerge peers reuse one link for five real shifts, including creator departure, late arrivals, an ending and replay |
| `pnpm test:invite` | The same invite across six screens, a late vote, siege, replay, full-room retry and a real seat timeout |
| `pnpm test:practice` | All nine kits, weapon impacts, grenade retries and two players switching encounters in the practice room |
| `pnpm test:carcasses` | Two elves unlock the recipes, harvest a wolf and a crow, make and share both hats, and fight with a bone knife. |
| `pnpm test:krampus` | Two angles on a sweep, a jump over the stomp and a coal impact. The feedback test tries the dodge |
| `pnpm test:feedback` · `pnpm test:stains` | Two views of the combat, barrel and sound cues, plus snow stains through graphics recovery, reconnect and dawn |
| `pnpm test:powder` | Simultaneous fuses and explosions at full size on six clients. Add `BARREL_PAIR=1` to measure two on the same GPU |
| `pnpm test:saw` | Check every tree site, independent pairs and host changes. Two browsers then craft a saw, carry it through the gate, miss a stroke and fell an oak together. |
| `pnpm test:redwoods` | Check yields, interrupted cuts and fall clearance. Two browsers fell a redwood, harvest its log with both tools and capture the skyline from the square and Wisp Fen. |
| `pnpm test:cannon` | Six Automerge peers contend for handles and shots. Two browsers and four additional peers then bring the cannon home and use it against Santa. |
| `pnpm test:horse` | Check contested taming and seats, host migration, guest steering, passenger cargo, hoofprints, crashes, sliding, hitching and towing a loaded sled in co-op. Run `pnpm build` first. |
| `pnpm test:crows` | Two players at Timber Run. Check perches, caws, unmarked dives, 15-health hits at rest and at a run, a dodge, the return to the roost and a quiet morning. Time both views during ten seconds of attacks |
| `pnpm test:woodcutters` | Run the six-player logging trip on a seeded morning with three crows. Two elves take a full sled through the arch while a third mines ore. All six must agree on the damage and final stock |
| `pnpm test:wolves` · `pnpm test:sky` · `pnpm test:dream` | Animal attacks, crown, skyline in different directions, tally timing, reduced motion and Slumber |
| `pnpm test:christmas` | Two four-browser late-shift fixtures. Bring a wisp back past a wolf pair on each shore, spend the last log on a robot or a barricade and recover a dropped console |
| `pnpm test:skirmish` | A fixture reaches the shortfall, then the crew fights at actual speed. Replay and try waiting |
| `pnpm test:perf` · `pnpm test:regions` · `pnpm test:panel` | Warmed frame intervals in a moving six-elf crew and siege, four trail checks, graphics panel |
| `pnpm test:forest` · `pnpm test:forest:compare` | [Compare forest performance](forest.md) at 1080p on the lane, ridge and sled descent with WebGL GPU timers |

The full campaign scripts use the browser workers and a private relay. In the four pair campaigns, Red’s browser logs the actual starts of the field recordings, the score’s fade times and its peak gain per cue. The `sound` section of each report uses seconds from the first cue. `NIGHT_MS` delays the last Ready vote to the specified elapsed time after the bell. Omit it for faster voting. It cannot change the shift clock. For a four- or six-player playthrough, set `PROFILE_CLIENTS=1` to sample each Chromium client after garbage collection at each dawn and again on replay. These optional measurements exclude GPU memory.

### Test results and recordings

Browser checks save screenshots and reports under `.work/evidence/<suite>/`. This directory is ignored by Git. To keep multiple runs, give each one its own directory, for example `EVIDENCE_DIR=.work/second/yard pnpm test:browser`. The [reference results](../evidence/README.md) explain which files to compare and how to update them. Run `pnpm verify:evidence` to check the saved results and documentation links offline. The [graphics guide](graphics.md#reproducing-the-comparison) identifies the recorded model versions and gives a separate link check.

Build the game first. For recording and editing, install FFmpeg and ffprobe with libx264 and AAC support. Each row starts with a new capture and writes its finished files to `.work/evidence/review/`.

| Capture | Export | Result |
| --- | --- | --- |
| `pnpm test:motion` | `pnpm review:motion` | Opening route, handoff and lift frame strips |
| `pnpm test:reel` | `pnpm review:reel` | Two players in the winter yard |
| `pnpm test:descent` | `pnpm review:descent` | Continuous sled ride |
| `pnpm test:film` | `pnpm review:film` | Two Christmas Eve decisions in four browsers |
| `pnpm record:cannon` | Included, or rerun `node tests/cannon-film.mjs` | Two sets of movement keys, the six-elf return from Wisp Fen and the shot at Santa |
| `pnpm record:trailer` | `pnpm review:trailer` | Gameplay trailer with captions and shot list |

Trailer recording needs GPU-PV, Xvfb, FFmpeg with X11 capture, C059 and DejaVu Sans, and several GB in `.work/trailer/`. Use `TAKE_DIR` on both commands to change the raw footage directory. See the [take plan](../tests/trailer/plan.mjs) for individual shots. Run `pnpm test:trailer` after export to check the movie, captions, timing and audio.

### Check graphics

The launchers use GPU-PV on supported WSL systems. Set `GPU_MODE=gpu` to require it, or `GPU_MODE=cpu` to exercise software rendering. A known software renderer starts on [Low](graphics.md#low-graphics-mode). Two consecutive seconds below 20 FPS on the visible welcome screen also switch to Low. The warning includes the graphics selector. A manual choice takes priority for the rest of the session. Automatic changes are local to the tab. In Chrome, check `chrome://settings/system`, enable graphics acceleration and relaunch between sessions. If WebGL 2 fails to start, follow the recovery prompt and reload. If the browser loses its 3D context during play, movement stops. The clock continues. A restored view keeps the session and clears local footprints. If the view stays frozen, the recovery panel offers to reload this tab. Your held bundle will drop in place.

Run `pnpm build:check` **after** the normal build to add [the optional frame check](http://127.0.0.1:4210/check/) to the same server. A normal rebuild removes it. It creates a separate room, measures full and half drawing-buffer dimensions for the chosen quality, restores resolution and offers a copyable local report. FPS counts rendering callbacks. The gap readings compare simulation ticks with their arrival in this tab. For comparable frame tests, close other game tabs and let video recording finish first.

### Rebuild assets

The supplied GLBs, textures, WAVs and MP3s are ready to play. To regenerate them, put Blender 4.5 LTS, Python 3 and FFmpeg with libmp3lame on your path, then run

```sh
pnpm art
pnpm art:audio
pnpm validate
pnpm build
```

Run `pnpm test:art` to rebuild the models, textures and audio in a fresh temporary directory and compare the results with the shipped copies. The release check also covers the static WebP images for the lobby letter and morning banner.

[The graphics notes](graphics.md) describe the texture channels and bakes. The game calculates the [horizon grid](../src/horizon.ts) from the terrain and obstacles as each valley loads. The outpost build bakes the [workshop reflection probe](../art/reflection.py). The landmarks build generates the [stone, bridge and gravel atlas](../art/water.py) used at the water’s edge. Rebuild both with `bash scripts/art.sh outpost landmarks`.

[The art script](../scripts/art.sh) runs background Blender with a private configuration, packs ten source scenes into twelve Meshopt GLBs, then decodes and validates them. To rebuild [the horse](../art/horse.py) alone, run `bash scripts/art.sh horse`. [Foley](../art/foley.py) trims, levels and encodes the new effects, field recordings and music. The five foundation effects and the cabin bell are supplied recordings. See [credits and licenses](../THIRD_PARTY.md). Run `pnpm test:art` to generate `.work/evidence/checks/assets.sha256`.

The sun moves with the player at a fixed angle. [Shadow baking](../art/shadows.mjs) keeps the cabin, deck, eaves, garland, mill and delivery tree at full detail on screen and packs a shorter list of triangle indices for each shadow. Only use this for scenery that stays at the same orientation. After changing [the sun direction](../art/sun.json), rebuild the affected packs with `bash scripts/art.sh grove outpost mill`. Check the snow beside the cabin porch and the fine branches around the delivery tree for light leaks.

## Deploy to a static host or CDN

Use Node 24 and pnpm 10.34.10. For a host that builds from Git, set the build command to `pnpm build:static` and the publish directory to **`dist`**. To build locally, run

```sh
pnpm install --frozen-lockfile
pnpm build:static
```

Publish the **contents of `dist/`** or use `santa-survivor.zip` with a host that extracts uploads. The same files work at the site root or a directory such as `/games/santa/`. Serve `index.html` as the directory index and redirect directory URLs to a trailing slash. Room IDs live in the URL fragment so no routing rules are needed.

- Use HTTPS. Serve `.wasm` as `application/wasm`, `.js` as `text/javascript` and `.webmanifest` as `application/manifest+json`. Enable Brotli or gzip for JavaScript, CSS and WebAssembly.
- Serve `models/*.glb.gz` as ordinary binary files or with `Content-Encoding: gzip`. The loader accepts either form. Keep the compressed files in the published directory.
- Cache hashed files in `assets/` as immutable. Revalidate `index.html` and unversioned files, including models, images and sounds.
- Serve the mobile trailer as `video/mp4` with byte-range support. If you set a Content Security Policy, allow `media-src 'self'` and include hashes for the inline startup script and styles from the built HTML.
- Link previews use the same 720p MP4 and fall back to `face-santa.jpg`. The [Discord component embed](https://docs.discord.com/developers/link-previews/component-embeds) adds the description and a **Play Now** button. The button opens the game homepage. To join a specific room, follow the original invite link with its room ID.
- If you host your own copy, update the absolute URLs in both the Open Graph tags and the `discord:component-embed` block in `index.html` before building.
- Browsers connect directly to the [public Subduction relay](https://automerge.org/docs/tutorial/network-sync/) by default. If you set a Content Security Policy, allow `wss://subduction.sync.inkandswitch.com` in `connect-src`, same-origin workers and WebAssembly execution. The public service is experimental. For production, set `VITE_SYNC_URL` to your own `wss://` Subduction relay **before building**.

Run `pnpm preview:static` to [preview the build locally](http://127.0.0.1:4211/). With Playwright Chromium installed, `pnpm test:static` rebuilds the ZIP and checks the campaign, practice, installability and offline retry at two mount paths using a temporary local relay.

### Publish to Patchwork

[Patchwork](https://patchwork.inkandswitch.com/) can run the game as a tool. Build the package and publish it with [pushwork](https://github.com/inkandswitch/pushwork).

```sh
pnpm build:patchwork
cd patchwork
pushwork init --shape patchwork-folder --artifact-dir dist   # the first time
pushwork sync                                                # after that
```

These commands are for pushwork 2. `pushwork url` prints the package’s `automerge:` URL. Add it to your Patchwork packages, then open `#frame=santa-survivor` to start a room. The address changes to `#doc=automerge:<room>&frame=santa-survivor`, where the document is the room itself. Rooms record the package that created them, so Patchwork can offer to load the game for a friend who opens an invite without it.

### Publish to Cloudflare Workers

Cloudflare hosts [Santa Survivor](https://santa.horse/) as static files on Workers. The game runs in each browser, and the Automerge relay synchronizes rooms.

[Check for pending D1 migrations](analytics.md#deploy-an-update) before deploying. Run `pnpm run deploy:worker` from the repository root to rebuild and publish the current working tree, including uncommitted changes. Wrangler uploads `dist/` and bundles the [analytics Worker](../worker/index.ts). No Git push is needed. [`wrangler.jsonc`](../wrangler.jsonc) specifies the account, the `santa-survivor` Worker and the analytics database. The custom domain is managed separately from this file.

- To check the build and Wrangler configuration without publishing, run `pnpm run deploy:worker --dry-run`.
- On a new machine or after logging out, run `pnpm exec wrangler login --device --scopes account:read user:read workers_scripts:write d1:write` and authorize in Cloudflare. Run `pnpm exec wrangler deployments list` to check access.
- After publishing, check the [campaign](https://santa.horse/) and [practice room](https://santa.horse/?practice). Press **I** in each room and check that the copied invite includes `santa.horse` and the room ID after `#`.

## Art direction

![The Longest Night art sheet with elves, workshop, mill, forest and Santa](art-direction/04-the-longest-night.png)

**The Longest Night** pairs small, brightly dressed elves with a vast winter forest. Warm windows, brass gears and the green glow of the mill draw the eye home. The [raised third-person camera](art-direction/04-the-longest-night/third-person-raised.png) leaves room around the elf to see what teammates are carrying and where the next threat is coming from.

| [Daylight](art-direction/04-the-longest-night/day.png) | [Night](art-direction/04-the-longest-night/night.png) |
|---|---|
| ![Long violet shadows across sunlit snow](art-direction/04-the-longest-night/day.png) | ![A warm workshop against blue firs and Santa’s silhouette](art-direction/04-the-longest-night/night.png) |

Use the art for framing, color and scale. The [game specification](santa-survivor.md) gives the current wording, numbers and rules.

### Places and scenes

- [Cabin and workshop](design/workshop-layouts/detached/README.md) shows the view from the courtyard, the sled lane and the three stations under one roof.
- [Valley and trails](design/map-ideas/README.md) pairs the connected map with ground-level views of the four gathering areas.
- [Frost on Glass](design/frost-on-glass.md) shows the sleeping cabin and the snowflake behind Slumber.
- [Endings](design/endings/README.md) covers the beach, Santa’s retreat and the lighting for defeat.

### Opening and mornings

| Scene | Approved artwork | In the game |
|---|---|---|
| [Waiting room](santa-survivor.md#starting-and-joining) | [Santa’s letter](waiting-room/08-stomped.png) | [Lobby with difficulty selection](waiting-room/14-lobby.png). Keep the letter clear of the roster and leave the workshop visible. |
| [Morning ribbons](santa-survivor.md#morning-ribbons) | [Christmas ribbon](day-start/04-ribbon.png) | [First morning](day-start/in-game/dec-20.png). The ribbon unfurls between the orders and clock, then fades to make room for guidance. |

Compare these studies with the [gameplay screenshots](../evidence/README.md).
