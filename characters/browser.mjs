import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const output = 'evidence/characters'
// Encode exactly this take, even when a previous cut left extra frames.
export const rate = 30
export function encode(name, sequence, frames, crf = 19) {
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-framerate',
    String(rate),
    '-i',
    sequence,
    '-frames:v',
    String(frames),
    '-an',
    '-pix_fmt',
    'yuv420p',
    '-vcodec',
    'libx264',
    '-threads',
    '4',
    '-preset',
    'medium',
    '-crf',
    String(crf),
    '-movflags',
    '+faststart',
    output + '/' + name + '.mp4',
  ])
  console.log('Encoded', name, frames, 'frames')
}

export async function launch() {
  const browser = await chromium.launch({
    headless: !process.env.DISPLAY,
    args: process.env.DISPLAY
      ? ['--use-gl=angle', '--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist']
      : ['--enable-unsafe-swiftshader'],
  })
  const errors = []
  async function open(width, height, url = pathToFileURL(resolve(output, 'index.html')).href) {
    const offline = url.startsWith('file:')
    const page = await browser.newPage({
      viewport: { width, height },
      offline,
      acceptDownloads: true,
    })
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (msg) => {
      if (
        msg.type() === 'error' ||
        /WebGL: INVALID|Shader Error|CONTEXT_LOST_WEBGL/.test(msg.text())
      ) {
        console.error(msg.text().slice(0, 580))
        errors.push(msg.text().slice(0, 580))
      }
    })
    page.on('request', (r) => {
      if (!r.url().startsWith('http://127.0.0.1:') && /^(https?|wss?):/.test(r.url()))
        errors.push(r.url())
    })
    page.setDefaultTimeout(30000)
    await page.goto(url)
    if (offline) await page.waitForFunction(() => !!window.study)
    return page
  }
  return {
    open,
    async close() {
      await browser.close()
      assert.deepEqual(errors, [])
    },
  }
}
