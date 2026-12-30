// Time the motion codec inside a dedicated worker. Use the same decoded
// records in each direction. The receive test also exercises a fresh
// MotionStream in a minimal room, without stepping physics or rendering.
import { encodeEphemeral, decodeEphemeral } from 'motion-codec'
import { packMotion, readMotion } from '../../src/coop/pose-wire.ts'
import { MotionStream } from '../../src/coop/motion.ts'
import { Shift } from '../../src/game/shift.ts'

const cost = (label, group, reps, fn) => {
  const start = performance.now()
  let check = 0
  for (let i = 0; i < reps; i++) check += fn()
  const end = performance.now()
  if (!check) throw Error('no work')
  return { label, group, elapsed: end - start, check }
}
onmessage = async ({ data: { segment, rounds } }) => {
  const raw = new Uint8Array(await (await fetch('/' + segment + '.data')).arrayBuffer())
  const view = new DataView(raw.buffer)
  const records = []
  for (let offset = 0; offset < raw.length;) {
    const n = view.getUint32(offset, true)
    offset += 4
    records.push(decodeEphemeral(raw.slice(offset, offset + n)))
    offset += n
  }
  const light = records.map(({ origin, message }) =>
    encodeEphemeral({ origin, message: packMotion(message) }).slice(),
  )
  const full = records.map((record) => encodeEphemeral(record).slice())
  const ids = [...new Set(records.map((r) => r.message.id))]
  const host = records.find((r) => r.message.time !== undefined)?.message.id ?? ids[0]
  const game = new Shift(628)
  for (const id of ids) game.join(id, 100)
  game.coordinator = false
  game.localSeat = ids.at(-1)
  game.s.round = records[0].message.round
  const encodeFull = () => {
    let bytes = 0
    for (const v of records) bytes += encodeEphemeral(v).length
    return bytes
  }
  const encodeCompact = () => {
    let bytes = 0
    for (const v of records)
      bytes += encodeEphemeral({ origin: v.origin, message: packMotion(v.message) }).length
    return bytes
  }
  const decodeFull = () => {
    let tick = 0
    for (const b of full) tick += decodeEphemeral(b).message.tick
    return tick
  }
  const decodeCompact = () => {
    let tick = 0
    for (const b of light) tick += readMotion(decodeEphemeral(b).message).tick
    return tick
  }
  const apply = (arr, packed) => {
    const stream = new MotionStream()
    let tick = 0
    for (const b of arr) {
      const packet = decodeEphemeral(b).message
      const m = packed ? readMotion(packet) : packet
      stream.receive(game, m, host)
      tick += m.tick
    }
    return tick
  }
  const cases = [
    ['send', encodeFull, encodeCompact],
    ['read', decodeFull, decodeCompact],
    ['receive', () => apply(full, false), () => apply(light, true)],
  ]
  // Reverse the order each trial to distribute warmup and GC.
  const tests = []
  const reps = Math.max(1, Math.ceil(10000 / records.length))
  for (const [label, normal, compact] of cases) {
    for (let i = 0; i < 4; i++) {
      normal()
      compact()
    }
    for (let i = 0; i < rounds + 2; i++) {
      const group =
        i % 2 === 0
          ? [
              [0, normal],
              [1, compact],
            ]
          : [
              [1, compact],
              [0, normal],
            ]
      for (const [id, fn] of group) {
        const result = cost(label, id, reps, fn)
        if (i >= 2)
          tests.push({
            ...result,
            trial: i - 2,
            us: (1000 * result.elapsed) / (reps * records.length),
          })
      }
    }
  }
  postMessage({ tests, count: records.length, reps, segment, rounds })
}
