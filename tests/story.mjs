// Assemble short, original-speed highlights of a full four-browser test.
// Only the two dividers are drawn here. All other footage is uncropped
// Playwright video with the audio from that same game page.
import { join } from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { edit } from './cuts.mjs'

const raw = process.env.FILM_DIR || '.work/recordings'
const { excerpt, exportFilm, include, scratch, cuts, play } = await edit(raw, 'christmas', [
  'red',
  'blue',
  'green',
  'gold',
])
assert.deepEqual(play.replay, ['vacation', 'defeat'])

async function card(title, question, top, chapter, duration) {
  const rays = Array.from(
    { length: 6 },
    (_, i) =>
      '<path transform="rotate(' +
      i * 60 +
      ')" d="M0 0V-35 M-9 -28L0 -19L9 -28 M-6 -16L0 -10L6 -16" />',
  ).join('')
  const svg = `<svg width="1280" height="720" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="bg" cx=".5" cy=".39" r=".69"><stop stop-color="#174456"/><stop offset="1" stop-color="#031420"/></radialGradient>
      <linearGradient id="rim" x2="1" y2=".21"><stop stop-color="#975738"/><stop offset=".32" stop-color="#ffdb8a"/><stop offset=".53" stop-color="#af673c"/><stop offset=".83" stop-color="#ffd884"/><stop offset="1" stop-color="#b0773c"/></linearGradient>
    </defs>
    <rect width="1280" height="720" fill="url(#bg)"/>
    <g fill="none" stroke="url(#rim)">
    <path d="M107 70H1173l32 32V618l-32 32H107l-32-32V102Z" stroke-width="3"/>
    <path d="M111 78H1169l28 28V614l-28 28H111l-28-28V106Z"/>
    </g>
    <g stroke="#ffcd78" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" transform="translate(640 185)">${rays}</g>
    <path d="M258 266H337M943 266H1022" stroke="#d9a969" stroke-width="1"/>
    <g fill="#fff2cd" font-family="DejaVu Serif" text-anchor="middle">
    <text y="273" x="640" font-size="18" font-family="DejaVu Sans" letter-spacing="4" font-weight="bold" fill="#f0c06a">${top}</text>
    <text y="372" x="640" font-size="68" font-weight="bold">${title}</text>
    <text y="446" x="640" font-size="29">${question}</text>
    <text y="550" x="640" font-family="DejaVu Sans" fill="#95c6c6" font-size="20">${chapter}</text>
    </g>
   </svg>`
  const file = join(scratch, 'card-' + cuts.length + '.png')
  await sharp(Buffer.from(svg)).png().toFile(file)
  include(
    [
      '-loop',
      '1',
      '-framerate',
      '25',
      '-i',
      file,
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo',
    ],
    { title },
    duration,
  )
}
await card(
  'One log left',
  'Red uses it to finish yesterday’s robot.',
  'SANTA SURVIVOR    ·    CHRISTMAS EVE',
  'Four-player test   /   86 seconds to the bell   /   Gameplay highlights',
  3.12,
)
excerpt('robot-last-log', -0.94, 2.88)
excerpt('robot-in-production', -2.33, 4.08)
excerpt('robot-chase-stones', -3.28, 4.16)
excerpt('robot-chase-trail', -1.32, 3.12)
excerpt('robot-chase-gate', -1.23, 1.96)
excerpt('robot-guard', -0.7, 1.6)
excerpt('robot-paid', -1.65, 2.56)
excerpt('robot-iron', -1.04, 3.52)
excerpt('robot-chute', -1.61, 2.36)
excerpt('robot-parcel', -2.4, 2.72)
excerpt('robot-flight-blue', -1.12, 3.2)
excerpt('robot-delivered', -3.86, 6.48)
excerpt('robot-beach', -1.22, 7.96)
await card(
  'Same log, new choice',
  'Red builds a barricade at the east gate.',
  'SANTA SURVIVOR    ·    CHRISTMAS EVE',
  'Same starting orders and supplies   /   A second run with the same four elves',
  3,
)
excerpt('barricade-crafted', -1.64, 3.12)
excerpt('barricade-ready', -1.92, 3.52)
excerpt('barricade-delivered', -1.98, 4.12)
excerpt('barricade-tally', -1.27, 2.2)
excerpt('barricade-contact', -1.54, 3.68)
excerpt('barricade-charge', -1.1, 2.84)
excerpt('barricade-attack', -0.42, 2.72)
excerpt('barricade-broken', -1.91, 3.44)
excerpt('barricade-last-hit', -2.35, 11.32)
await exportFilm(
  'christmas-eve',
  'Four independent Playwright recordings with the in-game sound from each active view. Two cuts from the same scenario as test:christmas. The two opening cards are editorial. Gameplay plays at recorded speed with 4 dB added for playback and a peak limiter.',
  4,
)
