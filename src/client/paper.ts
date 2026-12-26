import { papers, type Finish } from '../game/items.ts'
import type { World } from '../game/world.ts'

const available = (s: World, finish: string): finish is Finish =>
  Object.hasOwn(papers, finish) && s.owned.includes(finish as Finish)

// The team shares the table and designs. Only the elf who picked the
// paper should use it again. The same seat can reconnect after a reload.
export function paperPreference(
  storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => sessionStorage,
) {
  let key = ''
  let current: Finish = 'basic'
  function choose(s: World, finish: string) {
    if (!available(s, finish)) return false
    current = finish
    try {
      storage().setItem(key, current)
    } catch {
      // Keep the choice in memory when browser storage is unavailable.
    }
    return true
  }
  function update(s: World, id: string) {
    const next = 'workshop-paper:' + id
    if (key !== next) {
      key = next
      current = 'basic'
      try {
        const saved = storage().getItem(key)
        if (saved && available(s, saved)) current = saved
        else if (saved) choose(s, 'basic')
      } catch {
        // A fresh seat starts with plain paper.
      }
    }
    // Replays can reuse the same seat but start with the original designs.
    if (!s.owned.includes(current)) choose(s, 'basic')
  }
  return {
    update,
    choose,
    get current() {
      return current
    },
  }
}
