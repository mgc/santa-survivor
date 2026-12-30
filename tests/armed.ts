import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { campaignDays, type CampaignDays } from '../src/game/campaign.ts'
import { breech, newCannon } from '../src/game/cannon-body.ts'
import { target } from '../src/game/interaction.ts'
import { place } from '../src/game/inventory.ts'
import { tune } from '../src/game/rules.ts'
import { fight } from '../src/game/scripted-fight.ts'
import { Trial } from './simulation.ts'

// Isolate combat from the time and resources needed to prepare for it.
// Stage the outpost before starting the clock. From then on only send
// ordinary inputs. The pilot won't reposition the gun or seek a drink.
function armed(crew: number, days: CampaignDays) {
  const t = new Trial(crew, 301, 'hard', days)
  if (crew === 1) t.ok('a', 'solo')
  t.siege()
  const { s, a } = t
  s.owned.push(
    'walk',
    'pickaxe',
    'cane',
    'bow',
    'shotgun',
    'grenade',
    'barricade',
    'turret',
    'fountain',
  )
  const start = { x: a.x, z: a.z }
  function deploy(kind: 'turret' | 'barricade' | 'fountain', x: number, z: number) {
    Object.assign(a, { x, z: z + 2.28, yaw: 0, hand: { kind, id: ++s.serial } })
    assert.equal(place(s, a), undefined, kind + ' at ' + x + ', ' + z)
  }
  const line = [-4, -9, -2, -11, 0, -13, -4, -2, 0, -12]
  for (const [i, x] of line.slice(0, crew).entries()) deploy('turret', x, i < 6 ? 5.6 : 8.6)
  deploy('barricade', -9.5, -2)
  if (crew > 1) deploy('barricade', -3.5, -2)
  deploy('fountain', -10.5, 2.5)
  Object.assign(a, start)
  if (crew > 1) {
    const c = (s.cannon = newCannon({ x: -6.5, z: 5.6, yaw: 0 }))
    Object.assign(a, breech(c.parked))
    t.ok('a', 'e', {}, 0, 0)
    assert(c.shot)
  }
  const players = Object.values(s.players)
  for (const p of players) {
    p.hand = { kind: 'grenade', id: ++s.serial }
    p.pack = [
      { kind: 'grenade', id: ++s.serial },
      { kind: 'shotgun', id: ++s.serial },
      { kind: 'handJam', id: ++s.serial },
    ]
  }
  let heals = 0,
    drinks = 0
  const result = fight(t, 600, 0, () => {
    for (const p of players) {
      if (!p.hp) continue
      if (p.hp < tune.maxHealth && target(p, s)?.fountain) {
        const hp = p.hp
        t.send(p.id, 'e')
        if (p.hp > hp) drinks++
      }
      if (p.hp <= tune.maxHealth * (1 - tune.handJamHeal) && p.pack[2]?.kind === 'handJam') {
        t.send(p.id, 'equip', { qty: 3 })
        const hp = p.hp
        t.send(p.id, 'e')
        if (p.hp > hp) heals++
        t.send(p.id, 'equip', { qty: 3 })
      }
      if (!p.hand) {
        const slot = p.pack.findIndex(
          (item) => item?.kind === 'grenade' || item?.kind === 'shotgun',
        )
        if (slot >= 0) t.send(p.id, 'equip', { qty: slot + 1 })
      }
    }
    return 3
  })
  return { crew, days, heals, drinks, ...result, damage: result.initial - result.remaining }
}

const rows = campaignDays.flatMap((days) =>
  Array.from({ length: 10 }, (_, i) => armed(i + 1, days)),
)
const directory = process.env.EVIDENCE_DIR || '.work/evidence'
await mkdir(directory, { recursive: true })
await writeFile(join(directory, 'armed.json'), JSON.stringify(rows, null, 2) + '\n')
console.table(
  rows.map(({ crew, days, outcome, seconds, damage, turretShots, heals }) => ({
    crew,
    days,
    outcome,
    seconds,
    damage,
    turretShots,
    heals,
  })),
)
