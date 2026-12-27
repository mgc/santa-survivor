// A contact sheet made from the actual viewer. Each pose is a frame in the clip.
import sharp from 'sharp'
import { launch, output } from './browser.mjs'
const shots = [
  [0.05, -0.225, 'Smirk'],
  [7.53, 0.487, 'Wink'],
  [6.34, 0.385, 'Grin'],
  [4.716, 0.247, 'Focus'],
  [3.26, -0.433, 'Doubt'],
  [1.617, 0.125, 'Alarm'],
]
const width = 704,
  height = 604,
  gap = 3
const browser = await launch()
try {
  const page = await browser.open(width, height)
  await page.addStyleTag({
    content: `
    main{padding:0;gap:0}header,section,footer,#tools,.tag,.tip{display:none}
    #stage{border-radius:0;height:100vh;flex-basis:100vh}
    #label{position:absolute;bottom:20px;left:22px;padding:6px 14px;border-radius:9px;
      font:600 20px/1.4 system-ui;background:#091726af;color:#fff3d3}
  `,
  })
  await page.evaluate(() =>
    document.getElementById('stage').insertAdjacentHTML('beforeend', '<div id="label"></div>'),
  )
  await page.waitForFunction(() => document.querySelector('canvas').height === innerHeight)
  const frames = []
  for (const [seat, [time, angle, label]] of shots.entries()) {
    await page.evaluate(
      ({ seat, angle, time, label }) => {
        window.study.show({ seat, time, angle, solo: true, zoom: 0.985 })
        document.getElementById('label').textContent = label
      },
      { seat, angle, time, label },
    )
    frames.push({
      input: await page.screenshot(),
      left: (seat % 3) * (width + gap),
      top: Math.floor(seat / 3) * (height + gap),
    })
  }
  await sharp({
    create: {
      width: 3 * width + gap * 2,
      height: 2 * height + gap,
      channels: 3,
      background: '#121d29',
    },
  })
    .composite(frames)
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toFile(output + '/expressions.jpg')
} finally {
  await browser.close()
}
