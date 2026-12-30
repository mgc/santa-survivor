// Run node scripts/app-icons.mjs to refresh the icons.
// Crop the original Smirk panel, leaving its label and the dividers out.
import sharp from 'sharp'

const sheet = 'evidence/characters/expressions.jpg'
// Give the eyes and smile more pixels in a tab and sharpen after downsampling.
for (const size of [16, 32]) {
  await sharp(sheet)
    .extract({ left: 227, top: 229, width: 184, height: 184 })
    .resize(size)
    .sharpen({ sigma: 0.7, m1: 1, m2: size === 16 ? 2.5 : 1.2, y2: 24, y3: 40 })
    .png()
    .toFile('public/smirk-' + size + '.png')
}

const face = { left: 194, top: 191, width: 268, height: 268 }
const maskable = { left: 163, top: 152, width: 344, height: 344 }
for (const [name, size, crop] of [
  ['apple-touch-icon', 180, face],
  ['icon-192', 192, face],
  ['icon-512', 512, face],
  ['icon-maskable', 512, maskable],
]) {
  await sharp(sheet).extract(crop).resize(size).png().toFile('public/' + name + '.png')
}
