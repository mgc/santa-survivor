// One step is the interval between opposite boots. Both the IK target
// and the footprint use the distance the avatar really covered, including
// remote interpolation, a heavy load, and the faster boots.
export const stepLength = (speed: number) => 0.536 + 0.089 * Math.min(7.3, speed)

export function bootPose(stride: number, advance: number, length: number, run: number) {
  const cycle = 2 * Math.PI
  const f = (stride / cycle) % 1
  // As speed increases the aerial phase grows instead of stretching the
  // shin beyond reach. A planted boot travels backwards one metre per
  // metre of forward motion until it lifts.
  const span = Math.min(0.409, 0.49 * length) * Math.min(1, run * 2.4)
  const stance = span / length
  const lift = Math.max(0, (f - stance) / (1 - stance))
  const air = Math.pow(Math.sin(lift * Math.PI), 1.43) * run
  const z = f < stance ? 2 * length * f - span : span * Math.cos(lift * Math.PI)
  const landed = run > 0.08 && f * cycle < advance
  return { z, air, landed }
}
