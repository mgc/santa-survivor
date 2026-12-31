# Random valleys

## Playing a map

The host picks a random valley automatically when a campaign opens. Share the room invite to bring everyone to the same valley. Reconnecting keeps the layout, and restarting or playing again changes it for the whole crew.

Press **M** in the square and point to a destination to see which gate leads there. After you close the map, a pinned landmark guides you to that gate first. Outside, the marker shifts to the destination. Follow the boards along the way. At major forks, **Outpost** points home. A longer route may return through a different gate. Look for the stone bridge to cross the river without stepping onto the breakable ice. The sled run can end at the north, east or west gate.

### Exploring without a room

Open the [Valley atlas](https://santa.horse/?explore) or add `?explore` to a local build. The atlas draws locally. Enter a seed or press **R** to roll a new map. Click a place name or the stone bridge to start a 3D visit. **WASD** moves, dragging or the arrow keys turns, **Space** jumps and **E** interacts. **T** restarts the visit and **M** returns to the chart. **Play this map** opens a real room using the selected layout and needs a connection.

Enter one of these numbers in the map seed field. The atlas remembers maps and visits in this tab’s history, so you can use Back, Forward or Reload.

| Seed | What to look for |
|---|---|
| 25 | A square toward the west, four gates and three loops |
| 1 | A square toward the east and an inland river |
| 9 | A westward sled descent past the spruce arch |
| 231 | A long trip to Wisp Fen through the Redwoods and over a bridge |
| 168 | A rare branching valley with no circuit |
| 3871873900 | The west gate curve, the bridge between the Redwoods and Wisp Fen, and the fork toward Timber Run and Split Crown |

The spruce and oak visits give the local visitor an axe. Click once to inspect the notch, press **T** to see the intact tree again or drag to change the viewing angle. This equipment stays in the atlas.

Open `?new` for a fresh lobby. To host a specific layout, choose **Play this map** in the atlas. The seed stays out of the URL. On the same build it reproduces the geography, while orders and combat use their own randomness. A generator change can give an old seed a new layout.

## How the valley fits together

1. **Make room for each exit.** The workshop, square and doors stay in their original coordinates. [The frame](../src/game/map-frame.ts) moves the snow grid around them before any trails are drawn. Half the draws open all four gates. Otherwise one of west, east and south closes with equal probability. North stays open. This leaves at least 30 m beyond each side fence and 20 m behind an open south gate.
2. **Give the trip a purpose.** [The generator](../src/game/valley.ts) places the river, ridge, sled descent and named clearings. It joins disconnected branches first and favours places with fewer onward paths. A bridge may lead to a remote destination. Some seeds keep a single way in and out. The useful measure is whether you can leave one gate and reach another without entering the square or retracing your steps.
3. **Keep forks readable.** A junction offers at most two choices ahead. Check separation at the distance the arrows point, then check for stretches where trails run together beyond the clearing. Try new connections between the same landmarks first. Keep a straight stretch through each gate and across the bridge, and a continuous curve through two-way clearings.
4. **Set the waterline before grading the roads.** [The relief pass](../src/game/relief.ts) samples the low ground around the entire river and carves a broad basin around its bends. One plane carries the frozen surface from end to end. Wisp Fen and icy meadows have their own level shelves. Allow space for sloping banks, the rise to the sled launch and the two independent climbs away from the bridge.
5. **Let the first trip vary.** [Placement](../src/game/landmarks.ts) groups loose supplies beside trails from open gates. Several groups can share one trail, leaving another empty. A larger stone deposit follows the approach to Split Crown. The two yard piles and opening quantities for each crew size stay the same across maps. Keep approaches to resources and wide turns clear of solid trees.
6. **Use the same geometry everywhere.** [Signposts](../src/game/trail-network.ts) and the [atlas](../src/client/valley-map.ts) share the shortest paths home. Dusk raids use the south gate if east is shut. Santa chooses among open gates. The High graphics preset keeps a [shadow cache](../src/valley-shadows.ts) for stationary scenery and updates the affected area when a tree starts falling.

A room shares one unsigned 32-bit map seed. While the models download, the guest reads the room’s seed. The client prepares that landscape before requesting a seat. When a campaign has expired, each visitor can prepare a new valley during the host election. The snow stays in place until the first connected frame of the winning host’s valley. A saved game with no valid seed uses layout 0 until the next campaign.

The active landscape belongs to a single JavaScript environment. `selectValley(seed)` updates the terrain and yard bindings together. Code running multiple simulations in one environment needs to select the right yard before using global terrain queries. Use separate workers for concurrent maps.

## How often there’s another way home

For seeds 0 through 8,191, the [trail test](../tests/procedural.test.ts) followed routes outside the square without visiting a junction twice. It counted Holly Hollow, Wisp Fen, Split Crown, Timber Run and the Redwoods as the five main destinations.

| What the player can do | Observed share |
|---|---:|
| Choose between multiple loops | 90.9% of maps |
| Start at any open gate and return through another | 88.5% of maps |
| Find a route to a different gate from a given exit | 94.2% of open gates |
| Choose between at least two trails at a destination | 93.8% of destinations |
| Pass through a destination on a trip between gates | 91.1% of destinations |

The sample included 156 maps with no loops. These quieter valleys and occasional dead ends are intentional. Rerun the test when changing how the generator joins trails.

## Checking a change

- Run `pnpm test` for seeded replay, trail curvature, gate connectivity, map bounds, sled descent, day-four mounts, siege entrances, snow and shadow regressions.
- To measure variety over a larger sample, run `VALLEY_SAMPLES=8192 node --test tests/procedural.test.ts`. The test walks the trail graph without crossing the square, reports the share of gates with alternate returns and checks the signed exits and walkable routes on each seed.
- After `pnpm build`, run `bash scripts/browser.sh atlas` for offline rerolls and browser history. Run `bash scripts/browser.sh map-room` for a slow two-browser join, the clearing snow, reconnect, restart and a room created from the atlas.
- Run `VALLEY_SEED=3871873900 pnpm test:redwoods` to check the two-player saw in a generated grove. The default test seed is 1. The scripted approach needs open ground south of the first redwood and room to carry the saw around its east side.
- Inspect the examples above on foot and from the sled. Check that a village sign, a map waypoint and the visible path all agree. Try dusk on each side of the river. Restart the campaign and check that the old light, footprints, contours and route labels have cleared.
- For contrasting openings, enter `3632` and `1598` in the atlas. The first has a short trip for axe supplies. The second rewards a wider search.
- For a shared preview, leave `VITE_SYNC_URL` unset when building. The atlas works without a room. Multiplayer uses the configured relay.

## Design references

The route constraints draw on Galin et al. on [slope, curvature and the cost of crossing terrain](https://perso.liris.cnrs.fr/egalin/Articles/2010-roads.pdf). The terrain combines [noise at several scales](https://www.redblobgames.com/maps/terrain-from-noise/) with [local controls over elevation](https://www.redblobgames.com/x/1728-elevation-control/). The graph starts with connectivity and [adds selected extra links for loops](https://kidscancode.org/blog/2018/12/godot3_procgen7/). The scenery uses minimum spacing, a principle illustrated by [Bridson’s sampling paper](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph07-poissondisk.pdf).
