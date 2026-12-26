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
    <linearGradient id="bell"><stop stop-color="#9a4a1c"/><stop offset=".14" stop-color="#e88521"/><stop offset=".37" stop-color="#ffed8c"/><stop offset=".5" stop-color="#ffd547"/><stop offset=".81" stop-color="#be5d15"/><stop offset="1" stop-color="#ffe689"/></linearGradient>
    <linearGradient id="red" x2=".45" y2="1"><stop stop-color="#ff5845"/><stop offset=".56" stop-color="#c9282a"/><stop offset="1" stop-color="#6c1420"/></linearGradient>
    <linearGradient id="leaf" x2="0" y2="1"><stop stop-color="#90c479"/><stop offset=".58" stop-color="#287665"/><stop offset="1" stop-color="#095045"/></linearGradient>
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
// A split horn over a jingle bell. Fine bands remain legible at mobile size.
const crest =
  pair(`
    <path d="M931 294 Q872 283 858 227 Q842 177 890 141 Q868 193 902 211 Q915 220 955 222Z" fill="#301c20" stroke="#091520" stroke-width="13"/>
    <path d="M931 294 Q872 283 858 227 Q842 177 890 141 Q868 193 902 211 Q915 220 955 222Z" fill="none" stroke="url(#metal)" stroke-width="4"/>
    <path d="M868 249Q886 228 909 217M887 275Q903 241 925 222M857 219Q871 208 890 205M856 198L882 190M862 174L882 174" stroke="#c69058" stroke-width="4" fill="none"/>
    <path d="M891 289 Q835 243 771 273 Q764 284 739 270 L702 257 Q741 304 801 293 Q809 310 891 289" fill="url(#leaf)" stroke="#e3b76b" stroke-width="3"/>
    <path d="M865 288Q765 271 692 280L614 288M736 268L599 284M856 304L771 313" fill="none" stroke="#f4d383" stroke-width="3"/>
    <circle cx="873" cy="283" r="17" fill="url(#red)" stroke="#edbd72" stroke-width="3"/>
    <circle cx="866" cy="276" r="4" fill="#fff6ce"/>
    <path d="M951 235L908 246L887 328L917 310L932 343L969 241Z" fill="url(#red)" stroke="#f5c45e" stroke-width="4"/>
    <path d="M965 251Q930 185 894 208Q892 229 904 246Q917 258 961 256Z" fill="url(#red)" stroke="#f5c45e" stroke-width="4"/>
  `) +
  `
    <g transform="rotate(-9 960 310)" stroke-linejoin="round">
      <circle cx="960" cy="253" r="14" fill="url(#red)" stroke="#f7b541" stroke-width="4"/>
      <circle cx="960" cy="332" r="14" fill="url(#bell)" stroke="#4e2717" stroke-width="4"/>
      <path d="M913 327Q925 317 925 292Q927 261 960 261Q993 261 995 292Q995 317 1007 327Z" stroke="#402319" stroke-width="4" fill="url(#bell)"/>
      <path d="M925 302H995" stroke="#a85519" stroke-width="4"/>
      <path d="M915 325Q960 319 1005 325" fill="none" stroke="#ffe896" stroke-width="11" stroke-linecap="round"/>
      <path d="M928 298Q931 269 955 265" fill="none" stroke="#fff7d4" stroke-width="4"/>
    </g>`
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
      ${crest}
      ${heading('SANTA', 520, 209, 25, 'snow')}
      ${heading('SURVIVOR', 730, 212, 4, 'metal')}
      ${banner}
      ${line('CO-OP FOR 2–6 PLAYERS', 882, 37)}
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
export async function plates(folder) {
  const entries = {
    title: titlePlate(),
    gleam: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><defs>
        <radialGradient id="light"><stop stop-color="#fffef4" /><stop offset=".28" stop-color="#ffdeb0" stop-opacity=".43"/><stop offset="1" stop-color="#ffbe32" stop-opacity="0"/></radialGradient>
        </defs><circle cx="120" cy="120" r="116" fill="url(#light)"/><g transform="rotate(16 120 120)">${star(120, 120, 81)}</g>
        <g transform="rotate(61 120 120)">${star(120, 120, 41)}</g></svg>`),
    list: subtitle('Five days to fill his list.', 'DECEMBER 20'),
    debt: subtitle('Miss a single gift…', 'DECEMBER 24'),
    santa: subtitle('He collects in person.', 'CHRISTMAS EVE'),
  }
  for (const [name, svg] of Object.entries(entries))
    await sharp(svg)
      .png()
      .toFile(join(folder, name + '.png'))
}
