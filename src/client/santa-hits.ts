import { Vector3, type Camera } from 'three'
import { elevation } from '../game/terrain.ts'
import type { Flash, World } from '../game/world.ts'

// Compress the scale so a snowball is legible and a cannon hit still
// leaves room to see the fight. Preserve half points from boosted hits.
export function hitSize(damage: number) {
  return 18 + 2.75 * Math.log2(1 + damage) ** 1.38
}

export function santaHits(camera: Camera, layer: HTMLElement) {
  const active = new Map<number, { node: HTMLElement; slot: number; hit: Flash }>()
  const point = new Vector3()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const lifetime = 700
  let round: number | undefined
  return (s: World, now: number, visible: boolean) => {
    if (round !== s.round) {
      active.clear()
      layer.replaceChildren()
      round = s.round
    }
    if (visible) {
      for (const f of s.flashes) {
        // An arrow also has a separate impact for the shooter's crosshair.
        if (f.enemyKind !== 'santa' || !f.damage || f.kind === 'arrowHit') continue
        if (now < f.at || now - f.at >= lifetime || active.has(f.id)) continue
        let slot = 0
        const taken = new Set(Array.from(active.values(), (v) => v.slot))
        while (taken.has(slot)) slot++
        const node = document.createElement('b')
        node.textContent = '−' + f.damage
        node.classList.toggle('heavy', f.damage >= 50)
        layer.append(node)
        active.set(f.id, { node, slot, hit: f })
      }
    }
    for (const [id, { node, slot, hit }] of active) {
      const t = (now - hit.at) / lifetime
      if (!visible || t >= 1 || t < 0) {
        node.remove()
        active.delete(id)
        continue
      }
      // Anchor at the impact in world space. Pairs of hits flank the face
      // on opposite sides, with a higher row for simultaneous volleys.
      point.set(hit.x, elevation(hit.x, hit.z) + 3.54, hit.z).project(camera)
      node.hidden = Math.abs(point.x) > 1 || Math.abs(point.z) > 1 || Math.abs(point.y) > 1.1
      if (node.hidden) continue
      const unit = Math.max(0.8, innerHeight / 1080)
      const side = slot % 2 ? -1 : 1
      const rise = reduced.matches ? 0 : 1 - (1 - t) ** 2
      const pop = reduced.matches ? 1 : 1 + 0.16 * Math.sin(Math.PI * Math.min(1, t * 3.5))
      const x = ((point.x + 1) * innerWidth) / 2 + side * unit * (73 + 23 * rise)
      const y = ((1 - point.y) * innerHeight) / 2 - unit * (56 * rise + 64 * Math.floor(slot / 2))
      node.style.fontSize = hitSize(hit.damage!) * unit + 'px'
      node.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${pop})`
      node.style.opacity = String(Math.min(1, (1 - t) * 4))
    }
  }
}
