// Produce one offline HTML file. Reuse the shipped elf sound and the actual
// spatial audio code without starting the game, a sync connection or a mic.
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
const clip = readFileSync('public/sound/elf-whoop.wav').toString('base64')
const html = page
  .replaceAll('@ICON@', 'data:image/png;base64,' + icon)
  .replace('/* VOICE_SCRIPT */', () => bundle.output[0].code)
  .replace('@AUDIO@', clip)
const output = resolve('.work/Voices-in-the-snow.html')
mkdirSync('.work', { recursive: true })
writeFileSync(output, html)
console.log('Open the headphone comparison at', pathToFileURL(output).href)
