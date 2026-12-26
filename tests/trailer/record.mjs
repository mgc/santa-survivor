// Each take starts in a fresh private room. Initial poses, gear and
// time of day come from the test harness. After the slate we use the
// regular game, real-time animation, server physics and normal controls.
import { url } from '../../src/endpoint.ts'
import { fixtures, Laboratory } from '../fixture.ts'
import { camera, take } from './lens.mjs'
import { afternoon } from './work.mjs'
import { night } from './night.mjs'
import assert from 'node:assert/strict'

const reel = { ...afternoon, ...night }
const names = process.argv.slice(2)
if (!names.length) names.push(...Object.keys(reel))
for (const name of names) assert(Object.hasOwn(reel, name), 'Unknown take ' + name)
const stage = await fixtures()
try {
  for (const name of names) {
    const { players = 2, seat = 0, setup } = reel[name]
    const d = await camera(url, players, seat)
    try {
      const action = await setup(d, Laboratory.current)
      await take(name, d, action)
    } catch (error) {
      console.error('Failed take', name, error)
      await d.debug()
      process.exitCode = 1
    } finally {
      await d.browser.close()
    }
  }
} finally {
  await stage.gracefullyShutdown(false)
}
