// Freeze the character lab's blink for Blender. Keep the same topology,
// facial strokes and per-seat paint as the in-game heads.
import { writeFile } from 'node:fs/promises'
import { center, forward } from '../src/faces/geometry.ts'
import { features, sculpt, targets } from '../src/faces/head.ts'
import { compact } from '../src/faces/light.ts'
import { names } from '../src/game/player.ts'

const heads = names.map((_, seat) => {
  const { geometry, apply } = compact(sculpt(seat))
  apply(
    features.map(() => 0),
    targets.map((name) => Number(name === 'Blink')),
  )
  // The original figures face -Z. Put the origin at the nightcap's pivot.
  geometry.translate(0, -center, forward).scale(-1.18, 1.18, -1.18)
  return {
    positions: [...geometry.attributes.position.array],
    colors: [...geometry.attributes.color.array],
    indices: [...geometry.index.array],
  }
})
await writeFile('.work/sleepers.json', JSON.stringify(heads))
