# Wolf encounter playtest

## Why the old fight felt flat

At the checkpoint, `fire()` in [damage.ts](../src/game/damage.ts) awarded melee damage on the input tick. The visible axe could still be lifting as the wolf reacted. Inputs just before the cooldown expired disappeared. In [slap.ts](../src/game/slap.ts) every mitten hit applied a shove, so an empty hand could stop an incoming bite. This made repeated attacks a strong defense and gave players little reason to watch the wolf.

[Valheim's blocking mechanics](https://valheim.gamecore.wiki/en/game_mechanics/blocking/) give a player who times a block a clear sound, a stagger and time to retaliate. [Keen Games' combat notes for Enshrouded](https://enshrouded.com/en-us/news/enshrouded-back-to-the-shroud-update) connect consistent parry timing with responsive input, visible blocking and readable enemy anticipation. The lesson for this encounter is that the player should be able to tell *when* to react, *whether* it worked and *what to do next* by watching and listening.

## Implementation prompt

> Improve one wolf encounter in Santa Survivor. Keep the existing art direction, co-op rules and authoritative room simulation. Make the player start moving the weapon immediately on input. Buffer one slightly early follow-up, commit the swing, then check reach, angle and obstacles at visible contact. Synchronize the reaction, sound and camera impulse with the outcome. A miss should feel different from a solid hit.
>
> Show the bite coming in the wolf's posture. Let a player evade it or face it and guard just before impact. Give a successful defense a brief, unmistakable opportunity to counter. Make an axe heavy and risky, give a sword a distinct finishing cut and keep mittens weak. Standing and attacking should lose. A solo axe win should require careful timing. A fresh wolf should take about nine slaps. Any slap can kill and lost health stays lost. Reward different players timing their slaps together with an interrupt. Keep solo mitten wins technically possible and extremely difficult.
>
> Create a repeatable solo and co-op test with quick retries. Verify damage, timing, missed attacks, equipment changes, network delay and the difference between solo and paired slaps. Stop after the wolf for human feedback.

## Defense timing

A right-click guards for 600 ms. An early block reduces damage and displays “Blocked”. An axe, pickaxe or candy cane parries in the last 175 ms before contact. A sword gets 230 ms. A parry prevents damage and lets you counter immediately. The guard cooldown is 975 ms from the button press.

Shift starts a 235 ms dodge in the movement direction, or backward from rest. The opening burst peaks near 15 m/s and eases back to running speed. On open ground a tap covers roughly 2.5 m including braking. The first 185 ms protect against wolf bites. The dodge cooldown is 1.68 seconds.

## Candy cane

The cane can swing every 420 ms. A regular hit deals 8 damage and a counter deals 11. Twelve regular hits kill a fresh wolf. A solo player trading blows at full speed can land the last hit just before the third bite. After a shove, the wolf resists further shoves for 2.05 seconds. Use the faster follow-ups to deal damage, and watch for a bite even while your hits are landing.

## What to try

Start with one axe. Watch the wolf's head and shoulders. Try a dodge, then try a late guard followed by one counter. Check whether a missed defense makes sense and whether the blade feels like it connects. Then try mittens alone and with a friend on opposite sides of the wolf. See whether you can interrupt a bite together and close the distance again after the shove.
