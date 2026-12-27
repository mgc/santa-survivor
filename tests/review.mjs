// Review sheets are separate from the original, full-res browser PNGs.
// Only this offline script reads the art references. The game and the
// test drivers are self-contained and never request the design files.
import sharp from 'sharp'
import { attackSpec, coalFlight } from '../src/game/combat.ts'
import { gallery } from './gallery.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const base = process.env.EVIDENCE_DIR || 'evidence/full'
const docs = process.env.DESIGN_DIR || join(import.meta.dirname, '..', 'docs')
const output = join(base, 'review')
await mkdir(output, { recursive: true })
const workshop = 'design/workshop-layouts/detached/'
const trails = 'design/map-ideas/'
const art = 'art-direction/04-the-longest-night'
const endings = 'design/endings/'
const pages = []
const wanted = process.argv.slice(2)
const refs = existsSync(join(docs, 'design'))
if (!refs) console.log('Design folder unavailable. Building gameplay-only sheets.')
const frame = (file, title) => ({ file, title })
const ref = (file, title) => ({ ...frame(file, 'Design   ·   ' + title), ref: true })
const paired = (file, title, name) => [ref(file, title), frame(name, 'Game   ·   ' + title)]
const set = (path, entries) => entries.map(([file, name]) => frame(path + '/' + file, name))
async function sheet(name, cols, w, entries) {
  if (wanted.length && !wanted.includes(name)) return
  if (!refs && entries.some((f) => f.ref)) return
  const h = Math.round((w * 9) / 16),
    pad = 10,
    bar = 31
  const layers = []
  for (const [i, f] of entries.entries()) {
    const path = join(f.ref ? docs : base, f.file + '.png')
    if (!existsSync(path)) {
      if (process.env.REVIEW_PARTIAL === '1') {
        console.log('No ' + path)
        return
      }
      throw Error('Missing frame ' + path)
    }
    const left = pad + (i % cols) * (w + pad),
      top = 3 + Math.floor(i / cols) * (h + bar + pad)
    const label = f.title.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    layers.push({
      left,
      top,
      input: Buffer.from(
        '<svg width="' +
          w +
          '" height="' +
          bar +
          '"><text x="1" y="22" font-family="DejaVu Sans" font-size="15" font-weight="bold" fill="' +
          (f.ref ? '#ffda8c' : '#e6f8f6') +
          '">' +
          label +
          '</text></svg>',
      ),
    })
    const input = await sharp(path)
      .resize(w, h, { fit: 'contain', background: '#081920' })
      .png()
      .toBuffer()
    layers.push({ left, top: top + bar, input })
  }
  await sharp({
    create: {
      width: pad + cols * (w + pad),
      height: 3 + Math.ceil(entries.length / cols) * (h + bar + pad),
      channels: 3,
      background: '#0a242d',
    },
  })
    .composite(layers)
    .webp({ quality: 94 })
    .toFile(join(output, name + '.webp'))
  pages.push({ name, frames: entries })
  console.log('Reviewed layout generated', name)
}

await sheet(
  'flywheel',
  2,
  650,
  set('details', [
    ['idle-red', 'At rest'],
    ['mill-1583-red', 'Into the hopper'],
    ['mill-2639-red', 'Reach across'],
    ['mill-3520-red', 'Clear of the hatch'],
    ['mill-4762-red', 'Finishing the toy'],
    ['complete-red', 'Ready for collection'],
  ]),
)
await sheet(
  'footwear',
  2,
  650,
  set('details', [
    ['boots', 'Before the vote'],
    ['shoes-blue', 'Snowshoes equipped'],
    ['stride', 'On the move'],
    ['approach-blue', 'At the delivery tree'],
    ['under-blue', 'Under the branches'],
    ['side', 'From the other side'],
  ]),
)
await sheet(
  'hauling',
  2,
  650,
  set('details', [
    ['ore-blue', 'Sixteen ore'],
    ['push-blue', 'On the handles'],
    ['mix-blue', 'Mixed cargo'],
    ['tools-blue', 'Tools on board'],
    ['wood-blue', 'A load of timber'],
    ['ride-blue', 'Ready to ride'],
  ]),
)
await sheet(
  'collision',
  2,
  650,
  set('details', [
    ['run-g-blue', 'Pushing down the lane'],
    ['impact-g-blue', 'A direct hit'],
    ['run-v-red', 'On the runners'],
    ['impact-v-red', 'From the driver’s seat'],
  ]),
)
await sheet('mouse', 2, 650, [
  ...set('mouse', [
    ['mill-free', 'Picking a recipe'],
    ['mill-locked', 'Back to mouse look'],
    ['paper-choice', 'Red chooses ribbon at the table'],
    ['paper-ready', 'The next car remembers the ribbon'],
    ['axe', 'One click with the axe'],
    ['pickaxe', 'A swing of the pickaxe'],
    ['bow', 'Loose an arrow'],
    ['wood', 'Chop timber'],
    ['ore', 'Cut into the seam'],
  ]),
  frame('hud/hud-pinecone-map', 'Looking up a branch on the map'),
])

// Matching camera bearings on the old and new renderer. The old browser
// captures are kept separately so a fresh sky test cannot overwrite them.
if (existsSync(join(base, 'sky-before/east.png'))) {
  const beforeAfter = (view, title) => [
    frame('sky-before/' + view, 'Checkpoint   ·   ' + title),
    frame('sky/' + view, 'Updated   ·   ' + title),
  ]
  await sheet('ridge', 2, 762, [
    ...beforeAfter('east', 'Looking east'),
    ...beforeAfter('west-on-bridge', 'West from the stone bridge'),
    ...beforeAfter('southwest', 'Southwest'),
    ...beforeAfter('south-east', 'Southeast from the cabin porch'),
    ...beforeAfter('wide', 'Wide angle'),
    ...beforeAfter('moon', 'Moonrise'),
    ...beforeAfter('freedom', 'Northern lights'),
  ])
}
await sheet(
  'clouds',
  3,
  556,
  set('sky', [
    ['north', 'North   ·   morning light'],
    ['south-east', 'Southeast   ·   clear weather'],
    ['south-ridge', 'South over the ridge'],
    ['fog', 'Mist and firs'],
    ['snow-south', 'Falling snow'],
    ['dusk-crown', 'Dusk at Split Crown'],
    ['night-seam', 'Looking due south at night'],
    ['night-fen-storm', 'Storm over the Fen'],
    ['freedom-motion', 'Retreat   ·   the aurora'],
  ]),
)
await sheet(
  'invite',
  2,
  660,
  set('invite', [
    ['waiting', 'Blue joins the lobby'],
    ['working', 'Copy the invite from the yard'],
    ['tally', 'A visit at the bell'],
    ['dream', 'Red waits with the axe unlocked'],
    ['full', 'Six occupied or reserved seats'],
    ['siege', 'Reinforcements arrive mid-fight'],
    ['ending', 'Join the replay vote'],
    ['replay', 'Four elves start the next run'],
  ]),
)
await sheet('trees', 2, 660, [
  ...['split-view', 'logs', 'mark'].flatMap((name, i) => [
    frame(
      'trees-before/' + name,
      ['Before   ·   the fork', 'Before   ·   the logging stand', 'Before   ·   axe marks'][i],
    ),
    frame(
      'trees/' + name,
      [
        'After   ·   a shorter fir beside the sign',
        'After   ·   open trunks above the snow',
        'After   ·   bark and grain',
      ][i],
    ),
  ]),
  ...set('trees', [
    ['distance', 'Timber visible from the mill lane'],
    ['summit', 'A lone pine on the ridge'],
    ['cut-before', 'Blue watches Red start cutting'],
    ['cut-after', 'Blue sees the stump after four loads'],
    ['last-log', 'The last four logs'],
    ['cut-stump', 'Red   ·   fresh wood and rings'],
  ]),
])
await sheet('relocate', 2, 680, [
  ...set('relocate', [
    ['ridge-red', 'Two more barrels at Split Crown'],
    ['carry-blue', 'Blue sees Red carry one away'],
    ['carry-red', 'Aim for clear snow'],
    ['moved-red', 'Red sets it down'],
    ['transfer-blue', 'Blue picks up the same barrel'],
    ['lit-blue', 'After a mitten strike'],
    ['blast-red', 'The first blast lights the second wick'],
    ['chain-red', 'The workshop barrels survive'],
  ]),
])
await sheet('nightfall', 2, 660, [
  ...set('nightfall', [
    ['basic-red', 'Day three   ·   ten basic toys'],
    ['mechanical-blue', 'Robots bring the target down to eight'],
    ['both-red', 'Both designs   ·   six toys'],
    ['undo-blue', 'Undo the robot   ·   back to eight'],
    ['dusk-red', 'Dusk above Holly Hollow'],
    ['chase-red', 'Two wolves pick up the trail'],
    ['animals-alive-blue', 'A shared blast   ·   before'],
    ['animals-fall-red', 'A bear and two wolves go down'],
    ['animals-rest-blue', 'At rest in the snow'],
    ['late-green', 'The same scene for a late arrival'],
    ['guard-fall-blue', 'Two guards fall in the siege'],
    ['guard-rest-blue', 'After the blast has cleared'],
  ]),
])
await sheet('krampus', 2, 730, [
  ...set('krampus', [
    ['mask', 'A horned mask and a bell belt'],
    ['threat-blue', 'Blue watches the first wind-up'],
    ['sweep-red', 'Red steps back in time'],
    ['boot-red', 'Raised boot   ·   watch the ring'],
    ['jump-red', 'Red jumps just before impact'],
    ['wave-blue', 'The shock passes underneath'],
  ]),
  frame('feedback/wallop-red', 'Caught in a sweep   ·   Red goes down'),
  frame('feedback/final-stomp-blue', 'Caught by the stomp   ·   Blue goes down'),
])
await sheet('coal', 2, 702, [
  ...set('krampus', [
    ['charge-red', 'The fire lights in Santa’s hand'],
    ['release-red', 'Release   ·   ' + coalFlight / 1000 + ' s to impact'],
    ['falling-blue', 'Blue stands on the mark'],
    [
      'burst-blue',
      'A direct hit costs ' + attackSpec({ kind: 'santa', attack: 'coal' }).damage + ' HP',
    ],
  ]),
  ...set('feedback', [
    ['falling-blue', 'Second run   ·   clear the mark'],
    ['burst-blue', 'The coal lands behind Blue'],
  ]),
])
await sheet('pack', 2, 684, [
  ...set('wolves', [
    ['pursuit', 'Wolf in pursuit'],
    ['canines', 'Fangs in the wind-up'],
  ]),
  ...set('feedback', [
    ['lunge-blue', 'Blue   ·   watch the wolf’s shoulders'],
    ['bite-blue', 'Blue   ·   Red takes a bite'],
    ['yelping-blue', 'Return fire'],
    ['stains-blue', 'The pack leaves its mark'],
  ]),
  ...set('wolves', [
    ['pack-1', 'Three wolves'],
    ['pack-fall-1', 'Caught by the spread'],
  ]),
])
await sheet('duel', 2, 650, [
  ...set('wolves', [
    ['bite-1', 'One bite   ·   64 health'],
    ['cleave-1', 'One axe hit   ·   67 wolf health'],
    ['bite-2', 'Two bites   ·   28 health'],
    ['cleave-2', 'Two swings   ·   42 wolf health'],
    ['bite-3-blue', 'Third bite   ·   Red falls'],
    ['cleave-4-blue', 'Fourth swing   ·   the wolf falls'],
  ]),
  ...(existsSync(join(base, 'wolves-before/axe.png'))
    ? [
        frame('wolves-before/axe', 'Earlier view   ·   target behind the hat'),
        frame('mouse/axe', 'Updated view   ·   same aim, over the shoulder'),
      ]
    : []),
])
await sheet('crown', 2, 738, [
  ...set('wolves', [
    ['paper', 'Creased paper and cut-out stars'],
    ['crown-charge-blue', 'A charge at dusk'],
  ]),
  ...set('feedback', [
    ['crown-red', 'Red   ·   in reach'],
    ['crown-blue', 'Blue   ·   the same wind-up'],
    ['bear-bite-blue', 'The bear strikes'],
    ['rescue-red', 'A friend to the rescue'],
  ]),
])
await sheet(
  'blood',
  3,
  572,
  set('stains', [
    ['before', 'Before the shot'],
    ['spray-red', 'Red   ·   friendly fire'],
    ['spray-blue', 'Blue   ·   taking damage'],
    ['stained', 'After the drops land'],
    ['restored', 'After WebGL recovery'],
    ['rejoined', 'After reloading Blue’s page'],
    ['saturated', 'Stress test   ·   150 hits in one update'],
    ['saturated-rejoined', 'Rejoined with 128 saved impacts'],
    ['dawn', 'Fresh snow next morning'],
  ]),
)
await sheet('fuses', 2, 674, [
  ...set('feedback', [
    ['ambush-red', 'Wolf   ·   the fuse catches'],
    ['dodge', 'Red makes a run for it'],
    ['fireball-blue', 'West barrel   ·   blast wave'],
    ['smoke', 'Smoke over the west gate'],
    ['mitten-red', 'East barrel   ·   lit with a slap'],
    ['impact-blue', 'Blue watches Red escape'],
  ]),
  ...set('field', [
    ['fuse-red', 'A shot lights the fuse near Blue'],
    ['explosion-blue', 'Blue   ·   caught in the burst'],
  ]),
])
await sheet('payout', 2, 717, [
  ...set('dream', [
    ['dream-1-magic', 'First night   ·   opening the gifts'],
    ['dream-1', 'A banked point even on an empty day'],
    ['dream-3-magic', 'A bonus for each fancy delivery'],
    ['dream-3', 'Today, make-up and extra orders'],
    ['dream-5-magic', 'The Christmas Eve present'],
    ['dream-5', 'A robot still owed'],
    ['dream-reduced', 'Reduced motion   ·   totals ready at once'],
    ['dream-upgrades', 'Dream Upgrades   ·   planning by lantern light'],
  ]),
])
await sheet('workshop', 2, 880, [
  ...paired(workshop + 'third-person', 'Approach from the south fence', 'scenes/upgraded'),
  ...paired(workshop + 'day-one', 'Opening shift', 'yard/day-one'),
  ...paired(workshop + 'upgraded', 'Installed Workbench and loaded runners', 'scenes/deck'),
])
await sheet('valley', 2, 720, [
  ...paired(trails + '01-timber-run', 'Timber Run', 'trails/timber'),
  ...paired(trails + '02-split-crown', 'Split Crown', 'trails/split'),
  ...paired(trails + '03-holly-hollow', 'Holly Hollow', 'trails/orchard'),
  ...paired(trails + '04-wisp-fen', 'Wisp Fen', 'trails/fen'),
])
await sheet('harvest', 2, 720, [
  ...paired(trails + '01-timber-run', 'Felling a spruce', 'landmarks/chop'),
  ...paired(trails + '02-split-crown', 'Mining ore', 'landmarks/mine'),
  ...paired(trails + '03-holly-hollow', 'Picking berries', 'landmarks/berries'),
  ...paired(trails + '04-wisp-fen', 'Reaching for a wisp', 'landmarks/wisp'),
])
await sheet('crows', 2, 680, [
  ...set('crows', [
    ['perched-red', 'Timber Run   ·   three occupied branches'],
    ['rise-blue', 'Blue   ·   Red enters the clearing'],
    ['flight-red', 'Takeoff   ·   wings unfold'],
    ['circle-red', 'The flock banks overhead'],
    ['swoop-red', 'Red   ·   first approach'],
    ['hit-red', 'Red   ·   15 health lost'],
    ['climb-blue', 'Blue   ·   the first strike leaves blood in the snow'],
    ['dodge-blue', 'Red ducks back from the second pass'],
    ['settled-red', 'Back on the branches'],
    ['tracking-red', 'A second trip   ·   Red runs straight'],
    ['runner-red', 'The beak catches Red at full speed'],
    ['sharing-red', 'Red watches the next bird turn on Blue'],
    ['sharing-blue', 'Blue   ·   the same pass from the other side'],
    ['empty-red', 'Another dawn   ·   no visitors'],
  ]),
])
await sheet('woodcutters', 2, 640, [
  ...set('woodcutters', [
    ['loading-blue', 'Blue   ·   chopping under the roost'],
    ['loading-gold', 'Gold   ·   the same pass from beside the sled'],
    ['pushing-gold', 'Gold   ·   sixteen logs aboard'],
    ['riding-blue', 'Blue steers through the arch'],
    ['ride-4', 'Downhill through the clearing'],
    ['chest-side', 'Back at the workshop   ·   ready to unload'],
  ]),
])
await sheet('foraging', 3, 520, [
  ...set('landmarks', [
    ['chop-side', 'Axe in hand'],
    ['logs', 'Four logs'],
    ['mine-side', 'Pickaxe in hand'],
    ['ore', 'Four pieces of ore'],
    ['berries-side', 'Picking berries'],
    ['cone-side', 'A teammate lends a hand'],
    ['reach', 'Reaching for pinecones'],
    ['wisp-side', 'Night at the Fen'],
    ['wolf', 'With company'],
  ]),
])
await sheet('route', 2, 780, [
  ...paired(trails + '00-valley', 'The circuit and shortcuts', 'hud/hud-map'),
  ...set('trails', [
    ['ridge', 'Ridge trail'],
    ['bridge', 'West bridge'],
    ['fork-0', 'Meeting of the shortcuts'],
    ['return-1', 'Cabin approach'],
  ]),
])
await sheet('light', 2, 720, [
  ...paired(art + '/third-person-raised', 'Chase camera', 'yard/day-one'),
  ...paired(art + '/day', 'Sunlight on the snow', 'crew/opening-green'),
  ...paired(art + '/night', 'The last minutes', 'campaign/evening-4'),
  ...paired(art, 'Arrival in the yard', 'skirmish/coming'),
])
await sheet('glass', 2, 820, [
  ref('design/frost-on-glass', 'Frost on Glass'),
  frame('scenes/snowflake', 'Game   ·   Dream Upgrades'),
  ...paired(art + '/workshop-research/00-cabin', 'Sleeping quarters', 'hud/hud-night-1440'),
  ...set('scenes', [
    ['axe-warning', 'Unconfirmed Axe skip'],
    ['axe-chosen', 'Blue sees Red’s choice'],
  ]),
])
await sheet('endings', 2, 820, [
  ...paired(endings + 'v1-off-the-clock', 'Vacation', 'scenes/vacation'),
  ...paired(endings + 'f1-the-retreat', 'Freedom', 'scenes/freedom'),
  ...paired(endings + 'd3-the-last-light', 'Defeat', 'scenes/defeat'),
])
await sheet(
  'handoff',
  4,
  432,
  ['red', 'blue'].flatMap((c) =>
    ['meet', 'swing', 'impact', 'recover'].map((n) =>
      frame('yard/' + n + '-' + c, c + '   ·   ' + n),
    ),
  ),
)
await sheet('sightlines', 3, 536, [
  ...set('yard', [
    ['chute', 'Ready toy'],
    ['reverse', 'Under the eaves'],
    ['back-away', 'Backing up'],
    ['orbit0', 'Fir   ·   1'],
    ['orbit1', 'Fir   ·   2'],
    ['orbit3', 'Fir   ·   4'],
  ]),
  ...set('field', [
    ['chest-side', 'Passing a loaded sled'],
    ['six-high-red', 'Carrying five teammates'],
    ['six-high-teal', 'Top of the stack'],
  ]),
])
await sheet('lift', 2, 676, [
  ...set('landmarks', [
    ['cone-side', 'Holly Hollow   ·   a lift for two'],
    ['reach', 'In reach above the apples'],
  ]),
  ...set('field', [
    ['bough-red', 'Timber Run   ·   Red carries the crew'],
    ['bough-gold', 'Gold   ·   midway up'],
    ['bough-teal', 'Teal   ·   at the highest bough'],
    ['high-cone', 'Teal picks a pinecone'],
    ['falling', 'The dropped cone'],
    ['lowered', 'Red recovers the same bundle'],
  ]),
])
await sheet(
  'runners',
  3,
  536,
  set('field', [
    ['side', 'Sixteen logs and two riders'],
    ['riding-blue', 'Steering through the arch'],
    ['ride-0', 'Start of descent'],
    ['ride-4', 'Accelerating'],
    ['ride-7', 'Downhill turn'],
    ['ride-9', 'Final approach'],
    ['tracks', 'Runner marks'],
    ['chest-side', 'At the chest'],
    ['fresh-snow', 'Next morning'],
  ]),
)
await sheet(
  'installation',
  3,
  536,
  set('scenes', [
    ['deck', 'Before moving'],
    ['approach', 'Parcel approaching the fir'],
    ['unloading', 'Blue unloads at the chest'],
    ['runner-ready', 'Blue’s view of the runners'],
    ['loading-chest', 'Transferring logs from the sled'],
    ['iron', 'Green at the mill'],
    ['console-wrapped', 'Ribbon on the console'],
    ['console-in-flight-green', 'The wrap stays intact'],
    ['console-in-flight-blue', 'Blue sees the same console'],
  ]),
)
await sheet(
  'relay',
  3,
  512,
  set('relay', [
    ['ready', 'Three players   ·   first car'],
    ['wrong-tree', 'Red tries to deliver it loose'],
    ['loose', 'Blue sees it fall at the fir'],
    ['arrival', 'Violet joins after the drop'],
    ['recovered', 'Blue   ·   back to the table'],
    ['wrapped', 'The same car, in basic paper'],
    ['slap-green', 'Green swings'],
    ['slap-blue', 'Blue loses the parcel'],
    ['save', 'Gold   ·   a present in the snow'],
    ['before-x', 'Gold reaches the tree'],
    ['after-x', 'Violet   ·   X leaves it loose'],
    ['delivered-violet', 'E counts the delivery once'],
  ]),
)
await sheet('rescue', 2, 636, [
  ...set('rescue', [
    ['fen-4', 'Blue   ·   two wisps needed'],
    ['wisps-4', 'The wolf follows'],
    ['defend-4-Red', 'Red fights at the chute'],
    ['rescue-needed', 'At the chest   ·   Red is down'],
    ['defend-4-Blue', 'Blue defends the mill'],
    ['rescue-4', 'Revived beside the chute'],
    ['present-4-console', 'Ribbon on the console'],
    ['lit-4', 'Both consoles at the tree'],
  ]),
  // The unforced route does not always need a rescue. Show it when
  // the wolf actually reaches the deck and downs the maker.
  ...(existsSync(join(base, 'trails/defend-5-Red.png')) &&
  existsSync(join(base, 'trails/rescue-5.png'))
    ? set('trails', [
        ['defend-5-Red', 'Separate storm run   ·   wolf at the chute'],
        ['rescue-5', 'Back in the fight'],
      ])
    : []),
])
await sheet('night', 2, 688, [
  ...set('scenes', [
    ['empty-tally', 'No output   ·   reprimand'],
    ['opening-count', 'An empty first shipment'],
  ]),
  ...set('campaign', [
    ['tally-1', 'First tally with an extra'],
    ['plan-1', 'First choices'],
    ['tally-4', 'Fourth tally'],
    ['plan-4', 'Final purchases'],
  ]),
  ...set('trails', [
    ['wisps-5', 'Storm   ·   returning to the mill'],
    ['storm-delivery', 'Storm   ·   last console delivered'],
  ]),
])
await sheet('siege', 3, 532, [
  ...set('skirmish', [
    ['shortfall', 'A shortfall at the bell'],
    ['coming', 'Santa approaches'],
    ['windup-blue', 'Danger zone'],
  ]),
  ...set('framing', [
    ['stance-red', 'Room for the wind-up'],
    ['hidden', 'Occluded elf'],
    ['strike-red', 'Strike imminent'],
  ]),
  ...set('field', [
    ['fire-red', 'Shotgun recoil'],
    ['rescue-red', 'Down in the snow'],
    ['revived-blue', 'Revived in place'],
  ]),
])
await sheet(
  'last-log',
  3,
  528,
  set('christmas', [
    ['robot-last-log', 'Red   ·   one log left'],
    ['robot-chase-stones', 'Blue   ·   one wisp and two wolves'],
    ['robot-chase-gate', 'The chase reaches the gate'],
    ['robot-iron', 'Green   ·   soldering'],
    ['robot-chute', 'The last console arrives'],
    ['robot-parcel', 'Gold   ·   ribbon and tag'],
    ['robot-flight-blue', 'Slap   ·   Blue'],
    ['robot-flight-gold', 'Slap   ·   Gold'],
    ['robot-saved', 'Recovered by Blue'],
    ['robot-paid', 'Log spent on the missing robot'],
    ['robot-delivered', 'Last delivery'],
    ['robot-beach', 'All obligations met'],
    ['barricade-chase-stones', 'Second run   ·   the other shore'],
    ['barricade-chase-gate', 'Two wolves at the fir'],
    ['barricade-guard', 'Gold covers Blue’s retreat'],
    ['barricade-ready', 'Log spent at the east gate'],
    ['barricade-contact', 'The east guard meets the wall'],
    ['barricade-attack', 'The shortfall siege'],
    ['barricade-broken', 'The barricade gives way'],
    ['barricade-last-hit', 'The moment of defeat'],
    ['barricade-outcome', 'Final tally'],
  ]),
)
await sheet(
  'curtain',
  3,
  520,
  ['vacation', 'freedom', 'defeat'].flatMap((n) =>
    ['-motion', '-hold', '-score'].map((t) => frame('scenes/' + n + t, n + '   ·   ' + t.slice(1))),
  ),
)
await sheet(
  'corners',
  4,
  436,
  'deck-wall cabin-side interior cabin-corner gate-post cabin-window wall-inside wall-outside chute-back mill-west chest-back wrap-side fir-back middle-post west-arch cabin-lane'
    .split(' ')
    .map((key) => frame('corners/' + key, key.replaceAll('-', ' '))),
)
await sheet('crew', 3, 465, [
  ...set('crew', [
    ['lobby-four', 'Four loaded'],
    ['four', 'All four start'],
    ['six', 'Six elves'],
    ['full-room', 'Seventh refused'],
    ['five', 'One away'],
    ['stale', 'Expired invite'],
  ]),
  ...set('controls', [
    ['jump', 'Space to jump'],
    ['reconnecting', 'Socket interrupted'],
    ['rejoined', 'Session recovered'],
  ]),
  ...set('latency', [
    ['delivery', 'Delivery on a delayed connection'],
    ['after-stall-red', 'Red   ·   after an upstream stall'],
    ['after-stall-blue', 'Blue   ·   the same room'],
  ]),
])
await sheet(
  'regions',
  2,
  612,
  ['hollow', 'crags', 'timber', 'wisps'].flatMap((name) =>
    ['red', 'blue'].map((player) =>
      frame('performance/' + name + '-' + player, name + '   ·   ' + player),
    ),
  ),
)
await sheet('load', 2, 760, [
  ...set('performance', [
    ['yard', 'Six players in the yard'],
    ['yard-late', 'Last seconds of yard sample'],
    ['siege', 'Six with defenses'],
    ['siege-late', 'Last seconds of siege sample'],
    ['frame-check', 'Performance check   ·   1440 × 900'],
    ['frame-check-1280', 'Performance check   ·   1280 × 720'],
  ]),
])
await sheet('recovery', 3, 512, [
  ...set('recovery', [
    ['tally-1', 'Three cars owed'],
    ['made-axe', 'Day two   ·   hand-crafted axe'],
    ['tally-2', 'Repaid in full'],
    ['voting-again', 'Returned after reloading'],
    ['on-shelf', 'Day four   ·   robot held back'],
    ['tally-4', 'One short'],
    ['owing-5', 'Christmas Eve   ·   today filled'],
    ['tally-5', 'The missing robot'],
    ['battle-results', 'Unarmed siege'],
  ]),
])
await sheet('campaign', 3, 540, [
  ...set('campaign', [
    ['day-one', 'December 20   ·   starting together'],
    ['at-tree', 'First car at the fir'],
    ['plan-1', 'Night one   ·   Axe and Walk faster'],
    ['morning-2-blue', 'December 21   ·   Blue'],
    ['made-axe', 'An axe for the first timber run'],
    ...([2, 3].every((n) => existsSync(join(base, 'campaign', 'clearing-' + n + '.png')))
      ? [
          ['clearing-2', 'December 21   ·   inside the clearing'],
          ['roost-3', 'December 22   ·   a look at the branches'],
          ['clearing-3', 'December 22   ·   back in the clearing'],
        ]
      : []),
    ['tally-3', 'December 22   ·   ribbon bonuses'],
    ['morning-4-red', 'December 23   ·   Red'],
    ['wisps-4', 'The first required trip'],
    ['tally-4', 'Night four   ·   one day to go'],
    ['morning-5-blue', 'December 24   ·   Blue'],
    ['lit-5', 'All obligations filled'],
    ['final-score', 'The holiday'],
  ]),
])
await sheet('catchup', 3, 520, [
  ...set('catchup', [
    ['on-shelf', 'A wrapped robot for tomorrow'],
    ['wisps-4', 'A spare wisp'],
    ['tally-4', 'One robot owed'],
    ['morning-5-red', 'The new list'],
    ['retrieved-robot', 'Yesterday’s parcel'],
    ['today-first', 'Today gets the first robot'],
    ['present-5-console', 'A console before dusk'],
    ['tally-5', 'Makeup delivered'],
    ['final-score', 'Vacation after a short shipment'],
  ]),
])
await sheet('quartet', 3, 524, [
  ...set('quartet', [
    ['four-seats', 'Invite and ready up'],
    ['parcel-1', 'Red   ·   first delivery'],
    ['cabin-2', 'Choosing the bow'],
    ['trap-built', 'A second trap'],
    ['wisps-4', 'Saved for tomorrow'],
    ['tally-4', 'One robot owed'],
    ['cabin-4', 'Last team purchase'],
    ['barricade-last-log', 'One more log'],
    ['barricade-crafted', 'The wood goes into a barricade'],
    ['barricade-chase-stones', 'Leaving the Fen'],
    ['barricade-chase-gate', 'Blue draws the chase to Gold'],
    ['barricade-preview', 'Red covers the east gate'],
    ['barricade-ready', 'The defense is live'],
    ['barricade-iron', 'Green helps the mill'],
    ['barricade-chute', 'The last console'],
    ['barricade-parcel', 'Gold   ·   wrapped in ribbon'],
    ['barricade-flight-gold', 'Blue knocks the gift loose'],
    ['barricade-saved', 'Blue picks it up'],
    ['barricade-delivered', 'Today complete'],
    ['tally-5', 'The robot is still owed'],
    ['east-guard', 'The east wall takes damage'],
    ['striking', 'Santa enters the yard'],
    ['windup-green', 'Green   ·   watch the warning ring'],
    ['battle-results', 'The last stand'],
  ]),
])
await sheet(
  'crossfire',
  2,
  704,
  set('quartet', [
    ['halfway-red', 'Red   ·   from the south fence'],
    ['halfway-blue', 'Blue   ·   beside Santa'],
    ['halfway-green', 'Green   ·   covering the yard'],
    ['halfway-gold', 'Gold   ·   the shotgun angle'],
  ]),
)
await sheet('holiday', 3, 524, [
  ...set('holiday', [
    ['four-seats', 'A new invitation'],
    ['parcel-1', 'The first car'],
    ['cabin-3', 'Prepare for the worst'],
    ['wood-gold-4', 'Felling one of the last trees'],
    ['wisps-4', 'One wisp for tomorrow'],
    ['ready-4', 'Eleven extras, still a robot short'],
    ['tally-4', 'Santa’s reaction'],
    ['morning-5-red', 'Christmas Eve'],
    ['positions-red', 'Red   ·   the last log in the valley'],
    ['positions-blue', 'Blue   ·   at the chest'],
    ['positions-green', 'Green   ·   with the iron'],
    ['positions-gold', 'Gold   ·   on guard at the gate'],
    ['robot-last-log', 'Red brings back one more log'],
    ['robot-in-production', 'The robot passes a blocked console'],
    ['robot-paid', 'Yesterday’s order delivered'],
    ['robot-chase-gate', 'The wolf follows Blue home'],
    ['robot-guard', 'Gold covers the gate'],
    ['robot-iron', 'Green solders at the mill'],
    ['robot-chute', 'The last console'],
    ['robot-parcel', 'Ribbon wrapping'],
    ['robot-flight-blue', 'The slap knocks it loose'],
    ['robot-saved', 'Blue recovers the parcel'],
    ['robot-last', 'At the fir'],
    ['robot-delivered', 'One second to spare'],
    ['tally-5', 'The last bell'],
    ['beach', 'Vacation for four'],
    ['final-score-red', 'The final tally'],
  ]),
])
await sheet('party', 3, 524, [
  ...set('party', [
    ['six-seats', 'A full invitation'],
    ['parcel-1', 'Red   ·   first car'],
    ['skip-axe', 'Six elves skip Axe'],
    ['pine-1-violet', 'Violet   ·   a lift at Holly Hollow'],
    ['pine-1-teal', 'Teal   ·   pinecones for tomorrow'],
    ['pine-2-teal', 'Teal   ·   a second trip'],
    ['parcel-2', 'Violet   ·   pine birds'],
    ['riding-gold', 'Gold   ·   full cargo'],
    ['chest-side', 'Blue   ·   unload the runners'],
    ['parcel-3', 'Teal   ·   delivery duty'],
    ['trap-built', 'Set the trap'],
    ['barricade-built', 'Block a lane'],
    ['turret-built', 'Cover the approach'],
    ['siege-15-red', 'Unattended defenses'],
    ['final-score-red', 'One present short'],
  ]),
])
await sheet('aim', 2, 624, [
  ...set('aim', [
    ['spread-red', 'Shotgun spread   ·   Red'],
    ['spread-blue', 'Shotgun spread   ·   Blue'],
    ['powder-red', 'The barrel can hurt Blue'],
    ['in-circle-red', 'Inside the blast radius'],
    ['clear-red', 'A clear throw'],
    ['wall-red', 'Too close to the wall'],
  ]),
])
await sheet('placement', 2, 654, [
  ...['trap', 'turret'].flatMap((kind) => [
    frame('graphics/' + kind + '-before', 'Earlier view   ·   ' + kind),
    frame('field/' + kind + '-plan', 'Raised placement view   ·   ' + kind),
  ]),
  ...set('field', [
    ['kit-at-bench', 'Under the eaves'],
    ['blocked', 'Keep the workshop clear'],
    ['barricade-plan', 'Plan the barricade'],
    ['barricade-built', 'Placed'],
    ['sled-plan', 'Plan the sled'],
    ['sled-built', 'Ready to load'],
  ]),
])
await sheet('entrances', 2, 640, [
  ...set('crew', [
    ['opening-red', 'Red   ·   four at dawn'],
    ['opening-blue', 'Blue'],
    ['opening-green', 'Green'],
    ['opening-gold', 'Gold'],
    ['opening-violet', 'Violet   ·   joining a live room'],
    ['opening-teal', 'Teal   ·   sixth to join'],
  ]),
])
await sheet('outskirts', 2, 640, [
  ...set('edges', [
    ['fog-fen-bank', 'Wisp Fen in fog'],
    ['fen-bank', 'The same slope in clear weather'],
    ['west-bank', 'Looking into the western cliffs'],
    ['west-turn', 'Looking back towards the mine'],
    ['return', 'Backing into the ridge'],
    ['fen-turn', 'Looking back over the fen'],
    ['arch-side', 'Timber Run   ·   at the roots'],
    ['arch-turn', 'The arch clears the camera'],
    ['arch-centre', 'Looking across the pass'],
    ['arch-return', 'Inside the arch'],
  ]),
])
await sheet('restore', 2, 650, [
  frame('graphics/loss-before', 'Earlier build   ·   interrupted GPU with a live HUD'),
  ...set('context', [
    ['interrupted', 'Current build   ·   safe interruption'],
    ['restored', 'First interruption   ·   bundle in hand'],
    ['rejoined', 'Second interruption   ·   reload and recover'],
  ]),
])
await sheet('hud', 3, 492, [
  ...set('hud', [
    ['hud-opening', 'First step'],
    ['hud-bench', 'The Workbench'],
    ['hud-map', 'Marked resources'],
    ['hud-boost', 'A saw in hand at the mill'],
    ['hud-head-to-fen', 'Time to leave for the Fen'],
    ['hud-wisp-time', 'A console waiting at dusk'],
    ['hud-dusk-1280', 'Dusk at 1280 × 720'],
    ['hud-tally-1280', 'Tally at 1280 × 720'],
    ['hud-first-night', 'The first shared choice'],
    ['hud-price', 'A later purchase and its refund'],
    ['hud-night-1280', 'Six seats at 1280 × 720'],
    ['hud-night-1440', 'Six seats at 1440 × 900'],
    ['hud-revive-and-strike', 'Revive and attack'],
    ['hud-map-danger', 'Danger with the map open'],
    ['hud-siege-1280', 'Siege at 1280 × 720'],
    ['hud-cover', 'Health and trap cooldown'],
    ['hud-broken', 'Lost cover'],
    ['hud-rescuer-away', 'The last helper reconnects'],
    ['hud-invite-again', 'A replacement can join for the replay'],
  ]),
])
if (!wanted.length) {
  await writeFile(join(output, 'frames.json'), JSON.stringify(pages, null, 2) + '\n')
  await gallery(output, pages)
}
