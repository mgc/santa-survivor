// Compare named and compact motion in the same moving crew. Each measured
// seat has one worker in its own renderer, with no game canvas or page HUD.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { Presence } from '@automerge/automerge-repo'
import { chromium } from 'playwright'
import { browserGame } from '../browser-game.mjs'
import { assert, folder, sleep } from '../driver.mjs'
import { helpers, traffic } from './crew.mjs'
import { lastShift, drive } from './worker-crew.mjs'
import { mean } from './stats.mjs'

const count = Number(process.env.SEATS ?? 10)
const battle = process.env.SCENARIO === 'battle'
const phase = battle ? 'siege' : 'working'
if (battle) assert.equal(count, 10)
const ids = battle ? Array.from({ length: count }, () => crypto.randomUUID()) : undefined
const sequence = process.env.SEQUENCE || (battle ? 'ABBA' : 'ABBABAABBAABABBA')
assert(Number.isInteger(count) && count >= 2 && count <= 10)
assert(/^[AB]+$/.test(sequence) && sequence.includes('A') && sequence.includes('B'))
const build = process.env.BROWSER_BUILD ?? 'dist-game'
const worker = (await readdir(build + '/assets')).find((file) => /^worker-.*\.js$/.test(file))
assert(worker)
const game = await browserGame()
const groups = [],
  browsers = [],
  measurements = []
let visitor,
  march,
  stop = false

// Linux reports actual time scheduled on this thread. On other platforms
// retain the whole-renderer CPU counter and the same traffic comparison.
async function threadClock(pid) {
  if (process.platform !== 'linux') return
  const task = '/proc/' + pid + '/task/'
  const workers = []
  for (const tid of await readdir(task)) {
    const dir = task + tid
    const name = await readFile(dir + '/comm', 'utf8').catch(() => '')
    if (name.trim() === 'DedicatedWorker') workers.push(dir)
  }
  assert.equal(workers.length, 1)
  return async () => Number((await readFile(workers[0] + '/schedstat', 'utf8')).split(' ')[0])
}

async function add(n, room, role) {
  const browser = await chromium.launch({
    args: [
      '--disable-gpu',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ],
  })
  browsers.push(browser)
  const group = await helpers(browser, game.url, {
    count: n,
    assigned: ids?.splice(0, n),
    watch: battle && role === 'host',
    room,
    relay: game.room.url,
    worker: '/assets/' + worker,
  })
  groups.push(group)
  if (!role) return
  const totals = traffic(game.room.sockets.at(-1))
  const session = await browser.newBrowserCDPSession()
  const renderers = async () =>
    (await session.send('SystemInfo.getProcessInfo')).processInfo.filter(
      (p) => p.type === 'renderer',
    )
  const procs = await renderers()
  assert.equal(procs.length, 1)
  const pid = procs[0].id
  const clock = await threadClock(pid)
  measurements.push(async () => {
    const at = performance.now()
    const usage = totals()
    const [ns, procs, [seat]] = await Promise.all([clock?.(), renderers(), group.report()])
    assert(!seat.error && seat.phase === phase)
    return {
      role,
      at,
      ...usage,
      ns,
      cpu: procs.find((p) => p.id === pid).cpuTime,
      ticks: seat.ticks,
    }
  })
  return group
}

try {
  const saved = battle ? await lastShift(game.room.repo, ids) : ''
  const host = await add(1, saved, 'host')
  const [{ room }] = await host.report()
  assert(room)
  await add(1, room, 'guest')
  if (count > 2) await add(count - 2, room)
  assert.equal(game.room.sockets.length, count)
  const crew = await drive(groups, phase, count)
  // A loading visitor exercises the actual compatibility switch. It never
  // takes a seat. Its heartbeat and update traffic are the same in both modes.
  const handle = await game.room.repo.find(room)
  visitor = new Presence({ handle })
  visitor.start({
    heartbeatMs: 1000,
    initialState: { id: '', loadingId: 'measurement', checking: true, pose1: true },
  })
  const observed = new Set()
  let named = 0,
    packed = 0
  handle.on('ephemeral-message', ({ message }) => {
    if (message.type !== 'motion') return
    if (message.pose) named++
    else if (message.pose1) packed++
    else return
    observed.add(message.id)
  })
  march = (async () => {
    while (!stop) {
      await crew.move()
      await sleep(100)
    }
  })()
  const sample = () => Promise.all(measurements.map((m) => m()))
  await sleep(battle ? 7500 : 5500)
  const rows = []
  for (const mode of sequence) {
    visitor.broadcast('pose1', mode === 'B')
    await sleep(1150)
    named = packed = 0
    observed.clear()
    const before = await sample()
    const startHp = crew.hp?.()
    await sleep(battle ? 5000 : 9000)
    const after = await sample()
    const endHp = crew.hp?.()
    assert.equal(observed.size, count)
    assert.equal(mode === 'A' ? packed : named, 0, 'The room changed format mid-window')
    for (const [i, row] of after.entries()) {
      const prev = before[i]
      const per = (k) => (row[k] - prev[k]) / (row.at - prev.at)
      rows.push({
        mode,
        startHp,
        endHp,
        role: row.role,
        seconds: (row.at - prev.at) / 1000,
        poses: named + packed,
        workerMsPerSecond: row.ns === undefined ? undefined : per('ns') / 1000,
        rendererMsPerSecond: per('cpu') * 1e6,
        downKBs: per('down'),
        upKBs: per('up'),
        packetsPerSecond: per('packets') * 1000,
        hz: per('ticks') * 1000,
      })
    }
    const seats = (await Promise.all(groups.map((g) => g.report()))).flat()
    assert(seats.length === count && seats.every((s) => s.phase === phase && !s.error))
  }
  if (battle) assert(rows[0].startHp > rows.at(-1).endHp)
  const report = { count, phase, browser: browsers[0].version(), sequence, rows }
  await writeFile(folder + 'traffic.json', JSON.stringify(report, null, 2) + '\n')
  const summary = []
  for (const role of ['host', 'guest']) {
    const average = (mode) => {
      const group = rows.filter((r) => r.role === role && r.mode === mode)
      const values = (key) => mean(group.map((r) => r[key]))
      return {
        role,
        format: mode === 'A' ? 'named' : 'compact',
        downKBs: values('downKBs'),
        upKBs: values('upKBs'),
        workerMsPerSecond:
          group[0].workerMsPerSecond === undefined ? undefined : values('workerMsPerSecond'),
        rendererMsPerSecond: values('rendererMsPerSecond'),
        packetsPerSecond: values('packetsPerSecond'),
        hz: values('hz'),
      }
    }
    const named = average('A'),
      compact = average('B')
    summary.push(named, compact)
    assert(compact.downKBs < named.downKBs)
  }
  console.table(summary)
} finally {
  stop = true
  visitor?.stop()
  try {
    await march
  } finally {
    await Promise.all(browsers.map((b) => b.close()))
    await game.close()
  }
}
