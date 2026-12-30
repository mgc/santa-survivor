import { agree, bearing, dist, look, sleep, until, tune, assert } from '../driver.mjs'
import { designIds } from '../../src/game/designs.ts'
import { patches } from '../../src/game/yard.ts'
import { cargoSize } from '../../src/game/hauling.ts'

export const patch = (id) => patches.find((q) => q.id === id)
export const both = (d, fn, timeout, why) => agree(d.crew, fn, timeout, why)
export async function places(d, t, ...locations) {
  await Promise.all(
    locations.map(async ([x, z, dir = 0, dy = 0, iceSeed], i) => {
      const a = d.crew[i]
      const yaw = typeof dir === 'number' ? dir : bearing({ x, z }, dir)
      t.pose(a.i, x, z, yaw, iceSeed)
      await until(() => dist(a.p, { x, z }) < 0.13, 2300, 'pose ' + a.i)
      await sleep(230)
      await look(a, yaw, dy)
    }),
  )
  await sleep(780)
}
export function grown(s) {
  s.day = 4
  s.owned = [...designIds]
  s.weather = 'sun'
  s.patches.wood = s.patches.berry = 0
  s.orders = [{ day: 4, kind: 'robot', done: 0, qty: 4 }]
}
export function weapon(s, p, kind) {
  p.hand = { kind, id: ++s.serial }
}
export function runner(s, x, z) {
  const cargo = Array.from({ length: 4 }, () => ({
    id: ++s.serial,
    kind: 'bundle',
    items: Array(4).fill('wood'),
  }))
  const tr = { x, z, cargo, vx: 0, vz: 0, yaw: Math.PI, id: ++s.serial, riders: [], pusher: '' }
  s.sleds.push(tr)
  assert.equal(cargoSize(tr), tune.sledCapacity)
  return tr
}

// Drag the player's camera in one ease-in / ease-out arc. A compositor
// frame between samples keeps the sweep smooth even with other guests.
export async function pan(a, dx, dy, duration) {
  const page = a.page
  const { width, height } = page.viewportSize()
  const x = width / 2 - dx / 2,
    y = height * 0.52 - dy / 2
  const mouse = page.mouse
  await mouse.move(x, y)
  await mouse.down()
  try {
    const start = performance.now()
    for (;;) {
      const fraction = Math.min(1, (performance.now() - start) / duration)
      const p = 0.5 - 0.5 * Math.cos(Math.PI * fraction)
      await mouse.move(x + dx * p, y + dy * p)
      if (fraction === 1) break
    }
  } finally {
    await mouse.up()
  }
}
