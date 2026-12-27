# Playtest and frame review

## Two-browser run

[Run data](playtest.json) comes from two independent Chromium contexts on the built loopback game. The second opened the clipboard invite. The driver used WASD, mouse drags, E and F, observed the normal network snapshots and checked the live HUD. Both clocks used the production three-minute deadline. The browser test has no clock override or direct state controls.

| Event | Server timing |
| --- | --- |
| First car, winning shift | 29.08 s elapsed |
| First car, losing shift | 26.46 s elapsed |
| Red takes the sixth car | 7.642 s remaining |
| Blue delivers it after knocking it loose | 3.067 s remaining |
| Red still holds car six on expiry | 180 s elapsed, “1 car short” |

Both views agreed on the deliveries. Each elf started one replay. The same invite took a replacement after a departure. A third player and a stale link received different errors. The run recorded no unexpected asset, console or WebGL errors. The two intentional join refusals are excluded from HTTP error counts.

When players repeatedly grabbed the same item at once, a single player kept it. This held at the chute and in the snow. The controls pass used pointer lock, Escape, drag, denied clipboard access and an offline context. Playwright keeps both contexts focused, so that pass dispatched a blur event to verify input clearing.

## Visual review

- [Spawn](spawn.png) shows the two supplies, bay and unlit star at 1280 × 720. The standing elf fills about 23% of the frame with the boots about 80% down. [Logs](wood.png) and [berries](berries.png) show the landmarks from each patch.
- [Working mill](mill.png), [finished car](ready.png) and [beacon](beacon.png) show the shared stock, lit chimney and chute. The camera pulls in when [turning](turn.png) and opens up [moving away](back-away.png).
- [Comparison](comparison.png) pairs the supplied target on the left with [live play](third-red.png) on the right. The bay, fir, long cast shadows and brass HUD frame the run. Red carries car three toward two parked cars while blue runs left with logs. The live clock reflects the actual run. The delivery cue only appears [within reach](last-car.png).
- [Stride](stride.png) and [hand contact](contact.png) run left to right, red above blue. [Delivery](delivery.png) shows the spark burst on the new toy. [Tree orbit](camera.png) shows the close camera and the branch cutaway. Some stippling is visible along the nearest fading boughs.
- [Final eight seconds](last-eight.png) show the contested delivery and [victory](win.png). The second run shows [dusk](dusk.png), [shadow sweep](sweep.png), [loss](loss.png) and [reset](replay.png).

## Timing and performance

The fixed-step route test measured 4.83 s to logs, 4.97 s to berries and 3.10 s to the fir from the mill. All 14 rule tests passed. The three decoded GLBs passed validation with zero errors or warnings.

[Frame data](performance.json) covers 500 requestAnimationFrame intervals after a 3.6 s warm-up at the observation position. Headed Chromium ran in Xvfb using GPU-PV. The [foreground view](performance.png) was 1440 × 900. The other client ran between waypoints at 1280 × 720. The renderer reported ANGLE (Microsoft Corporation, D3D12 (NVIDIA GeForce RTX 4080), OpenGL 4.6). Median 16.7 ms, p95 16.7 ms, mean 60.0 FPS. These are browser frame intervals for this machine.

## First pair

Automated drivers know the routes. For the first human pair, give them the invite and let them play without coaching. Record whether they park a car within 60 seconds and whether they ask for another shift on their own.
