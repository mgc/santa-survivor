import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { join } from 'node:path'
// Drawn in the same gold leaf and blue-black inks as the loading plaque.
// These plates are composited over live, moving snow in the final cut.
const W = 1920,
  H = 1080
const snow = (x, y, r, colour = '#ffda86') =>
  `<g transform="translate(${x} ${y}) scale(${r / 36})" fill="none" stroke="${colour}" stroke-linejoin="round" stroke-linecap="round" stroke-width="3">${Array.from(
    { length: 6 },
    (_, i) =>
      `<path transform="rotate(${i * 60})" d="M0 0V-34 M-9 -28 L0 -19 L9 -28 M-6 -16L0 -10L6 -16"/>`,
  ).join('')}<path d="M0 4 L4 0L0 -4L-4 0Z" fill="#fffbe7"/></g>`
function star(x, y, s) {
  return `<path transform="translate(${x} ${y}) scale(${s / 50})" d="M0 -50 Q3 -3 39 0 Q3 4 0 50 Q-4 4 -39 0 Q-4 -3 0 -50" fill="#fff2c9"/>`
}
const pair = (art) => `<g>${art}</g><g transform="translate(1920 0) scale(-1 1)">${art}</g>`
const base = `<defs>
    <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#fffdec"/><stop offset=".34" stop-color="#ffefb8"/>
      <stop offset=".59" stop-color="#f3be62"/><stop offset=".84" stop-color="#ffc756"/><stop offset="1" stop-color="#fff0b0"/>
    </linearGradient>
    <linearGradient id="snow" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#ffffff"/><stop offset=".59" stop-color="#fff9db"/><stop offset="1" stop-color="#f2c788"/>
    </linearGradient>
    <radialGradient id="halo" cx=".5" cy=".5" r=".49"><stop stop-color="#031524" stop-opacity=".98"/><stop offset=".47" stop-color="#031829" stop-opacity=".93"/><stop offset=".76" stop-color="#081529" stop-opacity=".67"/><stop offset="1" stop-color="#02121f" stop-opacity="0"/></radialGradient>
    <linearGradient id="mist" x2="0" y2="1"><stop stop-color="#030f21" stop-opacity="0"/><stop offset=".65" stop-color="#021421" stop-opacity=".78"/><stop offset="1" stop-color="#031523" stop-opacity=".81"/></linearGradient>
    </defs>`
function heading(word, baseline, size, spacing, fill) {
  const letters = (style, y = 0) =>
    `<text font-family="C059,DejaVu Serif" font-size="${size}" font-weight="bold" letter-spacing="${spacing}" text-anchor="middle" x="960" y="${baseline + y}" ${style}>${word}</text>`
  return `<g stroke-linejoin="round">
      ${letters('fill="#021421" stroke="#021421" stroke-width="23"', 11)}
      ${letters('fill="#1c1313" stroke="#e9b160" stroke-width="10"', 7)}
      ${letters('fill="#7a381c" stroke="#4d2011" stroke-width="8"', 6)}
      ${letters('fill="#9c5828" stroke="#622903" stroke-width="4"', 3)}
      ${letters('fill="url(#' + fill + ')" stroke="#ffedb9" stroke-width="2.4"')}</g>`
}
const banner =
  pair(
    `<path d="M338 790L862 790L889 777L914 790L888 801L862 790Z" fill="#eca54c" stroke="#ffdc7c" stroke-width="3"/><path d="M361 782L691 783L647 777Z" fill="#fff3b2"/>`,
  ) + snow(960, 790, 33)
const line = (copy, y, sz, spacing = 9) =>
  `<text x="960" y="${y}" font-family="DejaVu Sans" fill="#ffebba" font-size="${sz}" font-weight="bold" letter-spacing="${spacing}" text-anchor="middle">${copy}</text>`
function wrap(art) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${base}${art}</svg>`,
  )
}
function titlePlate() {
  return wrap(`
      <rect width="1920" height="1080" fill="#071023" opacity=".21"/>
      <ellipse cx="960" cy="525" rx="1130" ry="740" fill="url(#halo)"/>
      ${heading('SANTA', 520, 209, 25, 'snow')}
      ${heading('SURVIVOR', 730, 212, 4, 'metal')}
      ${banner}
      ${line('CO-OP FRIENDSLOP FOR 2-10', 873, 34, 5)}
      ${line('https://santa.horse', 956, 66, 1)}
      ${pair(star(476, 437, 29) + star(424, 439, 9) + star(384, 432, 4))}
    `)
}

function subtitle(text, day) {
  return wrap(`
      <rect y="614" width="1920" height="466" fill="url(#mist)"/>
      ${line(day, 902, 29, 7)}
      ${pair('<path d="M536 891L735 891" stroke="#efbe66" stroke-width="2"/>' + star(753, 891, 10))}
      <text font-family="C059,DejaVu Serif" x="960" y="987" font-size="77" text-anchor="middle" font-weight="bold" fill="#fff5de">${text}</text>
    `)
}
export async function plates(folder, extended = false, card) {
  const entries = {
    title: card || titlePlate(),
    gleam: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><defs>
        <radialGradient id="light"><stop stop-color="#fffef4" /><stop offset=".28" stop-color="#ffdeb0" stop-opacity=".43"/><stop offset="1" stop-color="#ffbe32" stop-opacity="0"/></radialGradient>
        </defs><circle cx="120" cy="120" r="116" fill="url(#light)"/><g transform="rotate(16 120 120)">${star(120, 120, 81)}</g>
        <g transform="rotate(61 120 120)">${star(120, 120, 41)}</g></svg>`),
    list: extended
      ? subtitle('Twelve days to fill his list.', 'DECEMBER 13')
      : subtitle('12 days to fill his list.', 'DECEMBER 13'),
    debt: subtitle('Miss a single gift…', 'DECEMBER 24'),
    santa: subtitle('He collects in person.', 'CHRISTMAS EVE'),
  }
  for (const [name, svg] of Object.entries(entries)) {
    const plate = sharp(svg)
    if (name === 'title' && card) {
      const { width, height } = await plate.metadata()
      const { isOpaque } = await plate.stats()
      if (width !== W || height !== H || !isOpaque)
        throw new Error('TRAILER_CARD must be an opaque 1920 × 1080 image')
    } else if (name === 'title') {
      const crest = readFileSync(new URL('./crest.webp', import.meta.url))
      plate.composite([{ input: crest, left: (W - 680) / 2, top: 77 }])
    }
    await plate.png().toFile(join(folder, name + '.png'))
  }
}
