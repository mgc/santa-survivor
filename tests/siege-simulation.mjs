// Time the authoritative tick independently of rendering, network delivery
// and the input bot. Start every battle with 10 elves, the Hard minion cap
// and a full body history, then let the ordinary game rules run.
import assert from 'node:assert/strict'
import { spawnEnemy } from '../src/game/combat.ts'
import { Trial } from './simulation.ts'
import { fight } from './scripted-fight.ts'
import { equip } from './playthrough/siege.mjs'
import { populateSiege } from './siege-view.mjs'
import { save } from './driver.mjs'

function battle(seed) {
  const trial = new Trial(10, seed, 'hard', 12, 1)
  trial.siege()
  const s = trial.s
  equip(s, Object.values(s.players))
  const cap = populateSiege(s, 'limit')
  while (s.enemies.length <= cap) {
    const a = s.enemies.length * 2.4
    spawnEnemy(s, 'minion', { x: 11.2 * Math.cos(a), z: 3 + 8.9 * Math.sin(a) }, 300)
  }
  assert.equal(s.enemies.length, cap + 1)
  const step = trial.step.bind(trial)
  const samples = []
  trial.step = () => {
    const start = performance.now()
    step()
    const ms = performance.now() - start
    const minions = s.enemies.filter((e) => e.kind === 'minion' && e.hp > 0).length
    samples.push({ ms, minions, bodies: s.corpses.length })
  }
  fight(trial, 120)
  return samples
}

function summary(samples) {
  const times = samples.map((v) => v.ms).sort((a, b) => a - b)
  const at = (p) => +times[Math.ceil(p * times.length) - 1].toFixed(4)
  return { ticks: times.length, median: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) }
}

battle(552)
const runs = [553, 554, 555, 556].map(battle)
const ticks = runs.flat()
const crowded = ticks.filter((v) => v.minions >= 16)
assert(crowded.length)
console.table({ all: summary(ticks), crowded: summary(crowded) })
await save('siege-ticks', runs)
