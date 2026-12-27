import * as T from 'three'
import type { sculpt } from './head.ts'

// The expression mixer reuses its arrays. Keep a small independent copy
// so a steady pose (even with the neck in motion) needs no buffer writes.
function changed(previous: number[], values: number[]) {
  let dirty = false
  for (let i = 0; i < values.length; i++) {
    if (previous[i] === values[i]) continue
    previous[i] = values[i]
    dirty = true
  }
  return dirty
}

// At game distance there are few enough moving vertices to blend just
// those on the CPU. Share one draw with the much larger static hair and
// skull, and upload only the changing prefix of the position/normal buffers.
export function compact({ head, moving, eyes }: ReturnType<typeof sculpt>) {
  const geometry = new T.BufferGeometry()
  const parts = [eyes, moving, head]
  const n = (part: T.BufferGeometry) => part.attributes.position.count
  const lids = 3 * n(eyes)
  const live = lids + 3 * n(moving)
  const expression = Array(moving.morphAttributes.position!.length).fill(0)
  const look = Array(eyes.morphAttributes.position!.length).fill(0)
  const count = live + 3 * n(head)
  const indices = []
  let start = 0
  for (const part of parts) {
    for (const i of part.index!.array) indices.push(start + i)
    start += n(part)
  }
  geometry.setIndex(indices)
  for (const key of ['color', 'position', 'normal']) {
    const dest = new T.BufferAttribute(new Float32Array(count), 3)
    let at = 0
    for (const part of parts) {
      const array = part.attributes[key].array
      dest.array.set(array, at)
      at += array.length
    }
    if (key !== 'color') dest.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(key, dest)
  }
  geometry.computeBoundingSphere()
  geometry.boundingSphere!.radius += 0.16
  function blend(
    key: 'position' | 'normal',
    part: T.BufferGeometry,
    weights: number[],
    offset: number,
  ) {
    const dest = geometry.attributes[key].array
    const src = part.attributes[key].array
    dest.set(src, offset)
    for (let k = 0; k < weights.length; k++) {
      if (!weights[k]) continue
      const delta = part.morphAttributes[key]![k].array
      for (let i = 0; i < src.length; i++) dest[offset + i] += weights[k] * delta[i]
    }
  }
  return {
    geometry,
    apply(pose: number[], gaze: number[]) {
      const faceMoved = changed(expression, pose)
      const eyesMoved = changed(look, gaze)
      if (!faceMoved && !eyesMoved) return
      for (const key of ['position', 'normal'] as const) {
        if (eyesMoved) blend(key, eyes, gaze, 0)
        if (faceMoved) blend(key, moving, pose, lids)
        const attr = geometry.attributes[key] as T.BufferAttribute
        // A culled elf can already have unsubmitted edits. Include them
        // in the next upload even if this frame only changed a blink.
        const count = faceMoved || attr.updateRanges.length ? live : lids
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, count)
        attr.needsUpdate = true
      }
    },
  }
}
