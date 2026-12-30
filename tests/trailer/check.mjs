// Re-read the exported movie without the recording machine or the raw takes.
// Probe both streams, then decode all frames. Older trailers have a brief
// deliberate pause to read the tally and the upgrade menu.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fullGallop } from '../../src/game/horse.ts'
import { hasBow } from '../../src/game/items.ts'
import { trailerCaptions } from './captions.mjs'

const extended = process.argv.includes('--extended')
const path = join(
  process.env.EVIDENCE_DIR ||
    (extended ? '.work/evidence/review/extended' : '.work/evidence/review'),
  extended ? 'santa-survivor-extended' : 'santa-survivor-trailer',
)
const movie = path + '.mp4'
const flag = extended ? ' --extended' : ''
assert(
  existsSync(movie),
  `Missing ${movie}. Run pnpm record:trailer${flag} and pnpm review:trailer${flag} first, or set EVIDENCE_DIR to an existing export.`,
)
const film = JSON.parse(readFileSync(path + '.json', 'utf8'))
const data = readFileSync(movie)
assert.equal(readFileSync(path + '.vtt', 'utf8'), trailerCaptions(film.cuts, film.songs))
assert.equal(createHash('sha256').update(data).digest('hex'), film.sha256)
assert(data.indexOf('moov') > 0 && data.indexOf('moov') < data.indexOf('mdat'), 'fast start')

const probe = JSON.parse(
  execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', movie]),
)
const [v, a] = probe.streams
assert.equal(probe.streams.length, 2)
assert.deepEqual(
  [v.codec_name, v.width, v.height, v.pix_fmt, v.avg_frame_rate, v.color_space],
  ['h264', 1920, 1080, 'yuv420p', '60/1', 'bt709'],
)
assert.deepEqual([a.codec_name, a.channels, a.sample_rate], ['aac', 2, '48000'])
const limit = extended ? 150 : 90
assert(+probe.format.duration <= limit && +v.duration <= limit && +a.duration <= limit)
assert(Math.abs(+v.duration - +a.duration) < 1 / film.fps)
assert(Math.abs(+v.start_time - +a.start_time) < 1 / film.fps)
assert.equal(+v.nb_frames, film.frames)
assert.equal(
  film.frames,
  film.cuts.reduce((n, cut) => n + cut.frames, 0),
)
if (film.cuts.some((cut) => cut.take === 'loading')) {
  if (extended) {
    assert(film.seconds > 60 && film.seconds <= 150)
    assert.equal(film.frames, Math.round(film.seconds * film.fps))
    assert(Math.abs(+v.duration - film.seconds) < 1 / film.fps)
  } else {
    assert.equal(film.frames, 3600)
    assert.deepEqual([film.seconds, +v.duration, +a.duration], [60, 60, 60])
  }
  let frame = 0
  for (const cut of film.cuts) {
    assert.equal(cut.frame, frame, cut.label)
    assert(Math.abs(cut.time - frame / film.fps) < 0.00001, cut.label)
    frame += cut.frames
  }
  // Check what the players did on the selected takes, including the
  // far end of the run where a collision can throw off a rider or logs.
  const clients = new Set(film.takes.map(({ view }) => view?.client))
  assert.equal(clients.size, 1, 'All cameras must use the same game build')
  const logs = Object.fromEntries(film.takes.map(({ name, log }) => [name, log]))
  const single = Boolean(logs.parcel)
  const crossing = Boolean(logs.glow || logs.homeward)
  if (!crossing || !extended) assert.deepEqual(logs.timber.tree.cutters, ['Red', 'Blue'])
  assert.deepEqual(logs.loading.loads, [8, 12, 16])
  const storm = crossing || Boolean(logs.downhill)
  const ride =
    crossing && !extended ? ['sled'] : storm ? ['sled', 'downhill'] : ['sled', 'crossing', 'riders']
  for (const name of ride) {
    assert(logs[name].path.length >= 10)
    assert(
      logs[name].path.every((p) => p.riders === 2 && p.load === 16),
      name,
    )
  }
  const delivered = (logs.parcel ?? logs.workshop).present
  assert.deepEqual([delivered.kind, hasBow(delivered), delivered.forDay], ['robot', !single, 4])
  assert(logs.wolf.chase.metres > 14 && logs.wolf.chase.gap < 4)
  if (storm) {
    if (!crossing || !extended) {
      assert.deepEqual(logs.timber.tree.loads, [4, 4])
      if (!single) assert.deepEqual(logs.falling.tree.loads, [4, 4])
    }
    if (single) {
      assert.equal(logs.parcel.robot, delivered.id)
      assert.equal(delivered.wrap, 'fancy')
      const next = logs.parcel.next
      assert(next.id !== delivered.id && next.kind === 'robot' && next.approach < 2.5)
      assert(!logs.falling && !logs.workshop)
    } else {
      const { partner, present } = logs.workshop
      assert.notEqual(partner.id, present.id)
      assert.deepEqual([partner.kind, partner.wrap, partner.forDay], ['robot', 'fancy', 4])
    }
    const { day, design, chosenBy, price, remaining, owned } = (logs.latebow ?? logs.window).upgrade
    assert.deepEqual(
      [day, design, chosenBy, price, remaining, owned],
      [crossing && extended ? 9 : 4, 'bow', 'Red', 10, 0, true],
    )
    for (const { chase } of [logs.wolf, logs.skid]) {
      assert.equal(chase.weather, 'storm')
      assert(chase.partner > 13)
    }
    assert.equal(logs.powder.escape.weather, 'storm')
    assert(logs.powder.escape.blast && logs.powder.escape.hp && logs.powder.escape.cover)
    // The gameplay checks above cover complete takes. Check the actual
    // in/out points too, so a good take cannot hide a missed action.
    for (const cut of film.cuts) {
      const tick = Math.round(cut.videoSeek * film.fps)
      assert.equal(cut.videoSeek, Math.round((tick * 1000) / film.fps) / 1000, cut.label)
    }
    const events = Object.assign({}, ...film.cuts.map((cut) => cut.events))
    for (const key of [
      ...(crossing && extended ? [] : ['axe', 'split', 'crash', 'buck']),
      ...(!single && !(crossing && extended) ? ['bundles'] : []),
      'load12',
      'load16',
      'board',
      'wrapped',
      ...(single ? [] : ['blueGift']),
      'gift',
      'select',
      'buy',
      'ready',
      'startle',
      'slip',
      'cover',
      'blast',
      'looseRed',
      'hitRed',
      'looseBlue',
      'hitBlue',
      'looseAgain',
      'hitAgain',
      'looseLast',
      'hitLast',
    ]) {
      assert(Number.isFinite(events[key]), 'Cut missed ' + key)
    }
    if (crossing) checkCrossing(logs, events)
    else
      assert(events.gift < events.select && events.select < events.buy && events.buy < events.cover)
    if (extended) checkExtended(logs, events)
    assert(!('gate9' in events || 'swing' in events || 'wave' in events || 'coal-hit' in events))
    assert.deepEqual(
      film.cuts.filter((cut) => ride.includes(cut.take)).map((cut) => cut.take),
      ride,
    )
    assert.equal(film.cuts.find((cut) => cut.take === 'wolf').anchor, 'sprint')
    assert.deepEqual(
      film.cuts.slice(-3).map((cut) => cut.anchor),
      ['looseBlue', 'looseAgain', 'sky'],
    )
    assert.equal(film.cuts.at(-3).plate, 'santa')
    assert.equal(film.cuts.at(-1).plate, 'title')
  }
  const shots = extended
    ? ['volleywall', logs.wallreverse ? 'wallreverse' : 'archers']
    : storm
      ? ['archers', 'arrows']
      : ['volley', 'archers', 'arrows']
  for (const name of shots) {
    assert.deepEqual(
      logs[name].arrows.map((a) => a.archer),
      storm ? ['Red', 'Blue', 'Red', 'Blue'] : ['Red', 'Blue', 'Red'],
    )
    assert(
      logs[name].arrows.every((a) => a.power === 1 && a.flightMs > 0),
      name,
    )
    assert(logs[name].damage > 0)
  }
}

// A successful room simulation alone does not guarantee the relevant
// actions are on screen. Check the selected events in projection order.
function checkExtended(logs, events) {
  const inOrder = orderCheck(events)
  if (!logs.glow) {
    inOrder('split', 'crash', 'down', 'dash', 'revived', 'buck', 'bundles')
    for (const { rescue } of [logs.lookout, logs.spring]) {
      assert.deepEqual([rescue.hits, rescue.hp, rescue.restored], [['Green'], 0, 50])
    }
    inOrder(
      'lift',
      'stack',
      'pick',
      'basket',
      'carried',
      'caw',
      'dive',
      'peck',
      'shotgun',
      'downed',
      'snow',
      'haul',
    )
  }
  for (const { cones } of [logs.needles, logs.branch]) {
    assert.deepEqual(cones.levels, ['Red', 'Blue', 'Green'])
    assert.deepEqual(cones.held, Array(4).fill('cone'))
    assert(cones.height > 3)
  }
  const { crow, shot, victim, damage, weapon, by, remaining } = logs.returnfire.crows
  assert.equal(crow, shot, 'Track the attacking crow through its fall')
  assert.deepEqual([victim, damage, weapon, by, remaining], ['Red', 15, 'shotgun', 'Red', 2])
  if (!logs.glow) {
    inOrder(
      'gate8',
      'canter',
      'gallop',
      'crack',
      'plunge',
      'frost',
      'pull',
      'saved',
      'stove',
      'recipes',
      'hotdog',
      'serve',
      'chute',
    )
    const { blaze } = logs.gallop
    assert.deepEqual(blaze.riders, ['Red', 'Blue'])
    assert.deepEqual(blaze.hp, [100, 100])
    assert(blaze.speed > 8)
    for (const { fen } of [logs.freezing, logs.plunge]) {
      assert.deepEqual([fen.name, fen.hp, fen.saved], ['Blue', 0, 50])
    }
  }
  const { meal } = logs.cook
  assert.equal(meal.kind, 'hotdog')
  assert(Math.cos(meal.face) < -0.95, 'Chef must turn away from the stove')
  inOrder(
    'blast',
    'build',
    'turretRed',
    'turretBlue',
    'kitRed',
    'kitBlue',
    'barricadeRed',
    'barricadeBlue',
    'fortified',
    'drawRed',
    'looseRed',
  )
  for (const { gate } of [logs.gate, logs.rampart]) {
    assert.deepEqual([gate.day, gate.phase, gate.weather], [5, 'working', 'storm'])
    assert.deepEqual(
      gate.built.map((v) => v.kind),
      ['turret', 'turret', 'barricade', 'barricade'],
    )
    for (const { x, z, kind } of gate.built) {
      assert(x > -9.5 && x < -3.5, 'Timber Run entrance')
      assert(Math.abs(z - (kind === 'turret' ? -15.4 : -12.7)) < 0.5)
    }
  }
  assert.equal(logs.volleywall.guns, 2)
  if (logs.wallsky || logs.wallreverse) {
    // From the wide shot onwards the placements come from the second build angle.
    const built = logs.rampart.gate.built.map(({ kind, x, z, yaw }) => ({ kind, x, z, yaw }))
    const ending = film.cuts.slice(-4, -1)
    assert.deepEqual(
      ending.map((c) => c.take),
      ['wallsky', 'volleywall', 'wallreverse'],
    )
    assert.deepEqual(logs.wallsky.gate, built)
    for (const shot of [logs.volleywall, logs.wallreverse]) {
      assert.deepEqual(shot.gate, built)
      assert.equal(shot.guns, 2)
      const {
        start: entrance,
        Blue: first,
        Last: second,
        lantern,
      } = Object.fromEntries(shot.approach.map((point) => [point.tag, point]))
      assert(first.z - entrance.z > 3 && second.z > first.z, 'Santa must walk up to the gate')
      if (shot.post) {
        assert(second.z < lantern.z && lantern.z < shot.post.z, 'Both volleys must hit uphill')
        assert(
          shot.approach.every((p) => !p.attack && p.x - shot.post.x > 4),
          'Leave space for Santa’s swinging arms beside the lantern',
        )
      }
      assert(first.defenses.filter((v) => v.hp > 0 && v.kind === 'turret').length === 2)
      assert(second.defenses.filter((v) => v.hp > 0 && v.kind === 'barricade').length === 2)
    }
    if (logs.wallreverse.post) {
      const last = ending[2]
      const dark = last.time + last.length - last.toBlack.hold
      assert(
        last.events.lantern >= dark - last.toBlack.fade && last.events.lantern < dark,
        'Fade as Santa nears the post',
      )
    }
    assert.notEqual(ending[1].seat, ending[2].seat)
    const saw = film.cuts.find((c) => c.anchor === 'stroke1')
    assert(
      !('stroke1' in saw.events) &&
        saw.events.stroke2 - saw.time > 0.35 &&
        saw.events.stroke2 - saw.time < 0.85,
      'Open on an engaged saw',
    )
  }
}

function checkDescent(ski) {
  // Keep takeoff, landing and the right turn in the same camera shot.
  const shots = film.cuts.filter((q) => q.take === 'skiturn')
  assert.equal(shots.length, 1)
  const { events, seat } = shots[0]
  assert.equal(seat, 1)
  orderCheck(events)('glide', 'jump', 'apex', 'land', 'edge', 'runout', 'carve')
  assert(events.carve - events.edge > 0.5, 'Hold through the turn')
  assert(ski.start < 3 && ski.gear === 'skis' && ski.boost)
  assert(ski.speed >= 15 && ski.height > 2 && ski.travel > 15)
  assert(ski.clean && ski.upright && ski.land >= 15 && ski.exit > 8 && ski.partner > 8)
  // Check the whole arc. A rapid pivot could still finish at the right bearing.
  const path = ski.turnPath
  const [elapsed, heading] = path.at(-1)
  assert(path.length >= 12 && elapsed >= 500 && heading - path[0][1] > 0.36)
  for (let i = 1; i < path.length; i++) {
    const [ms, yaw, speed] = path[i]
    const [prev, before] = path[i - 1]
    const dt = ms - prev
    assert(dt > 0 && dt < 110 && speed > 12, 'Continuous ski glide')
    assert(yaw >= before && yaw - before <= 0.0015 * dt, 'Smooth right turn')
  }
}

// Check the selected intervals as well as the original performances.
// Some cameras run through events we deliberately omit from the edit.
function checkCrossing(logs, events) {
  const { lift } = logs.hoist
  assert.deepEqual([lift.count, lift.other, lift.travel], [3, 'Gold', 0])
  assert(lift.ran > 8 && lift.approach > 1)
  const inOrder = orderCheck(events)
  if (logs.snowpass) {
    const { storm, boots, depth, pace, gear, gap, glide } = logs.snowpass.powder
    assert(!extended && storm === 1 && boots && depth >= 1.37)
    assert(gear === 'skis' && gap < 4 && pace > 0 && glide > 2.5 * pace)
    const shot = film.cuts.find((q) => q.take === 'snowpass')
    assert(shot.events.pass - shot.time > 1 && shot.time + shot.length - shot.events.pass > 0.6)
    if (film.takes[0].view?.client) {
      // The split marker is Blue's input. The visible swing follows it.
      const [axe, fall] = film.cuts.filter((q) => q.take === 'timber')
      assert(axe.time + axe.length - axe.events.split >= 0.5, 'Hold through Blue’s axe strike')
      assert(Math.abs(axe.videoSeek + axe.length - fall.videoSeek) < 0.1, 'Match the fall')
    }
    inOrder('ready', 'drift', 'pass', 'ahead', 'startle')
  }
  if (logs.stormpick || logs.skiturn) {
    assert(extended && logs.stormpick && logs.skiturn, 'Incomplete Split Crown sequence')
    const { hike, mine } = logs.stormpick
    assert(hike.storm === 1 && hike.boots && hike.picks && hike.drift >= 1.37)
    assert(mine.weather === 'storm' && mine.count >= 4)
    assert.deepEqual(mine.hits, ['Red', 'Blue', 'Red', 'Blue'])
    inOrder('serve', 'deep', 'pick0', 'pick1', 'pick2', 'pick3', 'glide', 'carve', 'select')
    checkDescent(logs.skiturn.ski)
    // The original, untagged Split Crown cut used the lullaby here.
    if (film.takes[0].view?.client) {
      const run = film.cuts.find((q) => q.take === 'skiturn')
      const chase = film.cuts.find((q) => q.take === 'wolf')
      const theme = film.songs.find((q) => q.at <= run.time && q.at + q.duration > run.time)
      assert.equal(theme?.name, 'daybreak')
      assert(theme.at + theme.duration >= run.time + run.length)
      const danger = film.songs.find((q) => q.name === 'blue-hour')
      assert(Math.abs(danger.at - chase.time) < 0.15 && danger.at + danger.duration > events.blast)
    }
  }
  const current = Boolean(logs.homeward || logs.revive)
  if (current) {
    assert(extended ? logs.revive : logs.parcel && logs.homeward)
    assert.deepEqual([...lift.crew].sort(), ['Blue', 'Gold', 'Green', 'Red'])
    assert(lift.path.length >= 3 && lift.path.every((p) => p.elves === 4))
    const [first, , third] = lift.path
    assert(Math.hypot(third.x - first.x, third.z - first.z) > 2.5, 'four elves carry the cannon')
    inOrder('grip', 'hoist', 'join', 'fourth', 'roll')
    if (!extended) {
      inOrder('roll', 'step1', 'step2', 'step3', 'creak')
      const { ice } = logs.homeward
      assert(ice.dusk && ice.held === 'wisp' && ice.turn.hp === 100)
      assert(Math.cos(ice.turn.facing) < -0.77 && ice.turn.distance >= 3)
      inOrder(
        'creak',
        'near',
        'catch',
        'return',
        'show',
        'bank',
        'chute',
        'carry',
        'fold',
        'background',
        'wrapped',
        'fir',
        'gift',
      )
      for (const key of ['both', 'blueGift', 'gather', 'bundles', 'haul', 'break', 'plunge'])
        assert(!(key in events), key)
      assert.equal(film.accents.filter((q) => q.name === 'chime').length, 1)
    }
  } else assert(!('fourth' in events))
  if (logs.workshop) {
    assert.deepEqual(logs.workshop.stations, {
      paper: logs.workshop.partner.id,
      bow: logs.workshop.present.id,
    })
    assert.notEqual(logs.workshop.partner.id, logs.workshop.present.id)
  }
  const { bite } = logs.bite
  assert(bite.weather === 'storm' && bite.hp < 100 && bite.hp > 0 && bite.gap > 2)
  assert((logs.glow ?? logs.homeward).ice.dusk)
  assert(film.accents.some((q) => q.name === 'ice-creak' && Math.abs(q.at - events.creak) < 0.02))
  inOrder(
    'load12',
    'load16',
    'board',
    'gate0',
    'gate5',
    'cross',
    'crest',
    ...(current ? ['landing', 'right', 'lane'] : []),
    'town',
    'creak',
    'caution',
    'near',
    'chute',
    ...(logs.parcel ? ['fold', 'wrapped'] : ['both', 'wrapped', 'blueGift']),
    'gift',
    'startle',
    'slip',
    'bite',
    'spark',
    'cover',
    'blast',
  )
  inOrder('grip', 'hoist', 'join')
  inOrder('select', 'buy', 'ready')
  for (const name of extended ? ['chasecam', 'tow'] : ['bridge']) {
    const { kind, path } = logs[name].trip
    assert.equal(kind, extended ? 'wood' : 'ore')
    assert(
      path.length >= 6 &&
        path.every((q) => q.mounted === 2 && q.riders === (extended ? 1 : 2) && q.load === 16),
    )
    assert(path.at(-1).x - path[0].x > 14)
    if (!extended || current) assert(path.some((q) => q.speed >= fullGallop))
    if (current) {
      const landing = path.find((p) => p.key === 'landing')
      const right = path.find((p) => p.key === 'right')
      const gate = path.at(-1)
      assert(
        landing.x >= -32 && right.z - landing.z > 3 && right.yaw - landing.yaw > 0.6,
        'turn right after the bridge',
      )
      assert(gate.x >= -23 && Math.abs(gate.z) < 2.7 && gate.speed > 6, 'clear the west gate')
    }
  }
  if (!extended) {
    assert.deepEqual(logs.quarry.mine.hits, ['Red', 'Blue', 'Red', 'Blue'])
    inOrder(
      'axe',
      'split',
      'crash',
      'buck',
      ...(current ? ['load12'] : ['bundles', 'haul']),
      'gate5',
      'pick0',
      'pick3',
      'cross',
      'town',
      'hoist',
      'near',
      'chute',
      'gift',
      'select',
      'startle',
    )
    for (const key of [...(current ? [] : ['catch']), 'break', 'plunge', 'carry1', 'carry4'])
      assert(!(key in events), key)
    return
  }
  inOrder(
    ...(logs.wallreverse ? [] : ['stroke1']),
    'stroke2',
    'stroke9',
    'stroke10',
    'hinge',
    'crossing',
    'impact',
    current ? 'dash' : 'angel',
    'help',
    'stood',
    'lift',
    'stack',
    'pick',
    'basket',
    'carried',
    'haul',
  )
  if (current) {
    assert(!logs.angel && !('angel' in events) && !logs.revive.saw.pose)
    for (const take of [logs.needles, logs.branch]) assert.equal(take.cones.id, 'crown3')
  }
  for (const { saw } of [logs.crosscut, logs.teeth, logs.revive ?? logs.angel]) {
    assert.match(saw.tree, /^redwood/)
    assert.deepEqual(saw.cutters, ['Red', 'Blue'])
    assert.deepEqual(
      [saw.strokes, saw.victim, saw.hits, saw.hp, saw.revived],
      [10, 'Green', 1, 0, 50],
    )
    if (!current) assert.equal(saw.pose, 'angel')
  }
  inOrder(
    'near',
    'catch',
    'break',
    'plunge',
    'frost',
    'pull',
    'saved',
    'stove',
    'recipes',
    'hotdog',
    'serve',
    'select',
    'buy',
    'shoot',
    'fuse',
    'ore',
    'pickup',
    'chute',
  )
  for (const { ice } of [logs.glow, logs.icebank])
    assert.deepEqual([ice.dusk, ice.held, ice.frozen, ice.saved], [true, 'wisp', 0, 50])
  for (const { ore } of [logs.copper, logs.pickup])
    assert.deepEqual([ore.count, ore.held], [18, 'ore'])
  inOrder(
    'gift',
    'last',
    'lid',
    'load',
    'under',
    'caw',
    'dive',
    'peck',
    'shotgun',
    'downed',
    'snow',
    'taken',
    'recipe',
    'crafted',
    'wear',
    'turn',
    'hop',
    'cone',
    'hoist',
    'carry1',
    'carry4',
    'carry7',
    'sprint',
  )
  for (const { box } of [logs.box, logs.giant])
    assert.deepEqual([box.toys, box.hands, box.parked], [4, 2, 17])
  assert.equal(logs.returnfire.crows.held, 'crowBody')
  assert.deepEqual(logs.millinery.hat, { wearer: 'Blue', kind: 'crowHat', caught: 'cone' })
  for (const { team } of [logs.six, logs.ropes]) {
    assert.equal(new Set(team.crew).size, 6)
    assert(team.path.length >= 5 && team.path.every((p) => p.elves === 6))
  }
}

function orderCheck(events) {
  return (...names) => {
    let last = -1
    for (const name of names) {
      assert(Number.isFinite(events[name]) && events[name] > last, 'Missing or early ' + name)
      last = events[name]
    }
  }
}

// The last few dimming frames of the night scene can be very dark.
// Count the fully black frames of an intentional hold, allowing for compression.
const battle = film.cuts.at(-2)
const blackThreshold = battle.toBlack ? 0.01 : 0.055
const result = spawnSync(
  'ffmpeg',
  [
    '-nostdin',
    '-xerror',
    '-hide_banner',
    '-nostats',
    '-v',
    'info',
    '-threads',
    '3',
    '-filter_threads',
    '2',
    '-i',
    movie,
    '-vf',
    `blackdetect=d=0.12:pix_th=${blackThreshold},freezedetect=n=-64dB:d=0.37`,
    '-af',
    'silencedetect=n=-59dB:d=0.5,ebur128=peak=true:framelog=verbose',
    '-f',
    'null',
    '-',
  ],
  { encoding: 'utf8' },
)
if (result.error) throw result.error
const log = result.stderr
assert.equal(result.status, 0, log)
assert.equal(Number(log.match(/frame=\s*(\d+)/)?.[1]), film.frames, log)
assert.doesNotMatch(log, /silence_start/)
const blacks = [...log.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)]
if (battle.toBlack) {
  // The only cut through black is the one leading into the title.
  const title = film.cuts.at(-1)
  assert.equal(battle.anchor, 'looseAgain')
  assert.equal(title.plate, 'title')
  const { fade, hold } = battle.toBlack
  const dark = title.time - hold
  assert(battle.events.hitLast < dark - fade)
  assert.equal(blacks.length, 1, 'Expected one blackout before the title')
  const [, from, to] = blacks[0]
  assert.equal(Math.round(+from * film.fps), title.frame - Math.round(hold * film.fps))
  assert.equal(Math.round(+to * film.fps), title.frame)
  const last = film.songs.at(-2)
  assert.equal(last.name, 'last-stand')
  assert(Math.abs(last.at + last.duration - dark) < 1 / film.fps)
  assert(film.songs.at(-1).at >= title.time)
  // Leave one frame either side for AAC transients. Test the actual mix.
  const pcm = execFileSync('ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-ss',
    String(dark + 1 / film.fps),
    '-i',
    movie,
    '-t',
    String(hold - 2 / film.fps),
    '-vn',
    '-f',
    's16le',
    '-',
  ])
  assert(pcm.length >= 48000 * (hold - 3 / film.fps) * 4)
  for (let i = 0; i < pcm.length; i += 2)
    assert(Math.abs(pcm.readInt16LE(i)) < 33, 'Audio carried over into black')
} else assert.equal(blacks.length, 0, 'Unexpected black in gameplay')
const holds = [...log.matchAll(/freeze_start:\s*([\d.]+)/g)].map((m) => +m[1])
const ends = [...log.matchAll(/freeze_end:\s*([\d.]+)/g)].map((m) => +m[1])
// An explicit full-frame still holds to EOF. Only the named title cut may
// contain a freeze that long, and it cannot begin in the final volley.
if (film.still) {
  const title = film.cuts.at(-1)
  assert.equal(title.plate, 'title')
  while (holds.length && holds.at(-1) >= title.time - 1 / film.fps) {
    if (ends.length === holds.length) ends.pop()
    holds.pop()
  }
}
assert.equal(holds.length, ends.length, 'Unexpected frozen ending')
for (const [index, t] of holds.entries()) {
  const cut = film.cuts.findLast((q) => t + 0.001 >= q.time)
  const recipes = extended && ['recipe', 'recipes'].includes(cut.anchor)
  assert(
    recipes || ['window', 'latebow'].includes(cut.take),
    'No gameplay movement at ' + t + ' in ' + cut.label,
  )
  assert(ends[index] - t < (recipes ? 1.85 : 1.55), 'Stalled menu at ' + t)
  assert(ends[index] <= cut.time + cut.length + 1 / film.fps, 'Menu held past cut')
}
const loudness = Number(log.match(/I:\s*([\d.-]+) LUFS/)?.[1])
const peak = Number(log.match(/Peak:\s*([\d.-]+) dBFS/)?.[1])
assert(loudness > -23 && loudness < -13 && peak <= -0.5, log)
console.log(
  JSON.stringify(
    {
      frames: film.frames,
      seconds: film.seconds,
      cuts: film.cuts.length,
      truePeakDb: peak,
      integratedLUFS: loudness,
      menuHolds: holds,
      bytes: data.length,
      sha256: film.sha256,
    },
    null,
    2,
  ),
)
