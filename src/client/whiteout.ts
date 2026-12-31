import { random } from '../random.ts'

// Small repeating tiles keep blowing snow moving on the compositor even
// while the main thread builds the landscape and warms up the shaders.
export function snowCurtain(veil: HTMLElement) {
  const roll = random(247)
  const tile = document.createElement('canvas')
  const ctx = tile.getContext('2d')!
  for (const near of [false, true]) {
    const layer = near ? '--near' : '--far'
    tile.width = near ? 837 : 391
    tile.height = near ? 594 : 437
    ctx.fillStyle = '#f4fbff'
    for (let i = 0; i < (near ? 373 : 788); i++) {
      const r = (near ? 2.7 : 1.4) * (0.4 + roll() ** 2)
      const x = roll() * tile.width
      const y = roll() * tile.height
      ctx.globalAlpha = 0.22 + roll() * (near ? 0.59 : 0.47)
      ctx.beginPath()
      const tilt = -Math.atan2(tile.height, tile.width) + (roll() - 0.5) * 0.48
      ctx.ellipse(x, y, r * (near ? 1.4 + roll() : 1.15), r, tilt, 0, Math.PI * 2)
      ctx.fill()
    }
    veil.style.setProperty(layer, 'url(' + tile.toDataURL() + ')')
    veil.style.setProperty(layer + '-x', tile.width + 'px')
    veil.style.setProperty(layer + '-y', tile.height + 'px')
  }
  return veil
}
