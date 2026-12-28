// Optional NVIDIA diagnosis. Correlate the last reported clock sample
// with a callback, always using wall time outside the synthetic game clock.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const [dir, before, after] = process.argv.slice(2)
assert(dir, 'Pass a folder for the 4K clock samples')

// Either read existing recordings or collect a separate pair. Keep the
// sensor off during the regular comparison. Use the driver's local time.
if (before || after) {
  assert(before && after)
  await mkdir(dir, { recursive: true })
  const sensor = spawn(
    'nvidia-smi',
    [
      '--query-gpu=timestamp,pstate,clocks.gr,clocks.mem',
      '--format=csv,nounits',
      '--loop-ms=100',
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  )
  let data = ''
  sensor.stdout.on('data', (chunk) => (data += chunk))
  await once(sensor, 'spawn')
  const done = once(sensor, 'close')
  try {
    for (const [name, path] of Object.entries({ after, before })) {
      const child = spawn('bash', ['scripts/browser.sh', 'forest', path, name], {
        stdio: 'inherit',
        env: {
          ...process.env,
          GRAPHICS_UNCAPPED: '0',
          GRAPHICS_HEIGHT: '2160',
          GRAPHICS_ROUTES: '1',
          GRAPHICS_STAMPS: '1',
          EVIDENCE_DIR: dir,
        },
      })
      const [code] = await once(child, 'exit')
      assert.equal(code, 0, name + ' replay failed')
      assert.equal(sensor.exitCode, null, 'nvidia-smi stopped during the run')
    }
  } finally {
    if (sensor.exitCode === null) sensor.kill('SIGINT')
    await done
    await writeFile(join(dir, 'sensor.csv'), data.trimEnd() + '\n')
  }
}
const input = async (file) => readFile(join(dir, file), 'utf8')
const csv = (await input('sensor.csv')).trim().split('\n').slice(1)
const polls = csv.map((line) => {
  const [stamp, state, core, memory] = line.split(',').map((v) => v.trim())
  const time = Date.parse(stamp.replaceAll('/', '-').replace(' ', 'T'))
  assert(Number.isFinite(time) && /^P\d+$/.test(state))
  return { time, state, core: Number(core), memory: Number(memory) }
})
const byState = ['build,state,frames,over25']
const result = [
  'build,route,frame,interval_ms,callback_ms,gpu_ms,sensorAge_ms,state,coreMHz,memoryMHz',
]
for (const build of ['before', 'after']) {
  const routes = JSON.parse(await input(build + '.json'))
  let sample = 0
  const counts = {}
  for (const [key, { intervals, cpu, gpu, lastCallback }] of Object.entries(routes)) {
    assert.equal(intervals.length, 300)
    assert.equal(gpu.length, 300)
    let stamp = lastCallback - intervals.reduce((a, b) => a + b)
    for (const [index, ms] of intervals.entries()) {
      stamp += ms
      while (sample + 1 < polls.length && polls[sample + 1].time <= stamp) sample++
      const { time, state, core, memory } = polls[sample]
      const age = stamp - time
      assert(age >= 0 && age < 500, 'Verify time zone and polling frequency')
      // Keep the optional fight separate from the 18-route walk.
      if (key !== 'duel') {
        const count = (counts[state] ??= { frames: 0, late: 0 })
        count.frames++
        if (ms > 25) count.late++
      }
      result.push(
        [
          build,
          key,
          index + 1,
          ms.toFixed(1),
          cpu[index].toFixed(2),
          gpu[index].toFixed(3),
          age.toFixed(1),
          state,
          core,
          memory,
        ].join(','),
      )
    }
  }
  console.log(build, counts)
  for (const [state, row] of Object.entries(counts))
    byState.push([build, state, row.frames, row.late].join(','))
}
await writeFile(join(dir, 'clocks.csv'), result.join('\n') + '\n')
await writeFile(join(dir, 'states.csv'), byState.join('\n') + '\n')
