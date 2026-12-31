# The cannon

## Trip home

On Classic, one wheel-less carronade sits uphill of the pond on the west side of the eastern trail, near the bend toward Timber Run. Keep its final position at the bell, through the night, and into the siege. On Random maps, look just off a trail. The cannon can start near any of several landmarks. A new campaign resets its position. Three hemp loops along each red oak side are distinct handholds. The forward rim, iron ring over the breech and white winter star come from concept B.

A solo elf can fire the cannon where it stands. Eating a **Bearrito** also lets one elf lift it alone and move it at 0.2 metres per second until the 60-second boost runs out.

For a team lift, a free-handed elf presses E beside a loop and sees that side tip up. A second elf at any other free loop has one second to join. Otherwise the timber settles back with a thud and a two-elf hint. Once up, anyone can join in stride. E releases one grip. X sets the load down for everyone. A lost grip releases the rest if they cannot support the weight.

The camera pulls up to show the group and turns toward the muzzle once on pickup. It rises a little further when looking across the iron so you can see your partner. From then on, only movement pulls the load. Turn toward the target by carrying the cannon in that direction. Lower it to preserve the current heading.

Follow the eastern trail around Wisp Fen. Steer wide of the lamp on the inside bend and pass between the big tree and the frozen puddle on the way into camp. The trip to the middle of camp is about 98 metres. Two elves in step take about three minutes. **Walk faster** cuts that to about two and a half minutes. Equip both carriers with **Snowshoes** or **Cross-country skis** to get the pair home in about two minutes. Stopping, taking detours or pulling against one another adds time.

## Pulling on the ropes

Treat the bed as one heavy body and the six rope grips as damped springs. Each elf pushes against the snow independently, with partial stick pressure giving a lighter pull. Every rope transmits equal and opposite forces to the load and to its elf. A resting elf slides along under tension and adds drag. Two perpendicular pulls move the load diagonally. Equal opposed pulls cancel translation and stretch both grips. A larger group can overpower an opposing elf and keep moving while the ropes strain.

| Parameter | Value |
| --- | --- |
| Two to six carriers in step without upgrades, metres per second | 0.55, 2.2, 2.9, 3.6, 4.3 |
| Maximum walking force per elf | 600 N |
| Elf and cannon masses | 16 kg and 138 kg |
| Spring stiffness and damping | 2,000 N/m and 210 N s/m |
| Safe difference in grip displacement | 50 cm |
| Excess stretch accumulated before dropping | 6.4 cm·s |

Integrate three substeps per tick. Add the forces, apply drag and let the barrel turn into the movement with angular inertia. A stronger pull on one side also twists the bed. Stop advancing through walls and let the load slide along obstructions. Check both the timbers and the occupied handles.

Measure how far the two most opposed grips have stretched relative to one another. A perpendicular pull is safe. A brief reversal pulls the elves off balance but recovers. A hard, sustained split drops the base with a thud. Show the pull through the elves' foot positions, the changing length and angle of the ropes, and the way their arms brace. Show the warning and directional cues only as a grip starts to give way.

These timings come from two elves pulling from rest on clear snow at 30 ticks per second. The last three rows give the approximate time to lose the load with both keys held. All speeds describe steady motion in open space.

| Two-elf input | Speed | Time to drop |
| --- | ---: | ---: |
| Together | 0.55 m/s | Stable |
| One resting | 0.27 m/s | Stable |
| Right angles | 0.39 m/s | Stable |
| 120° apart | 0.28 m/s | 3.47 s |
| 135° apart | 0.21 m/s | 1.43 s |
| Directly opposed | 0 m/s | 0.87 s |

Under full opposition the ropes start warning at about 0.27 seconds. Releasing a key or pulling together lets the springs relax and empties the warning meter. Turning, ice, unequal stick pressure and obstacles all change how the pull develops.

## Crossing ice

Each carrier counts the distance their handle travels while their boots are on ice. On solid ice, watch the **Slipping!** meter. Pausing stops it and stepping back onto snow clears it. At three strides, about 1.8 metres for a pair, one elf slips and the whole crew falls. The cannon lands where they lost their grip.

On intact thin ice, each carrier has a 5% chance of breaking through per stride at up to 2 m/s, or 20% above that speed. A break brings the whole crew down and one elf needs a rescue.

Move to get up, then lift together again. The team gets one spill per crossing. The next crossing starts after the base and all the carriers are back on dry ground. **Snowshoes** prevent slips on solid ice and halve the risk of breaking thin ice. Only the wearer gets this protection. Both snowshoes and skis add 30% of base speed on snow, averaged across carriers. The 20% from **Walk faster** also applies on ice.

## Firing

With empty hands at the back of a grounded cannon, press **E** to fire along the barrel. At either side **E** always operates a rope. The cooldown starts at ignition and lasts 60 seconds. Carrying does not reset it.

Sweep the fast, shallow ballistic path from the muzzle between ticks, including after a stall. Reuse the powder barrel blast with more lingering smoke. Include crows in creature hits and preserve normal kill attribution, meat and crowns. Knock Santa back along the shot, interrupt his attack, and deal 20% of maximum HP on Easy, 12% on Medium or 4% on Hard, rounded up and subject to the usual retreat threshold. Spare elves. Respect reduced motion for camera kick.

## Room ownership

The coordinator owns one load. Each guest writes an individual dated request to the room for a discrete operation. Only the coordinator decides which requests get a handle, whether two elves lifted together, where the cannon comes to rest, and whether a shot is off cooldown. Revalidate reach and eligibility. Never resolve two shots from one charge.

Keep the parked transform, claims, lift and drop timestamps, reload deadline and ballistic launch/impact in the Automerge document. Keep motion out of history. Send each participant's world-space steering in their existing motion packets with a periodic refresh, expire missing input, and broadcast one moving transform with spring displacements, velocity and tension from the coordinator. Derive every attached pose from that transform, including on the local predicted view. Discard stale frames from a previous carry or round. Preserve live motion during unrelated document reads. A new coordinator can continue from its last motion sample, or the last parked transform in a cold room. Clear attachments and in-flight shots across phase changes.

Stride counts travel with the rope motion. At an ice drop the coordinator records one landing with the crew's last positions, slide velocity and the first elf to slip. Each seat starts the fall once at that revision and handles its own recovery. A single flag on the cannon remembers the crossing across re-lifts.
