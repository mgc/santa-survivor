// Frame numbers include the 60 warm-up steps in the production replay.
export const poses = {
  150: 'Wind-up',
  172: 'Swipe',
  240: 'Stomp',
  259: 'Landing',
  308: 'Coal raised',
  319: 'Release',
  329: 'Flight',
  340: 'Impact',
}

// The attack may already be over in the authoritative snapshot. Replay
// the lead-in on both renderers so the wrist, coat, tongue and light can
// finish their motion. The scenery and stationary player stay shared.
export function remember(history, world) {
  if (history.length === 30) history.shift()
  const { enemies, flashes } = world
  history.push({ ...world, ...structuredClone({ enemies, flashes }) })
}

export function seek(world, duel, frame, aim) {
  const start = world.now + 800
  const remaining = world.deadline - world.now
  const history = []
  // The replay shows its first snapshot at step one, then advances the
  // 30 Hz encounter on alternate steps. The renderer runs at 60 Hz.
  for (let n = 1; n <= frame; n++) {
    world.now = start + ((n - 1) * 1000) / 60
    world.deadline = world.now + remaining
    duel.update()
    aim()
    if (frame - n < 30) remember(history, world)
  }
  return history
}
