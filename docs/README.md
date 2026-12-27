# Santa Survivor

| Guide | What to look up |
|---|---|
| [Game specification](santa-survivor.md) | The five shifts, station rules, recipes, orders, upgrades, combat, endings and controls |
| [Implementation specification](santa-survivor-implementation.md) | Browser simulation, Automerge synchronization, rendering, testing and publishing |
| [Simulation and balance](simulation.md) | Tuning values, campaign measurements, travel times and the limits of automated playtests |
| [Combat playtest](wolf-combat.md) | Guard and dodge timing, weapon comparisons and encounter checks |
| [Playtest and development notes](santa-survivor-notes.md) | Decisions from ten project threads, with gameplay and engineering changes listed separately |

See the [project README](../README.md) to start a room, run a practice fight or build the game.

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
- [Frost on Glass](design/frost-on-glass.md) shows the sleeping cabin and the snowflake behind Dream Upgrades.
- [Endings](design/endings/README.md) covers the beach, Santa’s retreat and the lighting for defeat.

### Opening and mornings

| Scene | Approved artwork | In the game |
|---|---|---|
| [Waiting room](santa-survivor.md#starting-and-joining) | [Santa’s letter](waiting-room/08-stomped.png) | [Lobby with difficulty selection](waiting-room/14-lobby.png). Keep the letter clear of the roster and leave the workshop visible. |
| [Five mornings](santa-survivor.md#five-mornings) | [Christmas ribbon](day-start/04-ribbon.png) | [First morning](day-start/in-game/dec-20.png). The ribbon unfurls between the orders and clock, then fades to make room for guidance. |

The [visual review script](../tests/review.mjs) reads the original image paths to compare the game with these references.
