import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { serialize } from 'node:v8'
import { packMotion, readMotion } from '../../src/coop/pose-wire.ts'

// Use the exact CBOR codec behind the installed Subduction extension. Its
// entry point only exports the broadcast API. Resolve this for WIRE runs.
export const codec = new URL(
  '../ephemeral.js',
  import.meta.resolve('@automerge/automerge-repo-subduction'),
)

export async function wire(room, folder) {
  const { encodeEphemeral, decodeEphemeral } = await import(codec)
  const handle = await room.repo.find(room.roomId)
  let rows
  handle.on('ephemeral-message', ({ originId, message }) => {
    if (rows && message.type === 'motion') rows.push([originId, message])
  })
  return {
    start() {
      rows = []
    },
    // Measure the two representations of the same traffic off the clock.
    // Keep the raw input locally for a separate Chromium CPU replay.
    stop(name) {
      const samples = rows
      rows = undefined
      if (folder) writeFileSync(folder + name + '.packets', serialize(samples))
      const players = new Set()
      const counts = { frames: samples.length, poses: 0, normal: 0, candidate: 0, packed: 0 }
      for (const [origin, packet] of samples) {
        const message = readMotion(packet)
        assert(message)
        if (packet.pose1) counts.packed++
        if (message.pose) {
          counts.poses++
          players.add(message.id)
        }
        const old = encodeEphemeral({ origin, message })
        counts.normal += old.byteLength
        const compact = encodeEphemeral({ origin, message: packMotion(message) })
        counts.candidate += compact.byteLength
        assert.deepEqual(readMotion(decodeEphemeral(compact).message), message)
      }
      return { ...counts, players: players.size }
    },
  }
}
