// The listening presets are self-contained. No game server or sync service.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

const [bundle] = await build({
  configFile: false,
  logLevel: 'warn',
  build: {
    write: false,
    lib: {
      entry: resolve('scripts/voice-preview/listen.js'),
      formats: ['iife'],
      name: 'voiceDemo',
    },
  },
})
const page = readFileSync('scripts/voice-preview/index.html', 'utf8')
const icon = readFileSync('public/icon-192.png').toString('base64')
const clip = readFileSync('scripts/voice-preview/call.mp3').toString('base64')
const html = page
  .replaceAll('@ICON@', 'data:image/png;base64,' + icon)
  .replace('/* VOICE_SCRIPT */', () => bundle.output[0].code)
  .replace('@AUDIO@', clip)
  .replace('@FOREST@', readFileSync('public/sound/forest.mp3').toString('base64'))
  .replace('@GUST@', readFileSync('public/sound/gust.mp3').toString('base64'))
  .replace('@CLOCKWORK@', readFileSync('public/sound/clockwork.wav').toString('base64'))
  .replace('@FLYWHEEL@', readFileSync('public/sound/flywheel.wav').toString('base64'))
mkdirSync('.work', { recursive: true })
for (const [name, preset] of [
  ['Voices-in-the-snow', ''],
  ['Elf-voice', 'elf'],
  ['Storm-voice', 'storm'],
]) {
  const output = resolve('.work/' + name + '.html')
  writeFileSync(output, preset ? html.replace('<body>', '<body data-' + preset + '>') : html)
  console.log('Open the headphone comparison at', pathToFileURL(output).href)
}
