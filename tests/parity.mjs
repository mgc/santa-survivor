// Phase 1 only. Drive the built app through real clients and compare every
// server call with the prototype, using exactly the same input and timestamp.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { dirname } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { Shift } from '../src/game/shift.ts'

const tag = 'playable-prototype'
const folder = process.env.EVIDENCE_DIR ?? '.work/phase1'
process.env.EVIDENCE_DIR = folder
process.env.PORT ??= '4190'
await mkdir(folder, { recursive: true })
await mkdir('.work/prototype', { recursive: true })
for (const file of ['yard.ts', 'shift.ts']) {
  await writeFile('.work/prototype/' + file, execFileSync('git', ['show', tag + ':src/' + file]))
}
const { Shift: Original } = await import('../.work/prototype/shift.ts')

// Only translate the new data representation. Positions, velocities, timing,
// input acknowledgements, quantities, identities and outcomes must match exactly.
function legacyState({ machines, players, dropped, parked, ...world }) {
  const { stock, finish, output } = machines.mill
  const id = (toy) => {
    if (!toy) return 0
    assert.equal(toy.kind, 'car')
    return toy.id
  }
  return {
    ...world,
    finish,
    output: id(output),
    stock: [stock.wood, stock.berry],
    players: Object.fromEntries(
      Object.entries(players).map(([key, { toy, ...elf }]) => [key, { ...elf, car: id(toy) }]),
    ),
    dropped: dropped.map(({ toy, ...drop }) => ({ ...drop, id: id(toy) })),
    parked: parked.map(id),
  }
}

const mirrors = new WeakMap()
const calls = { join: 0, ready: 0, input: 0, press: 0, step: 0, leave: 0 }
const phases = new Set()
let failure
for (const key of Object.keys(calls)) {
  const current = Shift.prototype[key]
  Shift.prototype[key] = function (...args) {
    if (!mirrors.has(this)) mirrors.set(this, new Original())
    const reference = mirrors.get(this)
    const result = current.apply(this, args)
    if (!failure) {
      try {
        assert.deepEqual(result, reference[key](...args))
        assert.deepEqual(legacyState(this.s), reference.s)
        calls[key]++
        phases.add(this.s.phase)
      } catch (error) {
        // Store the first difference even if the room catches an exception.
        failure = error
        console.error('Mismatch on', key, calls, error)
      }
    }
    return result
  }
}

const browserEnv = { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH}` }
await import('../server.ts')
const run = spawn('bash', ['scripts/browser.sh'], { stdio: 'inherit', env: browserEnv })
const [code] = await once(run, 'exit')
if (failure) throw failure
assert.equal(code, 0)
assert.deepEqual(phases, new Set(['waiting', 'working', 'won', 'lost']))
assert(calls.step > 10_000)
const report = {
  benchmark: execFileSync('git', ['rev-parse', tag], { encoding: 'utf8' }).trim(),
  phases: [...phases],
  calls,
  compared: Object.values(calls).reduce((sum, n) => sum + n),
  differences: 0,
}
await writeFile(folder + '/parity.json', JSON.stringify(report, null, 2) + '\n')
console.log(report)
process.exit(0)
