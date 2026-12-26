import { icon, type Icon } from './icons.ts'
import { tallyCues } from './tally-timing.ts'

// Painted corners of the shipment ledger. Both sprigs share the cut of
// the needles, the ribbon and the glass berries.
const bough = `<path d="M8 7Q51 38 134 19" stroke="#b2bd78" stroke-width="1.6" fill="none"/>
  <path d="M19 13Q42 5 64 10Q41 21 19 13M32 18Q64 12 80 17Q58 25 32 18M51 23Q87 12 103 15Q79 26 51 23
           M74 24Q107 14 122 16Q99 27 74 24M98 25L145 16Q137 25 98 25" fill="#347969"/>
  <path d="M18 13Q32 34 55 40L26 15Q45 36 77 39L40 20Q67 37 96 36L57 24Q83 33 119 32L85 24L137 28
           Q116 22 95 24Q49 26 18 13" fill="#1f5d55"/>
  <path d="M25 15L47 30M39 19L64 32M52 22L84 32M62 23L104 30M75 24L112 17M30 16L56 11"
        stroke="#a8e2ba" opacity=".68"/>`
export const sprig = `<svg aria-hidden="true" class="sprig" viewBox="0 0 150 106">
  ${bough}<g transform="rotate(76 8 8) scale(.69)">${bough}</g>
  <path d="M9 10Q53 60 125 51M10 12Q42 65 65 77" fill="none" stroke="#ffdc89" opacity=".54"/>
  <g fill="url(#enamel-ruby)" stroke="#501c19">
    <circle cx="34" cy="34" r="8"/><circle cx="21" cy="25" r="7"/><circle cx="22" cy="39" r="6"/>
  </g>
  <g fill="#ffe9b3"><circle cx="32" cy="31" r="1.7"/><circle cx="19" cy="22" r="1.4"/><circle cx="20" cy="37" r="1.2"/></g>
  <use href="#stamp-star" transform="translate(49 47) scale(.77)"/>
  <use href="#stamp-star" transform="translate(111 43) scale(.44)"/>
  <circle cx="33" cy="69" r="1.8" fill="#ffdfa1"/>
  <circle cx="85" cy="50" r="2" fill="#ffdfa1"/>
</svg>`

const wing = `<g class="wing" stroke="#bf7b36" fill="#ffedb9" stroke-width="1.2">
  <path d="M60 45Q42 58 26 40L38 39Q22 39 15 25L25 26Q14 23 8 8Q19 16 39 17Q59 18 60 45Z"/>
  <path d="M23 19Q49 25 58 42M30 30Q44 31 54 42M39 38L54 44" fill="none"/>
</g>`
export const letter = `<svg class="letter" aria-hidden="true" viewBox="0 0 164 69">
  ${wing}<g transform="translate(164 0) scale(-1 1)">${wing}</g>
  <g stroke="#864217" stroke-width="1.2" stroke-linejoin="round">
    <rect x="53" y="20" width="58" height="39" rx="3" fill="#efbd7a"/>
    <path d="M54 58L82 33L110 58Z" fill="#ffe4a1"/>
    <path d="M54 21H110L82 43Z" fill="#fff5cb"/>
    <circle cx="82" cy="41" r="8.7" fill="url(#enamel-ruby)"/>
  </g>
  <use href="#stamp-flake" color="#ffdd95" transform="translate(76 35) scale(.38)"/>
  <use href="#stamp-star" transform="translate(28 48) scale(.45)"/>
  <use href="#stamp-star" transform="translate(126 48) scale(.31)"/>
</svg>`

// Separate the hinge, glowing mouth and token so the lid can overshoot
// while the star rises from inside the paper, clear of the front panel.
export function gift(id: Icon, paper: string) {
  return `<div class="surprise" aria-hidden="true">
    <svg viewBox="0 0 110 110" fill="url(#enamel-${paper})" stroke-linejoin="round">
      <ellipse cx="55" cy="104" rx="45" ry="5" fill="#020b17" opacity=".6"/>
      <path d="M22 66L29 58H81L88 66L85 104H25Z" stroke="#101929" stroke-width="2.6"/>
      <path d="M25 66L31 60H79L85 66Z" fill="#49292a"/>
      <path class="shine" d="M25 66L31 60H79L85 66Z" fill="#fff8b2"/>
      <path d="M23 66H87L84 103H26Z" stroke="#ffd799" stroke-width="1.3"/>
      <path d="M26 103L24 67H86L77 75H31Z" fill="#fff9e1" opacity=".21"/>
      <path d="M77 75L86 67L84 103H26L76 98Z" fill="#12122a" opacity=".29"/>
      <path d="M33 76H76V95H33Z" fill="none" stroke="#ffefb2" stroke-dasharray="2 2" opacity=".64"/>
      <path d="M48 66H62V104H48Z" fill="url(#enamel-gold)" stroke="#7e4018"/>
      <path d="M50 68V101M25 67H85" fill="none" stroke="#fff7c4" stroke-width="2"/>
      <path d="M38 79L40 84L44 85L40 87L38 92L36 87L32 85L36 84Z
               M71 79L73 84L77 85L73 87L71 92L69 87L65 85L69 84Z" fill="#fff3b9"/>
      <g class="lid" stroke="#321d28" stroke-width="1.7">
        <path d="M18 55L27 48H83L92 55V70H18Z"/>
        <path d="M19 55H91V69H19Z" stroke="#ffdd96" stroke-width="1.2"/>
        <path d="M47 49H63V69H47Z" fill="url(#enamel-gold)"/>
        <path d="M21 57H89" stroke="#fff2b1" opacity=".87" fill="none"/>
        <path d="M55 50Q37 21 30 34Q21 52 55 53Q89 52 80 34Q73 21 55 50Z" fill="url(#enamel-gold)"/>
        <path d="M50 49Q31 33 32 42Q33 48 50 49M60 49Q79 33 78 42Q77 48 60 49" fill="#a04d16" stroke="none"/>
        <path d="M52 51L42 63L40 58L33 59L45 49M58 51L68 63L70 58L77 59L65 49" fill="url(#enamel-gold)"/>
        <circle cx="55" cy="50" r="7" fill="url(#enamel-gold)"/>
      </g>
    </svg>
    <span>${icon(id)}</span>
  </div>`
}

// A small transparent strip behind the prizes. Compute from absolute room
// time, including when the player rejoins partway through a collection.
// There is no independent animation loop or accumulating particle list.
export function spell(canvas: HTMLCanvasElement, parcels: { at: number; points: number }[]) {
  const c = canvas.getContext('2d')
  if (!c) return
  canvas.width = 960
  canvas.height = 384
  const gold = '#ffda83',
    mint = '#88ffed'
  const sweep = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(t, 1)))
  function spark(x: number, y: number, r: number, tint: string) {
    if (r < 0.32 || !c) return
    c.fillStyle = tint
    c.beginPath()
    c.moveTo(x, y - r * 1.4)
    c.lineTo(x + r * 0.26, y - r * 0.25)
    c.lineTo(x + r, y)
    c.lineTo(x + r * 0.26, y + r * 0.25)
    c.lineTo(x, y + r * 1.4)
    c.lineTo(x - r * 0.26, y + r * 0.25)
    c.lineTo(x - r, y)
    c.lineTo(x - r * 0.26, y - r * 0.25)
    c.fill()
  }
  function burst(x: number, y: number, t: number, power: number, tint: string) {
    if (t <= 0 || t >= 1) return
    for (let k = 0; k < 23; k++) {
      const a = k * 2.4 + t * 0.2
      const d = (21 + ((k * 19) % 47)) * power * (1 - (1 - t) ** 3)
      const r = (k % 3 ? 4 : 10) * power * Math.sin(t * Math.PI)
      spark(
        x + Math.sin(a) * d,
        y + Math.cos(a) * d * 0.91 - 60 * t + 31 * t * t,
        r,
        k % 4 ? tint : '#fffde0',
      )
    }
  }
  c.globalCompositeOperation = 'lighter'
  return (age: number) => {
    c.clearRect(0, 0, 960, 384)
    for (const [i, gift] of parcels.entries()) {
      const x = (i + 0.5) * (960 / parcels.length)
      const tint = i % 2 ? mint : gold
      burst(x, 96, (age - gift.at) / 750, gift.points ? 1.53 : 0.8, tint)
      if (!gift.points) continue
      // Slip between the labels, then glide along the brass divider.
      // Every trail reaches its centre on the total's downbeat.
      const lane = x + (x < 480 ? 1 : -1) * (480 / parcels.length - 10)
      const start = gift.at + 175
      for (let k = 0; k < 38; k++) {
        const t = (age - start) / (tallyCues.total - start) - k * 0.009
        if (t <= 0 || t >= 1) continue
        const turn = Math.sin(t * Math.PI)
        const X =
          parcels.length === 1
            ? x + 155 * turn
            : x + (lane - x) * sweep(t / 0.45) + (480 - lane) * sweep((t - 0.64) / 0.36)
        const Y = 67 + 190 * sweep(t) - 19 * Math.sin(2 * Math.PI * t)
        if (!k) {
          const halo = c.createRadialGradient(X, Y, 0, X, Y, 41)
          halo.addColorStop(0, tint + '96')
          halo.addColorStop(1, tint + '00')
          c.fillStyle = halo
          c.fillRect(X - 41, Y - 41, 82, 82)
        }
        spark(X, Y, (k ? 5 : 17) * (1 - k / 38), k ? tint : '#fffbe3')
        if (k % 5 === 1) spark(X + Math.sin(k) * 12, Y + k * 0.52, 4.6 * turn, tint)
      }
    }
    burst(480, 282, (age - tallyCues.total) / 1010, 1.68, gold)
  }
}
