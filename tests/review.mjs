import sharp from 'sharp'
import { access } from 'node:fs/promises'
const folder = (process.env.EVIDENCE_DIR || 'evidence') + '/'
const ref = process.argv[2]
async function sheet(files, w, cols, name) {
  const h = (w * 9) / 16
  const pics = await Promise.all(
    files.map(async (f, i) => ({
      input: await sharp(f).resize(w, h).png().toBuffer(),
      left: (i % cols) * w,
      top: Math.floor(i / cols) * h,
    })),
  )
  await sharp({
    create: {
      width: cols * w,
      height: Math.ceil(files.length / cols) * h,
      channels: 3,
      background: '#182137',
    },
  })
    .composite(pics)
    .png()
    .toFile(folder + name + '.png')
}
if (process.argv.includes('camera')) {
  await sheet(
    ['tree', 'orbit0', 'orbit1', 'orbit2', 'orbit3', 'orbit4'].map((f) => folder + f + '.png'),
    512,
    3,
    'camera',
  )
  process.exit(0)
}
const finish = ['eight-seconds', 'last-slap-blue', 'last-car', 'win'].map(
  (f) => folder + f + '.png',
)
if (
  await access(finish[0]).then(
    () => true,
    () => false,
  )
)
  await sheet(finish, 800, 2, 'last-eight')
if (ref) await sheet([ref, folder + 'third-red.png'], 960, 2, 'comparison')
for (const [name, series] of Object.entries({
  contact: ['meet', 'swing', 'impact', 'recover'],
  stride: ['run1', 'third', 'run3'],
})) {
  const files = ['red', 'blue'].flatMap((i) => series.map((f) => folder + f + '-' + i + '.png'))
  await Promise.all(files.map((f) => access(f)))
  await sheet(files, 480, series.length, name)
}
