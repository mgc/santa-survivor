# Ten-player playthrough profile

Compact poses cut one moving guest’s inbound traffic from **166.7 to 101.9 kB/s**. In paired trials the game worker kept its 30 Hz cadence, with no consistent CPU penalty. The most visible pauses came on entering new phases, particularly the first shift and the upgrade screen.

The two releases kept full pose precision, stopped production Subduction timing entries from accumulating, batched flying and embedded arrows and skipped offscreen sled rope geometry. The upgrade-screen experiments stayed local. They saved work while reading but introduced costs during interaction or the return to play.

- [Frame delivery](#frame-delivery) covers the ten-player siege, [phase changes](#phase-changes), the [loaded sled and Wisp Fen](#horse-wisp-fen-and-hanging-ice).
- [Network traffic](#where-the-bytes-went) and [CPU cost](#cpu-cost) separate live worker time from identical-message replays.
- [Rendering](#work-hidden-by-the-frame-cap), [voice](#ten-player-voice) and [worker memory](#worker-memory) cover work that a frame cap can hide.
- [Release checks](#checks-on-the-second-deployment), [campaign stats](#new-campaign-statistics) and [reproduction steps](#reproduce) cover the later builds.

## What ran

The [playthrough](../tests/playthrough/run.mjs) used the Quick Game calendar on Easy, seed 628, a loopback Subduction relay and a single foreground game at 1440 × 900. The machine ran Chromium 161.0.8219.4 on an i9-13900K under WSL, with ANGLE, D3D12 and an RTX 4080 on a 60 Hz Xvfb display. The main comparison uses revision `8526b9c` with and without the two worker changes. The first merged build `f60a333` includes the hanging and collectible icicles. The [second deployment](../evidence/playthrough/shipped.csv), `36a8df3`, also includes spatial audio, the restart vote, snowball interruptions and the arrow and harness changes described below.

All ten players joined before the vote. The keyboard and mouse controlled a real browser guest. Eight additional compiled browser workers each ran a simulation, Automerge replica and socket. A Node coordinator ran the same game code and let the test skip quiet minutes. One machine carried the entire room. This measures a rendering guest under local load. It cannot predict internet latency, ten simultaneous GPUs, mobile hardware or voice chat.

- The guest gathered four wood, deposited them and moved across the yard. Helpers walked independently. The crew passed the first tally and voted.
- The third shift started the [horse route](../tests/playthrough/field.mjs) with a staged crew and cargo. The guest drove, turned and stopped through the normal input and reins protocol. On day four a staged dismount put the camera on the near bank. Wolves were removed to keep the two strafing paths comparable.
- The final shift used snow, the full design list and a late-game loadout of six bows, two shotguns and two swords. The missed orders led to [Santa’s arrival](../tests/playthrough/siege.mjs) through the campaign tally. The test checked the ten-player 8,980 HP and 1,437 HP retreat threshold. The crew used the [balance pilot](../src/game/scripted-fight.ts) for movement, combat and revives. Guards, attacks, deaths and projectiles emerged from the live simulation.

## Frame delivery

All six matched runs reached victory. The fight lasted **52–70 seconds** from arrival to retreat. Active combat peaked at 3–4 simultaneous enemies including Santa, 63–73 arrow records and 7–10 bodies. At the low point, 5–8 elves remained on their feet. The guest received 17–49 distinct revive effects per fight.

Frame rates span three ordinary runs per build. Bandwidth and callback p95 are medians across runs. The callback, worst gap and total count above 25 ms refer to the updated runs. The siege approach covers the first 7.5 seconds, including the transition into the fight.

| Segment | Original fps | Updated fps | Callback p95, ms | Worst gap, ms | Gaps >25 ms | Down, kB/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Lobby | 59.80–60.00 | 59.80–60.00 | 2.2 | 33.3 | 1 | 6.8 → 5.2 |
| Gather and deposit | 59.74–59.88 | 59.36–59.88 | 3.1 | 66.6 | 6 | 167.9 → 103.7 |
| Yard movement | 60.00 | 60.00 | 2.7 | 16.8 | 0 | 166.1 → 101.8 |
| Horse and sled | 60.00 | 59.47–60.00 | 5.8 | 33.4 | 4 | 144.5 → 94.8 |
| Fen, ten wisps | 60.00 | 60.00 | 3.8 | 16.8 | 0 | 167.9 → 103.3 |
| Fen, empty | 60.00 | 60.00 | 3.7 | 16.8 | 0 | 166.8 → 102.0 |
| Snowy dusk | 60.00 | 60.00 | 5.0 | 16.8 | 0 | 168.7 → 103.9 |
| Siege approach | 59.20 | 58.80–59.20 | 5.1 | 133.4 | 6 | 119.6 → 82.8 |
| Active combat | 59.90–60.00 | 59.71–60.00 | 5.5 | 33.4 | 13 | 150.9 → 100.9 |
| Victory | 59.11 | 56.89–59.33 | 4.3 | 183.2 | 8 | 7.8 → 6.6 |

In active combat, 9 of 9,439 intervals exceeded 25 ms in the original runs, compared with 13 of 8,478 after the changes. All 13 were in one run, which also had the highest system load. No interval exceeded 34 ms on either build. Snapshot delivery stayed at 30 Hz. The sample supports a bandwidth improvement. It cannot resolve changes of a few tenths of a frame per second.

**Crowded siege.** Two additional passes used [the stress fixture](../tests/perf.mjs) with eight extra minions, 51 bodies and six defenses. They peaked at 11 simultaneous enemies on approach and 66–67 bodies by the end. Active combat held 59.85–60.00 fps. One GPU-timed approach dropped to 43.5 fps, while the uninstrumented approach ran at 59.1. This outlier warrants separating the opening seconds from the sustained fight.

**Where the frame budget runs out.** In separate GPU-timed runs, active combat took 2.4 and 1.9 ms at the GPU’s 95th percentile. The page callback took 6.3 and 6.2 ms at the same percentile. With Chromium’s 4× CPU slowdown on the original build, the median combat callback alone took 17.3 ms. Combat averaged 44.1 fps, while the yard and towing stayed near 59 and the full Fen at 60. The simulated slowdown identifies a CPU-sensitive scene. It does not model a particular slower device.

The [run list](../evidence/playthrough/runs.csv) identifies separate normal, GPU timer and throttled passes. [Segment data](../evidence/playthrough/segments.csv) includes counts above 25 ms, callback times, snapshot delivery and payloads. Timings use adjacent animation frame timestamps inside each window. The callback column measures synchronous page work including driver calls. It excludes other page work, worker CPU and compositor waits. GPU values come from asynchronous WebGL elapsed-time queries on separate runs. CPU and GPU can overlap.

### Phase changes

[Transitions](../evidence/playthrough/transitions.csv) use the largest animation frame gap in the interval from 100 ms before to 1.5 seconds after the first delivered phase snapshot. In these six builds the score panel appeared four seconds after victory, so its window starts just before that scheduled reveal. For later versions the probe observes the results board appearing in the DOM. The worst upgrade pause in `final4` measured 483 ms. The two adjacent callbacks took 0.3 and 0.4 ms. The page processed 15 worker snapshots during the gap, at most 33.5 ms apart.

| Event | Median worst gap, ms | Range over six runs, ms |
| --- | ---: | ---: |
| First shift | 300 | 283–333 |
| First tally | 133 | 117–183 |
| First upgrade vote | 342 | 283–483 |
| Next morning | 100 | 100–117 |
| Final tally | 17 | 17 |
| Santa arrives | 108 | 100–133 |
| Victory | 17 | 17 |
| Score panel | 67 | 67–183 |

In [diagnostic runs](../evidence/playthrough/rendering.csv), hiding the overlay, announcements and panels cut the opening gap from 300 to 50 ms and the upgrade gap from 383 to 100 ms. With the interface visible, disabling Chromium’s GPU rasterization while retaining WebGL brought the opening down to 67 ms twice. The upgrade still stalled for 250–283 ms. Disabling filters or requesting reduced motion separately left a 300 ms upgrade gap. This implicates painting and compositing large UI surfaces on this driver. Neither hiding the UI nor changing browser settings is a game fix.

**After the upgrade entrance.** Chromium kept a separate layer for each rotated crystal and status badge because the final animation values still applied. In the original [Dream Upgrades styles](../src/client/night.css), the final scale of 1 also overrode the intended hover size. Letting the effect expire preserves the delay and entrance. Once the icons settle, the existing styles take over.

Two [paired trials](../evidence/playthrough/panel.csv) switched styles within the same ten-player room in opposite orders. Each window replayed the actual animations first. Chromium reported 86 layers with content and 66 retained animations in the original settled panel, against 25 layers and zero retained animations after the change. A preliminary experiment that only toggled the CSS failed to recreate the original layer count, so these results use the fresh entrances.

| Activity | Renderer CPU, ms/s | Of which compositor, ms/s | GPU process CPU, ms/s | Mean fps |
| --- | ---: | ---: | ---: | ---: |
| Reading | 127.2 → 99.4 | 42.3 → 23.0 | 233.8 → 182.9 | 59.86 → 59.95 |
| Sweeping across choices | 138.9 → 114.3 | 46.5 → 26.8 | 248.4 → 268.4 | 60 → 60 |

The CPU values for the renderer and GPU process use Chromium’s process counters. The compositor column comes from its thread clock and is already included in the renderer. These measure CPU, separate from GPU elapsed time. In all eight reading pairs both processes used less CPU. In all eight rapid hover pairs the drop in renderer CPU came with extra CPU in the GPU process. The mouse crossed 20 choices in about 2.7 seconds. Total CPU was similar during those sweeps. The main win is while players read or wait for votes. The entrance still has to draw all the animated elements.

Settled panel comparisons found identical bounding boxes, transform matrices and opacity. Resampling the rotated artwork changed some edge pixels, and the existing 1.1× hover emphasis became visible.

That first version had a downside. In [twelve more room starts](../evidence/playthrough/entrances.csv), six with Chromium layer tracing and six without, the median worst gap on entry was similar (417 → 408 ms), but the next morning went from **108 to 150 ms**. Counting missed refreshes by rounding each frame gap to a multiple of 16.67 ms and subtracting one gave a median of 19.5 → 24 for dawn. The reduced work while reading came at the expense of the fade. That version stayed in the test build.

The next version clips the glowing artwork as a single image, separately from the pins. In [six sets of three fresh rooms](../evidence/playthrough/upgrade-groups.csv) the order varied. Each set used the original appearance, grouping only the pins, and grouping both. All three used the same game and the same animation durations. The following values are medians.

| Layout | Entry worst gap | Settling gap, 650–2,000 ms | Dawn worst gap | Missed refreshes on entry and return |
| --- | ---: | ---: | ---: | ---: |
| Original | 383 ms | 17 ms | 100 ms | 38.5 |
| Group the pins | 358 ms | 33 ms | 100 ms | 38.5 |
| Group the pins and clip the glow together | 283 ms | 33 ms | 83 ms | 33.5 |

The worst gap on entry improved in all six comparisons with both groups. Dawn improved in five. The extra missed refresh as icons settled is included in the first interval if it occurred within 1.5 seconds of entry. The total fell in four comparisons. The isolated grouped test build recorded 233 ms on entry and 67 ms at dawn in a separate check. These still exceed a single frame by a wide margin.

In [the same CPU test with both groups](../evidence/playthrough/upgrade-cpu.csv), settled layers fell from 86 to 12. Reading saved 44 ms/s across both processes. However, moving across 20 controls repainted more of the board. The median paired hover cost rose 39 ms/s, and the mean rose 75. One busy window contributed all 18 frame gaps above 25 ms. Even excluding it, the combined CPU cost increased in every hover pair. This is why timing only the entrance can be misleading.

The [last 18 rooms](../evidence/playthrough/upgrade-followup.csv) tested the original appearance against two variants of the grouped build. One asked Chromium to keep a layer for each interactive button. The other let Chromium decide how to handle the glow. Both reduced the worst entry gap in five of six comparisons. The median entry gaps were 550, 350 and 375 ms respectively, but the button version increased the median gap at dawn from 150 to 167 ms. Across entry and dawn together, the original missed an average of 66 refreshes, the button version 63 and the automatic glow version 65. Machine load varied considerably. The result was too sensitive to the chosen window, and the earlier hover penalty remained a concern. None of the CSS experiments were merged or deployed.

A [layout check](../evidence/playthrough/upgrade-layout.csv) replayed the vote with the original and grouped styles in Chromium, Firefox and WebKit at 1280 × 720, 1440 × 900 and 1920 × 1080, with an additional reduced-motion pass at 720p. All 31 buttons remained under their original center points. No measured element moved. The mean absolute RGB change across the settled panel at 1440 × 900 was under 0.4 on a 0–255 scale. A local extension of the [two-client dream test](../tests/dream.mjs) also checked the hover scale and animation completion on the candidate.

### Horse, Wisp Fen and hanging ice

**Horse and sled.** The guest rode in front with one rear rider. Two other players rode on the hitched sled with four wood. The [ride checks](../evidence/playthrough/rig.csv) tracked the seats and attachment distance at each snapshot. The four timed rides reached 14 m/s, covered about 58 m and turned at up to 1.50 rad/s. Both passengers stayed attached through all 673 snapshots. The largest distance between horse and sled was 3.77 m.

Four pairs of timer runs alternated between that rig and the same drive with just the two on horseback. The full rig showed 2 intervals above 25 ms in 1,340, compared with 20 in 1,318 on horseback. The two extra passengers would otherwise have been walking, and the camera framing also changes. The original guest received 142–144 kB/s with the sled and 167 kB/s without. There was no consistent sign of overload from the extra riders. This comparison cannot price the sled mesh in isolation.

An early staging error moved the horse away from its parked sled during the Fen dismount. The corrected fixture restores the parking spot and checks the hitch throughout the rest of the game. The affected trial runs are excluded from the matched results.

**Wisp Fen.** A [draw probe](../tests/playthrough/visibility.mjs) checked the actual shader inputs, projection and instance count. All ten centers were inside the camera on all 412 draws in the first visibility pass. Each draw submitted 2,250 instances. There were no such draws on the empty pass. Across the eight separate timer runs, the full Fen had 6 gaps over 25 ms in 3,298 intervals. The mean difference from the empty Fen was +0.18 ms in the callback and +0.08 ms on the GPU. GPU differences changed sign in half the comparisons.

A [separate GPU test](../evidence/playthrough/wisps.csv) kept all ten wisps moving through the same strafe, switching only which effects the renderer drew. Every 16-frame block spread four frames across each state. The entries below give the median difference from drawing neither effect, using 25 complete blocks per run. The two runs reversed the order of the full and empty pond segments.

| Resolution | Particles only | Lights and reflections only | Both effects |
| --- | ---: | ---: | ---: |
| 1440 × 900 | +0.033 and +0.042 ms | +0.166 and +0.188 ms | +0.151 and +0.211 ms |
| 3840 × 2160 | +0.014 and +0.036 ms | +0.252 and +0.253 ms | +0.239 and +0.251 ms |

The [one instanced particle draw](../src/marshfire.ts) was cheap. Most of the extra GPU time came from lighting the nearby ground and reflecting the wisps. Separate medians need not add. The 4K experiments recorded seven intervals longer than 25 ms across the two mixed-effect strafes and nine on the two empty passes. There was no sustained drop at either resolution on this GPU. Reducing the number of motes would save very little here.

**Split Crown icicles.** A separate ten-player run at `2454f46` used two actual shotgun clicks to knock two pieces off a ledge. A staged second player then crossed under the remaining ten with the collapse outcome forced. All twelve pieces appeared on the ground with distinct IDs. The ledge and ground windows held 60 fps. The two shots spanned 3.6 seconds at 59.4 fps, with two gaps above 25 ms. The collapse window lasted 2.7 seconds at 59.3 fps and included a single 49.9 ms gap. These short samples confirm the interaction and flag a possible hitch on impact. They cannot establish a typical impact time.

## Where the bytes went

A moving elf sent a complete set of named fields whenever any part of the pose changed. In a ten-player yard about 96% of fields repeated their previous value. The repeated names alone were expensive. Encoding an ordinary walking pose in a fixed order saved **239 bytes**. At 30 updates per second from nine other players, that predicts about 64.5 kB/s less per guest.

[Room measurements](../evidence/playthrough/rooms.csv) cover two consecutive ten-second windows per size and format with the whole crew in motion. Each cell goes from named to compact. Rates are decimal kB/s of WebSocket message payload including document sync and Subduction framing. WebSocket headers, TLS and TCP/IP overhead are outside the counter. Relay ingress is the sum uploaded by the entire crew.

| Players | One guest down | One guest up | Relay ingress | Guest messages/s |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 18.7 → 11.5 | 18.6 → 11.4 | 37.3 → 22.9 | 31.6 → 31.7 |
| 6 | 93.0 → 56.9 | 18.6 → 11.4 | 111.6 → 68.3 | 157.7 → 157.5 |
| 10 | 166.7 → 101.9 | 18.6 → 11.3 | 185.4 → 113.4 | 282.8 → 282.5 |

The [wire encoder](../src/coop/pose-wire.ts) puts the same 38 slots into a versioned `pose1` array, preserving numbers, explicit clears and omitted rider coordinates. Each packet stands alone. [MotionStream](../src/coop/motion.ts) keeps its stale tick and round checks, attachment rules, 1.5-second refresh and unchanged-pose suppression. There is no per-recipient baseline or resynchronization protocol to maintain. Future layouts need a new version.

[Presence negotiation](../src/coop/peer.ts) selects compact packets only when every known visitor supports them and all connected seats have presence. Mixed rooms and older tabs still loading get named poses. The decoder accepts both formats, including queued messages during handover. [Unit tests](../tests/pose-wire.test.ts) pin the slot order, exercise dropped and delayed packets and reject malformed lengths or ambiguous dual representations. The [relay test](../tests/pose-relay.ts) checks fallback and recovery. In separate mixed-browser runs, each revision took a turn as coordinator. Both sides exchanged named motion and agreed on stopped positions within 6 mm.

[Actual motion packets](../evidence/playthrough/motion.csv) were also decoded, re-encoded both ways with the installed CBOR implementation and checked for exact equality after the compact round trip. This covered 22,908 poses captured on the original build and 25,601 on the updated one. All poses in the latter used the compact format. Counting only motion messages in these captures, byte savings were 52.5% in the yard, 45.9% while towing and 41.9–42.1% during combat. Other message types and relay framing explain the smaller total bandwidth reductions.

A [byte breakdown](../evidence/playthrough/byte-breakdown.csv) on the same captures puts the average yard message at 455 bytes with names and 216 with slots. Of the remaining bytes, 88 carry the pose, about one carries other motion fields, and 127 carry the message type, player ID, round, tick and encoded envelope. These are sizes before the relay adds its own framing. A more complicated scheme that saved another quarter of the 88 pose bytes would save only about 6 kB/s per guest in the ten-player yard.

## CPU cost

The [worker comparison](../evidence/playthrough/workers.csv) isolates the pose format. Ten compiled browser workers ran without canvases. Host and guest each had a dedicated renderer. A loading visitor on the relay toggled support for compact poses within the same room. Both modes used identical heartbeat settings. An [independent check](../evidence/playthrough/movement.csv) separated the cost of the observer from the movement pattern. Adding the visitor took the guest from 103.65 to 104.12 kB/s on synchronized strafes and from 101.25 to 102.09 kB/s in straight lanes. In lanes almost every Z coordinate was a whole number, which CBOR could represent more cheaply. The average encoded pose fell from about 221.5 to 214 bytes.

Two sessions used opposite orders, each with 16 nine-second windows and a 1.15-second settling period after each selection. Linux `schedstat` gave actual scheduled CPU time on each dedicated worker thread. These are means in milliseconds per wall second. **100 ms/s is 10% of one logical core.**

| Role | Worker CPU, ms/s | Renderer CPU including worker, ms/s | Down, kB/s | Updates/s |
| --- | ---: | ---: | ---: | ---: |
| Guest | 107.1 → 101.9 | 129.6 → 122.8 | 168.9 → 104.1 | 30.02 → 30.00 |
| Host | 108.2 → 103.1 | 131.1 → 123.9 | 168.5 → 103.7 | 29.99 → 30.00 |

Guest traffic fell in all 16 adjacent pairs. Guest CPU fell in 11, with a median paired change of −2.4 ms/s and a range of −22.6 to +3.2. Host CPU also fell in 11 pairs. The differences are small relative to machine variability. Budget for similar CPU load. The reliable win is fewer bytes at the same cadence.

### Live combat

[Eight more rooms](../evidence/playthrough/combat-workers.csv) started from a seeded saved shift and played through the final bell with ten compiled workers. The host supplied the observations for the pilot. After 7.5 seconds of approach, each room switched between formats for four five-second windows in ABBA or BAAB order with the same settling interval. The relay checked that every player transmitted the selected format. These sample early combat, which is often busier than the full fight.

| Role | Worker CPU, ms/s | Down, kB/s | Received messages/s | Updates/s |
| --- | ---: | ---: | ---: | ---: |
| Guest | 95.1 → 100.1 | 151.4 → 109.9 | 235.0 → 246.4 | 29.99 → 29.98 |
| Host | 96.4 → 101.3 | 146.3 → 101.5 | 232.4 → 245.4 | 30.01 → 29.98 |

The observed increase was about half a percentage point of one core. The median paired guest difference was +1.4 ms/s, ranging from −12.3 to +35.3. Fights varied enough that compact windows processed 4.9% more incoming messages and 6.9% more room poses. All 16 pairs used less downstream bandwidth. These windows cannot separate codec cost from combat activity and system load.

### Same-packet replay

The [replay](../tests/playthrough/replay.mjs) put the same recorded messages through both codecs in a dedicated Chromium worker. A trial processed the whole segment repeatedly to reach at least 10,000 messages. Two initial trials warmed each operation, followed by 16 paired trials alternating which format went first. Values are median elapsed **microseconds per motion message** in the updated capture. The last column counts trials where the compact version decoded and applied messages faster.

| Segment | Messages | Encode | Decode | Decode and apply | Faster trials |
| --- | ---: | ---: | ---: | ---: | ---: |
| Yard | 2,671 | 2.93 → 1.43 | 2.27 → 1.62 | 5.24 → 4.54 | 16/16 |
| Horse and sled | 1,345 | 3.20 → 1.54 | 2.18 → 1.66 | 4.80 → 4.11 | 16/16 |
| Ten wisps | 2,053 | 2.87 → 1.33 | 2.29 → 1.66 | 4.98 → 4.30 | 16/16 |
| Combat | 12,453 | 2.90 → 1.61 | 2.32 → 1.81 | 5.17 → 4.55 | 16/16 |

[Results from the original capture](../evidence/playthrough/codec.csv) agreed in direction. Combat receive time went from 6.70 to 5.70 µs, with 15 of 16 pairs faster. The compact times include packing and rebuilding the pose. Applying the decoded packets uses a fresh stream and a minimal room without live transport, physics or rendering. At a few hundred messages a second these sub-microsecond differences explain very little of a whole worker’s load.

### What used CPU

In the updated [page profile](../evidence/playthrough/page-cpu.csv), Three.js rendering accounted for 45% of non-idle samples during combat. Submitting draws accounted for 28%, already included in rendering. [Face blending](../src/faces/light.ts) accounted for 4%, updating world matrices 3.5% and recomputing the parked harness normals 3.4%.

The [worker profile](../evidence/playthrough/worker-cpu.csv) shows the Subduction WebAssembly callback on 54% of busy combat stacks. This includes delivery and callbacks into game code. Durable projection changes accounted for 7.5%. The original worker spent 3.9% of busy samples in the browser timing wrappers, which fell to zero in the updated profile. The pose adapter accounted for about 1%, generating motion for 0.3% and encoding local snapshots for 0.2%. Optimizing the change detector or adding a second delta cache would have limited upside here. The percentages are inclusive stack samples taken at a requested 500 µs interval. They overlap and describe sampled activity, distinct from scheduled CPU time.

### Work hidden by the frame cap

A separate instrumented build counted WebGL calls, indexed and instanced triangles, buffer updates and Three.js matrix operations. These are means per frame in a single [draw audit](../evidence/playthrough/draws.csv). The extra counters make this build unsuitable for absolute frame timings.

| Scene | Draws | Shadow submissions | Triangles | Buffer updates | Uploaded bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Yard | 263 | 93 | 1.73 M | 19 | 55,547 |
| Towing | 244 | 112 | 1.24 M | 28 | 88,996 |
| Ten wisps | 115 | 39 | 0.85 M | 23 | 71,522 |
| Combat | 477 | 135 | 2.12 M | 49 | 262,651 |

In combat, 31% of world-matrix visits were under an invisible node. About 70% of local matrix recomputations produced the same values. Three.js still needs some of these transforms for animated parents, equipment and shadows. A blanket change to scene traversal risks stale transforms. The [HUD helper](../src/client/signs.ts) compared about 16 HTML strings per frame and changed the DOM only 0.39 times. Its write cache already helps.

**Sled ropes.** Each frame, [the harness](../src/traces.ts) bends two tubes with 65 rings of nine vertices and recalculates the normals. Breathing moves the saddle even with the horse parked. A [camera test](../evidence/playthrough/harness.csv) showed that the parked hitch was completely offscreen for both Fen passes. It was in view throughout this siege. Looking only at the distance from the camera would have been misleading.

The updated renderer bounds each rope by its four Bézier control points plus the thickest binding. It prepares the geometry once, immediately before a visible upload. In a [separate alternating trial](../evidence/playthrough/ropes.csv), the 206 candidate frames with ten wisps skipped all 412 rope rebuilds. The mean time for both ropes fell from 0.255 to 0.004 ms. All 336 visible rebuilds ran on the 168 candidate frames while towing. Tests against the previous code checked 421,200 vertex positions against the bounds and matched all visible positions and normals exactly.

**Arrows.** [Shafts](../src/archery.ts) can stay embedded for 30 seconds. The original game submitted each as its own mesh. The new renderer shares a transform per moving target part and draws groups of up to 96 with the same geometry and paint. Extra groups grow on demand. The hand-held bow, streaks, shadows, hit detection and simulation are unchanged.

[Five more sieges](../evidence/playthrough/arrow-comparison.csv) alternated individual and batched drawing within the same game. Each block contained eight consecutive frames in ABBA BAAB order. Rows cover active combat following the approach, for up to 85 seconds from arrival. Three reached victory. Two hit the observation limit while the crew was still fighting. One normal-speed pass also used GPU timers. These totals use the main scene render pass. The draw audit above counts all passes.

| Arrow records in a block | Page speed | Blocks | Median calls saved | Median callback saving |
| --- | --- | ---: | ---: | ---: |
| 0–9 | Normal | 122 | 6 | 0.00 ms |
| 10–29 | Normal | 730 | 16 | 0.00 ms |
| 30–49 | Normal | 560 | 38 | 0.075 ms |
| 50+ | Normal | 250 | 53 | 0.075 ms |
| 30–49 | 4× slowdown | 313 | 35 | 0.225 ms |
| 50+ | 4× slowdown | 148 | 54 | 0.425 ms |

[Block results](../evidence/playthrough/arrow-bands.csv) show that the saving grows with the volley. The GPU pass averaged 2.353 → 2.360 ms on the GPU, within the variation between frames. A batch has one bounding sphere, so a few out-of-view arrows may go to the GPU with visible ones. An actor-heavy frame still has hundreds of other draws.

A separate comparison matched 42,221 transforms at float-buffer precision, plus the trails and shadow commands. [Forty isolated WebGL views](../evidence/playthrough/arrow-pixels.csv) covered single shots, large volleys, flight, embedded shafts and moving targets. Of 1,117,518 covered pixels, three gained coverage and none lost it. Forty-four had more than 12 levels of absolute color difference summed over the three 8-bit channels. The [bow tests](../tests/bow.test.ts) cover a moving bear, batch overflow and reuse, fading and expiry.

## Ten-player voice

The [audio test](../tests/hrtf.mjs) ran ten Chromium windows with actual WebRTC calls and synthetic microphones. The same Node process ran all ten staged game peers. Each browser played nine incoming tracks and both mill loops. Four eight-second windows per location used headphone spatialization (HRTF), equal-power stereo, stereo and HRTF, with a settling interval before each. The [audio thread timings](../evidence/playthrough/audio.csv) come from the Linux scheduler, summed over 30 audio threads and divided by ten.

| Scene | Active incoming paths | With reflections | Equal-power, ms/s | HRTF, ms/s | Difference as share of a core |
| --- | ---: | ---: | ---: | ---: | ---: |
| Open yard by the mill | 90 | 0 | 90.6 | 114.3 | +2.37% |
| Among the trees | 90 | 58 | 96.7 | 122.0 | +2.53% |

Every path delivered sound and the browser reported no audio underruns in any window. Sharing a single GPU between ten browser views constrained them to 12–15 fps even in Low. All clients ran with continuously active microphones. The readings include playback and processing outside the panners. Treat the differences as a stress case. The two locations also differ in direction and distance, so subtracting the rows cannot isolate the cost of tree reflections.

For a [single listener at full resolution](../evidence/playthrough/one-listener.csv) I kept all 90 voice paths open and limited the other nine pages to about one animation frame per second. Selecting High after joining and checking each window kept the measured tab at 1440 × 900. I excluded a first attempt that had automatically fallen back to Low. The mill test used the same model order as above and the tree test reversed it. Only the measured listener switched modes. The three audio threads in its renderer used **80.7 → 103.8 ms/s** at the mill and **95.2 → 107.7 ms/s** among trees. The foreground tab ran at 59.57–60.07 fps with zero reported underruns. Timings varied between windows, so the small samples justify a range of about 1–3% of a core for HRTF here. The existing 3D audio switch lets players trade directional cues for CPU time.

## Worker memory

The original network worker accumulated roughly one User Timing mark and one measure per incoming packet. Garbage collection alone did not release the timeline. [Four simultaneous guests](../evidence/playthrough/memory.csv) in a ten-seat room received the same moving crew for 180 seconds. Each guest ran in its own renderer. The test collected garbage at the start and every 30 seconds, read Linux private memory and worker heap usage, then cleared only Subduction’s spans and their marks and collected again.

| Subduction log level | New spans | Private growth | Released on clearing | Worker CPU, ms/s |
| --- | ---: | ---: | ---: | ---: |
| Default | 51,039 | 32.6 MiB | 24.8 MiB | 110.9 |
| Warn | 51,035 | 31.0 MiB | 23.8 MiB | 110.0 |
| Error | 0 | 5.8 MiB | 0.2 MiB | 106.3 |
| Off | 0 | 3.0 MiB | 0.0 MiB | 105.3 |

CPU times include the diagnostic sampling and forced collections. Each log level had one worker, so these CPU differences are only a cross-check. Private memory includes the whole renderer. The immediate drop after clearing gives stronger evidence than comparing unrelated process sizes. The [production worker](../src/coop/worker.ts) now asks the installed Subduction runtime to log errors only. This trades away its production warnings. Game errors, development builds and Node tools retain their existing reporting. The [compiled-worker test](../tests/coop.mjs) checks both peers after live movement. The original three complete routes ended with 29,338–33,191 Subduction measures in the rendering guest’s game worker. The three updated routes ended with zero. No periodic cleanup runs in the game.

## Checks on the second deployment

Two merges went to `main`. The first, `b0ee9db`, contained compact poses (`8fc20d6`) and the worker log setting (`bc5f86e`). The release included the lobby note at `f60a333`. The second, `36a8df3`, contained arrow batching (`3bc25ee`), rope updates (`2fdb5be`) and the benchmark fix below. Each deployment was checked on both public hosts. A fresh browser joined campaign and practice rooms, copied the correct invites and reported zero Subduction timing spans.

The existing [six-player benchmark](../tests/perf.mjs) failed before sampling on both the original and updated builds. When Red started dragging the view, Chromium revoked Blue’s pointer lock. The game cleared movement, but the test driver still believed the keys were held. Releasing capture explicitly in the driver before starting both gestures fixed the setup. [Two consecutive runs](../evidence/playthrough/six-player.csv) then measured 60 fps in the yard and 59.3–59.8 during the crowded siege. Both clients rendered and all four extra seats participated. No gameplay code or performance thresholds changed for this fix.

The ten-player run also reached victory on `36a8df3`. The guest saw 60 fps in the yard, towing and both Fen views. All 169 towing snapshots retained two horse and two sled riders plus four logs. Each of the 412 Fen draws submitted 2,250 instances and all ten lights. The fight took 55.3 seconds including approach, peaked at 68 arrow records and had no gaps over 25 ms during 47.8 seconds of active combat. The upgrade pause still reached 400 ms. This check enabled the visibility probe, so the six matched trials above remain the primary comparison.

## New campaign statistics

The next check compared the game before and after `c86975f`, which added seven counters per elf and a new results board. The game worker, local renderer and network are separate here. The [snapshot encoder](../src/coop/snapshot.ts) skips the entire stats object if it has the same contents as the previous tick.

[Four yard rooms and eight siege rooms](../evidence/playthrough/stats-cost.csv) compared `7195a57` and `c86975f` in four timed windows per room. Half used each revision. The yard windows lasted nine seconds and the combat windows five. The following guest means use the compact windows.

| Scene | Worker CPU, ms/s | Down, kB/s | Messages/s | Updates/s |
| --- | ---: | ---: | ---: | ---: |
| Yard | 87.4 → 89.4 | 103.95 → 104.06 | 284.2 → 284.4 | 30.00 → 30.02 |
| Early combat | 99.0 → 98.4 | 116.0 → 110.3 | 259.4 → 248.0 | 29.99 → 29.99 |

The yard difference was negligible. In combat the average size stayed near 446 bytes while the number of messages varied with the fight. There was no clear worker CPU penalty.

In a [full campaign with the new board](../evidence/playthrough/stats-snapshot.csv), the guest worker included changed counters in 0 of 267 yard snapshots, 0 of 168 while towing, 0 of 206 in the Fen and 303 of 1,661 during combat. Their combat size was about 7.26 kB/s when represented as JSON for measurement. That figure describes local worker-to-page data and should never be added to the network totals.

[Four mixed rooms](../evidence/playthrough/mixed-builds.csv) combined that worker with an older host or guest. Each had a coordinator and two compiled browser workers. All 180 moving poses in each room used names when the pre-optimization build was present. With the previous compact build all 180 used slots. After the legacy guest left, the upgraded room resumed compact poses. The largest difference between any worker’s final position and the coordinator was 0.0059 m. These were movement checks. An old game cannot supply missing historical stats.

In that run the largest frame gap at the final tally was 200 ms. The ten portrait reads took 134.5 ms in total, including 63.9 ms for the first. The board appeared about two seconds after victory, with a 167 ms gap. A separate [results optimization](results-performance.md) subsequently changed when this work runs.

Two full ten-player campaigns with the separate results change at `2454f46` both reached victory. The runs used the same game, scripted route, graphics and visibility check. Both held 60 fps through the yard, towing and both Fen views. All 336 towing snapshots retained the four seats and four logs. All 826 full-Fen draws included all ten lights. Both game workers ended with zero Subduction timing entries.

| Run | Active combat fps | Callback p95 | Intervals over 25 ms | Updates/s | Final tally gap | Score gap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `combined` | 43.35 | 22.0 ms | 916 of 2,598 | 30.02 | 83 ms | 167 ms |
| `combined2` | 60.00 | 4.4 ms | 0 of 2,617 | 30.00 | 33 ms | 117 ms |

System load changed sharply during the first battle. The one-minute load average rose from 13.45 at the start of active combat to 34.74 at the end. Other CPU-intensive work was running on this machine around that time. During the repeat the same measure went from 5.37 to 3.66. The last 51 one-second system samples averaged 2.27 busy logical cores. The first run shows a real rendering slowdown under load, with little change in the mean update rate. The slowdown did not persist on the same build. The sample cannot assign a share of the delay to any particular process. Both runs still had visible pauses when the panels appeared.

## Validation scope

The local build at `2454f46` passed all 877 unit tests. The profile data, paired windows, crew sizes, attachments and document links were checked separately. The repository-wide `pnpm verify:evidence` passed nine of ten checks. The historical [graphics manifest](../evidence/graphics/assets.sha256) disagrees with six current models (cabin, cast, kit, landmarks, mill and shore). The same six names differed at `8526b9c`, `f60a333` and `36a8df3`. The performance patches leave the models and their independent graphics baselines untouched.

## Reproduce

Use the repository’s Node, pnpm, Chromium and graphics setup. Build once. Each command keeps the detailed captures in a separate ignored directory.

```sh
pnpm build
EVIDENCE_DIR=.work/voices pnpm test:hrtf
EVIDENCE_DIR=.work/trees pnpm test:hrtf --trees
EVIDENCE_DIR=.work/route pnpm profile:playthrough
GPU_TIMERS=1 EVIDENCE_DIR=.work/gpu pnpm profile:playthrough
SCENARIO=field STILLS=1 EVIDENCE_DIR=.work/visible pnpm profile:playthrough
SCENARIO=field UNHITCHED=1 EMPTY_FIRST=1 EVIDENCE_DIR=.work/horse pnpm profile:playthrough
SCENARIO=ice EVIDENCE_DIR=.work/ice pnpm profile:playthrough
SCENARIO=battle EVIDENCE_DIR=.work/fight pnpm profile:playthrough
SCENARIO=battle STRESS=1 EVIDENCE_DIR=.work/stress pnpm profile:playthrough
SCENARIO=transitions TRACE=1 FIGHT_SECONDS=13 EVIDENCE_DIR=.work/trace pnpm profile:playthrough
PROFILE_CPU=1 EVIDENCE_DIR=.work/cpu pnpm profile:playthrough
RATE=4 EVIDENCE_DIR=.work/slow pnpm profile:playthrough
GRAPHICS_LOW=1 RATE=4 EVIDENCE_DIR=.work/low pnpm profile:playthrough
WIRE=1 EVIDENCE_DIR=.work/wire pnpm profile:playthrough
node tests/playthrough/replay.mjs .work/wire
EVIDENCE_DIR=.work/first node tests/playthrough/traffic.mjs
SEQUENCE=BAABABBAABBABAAB EVIDENCE_DIR=.work/second node tests/playthrough/traffic.mjs
SCENARIO=battle SEQUENCE=ABBA EVIDENCE_DIR=.work/battle-a node tests/playthrough/traffic.mjs
SCENARIO=battle SEQUENCE=BAAB EVIDENCE_DIR=.work/battle-b node tests/playthrough/traffic.mjs
```

`summary.json` and `transitions.json` summarize the observations in `samples.json`. Use `STILLS`, `PROFILE_CPU`, `TRACE` and `WIRE` in separate diagnostic runs. For mapped stacks, build with `pnpm exec vite build --sourcemap hidden` locally. For timing, use the ordinary production build. `SEATS=2` and `SEATS=6` also work with the traffic script. GPU timer runs require WebGL 2 elapsed-time queries. The worker thread counter is Linux-specific.
