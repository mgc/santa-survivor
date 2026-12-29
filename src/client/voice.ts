import { muted, voiceOutput } from '../audio.ts'
import { reservationMs } from '../coop/reopen.ts'
import type { Session } from '../coop/session.ts'
import type { Elf } from '../game/player.ts'
import { live, type World } from '../game/world.ts'
import { closeKey, el, txt } from './signs.ts'
import { voiceDistance, voiceRange } from './spatial.ts'
import { voiceMix } from './voice-audio.ts'
import { VoiceMesh } from './voice-mesh.ts'

type Mode = 'listen' | 'push' | 'open'

export function voiceChat() {
  const button = el<HTMLButtonElement>('#voice')
  const dialog = el<HTMLDialogElement>('#voice-dialog')
  const close = el('#voice-close')
  const modes = dialog.querySelectorAll<HTMLButtonElement>('[data-voice]')
  const status = el('#voice-status')
  const settings = el('#voice-settings')
  const volume = el<HTMLInputElement>('#voice-volume')
  const crew = el('#voice-crew')
  const mute = el('#voice-mute')
  const speaking = new Set<string>()
  const silenced = new Set<string>()
  let room: Session
  let mode: Mode | undefined
  let mesh: VoiceMesh | undefined
  let mix: ReturnType<typeof voiceMix> | undefined
  let mic: MediaStreamTrack | undefined
  let transmitting = false
  let error = ''
  let request: object | undefined
  let expiry: number | undefined
  let renderAt = 0

  function hint() {
    if (request) return 'Waiting for microphone access…'
    if (!mode) return 'Voice is off. Choose a mode to join.'
    if (mode === 'listen') return 'Listening · Your microphone is off.'
    if (mode === 'push')
      return mic?.enabled ? 'Mic on · Release T to mute.' : 'Mic muted · Hold T to talk.'
    return mic?.enabled ? 'Mic on · Press T to mute.' : 'Mic muted · Press T to talk.'
  }

  function render() {
    const enabled = !!mic?.enabled
    let label = 'Voice'
    if (mode === 'listen') label = 'Listening'
    else if (enabled) label = 'Mic on'
    else if (mode) label = mode === 'push' ? 'Hold T' : 'Muted'
    txt(button.querySelector('span')!, label)
    button.title = 'Proximity voice (Y) · ' + label
    button.setAttribute('aria-label', 'Proximity voice · ' + label)
    button.classList.toggle('chosen', !!mode)
    button.classList.toggle('mic-live', enabled)
    if (!dialog.open) return
    for (const b of modes) {
      b.disabled = !!request
      b.classList.toggle('chosen', b.dataset.voice === mode)
      b.setAttribute('aria-pressed', String(b.dataset.voice === mode))
    }
    settings.hidden = !mode
    mute.hidden = mode !== 'open'
    txt(mute, transmitting ? 'Mute mic (T)' : 'Unmute mic (T)')
    const sound = mode && muted() ? ' Sound is off. Press N in the game to listen.' : ''
    txt(status, error || hint() + sound)
    status.classList.toggle('negative', !!error)
  }

  function updateMic() {
    if (mic) mic.enabled = !!mesh && transmitting && !document.hidden
    render()
  }

  function release() {
    if (mode !== 'push' || !transmitting) return
    transmitting = false
    updateMic()
  }

  function talk() {
    if (!mic || !mesh || document.hidden) return
    transmitting = mode === 'push' || !transmitting
    updateMic()
  }

  function updateVolume() {
    mix?.volume(document.hidden ? 0 : volume.valueAsNumber / 100)
  }

  function connect() {
    if (!mix || mesh) return
    clearTimeout(expiry)
    mesh = new VoiceMesh(room.sessionId, (data) => room.send('voice', data), mix.play)
    updateMic()
  }

  function stopMic() {
    transmitting = false
    if (mic) {
      mic.onended = null
      mic.stop()
    }
    mic = undefined
    mix?.microphone(null)
  }

  function leave() {
    clearTimeout(expiry)
    request = undefined
    mode = undefined
    error = ''
    mesh?.close()
    mesh = undefined
    stopMic()
    mix?.close()
    mix = undefined
    button.classList.remove('speaking')
    crew.replaceChildren()
    render()
  }

  async function choose(next: Mode) {
    if (request) return
    error = ''
    if (mode === next) return render()
    const output = voiceOutput()
    if (!output || !window.RTCPeerConnection || !window.isSecureContext) {
      error = 'Voice needs a browser with WebRTC and audio on HTTPS or localhost.'
      return render()
    }
    if (next === 'listen') stopMic()
    else if (!mic) {
      const token = (request = {})
      render()
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        })
        // A permission prompt can outlive this dialog or even the connection.
        if (request !== token || !dialog.open) {
          for (const track of stream.getTracks()) track.stop()
          return
        }
        mic = stream.getAudioTracks()[0]
        mic.enabled = false
        mic.onended = () => {
          stopMic()
          mode = 'listen'
          error = 'Microphone disconnected. Listening only.'
          render()
        }
      } catch (e) {
        if (request !== token) return
        error =
          e instanceof DOMException && e.name === 'NotAllowedError'
            ? 'Microphone blocked. Allow it in your browser or choose Listen only.'
            : 'No microphone available. Check your input or choose Listen only.'
      } finally {
        if (request === token) request = undefined
      }
      if (!mic) return render()
    }
    try {
      mix ??= voiceMix(output.ctx, output.master, speaking, silenced)
      if (mic && mode !== 'push' && mode !== 'open') mix.microphone(mic)
      mode = next
      transmitting = mode === 'open'
      updateVolume()
      if (mesh) updateMic()
      else connect()
    } catch {
      leave()
      error = 'Could not start voice. Check your browser’s audio settings.'
      render()
    }
  }

  function roster(people: Elf[], spatial: boolean) {
    if (!mesh) return
    for (const row of Array.from(crew.children)) {
      if (!people.some((p) => p.id === (row as HTMLElement).dataset.id)) row.remove()
    }
    for (const p of people) {
      if (p.id === room.sessionId) continue
      let row = Array.from(crew.children).find((r) => (r as HTMLElement).dataset.id === p.id)
      if (!row) {
        const item = document.createElement('div')
        item.dataset.id = p.id
        item.innerHTML = '<strong></strong><small></small><button></button>'
        item.querySelector('button')!.onclick = () => {
          if (!silenced.delete(p.id)) silenced.add(p.id)
          renderAt = 0
        }
        crew.append(item)
        row = item
      }
      const quiet = silenced.has(p.id)
      let state: string = mesh.status(p.id)
      if (state === 'Connected' && spatial && voiceDistance(people[0], p) >= voiceRange)
        state = 'Out of range'
      const toggle = row.querySelector('button')!
      txt(row.querySelector('strong')!, p.name)
      txt(
        row.querySelector('small')!,
        speaking.has(p.id) ? 'Speaking' : state === 'Retrying' ? 'No route · Retrying' : state,
      )
      row.classList.toggle('positive', speaking.has(p.id))
      txt(toggle, quiet ? 'Unmute' : 'Mute')
      toggle.setAttribute('aria-label', toggle.textContent + ' ' + p.name)
      toggle.disabled = state === 'Off' && !quiet
    }
  }

  close.onclick = () => dialog.close()
  dialog.onclose = () => {
    request = undefined
    error = ''
  }
  for (const b of modes) b.onclick = () => void choose(b.dataset.voice as Mode)
  mute.onclick = talk
  el('#voice-leave').onclick = leave
  volume.oninput = updateVolume
  document.addEventListener('visibilitychange', () => {
    release()
    updateMic()
    updateVolume()
  })
  addEventListener('pagehide', leave)

  return {
    dialog,
    button,
    speaking,
    leave,
    talk,
    release,
    open() {
      closeKey(close)
      dialog.showModal()
      renderAt = 0
      render()
    },
    attach(session: Session) {
      room = session
      room.on('voice', (m) => mesh?.receive(m))
      button.hidden = false
    },
    pause() {
      request = undefined
      if (!mesh) return
      mesh.close()
      mesh = undefined
      if (mode === 'push') transmitting = false
      updateMic()
      expiry = window.setTimeout(leave, reservationMs)
    },
    resume: connect,
    snapshot(world: World) {
      mesh?.publish(world, mic)
    },
    update(people: Elf[], world: World, right: readonly number[], time: number) {
      if (!mix) return
      mix.update(people, world, right, time)
      button.classList.toggle('speaking', speaking.has(room.sessionId))
      if (dialog.open && time >= renderAt) {
        roster(people, live(world))
        renderAt = time + 180
      }
    },
  }
}
