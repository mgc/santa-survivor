// Short, static lists for repeated point samples while building the world.
// The 256-cell row covers the entire footprint even at two-metre spacing.
export function sceneryIndex<T>(side: number) {
  const bins = new Map<number, T[]>()
  const empty: T[] = []
  return {
    clear: () => bins.clear(),
    add(value: T, x: number, z: number, w: number, d: number) {
      for (let i = Math.floor((x - w) / side); i <= (x + w) / side; i++)
        for (let j = Math.floor((z - d) / side); j <= (z + d) / side; j++) {
          const key = i + j * 256
          if (!bins.has(key)) bins.set(key, [])
          bins.get(key)!.push(value)
        }
    },
    at(x: number, z: number) {
      return bins.get(Math.floor(x / side) + Math.floor(z / side) * 256) ?? empty
    },
  }
}
