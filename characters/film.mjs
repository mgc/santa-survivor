// Capture the real WebGL models on an absolute clock. No network, audio
// or frame interpolation. ffmpeg encodes the local browser captures.
import { mkdir, writeFile } from 'node:fs/promises'
import { launch, output, encode, rate } from './browser.mjs'

const frames = '.work/characters/frames'
await mkdir(frames, { recursive: true })
const browser = await launch()
const shots = [
  [8, 'Red', 0, 'Portrait', 'Idle', 0, (t) => 0.16 * Math.cos(t * 0.77)],
  [3, 'Blue', 1, 'Full body', 'Carry', 3.4, (t) => -0.32 + 0.44 * t],
  [3, 'Gold', 3, 'Portrait', 'Idle', 1.16, (t) => -0.39 + t * 0.11],
  [2.6, 'Teal', 5, 'Full body', 'Cheer', 5.2, (t) => 0.12 - 0.14 * t],
]
let n = 0
try {
  const page = await browser.open(1440, 810)
  await page.addStyleTag({
    content: `
    main{padding:0;gap:0}header,section,footer,#tools,.tip{display:none}
    #stage{height:100vh;border-radius:0;flex-basis:100vh}
    .tag{top:24px;font-size:21px} .tag i{height:30px;width:30px;font-size:17px}
    #caption{position:absolute;bottom:26px;left:24px;padding:9px 15px;background:#081729bc;
      color:#ffe3ad;font:600 19px system-ui;border-radius:8px}
  `,
  })
  await page.evaluate(() => {
    document.getElementById('stage').insertAdjacentHTML('beforeend', '<div id="caption"></div>')
  })
  await page.waitForFunction(() => document.querySelector('canvas').height === 810)
  for (const [seconds, name, seat, view, action, offset, yaw] of shots) {
    console.log(name, seconds, 'seconds')
    for (let i = 0; i < Math.round(seconds * rate); i++) {
      const t = i / rate
      const opts = {
        seat,
        action,
        view,
        angle: yaw(t),
        time: t + offset,
        zoom: view === 'Portrait' ? 0.966 : 1,
      }
      await page.evaluate(
        ({ opts, name }) => {
          window.study.show(opts)
          document.getElementById('caption').textContent =
            name + '   ·   ' + (opts.view === 'Portrait' ? 'Portrait' : opts.action)
        },
        { opts, name },
      )
      const frame = await page.screenshot({ type: 'jpeg', quality: 96 })
      if (n === 5) await writeFile(output + '/comparison.jpg', frame)
      await writeFile(frames + '/' + String(n++).padStart(4, '0') + '.jpg', frame)
    }
  }
} finally {
  await browser.close()
}
encode('elves', frames + '/%04d.jpg', n)
