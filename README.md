# Santa Survivor · One Shift · impl-v1

Phase 1 preserves the three-minute, two-player prototype at the Git tag `playable-prototype` (`11af626`). This repository runs independently. The original can stay open on port 4188 while this version uses port 4189. Players in the same room must use the same build because the simulation now sends named machine stock and typed toys.

[Phase 1 test results and side-by-side captures](evidence/phase1/README.md)

Two elves have three minutes to put six red cars under the fir. The built-in models and sound effects are local. Playing needs Node 24, pnpm 10 and two desktop browsers with WebGL2.

## Start a room

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open [the yard](http://127.0.0.1:4189/) once. Click **Invite** and open the complete copied link, including the fragment, in the other browser. The loopback link works on the same machine. If copying is blocked, the link appears selected. Each root visit creates a fresh room. The shift starts when both players are ready. A departure resets the yard and the remaining elf can invite a replacement with the same link. Empty rooms expire.

**WASD** moves relative to your view. Click to capture the mouse or drag to look. **Esc** releases it. Tap **E** to gather one item, unload your whole bag, take a car, recover it or deliver. **F** slaps a nearby elf. After either ending, either player can press **E** or click **Another shift** to restart together.

Carry three ingredients in any combination. The mill spends two wood and one berry per 12-second job. Pool loads and keep feeding it while it works. A lit chimney means an empty-handed elf can collect a car. Only parked cars count.

## How a shift works

The game rules in [src/game](src/game) use plain TypeScript. They run without the browser, Three.js or a network connection.

- [yard.ts](src/game/yard.ts) sets out spawn points, gathering sites, machine placements, delivery positions and collision geometry. [rules.ts](src/game/rules.ts) holds movement, timing, capacity and reach.
- [items.ts](src/game/items.ts) defines ingredients and finished toys. [recipes.ts](src/game/recipes.ts) names the ingredients, output and duration for the roadster. [machine.ts](src/game/machine.ts) consumes stock, schedules jobs and blocks on an occupied chute. The HUD reads the same recipe.
- [player.ts](src/game/player.ts) defines the elf, hands and input messages. [world.ts](src/game/world.ts) creates fresh per-round state. A toy keeps its kind and serial number as it moves between a machine, hands, snow and the tree.
- The room passes input and timestamps to [Shift](src/game/shift.ts). The server decides when a shift starts and ends. [Movement](src/game/movement.ts), [action selection](src/game/interaction.ts) and [slap reach](src/game/slap.ts) are shared with the client. The server rechecks each press against the latest state.
- [Prediction](src/client/prediction.ts) keeps the displayed poses separate from snapshots. [The HUD](src/client/hud.ts) projects prompts and displays counts. [The scene](src/scene.ts) animates the known mill, elves and cars. The client starts a fresh prediction on every round.

The yard still has two spawn points, one mill, one recipe and direct delivery at the fir. The test-only second machine exercises independent queues without changing the live yard.

## Build and check

`pnpm dev` builds and starts the same server. Set `PORT` in the server and test shells to override 4189. Express and Colyseus share the loopback port. To compare without slaps, set `tune.slap` in [rules.ts](src/game/rules.ts) to false, rebuild and restart.

Run `pnpm test` for clock-controlled rules, route timings, prediction, machine isolation and renderer detection, and `pnpm validate` to decode and validate the GLBs. For Linux browser checks install Xvfb, xauth and Playwright Chromium (`pnpm exec playwright install chromium`). Leave the server running and use a second shell.

| Command | Check |
| --- | --- |
| `pnpm test:race` | Contested chute and snow pickups with two real SDK clients |
| `pnpm test:controls` | Mouse, blur, clipboard fallback and offline recovery to waiting |
| `pnpm test:graphics` | Headless Chromium with SwiftShader, settings copy, dismissal, invite and WebGL 2 recovery |
| `pnpm test:camera` | First car, turning at the chute, moving away and orbiting the fir |
| `pnpm test:browser` | Invite, rejection, replacement, last-second win, expiry, both replays and audio in about six minutes |
| `pnpm test:parity` | Start an isolated test server and drive the same browser run against both simulations with identical inputs |
| `pnpm test:perf` | 500 warm frame intervals with a moving second player |
| `pnpm review` | Red and blue contact and stride sheets from the latest full run |

The parity check requires the local `playable-prototype` Git tag. Run `pnpm build` first, then `pnpm test:parity`. It starts its own temporary server on port 4190, so leave `PORT` unset or choose an unused port. It saves reports, frames and two short Web Audio samples under `.work/phase1/`. Each server call is compared with the tagged simulation after translating the snapshot fields. This test is specific to Phase 1. Intentional gameplay changes in later phases will diverge.

The other browser tests and review default to `evidence/`. Set `EVIDENCE_DIR` to use another folder. To review the parity run, use `EVIDENCE_DIR=.work/phase1 pnpm review`.

The launchers use GPU-PV when available. Set `GPU_MODE=gpu` to require it or `GPU_MODE=cpu` for software rendering. [Evidence](evidence/) includes the captures and JSON reports. For a side-by-side review, pass the reference PNG as the argument to `pnpm review`. In this workspace the command is `pnpm review ../docs/art-direction/04-the-longest-night/third-person-raised.png`.

## Diagnose slow frames

On startup the game checks the active WebGL renderer locally. Known software renderers such as Microsoft Basic Render Driver, SwiftShader and llvmpipe trigger a dismissible warning with browser settings instructions. If the browser hides its renderer, the game skips the warning. When WebGL 2 cannot start, the same instructions appear with a reload button.

In Chrome, open `chrome://settings/system`, enable **Use graphics acceleration when available**, then relaunch Chrome between shifts. Reopen the game to check again. If a warning persists, check the renderer on the frame check page and whether your graphics driver is up to date.

After `pnpm build`, run `pnpm build:check` to add a separate `/check/` page to the same server. A normal rebuild removes it. Between shifts, open that path in a fresh tab and hold the view steady for about 15 seconds. The page creates its own room, runs the real game at normal and half drawing-buffer dimensions, restores the original resolution and offers **Copy report**. Device readings stay in that tab. To reproduce a multiplayer issue, use **Invite** from this room and **Run again** after the other player joins.

FPS measures animation callbacks. The game callback time includes submitting rendering commands. The two gap readings compare intervals between updates received in the browser with the time between those same updates on the server. A long gap can come from a stalled browser thread or network jitter. The server target is 30 updates per second, independent of frame rate.

## Rebuild the art

With Blender 4.5 LTS on the path, run `pnpm art` then `pnpm build`. The isolated background scripts regenerate the paint texture, sculpt the scene and cast, bake workshop occlusion and diffuse bounce in Cycles, export and compress three GLBs, then validate them. Five cached Sound effects unlock on the first gesture. See [credits and licenses](THIRD_PARTY.md).

## Optional remote playtest

For a separately authorized public test, run `cloudflared tunnel --url http://127.0.0.1:4189`. Open the resulting HTTPS root first, then copy **Invite** from that page so both players use the same origin for HTTPS and WSS. Anyone with the public URL can create rooms. Close the tunnel when finished.
