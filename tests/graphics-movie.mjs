// Silent before/after reel. The browser composites two independently
// rendered WebGL clients at the same pose. Only the divider and labels
// are graphics from the harness. No captured image is animated or retouched.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const shots = {
  yard: 7.8,
  mill: 1.82,
  fen: 3.5,
  forest: 6,
  hearth: 4.1,
  night: 7.4,
  watch: 1.95,
}
const style = `
  body { margin:0; background:#0d151f }
  iframe[name=b] { clip-path:inset(0 0 0 var(--cut)) }
  #rule { position:fixed; inset:0 auto 0 var(--cut); background:#fff4d8; width:3px; box-shadow:0 0 6px #0006 }
  span { position:fixed; top:38px; font:600 19px/1.3 Arial, sans-serif; letter-spacing:3px; text-transform:uppercase; color:white;
    padding:12px 18px; border-radius:5px; background:#0c1726df }
  #a { left:42px }
  #b { right:42px; color:#ffdc9e }
`
export async function movie(page, cases, errors, folder) {
  await mkdir(folder, { recursive: true })
  await page.addStyleTag({ content: style })
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="rule"></div><span id="a">Original</span><span id="b">Graphics lab</span>',
    )
    for (const client of [frames[0], frames[1]]) {
      const css = client.document.createElement('style')
      css.textContent = 'body > :not(#yard) { visibility: hidden !important; }'
      client.document.head.appendChild(css)
    }
  })
  let count = 0
  const length = 132
  for (const [key, distance] of Object.entries(shots)) {
    const input = cases[key]
    assert(input, 'Missing film scene ' + key)
    const views = await page.evaluate(
      async (data) =>
        Promise.all(
          [0, 1].map((i) => frames[i].measure({ ...structuredClone(data), capture: 'movie' })),
        ),
      input,
    )
    for (const v of views) {
      assert.equal(v.driver, views[0].driver)
      assert.equal(v.width, 1920)
      assert.equal(v.height, 1080)
    }
    const { x, z, vx, vz } = input.poses[0]
    const scale = distance / Math.hypot(vx, vz)
    for (let i = 0; i < length; i++) {
      const t = i / length
      const pose = {
        x: x + vx * scale * t,
        z: z + vz * scale * t,
        vx: (vx * scale * 30) / length,
        vz: (vz * scale * 30) / length,
        face: Math.atan2(vx, -vz),
      }
      const progress = Math.max(0, Math.min(1, (i - 18) / 54))
      const split = 1920 - Math.round(1920 * progress ** 2 * (3 - 2 * progress))
      await page.evaluate(
        ({ pose, split }) => {
          frames[0].advance(pose)
          frames[1].advance(pose)
          document.body.style.setProperty('--cut', split + 'px')
          document.getElementById('a').style.opacity = Math.max(
            0,
            Math.min(1, (split - 225) / 260),
          )
          document.getElementById('b').style.opacity = Math.max(
            0,
            Math.min(1, (1635 - split) / 260),
          )
          document.getElementById('rule').hidden = split === 1920 || split === 0
        },
        { pose, split },
      )
      assert.deepEqual(errors, [])
      await page.screenshot({ path: join(folder, String(count++).padStart(4, '0') + '.png') })
    }
    console.log('Filmed', key, count)
  }
  assert.equal(count, Object.keys(shots).length * length)
}
