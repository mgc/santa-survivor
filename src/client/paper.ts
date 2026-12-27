import { papers, type Finish } from '../game/items.ts'
import { latestPaper } from '../game/designs.ts'
import type { World } from '../game/world.ts'

const available = (s: World, finish: string): finish is Finish =>
  Object.hasOwn(papers, finish) && s.owned.includes(finish as Finish)

// Each unlock switches everyone's default. A manual choice lasts until
// the next paper upgrade, including across a reconnect.
export function paperPreference(
  storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => sessionStorage,
) {
  let key = ''
  let current: Finish = 'basic'
  let unlocked: Finish = 'basic'
  function choose(s: World, finish: string) {
    if (!available(s, finish)) return false
    current = finish
    try {
      storage().setItem(key, unlocked + '/' + current)
    } catch {
      // Keep the choice in memory when browser storage is unavailable.
    }
    return true
  }
  function update(s: World, id: string) {
    const next = 'workshop-paper:' + id
    const latest = latestPaper(s)
    if (key !== next) {
      key = next
      current = unlocked = latest
      try {
        const [when, saved] = storage().getItem(key)?.split('/') ?? []
        if (when === latest && saved && available(s, saved)) current = saved
      } catch {
        // A fresh seat always starts with the team's latest paper.
      }
    }
    if (unlocked !== latest || !s.owned.includes(current)) {
      unlocked = latest
      choose(s, latest)
    }
  }
  return {
    update,
    choose,
    get current() {
      return current
    },
  }
}
