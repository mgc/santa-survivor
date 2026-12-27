import { hosted } from './host.ts'
import { el } from './signs.ts'

// Use the same base as the game, including portable builds hosted in a subdirectory.
// Patchwork serves the game from its own service worker, which this would shadow.
if (!hosted && import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch((error) => {
    console.warn('Could not register the offline page', error)
  })
}

const install = el<HTMLButtonElement>('#install')
function clearPrompt() {
  install.hidden = true
  install.onclick = null
}

// Only offer in-game installation when the browser supplies a one-use prompt.
window.addEventListener('beforeinstallprompt', (event) => {
  if (!('prompt' in event) || typeof event.prompt !== 'function') return
  event.preventDefault()
  const prompt = event.prompt.bind(event)
  install.hidden = false
  install.onclick = async () => {
    clearPrompt()
    try {
      await prompt()
    } catch (error) {
      console.warn('Installation prompt unavailable', error)
    }
  }
})
window.addEventListener('appinstalled', clearPrompt)
