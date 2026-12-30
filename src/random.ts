export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

// SplitMix32 gives independent first draws even for consecutive campaign seeds.
export function splitMix(seed: number) {
  return () => {
    seed = (seed + 0x9e3779b9) >>> 0
    let n = seed
    n = Math.imul(n ^ (n >>> 16), 0x21f0aaad)
    n = Math.imul(n ^ (n >>> 15), 0x735a2d97)
    return ((n ^ (n >>> 15)) >>> 0) / 0x100000000
  }
}
