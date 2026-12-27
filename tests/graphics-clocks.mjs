// Optional NVIDIA diagnosis. Correlate the last reported clock sample
// with a callback, always using wall time outside the synthetic game clock.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const dir = process.argv[2]
const input = async (file) => readFile(join(dir, file), 'utf8')
const csv = (await input('sensor.csv')).trim().split('\n').slice(1)
const polls = csv.map((line) => {
  const [stamp, state, core, memory] = line.split(',').map((v) => v.trim())
  const time = Date.parse(stamp.replaceAll('/', '-').replace(' ', 'T'))
  assert(Number.isFinite(time) && /^P\d+$/.test(state))
  return { time, state, core: Number(core), memory: Number(memory) }
})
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
      const count = (counts[state] ??= { frames: 0, late: 0 })
      count.frames++
      if (ms > 25) count.late++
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
}
await writeFile(join(dir, 'clocks.csv'), result.join('\n') + '\n')
