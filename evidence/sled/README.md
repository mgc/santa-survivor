# Sled steering

[Watch the 28-second demo](steering.mp4) or run `pnpm preview:sled` from the repository root. The preview uses the normal game client and a solo worker with a resettable course. The regular build still uses the multiplayer worker.

* [Push](http://127.0.0.1:4264/#push) or [ride](http://127.0.0.1:4264/#ride) on Timber Run with sixteen logs. Start with **W**, release it on the slope and keep steering with the mouse. Click to capture the mouse or drag to look. **A/D** trim your line. **S** brakes, then reverses if held.
* Compare [pushing](http://127.0.0.1:4264/#push-yard) and [riding](http://127.0.0.1:4264/#ride-yard) an empty sled in the workshop yard. Press **R** to reset and **Esc** to free the pointer.

## What the recording measures

The clips use scripted key and pointer events in the running game. The overlays show the controls and actual runner travel per simulation tick. The sound comes from the game's effects. The extra side view shows the pusher's boots and grip.

| Shot | What to look for |
| --- | --- |
| 0:00 · Steering taps | Starting from the same spot in the yard, hold W for half a second and add D for three 30 Hz ticks. The first tap moved the runners 1.08 m sideways on `720929c` and 0.11 m with the change. Peak speed during that tap fell from 11.61 to 6.38 m/s. |
| 0:04 · Pushing | W is released after 16 ticks. The mouse guides the loaded sled through the bends to the workshop. |
| 0:12 · Side view | The elf keeps two boots on the snow, hands on the rail and cape in motion. |
| 0:15 · Riding | The same load and path reach the same 13.5 m/s peak. |
| 0:24 · Workshop yard | The same forward input tops out at 6.38 m/s at the handles and 2.5 m/s in the seat. |

## Steering model

Previously the elf turned first and placed the sled 1.45 m ahead. Turning could move the runners sideways by more than a metre in a tenth of a second. The chase camera also angled away from the actual forward input on open snow. The camera now looks along W. The bed moves first, then the pusher follows the handles.

The implementation draws on [Craig Reynolds' vehicle model](https://www.red3d.com/cwr/steer/gdc99/) for the local frame of reference, [NVIDIA's PhysX vehicle guide](https://github.com/NVIDIAGameWorks/PhysX-3.4/blob/master/PhysX_3.4/Documentation/PhysXGuide/_sources/Manual/Vehicles.txt#L581-L640) for gradual digital steering and speed-dependent limits, and [Rory Driscoll's damping derivation](https://www.rorydriscoll.com/2016/03/07/frame-rate-independent-damping-using-lerp/) for smoothing. The speed limits and slope thresholds were tuned on this game's terrain.

Run `node --test tests/steering.test.ts tests/prediction.test.ts tests/details.test.ts` for the steering, camera and boot checks. Use `pnpm build && bash scripts/browser.sh descent` for the two-player trip from the timber stand to the chest.
