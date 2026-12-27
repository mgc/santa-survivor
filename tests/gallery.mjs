// A file:// viewer. The browser never needs a local server or the studies.
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { products, papers, stockText } from '../src/game/items.ts'
import { designs } from '../src/game/designs.ts'
import { tune } from '../src/game/rules.ts'
import { sceneId, trailerCaptions } from './trailer/captions.mjs'

const subjects = [
  [
    'Santa Survivor',
    [
      [
        'trailer',
        'Gameplay trailer',
        '2–6 player co-op',
        'Five days to fill Santa’s list. Leave one gift out on Christmas Eve and he comes to collect. This original trailer predates the latest combat and order changes.',
      ],
    ],
  ],
  [
    'Around the camp',
    [
      [
        'mill',
        'Hear the mill',
        'Two-player recording',
        'Blue delivers four logs. Listen for the gears speeding up when Red uses the saw. The arm keeps working through the change of job and the mill falls quiet after the second car.',
      ],
      [
        'flywheel',
        'Inside the mill',
        'Two-player fixture',
        'Watch the claw reach through the hatch, turn inside the glass and withdraw above the table. A mechanical robot rolls down the chute.',
      ],
      [
        'footwear',
        'Under the branches',
        'Two-player fixture',
        'Compare the woven snowshoes with bare boots. Watch the lower branches stay in place as an elf walks under the delivery tree.',
      ],
      [
        'hauling',
        'Loading the sled',
        'Two-player fixture',
        'Blue sees Red take the handles. Check the forward clearance, the heap of ore and the different shapes of mixed loads.',
      ],
      [
        'collision',
        'Through the powder',
        'Two-player fixture',
        'The first pair shows the push from the side. The second follows a rider down the same lane.',
      ],
      [
        'mouse',
        'Back to the trail',
        'Controls',
        'Press X to close a recipe picker and return to mouse look. Each elf chooses a finish with Tab at the table. E reuses that finish on the next gift. Left click chops, mines or swings at a wolf.',
      ],
    ],
  ],
  [
    'Christmas Eve',
    [
      [
        'film',
        'One log left',
        'Four-player fixture',
        'This earlier recording follows both sides of the same decision late on Christmas Eve, with live game audio from each elf. The stills below show the current build.',
      ],
      [
        'last-log',
        'Robot or barricade',
        'Four-player fixture',
        'Two wolves chase Blue home from the Fen. Red spends the last log. Green helps the mill. Gold loses the wrapped console just before the bell.',
      ],
      [
        'siege',
        'Santa arrives',
        'Combat fixtures',
        'Look for the retreat marker, the wind-up ring and both sides of a rescue.',
      ],
      [
        'krampus',
        'The raised boot',
        'Two-player fixture',
        'Red steps back from a sweep and jumps just before the boot hits the snow. Compare those escapes with a direct hit. Each attack can knock down a healthy elf.',
      ],
      [
        'coal',
        'Flaming coal',
        'Two-player fixtures',
        'Santa commits to a spot when he starts the throw. Blue is down in one hit. In the next room, Blue clears the circle before the coal lands.',
      ],
      [
        'crossfire',
        'Four views of Santa',
        'Production clock',
        'The same instant in a siege after five full shifts. Compare Santa’s health, the retreat marker, the crew’s equipment and everyone’s line of fire.',
      ],
      [
        'endings',
        'Three endings',
        'Design comparison',
        'Watch the same four elves reach Vacation, Freedom and Defeat. Only a clean order book reaches the beach.',
      ],
      [
        'curtain',
        'The final score',
        'Ending fixtures',
        'The celebration, Santa’s retreat, defeat and the return to a shared vote.',
      ],
    ],
  ],
  [
    'Winter in the yard',
    [
      [
        'winter',
        'From dawn to the siege',
        'Two-player film',
        'An earlier two-player recording with sound from both browsers. Listen for winter birds, the wolf pack, a fuse and the change of music at the bell. The fight includes blood and loud impacts.',
      ],
      [
        'trees',
        'Which pines can I cut?',
        'Before and after',
        'The ten timber pines have long stretches of clear bark. Smaller firs carry snow almost to the ground. From Blue’s view, watch the stump appear as Red takes the fourth bundle.',
      ],
      [
        'relocate',
        'High on Split Crown',
        'Two browsers',
        'Red takes a barrel from the quarry and finds a new spot for it. Blue picks it up again. One mitten strike starts a chain reaction.',
      ],
      [
        'nightfall',
        'Wolves at dusk',
        'Three browsers',
        'Watch the next order change with each vote. A pair of wolves arrives at dusk on day three. In a staged encounter, three animals fall together. Green joins late and finds them in the snow. The last pair shows guards falling in the siege.',
      ],
      [
        'pack',
        'Wolves on the run',
        'Two-player fixtures',
        'Look at the shoulders, the jaw and the charge. Blue sees Red take a bite and answer with a close shot.',
      ],
      [
        'duel',
        'Alone against a wolf',
        'Two-player fixture',
        'Blue watches from the side. Red stands in the same spot for both fights. Three bites drop the elf using mittens. Four well-timed axe swings interrupt the wolf and bring it down.',
      ],
      [
        'crown',
        'The paper crown',
        'Two-player fixtures',
        'The bear wears a crooked folded crown. It rides with the head as the bear runs, bites and knocks Red down.',
      ],
      [
        'blood',
        'Blood on the snow',
        'Recovery fixture',
        'Compare the same patch of snow after an injury, a graphics reset and rejoining. The last row stresses the recent history and shows the morning reset.',
      ],
      [
        'fuses',
        'The two yard barrels',
        'Combat fixtures',
        'A wolf, a mitten and a shot start the same 2.2-second fuse. A timed escape saves Red. The last two views show the danger to Blue.',
      ],
      [
        'payout',
        'Opening the gifts',
        'Shared tally',
        'Compare the bonus, the winged letter and the open ledger. The reduced-motion view shows the complete award immediately.',
      ],
      [
        'ridge',
        'Ice on the ridges',
        'Before and after',
        'Each pair uses the same view. Compare the shaded cliffs, cloud shapes at the horizon and moonlight between the peaks.',
      ],
      [
        'clouds',
        'Valley weather',
        'Sky fixtures',
        'Turn in different directions and follow the light from morning through storms and into the aurora.',
      ],
    ],
  ],
  [
    'Full campaigns',
    [
      [
        'campaign',
        'Five shifts',
        'Production clock',
        'Two browser contexts share an invite and work through all five dates. The bell keeps running as they gather supplies, meet quotas and wait for dusk.',
      ],
      [
        'recovery',
        'One robot short',
        'Production clock',
        'An empty day one earns an axe. Three cars clear the old debt, but a robot left in the chest on December 24 brings Santa to the yard.',
      ],
      [
        'catchup',
        'A second chance',
        'Production clock',
        'Keep a wisp and one wrapped robot overnight. See which line takes the stored parcel and which delivery clears the debt.',
      ],
      [
        'quartet',
        'Hold the east gate',
        'Production clock',
        'Follow four independent browsers from the first car to a real debt, the last-log choice and the siege. They bring their own bows, shotgun and traps.',
      ],
      [
        'holiday',
        'Pay for the robot',
        'Production clock',
        'A fresh four-player room makes the same preparations and chooses the other use for the last log. Follow the debt from the mill to the fir.',
      ],
      [
        'party',
        'Six elves, one mill',
        'Production clock',
        'Everyone skips Axe the first night. Follow the pine birds, a paid sled and the cost of letting three defenses fight on their own.',
      ],
    ],
  ],
  [
    'Around the yard',
    [
      [
        'workshop',
        'The detached workshop',
        'Design comparison',
        'Follow the lane from the sleeping cabin to the chest, the Workbench bay, the mill and the wrapping table. Watch the empty bay fill in after the first purchase.',
      ],
      [
        'installation',
        'A working deck',
        'Four-player fixture',
        'Red has a screwdriver, Blue brings sixteen logs, Green helps the mill and Gold carries a parcel. Follow the console through the next handoff.',
      ],
      [
        'relay',
        'Five elves, one gift',
        'Production clock',
        'Red tries to deliver a loose car. Two new elves join while it sits in the snow. Follow the same tag through wrapping, a slap, two drops at the roots and one delivery.',
      ],
      [
        'handoff',
        'A contested parcel',
        'Production clock',
        'Red and Blue see the same transfer. A slap sends the parcel into the snow. The recovered gift keeps its tag and wrapping.',
      ],
      [
        'glass',
        'Dream Upgrades',
        'Design comparison',
        'The six branches show shared knowledge, equipment and prices. Anyone can buy or undo a design tonight. An edit clears everyone’s Ready mark.',
      ],
      [
        'night',
        'The nightly review',
        'Campaign and fixtures',
        'The tally keeps production and bonuses separate. Only the connected crew can commit the nightly purchases.',
      ],
      [
        'light',
        'From day to night',
        'Design comparison',
        'The raised camera, long morning shadows, the end of a shift and the siege.',
      ],
    ],
  ],
  [
    'Across the valley',
    [
      [
        'valley',
        'Four trails',
        'Design comparison',
        'The spruce arch, the lift at the mine, the old stone crossing and the standing stones are waypoints on a continuous circuit.',
      ],
      [
        'harvest',
        'At arm’s length',
        'Design comparison',
        'Step off the marked paths for an up-close look at each region. The prompts are live, with a real harvest following each view.',
      ],
      [
        'flock',
        'Hear the crows',
        'Two-player recording',
        'Follow Red into Timber Run. Listen for the staggered calls and the low wingbeats as the birds dive. Watch what happens when Red leaves the grove.',
      ],
      [
        'crows',
        'The roost above Timber Run',
        'Two-player fixture',
        'On each of days two through four the ridge has an 80% chance of hosting three crows. An angry crow follows a moving elf into its dive. Contact costs 15 health. There is no target marker.',
      ],
      [
        'woodcutters',
        'A loaded sled under attack',
        'Six-player fixture',
        'On a morning with three crows, Gold takes a sled kit to Timber Run and Blue follows with an axe. They have to load sixteen logs before the birds bring either of them down. Violet heads to the mine at the same time.',
      ],
      [
        'foraging',
        'Gathering together',
        'Three-player fixture',
        'See the same moments from another player’s camera. Even the lowest pinecones take two elves to reach.',
      ],
      [
        'route',
        'The return routes',
        'Design comparison',
        'The loop has two ways down to the fork behind the cabin. Follow the red cloth to get home.',
      ],
      [
        'lift',
        'Above the snow',
        'Two to six elves',
        'Reach over the path at Holly Hollow, then climb to the top of a six-elf stack. The highest pinecones at Timber Run hang more than ten metres above the snow.',
      ],
      [
        'rescue',
        'A wolf at the mill',
        'Two-player fixture',
        'Bring two wisps back from the Fen. Get a friend to their feet on the deck, fight off the wolf and deliver both consoles.',
      ],
      [
        'descent',
        'From spruce to chest',
        'Two-player fixture',
        'Watch an uninterrupted descent through Red’s eyes. Blue chops and loads four bundles. Red pushes, then climbs aboard. Blue steers the full sled home.',
      ],
      [
        'runners',
        'Loaded sled',
        'Field fixture',
        'Track a sixteen-log load down the hill with two riders, then check the same snow after dawn.',
      ],
    ],
  ],
  [
    'Checks',
    [
      [
        'invite',
        'One invitation',
        'Room fixture',
        'Use the original link to join a vote, swing by the siege or start the next game. A new seat leaves the current orders and attack strength alone.',
      ],
      [
        'crew',
        'Invites and seats',
        'Production clock',
        'Start with four, add two, refuse a seventh. Recover an interrupted session and check an expired link.',
      ],
      [
        'entrances',
        'Six starting views',
        'Production clock',
        'Four elves start together. Violet and Teal enter the same shift through the original invite.',
      ],
      [
        'hud',
        'Controls and HUD',
        'Interaction fixtures',
        'The first cue, workbench and map, followed by dusk, voting, and the siege.',
      ],
      [
        'sightlines',
        'Chase camera',
        'Live and fixture views',
        'Turn under the eaves, back across the deck, walk under the fir and try a stack of six.',
      ],
      [
        'aim',
        'Watch your aim',
        'Two-player fixture',
        'The spread can catch a friend outside the crosshair. Check the amber names and the grenade circle before firing. Cover can bring the blast closer.',
      ],
      [
        'placement',
        'Placing equipment',
        'Camera comparison',
        'The camera rises over the hat when you carry a kit into the snow. Check the trap, the firing arc, the lane and the sled.',
      ],
      [
        'corners',
        'Walls and corners',
        'Camera fixture',
        'Check the narrow angles between buildings, by the mill and at the gate.',
      ],
      [
        'outskirts',
        'Beyond the paths',
        'Camera fixture',
        'Turn from the edge of the snow towards the mine, then see the view clear as the camera passes through the Timber Run arch.',
      ],
      [
        'restore',
        'Recovering the view',
        'GPU interruption test',
        'The earlier blank view exposed a failure. The new build stops movement. Force a GPU interruption and recover in place, then reload the same seat and pick up the dropped bundle.',
      ],
      [
        'motion',
        'Motion strips',
        'Opening route',
        'Short sequences from Red’s and Blue’s regular-speed game recordings. Each strip reads left to right.',
      ],
      [
        'load',
        'Warmed frame checks',
        'Six players',
        'Two browsers rendered the game while four more players moved without rendering. Sample the yard and a busy siege at 1440 × 900. The final pair shows the optional single-player graphics check.',
      ],
      [
        'regions',
        'Trail performance',
        'Two-player fixtures',
        'Both players strafe through the same locations while the browser measures frame intervals.',
      ],
    ],
  ],
]
const sources = {
  trailer: ['review/santa-survivor-trailer'],
  mill: ['mill-sound/mill-sound'],
  flock: ['crows/crows'],
  flywheel: ['details/details'],
  footwear: ['details/details'],
  hauling: ['details/details'],
  collision: ['details/details'],
  mouse: ['mouse/mouse', 'hud/hud'],
  winter: ['review/winter-in-the-yard'],
  invite: ['invite/invite', 'open-house'],
  trees: ['trees/trees'],
  relocate: ['relocate/relocate'],
  nightfall: ['nightfall/nightfall', 'balance'],
  krampus: ['krampus/krampus', 'feedback/feedback', 'skirmish/skirmish'],
  coal: ['krampus/krampus', 'feedback/feedback'],
  pack: ['wolves/wolves', 'feedback/feedback'],
  duel: ['wolves/wolves'],
  crown: ['wolves/wolves', 'feedback/feedback'],
  blood: ['stains/stains'],
  fuses: ['field/field', 'powder/powder', 'powder/pair', 'feedback/feedback'],
  payout: ['dream/dream'],
  ridge: ['sky-before/sky', 'sky/sky'],
  clouds: ['sky/sky'],
  'last-log': ['christmas/christmas'],
  film: ['review/christmas-eve'],
  descent: ['review/timber-run'],
  crew: ['crew/crew', 'controls/controls', 'latency/latency', 'seats'],
  entrances: ['crew/crew'],
  placement: ['field/field'],
  handoff: ['yard/full'],
  relay: ['relay/relay'],
  outskirts: ['edges/edges'],
  restore: ['context/context', 'graphics/software'],
  siege: ['skirmish/skirmish', 'field/field'],
  crossfire: ['quartet/quartet'],
  route: ['trails/trails', 'trails/advanced'],
  valley: ['trails/trails'],
  lift: ['field/field', 'landmarks/landmarks'],
  runners: ['field/field'],
  harvest: ['landmarks/landmarks'],
  foraging: ['landmarks/landmarks'],
  load: ['performance/perf', 'performance/siege', 'performance/panel'],
  regions: ['performance/regions'],
  motion: ['review/motion'],
  workshop: ['yard/full', 'scenes/scenes'],
  light: ['yard/full', 'crew/crew', 'campaign/campaign', 'skirmish/skirmish'],
  sightlines: ['yard/full', 'field/field'],
  installation: ['scenes/scenes'],
  endings: ['scenes/scenes'],
  curtain: ['scenes/scenes'],
  glass: ['hud/hud'],
  night: ['campaign/campaign', 'recovery/recovery'],
}
const strips = {
  boots: 'First footsteps',
  shoulder: 'Turning at the chute',
  car: 'Picking up a car',
  'slap-red': 'Red loses the parcel',
  'slap-blue': 'Blue strikes',
  tree: 'Circling the fir',
  lift: 'Lifting a friend',
  landing: 'Climbing down',
}

// Keep a compact copy of each production ledger with the images so a
// reviewer can switch days without a local server or cross-file fetches.
function ledger(run) {
  if (run.clock !== 'live' || run.days?.length !== 5 || !run.result) return
  const orders = (lines) =>
    lines
      .filter((q) => q.done < q.qty)
      .map((q) => products[q.kind].order + ' × ' + (q.qty - q.done))
      .join(' · ')
  return {
    seconds: tune.duration / 1000,
    dusk: (tune.duration - tune.duskStart) / 1000,
    crew: run.network.length,
    outcome: run.result.phase,
    delivered: run.result.delivered,
    score: run.result.score,
    days: run.days.map(
      ({ day, weather, ridge, openStock, opening, parcels, purchases = [], tally: t }) => ({
        day,
        weather,
        ridge: day >= 2 && day <= 4 ? ridge : undefined,
        stock: stockText(openStock) || 'Empty',
        today: t.today,
        target: t.target,
        makeup: t.makeup,
        extra: t.extra,
        made: t.made,
        earned: t.earned,
        fancy: t.fancy,
        bank: t.bank - purchases.reduce((n, q) => n + q.price, 0),
        order: orders(opening.filter((q) => q.day === day)),
        overdue: orders(opening.filter((q) => q.day < day)),
        unpaid: orders(t.missing),
        purchases: purchases.map(
          (q) => q.by + ' · ' + designs[q.design].name + ' (−' + q.price + ')',
        ),
        parcels: parcels
          .toSorted((a, b) => a.seconds - b.seconds)
          .map((q) => ({
            id: q.id,
            name: products[q.kind].name,
            paper: papers[q.wrap],
            seconds: q.seconds,
            forDay: q.forDay,
          })),
      }),
    ),
  }
}

export async function gallery(output, pages) {
  const have = (path) => existsSync(join(output, path))
  const groups = []
  for (const [title, list] of subjects) {
    const items = []
    for (const [id, name, kind, note] of list) {
      const sheet = pages.find((page) => page.name === id)
      const files = []
      if (sheet) {
        files.push([id + '.webp', 'Contact sheet'])
        for (const f of sheet.frames)
          if (!f.ref) files.push(['../' + f.file + '.png', f.title.replace(/^Game\s*·\s*/, '')])
      }
      if (
        id === 'trailer' &&
        have('santa-survivor-trailer.mp4') &&
        have('santa-survivor-trailer.json')
      )
        files.push(['santa-survivor-trailer.mp4', 'Santa Survivor'])
      if (id === 'mill' && have('../mill-sound/mill-sound.webm'))
        files.push(['../mill-sound/mill-sound.webm', 'Two cars from the Magic Mill'])
      if (id === 'flock' && have('../crows/crows.webm'))
        files.push(['../crows/crows.webm', 'Three crows above Timber Run'])
      if (id === 'film' && have('christmas-eve.mp4'))
        files.push(['christmas-eve.mp4', 'Christmas Eve'])
      if (id === 'winter' && have('winter-in-the-yard.mp4'))
        files.push(['winter-in-the-yard.mp4', 'Winter in the yard'])
      if (id === 'descent' && have('timber-run.mp4')) files.push(['timber-run.mp4', 'Timber Run'])
      if (id === 'motion')
        for (const [key, label] of Object.entries(strips)) {
          const file = 'motion-' + key + '.webp'
          if (have(file)) files.push([file, label])
        }
      if (!files.length) continue
      const reports = (sources[id] ?? [id + '/' + id]).filter((file) =>
        have('../' + file + '.json'),
      )
      const item = { id, name, kind, note, files, reports }
      if (id === 'trailer') {
        const { cuts, seconds, height, fps } = JSON.parse(
          await readFile(join(output, 'santa-survivor-trailer.json'), 'utf8'),
        )
        const duration =
          Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
        item.kind += ' · ' + duration + ' · ' + height + 'p' + fps
        item.chapters = cuts.map((cut) => ({ id: sceneId(cut), label: cut.label, time: cut.time }))
        item.captions = trailerCaptions(cuts)
      }
      if (title === 'Full campaigns' && reports.length) {
        const raw = await readFile(join(output, '..', reports[0] + '.json'), 'utf8')
        item.log = ledger(JSON.parse(raw))
      }
      items.push(item)
    }
    if (items.length) groups.push({ title, items })
  }
  if (!groups.length) return
  const template = await readFile(new URL('./gallery.html', import.meta.url), 'utf8')
  const data = JSON.stringify(groups).replaceAll('<', '\\u003c')
  await writeFile(
    join(output, 'index.html'),
    template.replace('/*GALLERY*/ []', () => data),
  )
}
