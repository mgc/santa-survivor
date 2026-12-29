import { el, txt } from './signs.ts'

// This is the same enabled track sent to WebRTC. Never clone or open a
// separate mic to measure sound while muted or listening only.
export function voiceInput(change: (id: string) => void) {
  const group = el('#voice-input')
  const device = el<HTMLSelectElement>('#voice-device')
  const level = el('#voice-level')
  const reading = el('#voice-db')
  let current: MediaStreamTrack | undefined

  // The label on the active track still works when enumeration is restricted.
  // Only look up alternatives after the player has granted microphone access.
  async function devices() {
    const track = current
    device.replaceChildren()
    device.title = ''
    device.disabled = true
    if (!track) return
    const { deviceId = '', sampleRate, channelCount } = track.getSettings()
    const name = track.label || 'Default microphone'
    const details = [name]
    if (sampleRate) details.push(sampleRate / 1000 + ' kHz')
    if (channelCount) details.push(channelCount === 1 ? 'Mono' : channelCount + ' channels')
    device.title = details.join(' · ')
    const active = new Option(name, deviceId, true, true)
    device.add(active)
    try {
      const list = await navigator.mediaDevices.enumerateDevices()
      if (current !== track || !active.parentNode) return
      for (const input of list) {
        if (input.kind !== 'audioinput' || !input.deviceId || input.deviceId === deviceId) continue
        if (!deviceId && input.label === name) continue
        device.add(new Option(input.label || 'Microphone ' + (device.length + 1), input.deviceId))
      }
      device.disabled = device.length < 2
    } catch {
      // Keep displaying the current microphone.
    }
  }

  device.onchange = () => {
    const id = device.value
    // Keep the displayed name accurate during a prompt, cancellation or failure.
    device.selectedIndex = 0
    if (id) change(id)
  }
  return {
    set(track?: MediaStreamTrack) {
      if (!current && track) navigator.mediaDevices.addEventListener('devicechange', devices)
      if (current && !track) navigator.mediaDevices.removeEventListener('devicechange', devices)
      current = track
      group.hidden = !track
      void devices()
    },
    update(rms: number, running: boolean, pending: boolean) {
      if (!current) return
      device.disabled = pending || device.length < 2
      let state = ''
      if (!current.enabled) state = 'Muted'
      else if (current.muted) state = 'No input'
      else if (!running) state = 'Paused'
      const db = state ? -60 : Math.max(-60, Math.min(0, Math.round(20 * Math.log10(rms))))
      const text = state || (db === -60 ? 'Quiet' : db + ' dB')
      level.style.setProperty('--level', ((db + 60) / 60) * 100 + '%')
      level.setAttribute('aria-valuenow', String(db))
      level.setAttribute('aria-valuetext', text)
      txt(reading, text)
    },
  }
}
