// Each take starts in a fresh private room. Initial poses, gear and
// time of day come from the test harness. After the slate we use the
// regular game, real-time animation, peer simulation and normal controls.
import { browserGame } from '../browser-game.mjs'
import { sequence } from './plan.mjs'
import { sequence as extendedSequence } from './extended.mjs'
import { camera, take } from './lens.mjs'
import { afternoon } from './work.mjs'
import { night } from './night.mjs'
import { expedition } from './expedition.mjs'
import { valley } from './valley.mjs'
import { winter } from './winter.mjs'
import assert from 'node:assert/strict'

const reel = { ...afternoon, ...night, ...expedition, ...valley, ...winter }
const names = process.argv.slice(2)
const extended = names[0] === '--extended'
if (extended) names.shift()
if (!names.length) {
  const needed = new Set()
  const plan = extended ? extendedSequence : sequence
  plan((name) => needed.add(name))
  names.push(...needed)
}
for (const name of names) assert(Object.hasOwn(reel, name), 'Unknown take ' + name)
for (const name of names) {
  const stage = await browserGame({ staged: true })
  try {
    const { players = 2, seat = 0, setup } = reel[name]
    const d = await camera(stage, players, seat)
    try {
      const action = await setup(d, stage.room)
      await take(name, d, action)
    } catch (error) {
      console.error('Failed take', name, error)
      await d.debug()
      process.exitCode = 1
    } finally {
      await d.browser.close()
    }
  } finally {
    await stage.close()
  }
}
