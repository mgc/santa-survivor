# Combat playtest

## Why the old fight felt flat

At the checkpoint, `fire()` in [damage.ts](../src/game/damage.ts) awarded melee damage on the input tick. The visible axe could still be lifting as the wolf reacted. Inputs just before the cooldown expired disappeared. In [slap.ts](../src/game/slap.ts) a mitten could interrupt a wolf after any recent hit, even a blow by the same elf. The tin guard could be shoved on every slap. It was difficult to tell whether a teammate had actually saved you.

[Valheim's blocking mechanics](https://valheim.gamecore.wiki/en/game_mechanics/blocking/) give a player who times a block a clear sound, a stagger and time to retaliate. [Keen Games' combat notes for Enshrouded](https://enshrouded.com/en-us/news/enshrouded-back-to-the-shroud-update) connect consistent parry timing with responsive input, visible blocking and readable enemy anticipation. The lesson for this encounter is that the player should be able to tell *when* to react, *whether* it worked and *what to do next* by watching and listening.

## Defense timing

A right-click guards for 900 ms. An early block reduces damage and displays “Blocked”. An axe, pickaxe, candy cane or bone knife parries in the last 175 ms before contact. A sword gets 230 ms. A parry prevents damage and lets you counter immediately. The guard cooldown is 975 ms from the button press.

The elf plants both boots and sweeps the weapon up with both hands. A crow dive calls for a higher guard. A block drives the shoulders back and scatters gold sparks. A successful parry throws a larger burst, then the weapon sweeps out of the counterattack's path. The [renderer](../src/defense.ts) reads the room's confirmed impact and gives the next attack priority over that follow-through.

Shift starts a 235 ms dodge roll in the movement direction, or backward from rest. The opening burst peaks near 15 m/s and eases back to running speed. On open ground a tap covers roughly 2.5 m including braking. The first 185 ms protect against bites, guard swings, crow dives and Santa's sweep. A stomp or burning coal can still hit an elf inside its footprint. The dodge cooldown is 1.68 seconds.

## Mittens

Each slap takes 167 ms to land. Slaps against enemies can start 540 ms apart. A tap in the last 155 ms of recovery queues one follow-up against that same target. A miss cannot redirect the queued slap onto a friend. A slap deals 2 damage to bears, 4 to Santa and 11 to wolves and tin guards. A slap can finish a wounded enemy. No enemy recovers health.

A wolf takes nine hits. A solo player who tapped as quickly as possible landed six in the browser before the third bite, leaving the wolf at 26 HP. A second player can interrupt a wolf or guard by landing a slap less than 520 ms after a teammate's slap. The two players see the same shove and hear a heavier impact. Practice also calls out a team hit.

## Candy Cane and Bone Knife

In the campaign, unlock Bone Knife after Sharpened Candy Cane for 2 Dream points. Craft it from a single bone at the Workbench. Both weapons swing every 420 ms. A regular hit deals 8 damage and a counter deals 11. Twelve regular hits kill a fresh wolf. A solo player trading blows at full speed can land the last hit just before the third bite. After a shove, the wolf resists further shoves for 2.05 seconds. Use the faster follow-ups to deal damage, and watch for a bite even while your hits are landing.

## Other encounters

The wolf playtest exposed two problems with extending one set of rules everywhere. A bear with a 1.31 s wind-up and 29 damage gave a solo attacker long stretches to swing without much risk. The guards, on the other hand, fight in groups alongside a boss who can down a healthy elf in one blow on Medium or Hard. Giving them the bear's durability would leave little time to rescue a teammate. Crows approach from above and Santa already has three distinct attacks. Players need to recognize which response will work before committing.

[Keen Games' notes on projectile parries](https://enshrouded.com/en-US/news/changelog-for-patch-13-v0904) describe a brief visual signal for the opportunity to defend. Here the signal comes from the enemy's motion, with the timing bar available in practice.

## What changed

| Encounter | Read the attack | Result on Easy |
| --- | --- | --- |
| Bear | Both paws lift. The growl rises in pitch at half health. | 144 HP. Two 52-damage bites drop a healthy elf. The next wind-up shortens from 1,150 to 865 ms. Rapid solo attacks lost with every melee kit. Seven clean axe counters won. |
| Tin guard | The striking arm lifts. There is no circle on the snow. | 48 HP. A 480 ms swing deals 24 damage. Recovery takes 700 ms. A sword can clear a lone guard quickly. Repeated cane shoves and sword finishers meet 2.05 s of stagger resistance. |
| Crows | Watch the wings fold as the bird commits to its line. | A dive deals 15 damage. Guard from any direction, jump, turn sharply or dodge. Three safe passes clear the shared drill. |
| Santa | Read the raised arm, boot or coal. | Each clean hit deals 30 damage in practice and on Easy. On Medium and Hard it downs a healthy elf. The drill isolates the boss and ends after 1,080 damage (20 shotgun hits or 20 fully drawn arrows). The campaign retains the 16% retreat threshold and reinforcements. |

The swing sound starts as the weapon moves. Contact adds a short crack and a tearing sound, pitched lower for an axe and higher for a candy cane. Each hit records the weapon that landed it, so teammates hear the same kind of impact even if the attacker has already changed equipment.

## Verification

`pnpm test:practice` checks all nine kits, including mittens and the bone knife, against a bear with keyboard and mouse controls. It also checks that a player who spends a grenade gets it back on retry and that two players can keep a bow and shotgun through a change of opponent.

In two browser windows the team interrupted a guard at 26 HP, escaped three alternating dives and kept their separate kits through a loss and retry. In a solo browser run, two sweep parries and two jumps over stomps provided four axe counters and cleared the Santa trial. The player also had to run clear of coal.

`pnpm test:balance` exercises six delivery strategies, five crew sizes and three difficulties. All 90 routes reached Vacation. The 15 simulated unarmed crews forced Santa to retreat in 183–371 seconds, rounded to the nearest second. In the two-player Easy comparison, placing a barricade, two traps and a turret behind the front line cut the fight from 371 to 183 seconds. With a nine-second delayed start the times were 367 and 186 seconds. A turret placed too close to the gate could fall to the first stomp.

`pnpm test:skirmish` checks whether two unarmed browser players can fight through the siege and revive one another. It also checks that a crew waiting for the attackers loses. These runs use scripted controls. Human players still need to judge how easy the tells are to read, how the weapons feel and whether the opportunities to counter feel fair.

## What to try

Start with one axe. Watch the wolf's head and shoulders. Try a dodge, then try a late guard followed by one counter. Check whether a missed defense makes sense and whether the blade feels like it connects. Then try mittens alone and with a friend on opposite sides of the wolf. See whether you can interrupt a bite together and close the distance again after the shove.
