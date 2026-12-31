// Only the layout is public. A shared map never reveals or changes the
// coordinator's private sequence of orders and encounters.
export function isMapSeed(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffff_ffff
}

export function randomMapSeed(previous?: number) {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  return seed === previous ? (seed + 1) >>> 0 : seed
}

export function requestedMapSeed(params: URLSearchParams) {
  const value = params.get('seed')
  if (value && /^\d+$/.test(value) && isMapSeed(Number(value))) return Number(value)
  if (params.has('random')) return randomMapSeed()
}
