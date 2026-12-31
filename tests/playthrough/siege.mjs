import { assert, keys, sleep, until } from '../driver.mjs'
import { designIds } from '../../src/game/designs.ts'
import { santaStats, rulesFor } from '../../src/game/tuning.ts'

export function equip(s, crew) {
  s.owned = [...designIds]
  s.weather = 'snow'
  for (const p of crew)
    p.hand = { id: ++s.serial, kind: ['bow', 'shotgun', 'bow', 'sword', 'bow'][p.i % 5] }
}

// Use normal campaign spawns, projectiles, damage and retreats. Give the
// crew a late-game loadout so every seat can fight from the first wave.
export async function siege(
  a,
  room,
  sample,
  phase,
  { count, quick, traces, duration, width, height },
) {
  assert.equal(room.s.dayCrew, count)
  room.change(equip)
  await until(() => a.p.hand?.kind === 'shotgun')
  if (!quick) {
    await sleep(1250)
    room.advance(room.s.deadline - room.s.now - room.s.shiftDuskMs + 500)
    await until(() => room.s.dusk)
    await sleep(1000)
    await sample('dusk', async () => {
      for (const key of ['w', 'a', 'd', 's']) {
        await keys(a, key)
        await sleep(2100)
      }
      await keys(a)
    })
  }
  room.advance(room.s.deadline - room.s.now + 1)
  // The movement script does not fight the evening raid. If enemies
  // entered the square during the dusk sample, skip that cleanup fight
  // along with the rest of the shift. Siege spawns and damage stay live.
  if (room.s.phase === 'clearing')
    room.change((s) => {
      s.enemies = []
      s.crows = []
    })
  await phase('tally')
  if (quick) room.advance(room.s.deadline - room.s.now + 1)
  else
    await sample('tally', async () => {
      await sleep(5400)
      await traces?.start('siege')
      await phase('siege')
    })
  await phase('siege')
  const boss = () => room.s.enemies.find((e) => e.kind === 'santa')
  const expected = santaStats(rulesFor(room.s), count)
  assert.equal(boss().maxHp, expected.maxHp)
  assert.equal(room.s.retreat, expected.retreat)
  if (process.env.STRESS === '1') {
    const { crowdedSiege } = await import('../perf.mjs')
    // Generate the cosmetic falls inside a coordinator tick so they
    // reach the rendering guest through the normal motion stream.
    room.nextStep(crowdedSiege)
    await until(() => room.s.corpses.length >= 51)
  }
  console.log('Siege', expected, a.p.x, a.p.z)
  const fightAt = Date.now()
  async function play(ms) {
    const end = Date.now() + ms
    let nextShot = 0
    while (Date.now() < end && room.s.phase === 'siege') {
      const p = a.p
      const santa = boss()
      const target = Math.max(-10, Math.min(10, santa.x))
      const side = p.x > target + 1 ? 'a' : p.x < target - 1 ? 'd' : ''
      const ahead = Math.max(4, Math.min(14, santa.z + 6.4))
      const z = p.z > ahead + 0.8 ? 'w' : p.z < ahead - 0.8 ? 's' : ''
      await keys(a, p.hp ? z + side : '')
      if (p.hp && santa.attack === 'stomp' && santa.attackAt - room.s.now < 330 && !p.y)
        await a.page.keyboard.press('Space')
      if (p.hp && Date.now() >= nextShot && p.z - santa.z < 9) {
        await a.page.mouse.click(width / 2, height / 2)
        nextShot = Date.now() + 1680
      }
      await sleep(100)
    }
    await keys(a)
  }
  await sample('approach', () => play(7500))
  await traces?.stop('siege')
  await sample('battle', () => play(duration * 1000 - 7500))
  console.log(room.s.phase, 'after', (Date.now() - fightAt) / 1000, 's')
  if (room.s.phase !== 'siege') await sample('ending', () => sleep(7500))
}
