import * as A from '@automerge/automerge'
import { createDoc, type GameDoc, Projection } from '../src/coop/state.ts'
import { Shift } from '../src/game/shift.ts'

// Send durable changes through a real Automerge document. A fresh reader
// must be able to reconstruct the room without earlier motion messages.
export function replica(game: Shift) {
  const out = new Projection(),
    incoming = new Projection()
  const copy = new Shift(42, game.s.mapSeed)
  copy.coordinator = false
  let commits = 0
  let doc = A.from(createDoc(game, 'a'))
  out.remember(game)
  incoming.read(copy, doc, game.s.now, true)
  function sync() {
    const edits = out.changes(game)
    if (edits.length) {
      commits++
      doc = A.change(doc, (d) => {
        for (const edit of edits) edit(d)
      })
      incoming.read(copy, doc, game.s.now)
    }
    return copy.s
  }
  function join() {
    const guest = new Shift(42, game.s.mapSeed)
    new Projection().read(guest, A.load<GameDoc>(A.save(doc)), game.s.now, true)
    return guest.s
  }
  return {
    sync,
    join,
    get commits() {
      return commits
    },
  }
}
