# The Wisp Fen cannon

## Trip home

One wheel-less carronade sits uphill of the pond on the west side of the eastern trail, near the bend toward Timber Run. Keep its final position at the bell, through the night, and into the siege. Start a new campaign with it back at the fen. Three hemp loops along each red oak side are distinct handholds. The forward rim, iron ring over the breech and white winter star come from concept B.

A free-handed elf presses E beside a loop and sees that side tip up. A second elf at any other free loop has one second to join. Otherwise the timber settles back with a thud and a two-elf hint. Once up, anyone can join in stride. E releases one grip. X sets the load down for everyone. A lost grip releases the rest if they cannot support the weight.

The camera pulls up to show the group and turns toward the muzzle once on pickup. It rises a little further when looking across the iron so you can see your partner. From then on, only movement pulls the load. Turn toward the target by carrying the cannon in that direction. Lower it to preserve the current heading.

## Pulling on the ropes

Treat the bed as one heavy body and the six rope grips as damped springs. Each elf pushes against the snow independently, with partial stick pressure giving a lighter pull. Every rope transmits equal and opposite forces to the load and to its elf. A resting elf slides along under tension and adds drag. Two perpendicular pulls move the load diagonally. Equal opposed pulls cancel translation and stretch both grips. A larger group can overpower an opposing elf and keep moving while the ropes strain.

| Parameter | Value |
| --- | --- |
| Two to six carriers in step, metres per second | 1.5, 2.2, 2.9, 3.6, 4.3 |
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
| Together | 1.50 m/s | Stable |
| One resting | 0.70 m/s | Stable |
| Right angles | 1.06 m/s | Stable |
| 120° apart | 0.75 m/s | 3.47 s |
| 135° apart | 0.57 m/s | 1.43 s |
| Directly opposed | 0 m/s | 0.87 s |

Under full opposition the ropes start warning at about 0.27 seconds. Releasing a key or pulling together lets the springs relax and empties the warning meter. Turning, ice, unequal stick pressure and obstacles all change how the pull develops.

## Firing

With empty hands at the back of a grounded cannon, press **E** to fire along the barrel. At either side **E** always operates a rope. The cooldown starts at ignition and lasts 60 seconds. Carrying does not reset it.

Sweep the fast, shallow ballistic path from the muzzle between ticks, including after a stall. Reuse the powder barrel blast with more lingering smoke. Include crows in creature hits and preserve normal kill attribution, meat and crowns. Knock Santa back along the shot, interrupt his attack, and deal half his maximum HP subject to the usual retreat threshold. Spare elves. Respect reduced motion for camera kick.

## Room ownership

The coordinator owns one load. Each guest writes an individual dated request to the room for a discrete operation. Only the coordinator decides which requests get a handle, whether two elves lifted together, where the cannon comes to rest, and whether a shot is off cooldown. Revalidate reach and eligibility. Never resolve two shots from one charge.

Keep the parked transform, claims, lift and drop timestamps, reload deadline and ballistic launch/impact in the Automerge document. Keep motion out of history. Send each participant's world-space steering in their existing motion packets with a periodic refresh, expire missing input, and broadcast one moving transform with spring displacements, velocity and tension from the coordinator. Derive every attached pose from that transform, including on the local predicted view. Discard stale frames from a previous carry or round. Preserve live motion during unrelated document reads. A new coordinator can continue from its last motion sample, or the last parked transform in a cold room. Clear attachments and in-flight shots across phase changes.
