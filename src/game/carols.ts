// The musician deals one tune per press. The pose carries that choice to
// listeners and prediction replays it without consuming any simulation RNG.
export const carols = ['recorder', 'recorder-king', 'recorder-nowell'] as const
export type Carol = (typeof carols)[number]

export function shuffleCarols(random = Math.random) {
  const remaining: Carol[] = []
  let last: Carol | undefined
  return () => {
    if (!remaining.length) remaining.push(...carols)
    const choices = remaining.filter((song) => song !== last)
    last = choices[Math.floor(random() * choices.length)]
    remaining.splice(remaining.indexOf(last), 1)
    return last
  }
}
