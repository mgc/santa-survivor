import type { Matrix4 } from 'three'
import { muted, voiceOutput } from '../audio.ts'
import { reservationMs } from '../coop/reopen.ts'
import type { Session } from '../coop/session.ts'
import type { Elf } from '../game/player.ts'
import { live, type World } from '../game/world.ts'
import { elfMicrophone, prepareElfVoice } from './elf-voice.ts'
import { openMic, rememberMic } from './microphone.ts'
import { carriedRadio } from './radio.ts'
import { closeKey, el, txt } from './signs.ts'
import { voiceConditions, voiceDistance, type VoiceConditions } from './spatial.ts'
import { voiceMix } from './voice-audio.ts'
import { voiceInput } from './voice-input.ts'
import { VoiceMesh } from './voice-mesh.ts'

type Mode = 'listen' | 'push' | 'open'

const elfPreference = 'santa-survivor:elf-voice'
function savedElfVoice() {
  try {
    return localStorage.getItem(elfPreference) !== 'false'
  } catch {
    return true
  }
}

export function voiceChat(toast: (message: string) => void) {
  const button = el<HTMLButtonElement>('#voice')
  const reminder = el('#voice-reminder')
  const dialog = el<HTMLDialogElement>('#voice-dialog')
  const close = el('#voice-close')
  const modes = dialog.querySelectorAll<HTMLButtonElement>('[data-voice]')
  const status = el('#voice-status')
  const settings = el('#voice-settings')
  const volume = el<HTMLInputElement>('#voice-volume')
  const percent = el('#voice-percent')
  const input = voiceInput((id) => {
    if (mic && mode) void choose(mode, id)
  })
  const crew = el('#voice-crew')
  const reach = el('#voice-range')
  const mute = el('#voice-mute')
  const elf = el<HTMLButtonElement>('#voice-elf')
  const speaking = new Set<string>()
  const silenced = new Set<string>()
  let room: Session
  let mode: Mode | undefined
  let mesh: VoiceMesh | undefined
  let mix: ReturnType<typeof voiceMix> | undefined
  let mic: MediaStreamTrack | undefined
  let pitched = savedElfVoice()
  let preparing = false
  let effect: ReturnType<typeof elfMicrophone> | undefined
  let snapshot: World | undefined
  let transmitting = false
  let radio: number | undefined
  let keyed: number | undefined
  let error = ''
  let request: AbortController | undefined
  let quietSince: number | undefined
  let warned = false
  let quiet = false
  let expiry: number | undefined
  let renderAt = 0

  // Only listen for the existing two-second heartbeats. No microphone,
  // WebRTC connection or saved presence is needed to invite a new elf.
  const peers = new Map<string, { session: string; seen: number }>()
  let reminded = false
  let hideAt = 0

  function dismissReminder() {
    reminded = true
    peers.clear()
    reminder.hidden = true
    button.classList.remove('inviting')
  }

  function remind(world: World, time: number) {
    if (reminded || (!peers.size && reminder.hidden)) return
    for (const [id, peer] of peers)
      if (!world.players[id]?.connected || time - peer.seen > 8000) peers.delete(id)
    const eligible = peers.size && (world.phase === 'waiting' || live(world))
    if (!reminder.hidden) {
      if (!eligible || time >= hideAt) dismissReminder()
      return
    }
    if (!eligible || document.hidden || !world.players[room.sessionId]?.connected) return
    if (!el('#loading').hidden || !el('#modal').hidden || document.querySelector('dialog[open]')) return
    reminder.hidden = false
    button.classList.add('inviting')
    hideAt = time + 5500
  }

  function hint() {
    if (preparing) return 'Preparing elf voice…'
    if (request) return mic ? 'Switching microphones…' : 'Waiting for microphone access…'
    if (!mode) return 'Voice is off. Choose a mode to join.'
    if (!mesh) return 'Reconnecting · Your microphone is off.'
    if (mode === 'listen') return 'Listening · Your microphone is off.'
    if (mic?.enabled && mic.muted) return 'Mic unavailable. Check the device or switch inputs.'
    if (quiet) return 'No sound detected. Check your microphone selection and mute switch.'
    if (keyed) return 'Broadcasting · Release T to stop.'
    if (radio) return (mic?.enabled ? 'Local mic on' : 'Mic muted') + ' · Hold T to broadcast.'
    if (mode === 'push')
      return mic?.enabled ? 'Mic on · Release T to mute.' : 'Mic muted · Hold T to talk.'
    return mic?.enabled ? 'Mic on · Press T to mute.' : 'Mic muted · Press T to talk.'
  }

  function playbackHint(running: boolean) {
    if (!mode) return ''
    if (muted()) return ' Sound is off. Press N in the game to listen.'
    if (!volume.valueAsNumber) return ' Voice volume is zero.'
    if (!running) return ' Audio paused. Click to resume.'
    return ''
  }

  function showAudio() {
    const running = voiceOutput()?.ctx.state === 'running'
    input.update(mix?.inputLevel() ?? 0, running, !!request)
    const sound = playbackHint(running)
    txt(status, error || hint() + sound)
    status.classList.toggle('negative', !!error || !!sound || !!(mic?.enabled && mic.muted))
  }

  function render() {
    const enabled = !!mic?.enabled
    let label = 'Voice'
    if (mode === 'listen') label = 'Listening'
    else if (enabled) label = keyed ? 'On air' : 'Mic on'
    else if (mode) label = mode === 'push' ? 'Hold T' : 'Muted'
    txt(button.querySelector('span')!, label)
    button.title = 'Proximity voice (Y) · ' + label
    button.setAttribute('aria-label', 'Proximity voice · ' + label)
    button.classList.toggle('chosen', !!mode)
    button.classList.toggle('mic-live', enabled)
    button.classList.toggle('broadcasting', enabled && !!keyed)
    if (!dialog.open) return
    elf.disabled = !!request
    elf.setAttribute('aria-checked', String(pitched))
    txt(elf, pitched ? 'On' : 'Off')
    for (const b of modes) {
      b.disabled = !!request
      b.classList.toggle('chosen', b.dataset.voice === mode)
      b.setAttribute('aria-pressed', String(b.dataset.voice === mode))
    }
    settings.hidden = !mode
    mute.hidden = mode !== 'open'
    txt(mute, (transmitting || keyed ? 'Mute mic' : 'Unmute mic') + (radio ? '' : ' (T)'))
    showAudio()
  }

  function publish() {
    if (!snapshot || !mesh) return
    const track = pitched ? effect?.track : mic
    mesh.publish(snapshot, track, track?.enabled && !mic?.muted ? keyed : undefined)
  }

  function updateMic() {
    const active = !!mesh && (transmitting || !!keyed) && !document.hidden && !preparing
    if (mic) mic.enabled = active
    effect?.enable(active)
    if (!mic?.enabled) resetQuiet()
    publish()
    render()
  }

  function resetQuiet() {
    quietSince = undefined
    quiet = false
  }

  function checkInput(time: number) {
    if (
      !mic?.enabled ||
      mic.muted ||
      request ||
      voiceOutput()?.ctx.state !== 'running' ||
      (mix?.inputLevel() ?? 0) >= 0.001
    ) {
      resetQuiet()
      return
    }
    quietSince ??= time
    if (time - quietSince < 15000) return
    quiet = true
    if (warned) return
    warned = true
    if (!dialog.open) toast('No mic sound detected · Press Y to check your input')
  }

  function release() {
    if (!keyed && (mode !== 'push' || !transmitting)) return
    keyed = undefined
    if (mode === 'push') transmitting = false
    updateMic()
  }

  function talk() {
    if (document.hidden) return
    if (!mic || !mesh) {
      if (radio && !dialog.open) toast('Press Y to enable your microphone for radio calls')
      return
    }
    // Open mic is always local. A radio needs a deliberate press, and
    // release restores the previous local mute state.
    if (radio) keyed = radio
    else transmitting = mode === 'push' || !transmitting
    updateMic()
  }

  function updateVolume() {
    mix?.volume(document.hidden ? 0 : volume.valueAsNumber / 100)
    txt(percent, volume.value + '%')
    if (dialog.open) showAudio()
  }

  function connect() {
    if (!mix || mesh) return
    clearTimeout(expiry)
    mesh = new VoiceMesh(room.sessionId, (data) => room.send('voice', data), mix.play)
    updateMic()
  }

  function setMic(next?: MediaStreamTrack) {
    resetQuiet()
    warned = false
    if (mic) {
      mic.onended = null
      mic.stop()
    }
    mic = next
    input.set(mic)
    if (!mic) {
      keyed = undefined
      transmitting = false
      routeMic()
      return
    }
    mic.enabled = false
    mic.onended = () => {
      setMic()
      mode = 'listen'
      error = 'Microphone disconnected. Listening only.'
      render()
    }
  }

  function routeMic() {
    effect?.close()
    effect = undefined
    const source = mix?.microphone(mic ?? null)
    if (source && pitched) effect = elfMicrophone(source, elfFailed)
    publish()
  }

  function elfFailed() {
    // A broken effect must never silently send the unprocessed voice.
    cancelRequest()
    if (mic) {
      mode = 'listen'
      setMic()
    }
    error = 'Elf voice unavailable. Turn it off to use your normal voice.'
    if (!dialog.open) toast(error)
    render()
  }

  async function preparePitch(token: AbortController) {
    try {
      const output = voiceOutput()
      if (!output) throw new Error('No audio context')
      await prepareElfVoice(output.ctx)
      return request === token
    } catch {
      if (request === token) elfFailed()
      return false
    }
  }

  elf.onclick = async () => {
    if (request) return
    error = ''
    pitched = !pitched
    try {
      localStorage.setItem(elfPreference, String(pitched))
    } catch {
      // Keep the choice for this tab when browser storage is unavailable.
    }
    if (pitched && mic) {
      const token = (request = new AbortController())
      preparing = true
      updateMic()
      if (!(await preparePitch(token))) return
      request = undefined
      preparing = false
    }
    try {
      routeMic()
      updateMic()
    } catch {
      elfFailed()
    }
  }

  function cancelRequest() {
    request?.abort()
    request = undefined
    preparing = false
  }

  function leave() {
    clearTimeout(expiry)
    cancelRequest()
    mode = undefined
    error = ''
    mesh?.close()
    mesh = undefined
    snapshot = undefined
    setMic()
    mix?.close()
    mix = undefined
    button.classList.remove('speaking')
    crew.replaceChildren()
    render()
  }

  async function choose(next: Mode, deviceId?: string) {
    if (request) return
    error = ''
    if (mode === next && !deviceId) return render()
    const output = voiceOutput()
    if (!output || !window.RTCPeerConnection || !window.isSecureContext) {
      error = 'Voice needs a browser with WebRTC and audio on HTTPS or localhost.'
      return render()
    }
    const newMic = next !== 'listen' && (!mic || !!deviceId)
    if (next === 'listen') setMic()
    else if (newMic) {
      const token = (request = new AbortController())
      render()
      try {
        if (pitched && !(await preparePitch(token))) return
        if (!dialog.open) return
        const track = await openMic(token.signal, deviceId)
        // A permission prompt can outlive this dialog or even the connection.
        if (request !== token || !dialog.open) {
          track.stop()
          return
        }
        setMic(track)
      } catch (e) {
        if (request !== token) return
        error = mic
          ? 'Could not switch inputs. Still using the previous microphone.'
          : e instanceof DOMException && e.name === 'NotAllowedError'
            ? 'Microphone blocked. Allow it in your browser or choose Listen only.'
            : e instanceof DOMException && e.name === 'NotReadableError'
              ? 'Mic unavailable. Check other apps and your system microphone settings.'
              : 'No microphone available. Check your input or choose Listen only.'
      } finally {
        if (request === token) request = undefined
      }
      if (error || !mic) return render()
    }
    try {
      mix ??= voiceMix(output, speaking, silenced)
      if (mic && newMic) routeMic()
      mode = next
      if (!deviceId) {
        keyed = undefined
        transmitting = mode === 'open'
      }
      updateVolume()
      if (mesh) updateMic()
      else connect()
      if (deviceId) rememberMic(deviceId)
    } catch {
      leave()
      error = 'Could not start voice. Check your browser’s audio settings.'
      render()
    }
  }

  function roster(people: Elf[], { spatial, range }: VoiceConditions, time: number) {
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
        item.innerHTML =
          '<strong></strong><small></small><button></button><span class="voice-link"></span>'
        item.querySelector('button')!.onclick = () => {
          if (!silenced.delete(p.id)) silenced.add(p.id)
          renderAt = 0
        }
        crew.append(item)
        row = item
      }
      const quiet = silenced.has(p.id)
      let state: string = mesh.status(p.id)
      const link = row.querySelector<HTMLElement>('.voice-link')!
      const metres = spatial ? voiceDistance(people[0], p) : 0
      const traffic = mesh.traffic(p.id, time)
      link.hidden = !traffic
      if (traffic) {
        const parts = []
        const radioIn = mix?.viaRadio(p.id)
        if (metres >= range && !radioIn && !traffic.viaRadio) {
          state = 'Out of range'
          parts.push(isFinite(metres) ? Math.round(metres) + ' m away' : 'Cabin door between you')
          parts.push('Audio paused')
        } else {
          const incoming = mix?.receiving(p.id)
          if (quiet || muted() || !volume.valueAsNumber)
            state = incoming ? 'Audio in · Muted' : 'Muted here'
          else if (incoming) state = 'Speaking'
          if (radioIn) state += ' · Radio in'
          else if (traffic.viaRadio) state += ' · Radio out'
          else if (spatial) state += ' · ' + Math.round(metres) + ' m'
          if (!mic) parts.push('Listen only')
          else if (!mic.enabled) parts.push('Send muted')
          else if (mic.muted) parts.push('Send paused')
          else if (!traffic.attached) parts.push('No mic track')
          else parts.push('Send ' + packets(traffic.sent))
          parts.push('Receive ' + packets(traffic.received))
        }
        if (traffic.ping != null) parts.push('Ping ' + traffic.ping + ' ms')
        txt(link, parts.join(' · '))
        link.title =
          'Audio packets per second and round-trip time. Packets can carry silence. A dash means no reading yet.'
      }
      const toggle = row.querySelector('button')!
      txt(row.querySelector('strong')!, p.name)
      txt(row.querySelector('small')!, state === 'Retrying' ? 'No route · Retrying' : state)
      row.classList.toggle('positive', speaking.has(p.id))
      txt(toggle, quiet ? 'Unmute' : 'Mute')
      toggle.setAttribute('aria-label', toggle.textContent + ' ' + p.name)
      toggle.disabled = state === 'Off' && !quiet
    }
  }

  close.onclick = () => dialog.close()
  dialog.onclose = () => {
    // Allow a chosen effect to finish loading even if the panel closes.
    // A pending microphone permission prompt must always be cancelled.
    if (!preparing) cancelRequest()
    error = ''
  }
  for (const b of modes) b.onclick = () => void choose(b.dataset.voice as Mode)
  mute.onclick = () => {
    transmitting = !transmitting && !keyed
    keyed = undefined
    updateMic()
  }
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
      dismissReminder()
      closeKey(close)
      dialog.showModal()
      renderAt = 0
      render()
    },
    attach(session: Session) {
      room = session
      peers.clear()
      reminded = false
      room.on('voice', (m) => {
        if (mesh) return mesh.receive(m)
        if (reminded || mode) return
        if (m.kind === 'hello') peers.set(m.id, { session: m.session, seen: performance.now() })
        if (m.kind === 'bye' && peers.get(m.id)?.session === m.session) peers.delete(m.id)
      })
      button.hidden = false
    },
    pause() {
      peers.clear()
      if (!reminder.hidden) dismissReminder()
      if (!preparing) cancelRequest()
      if (!mesh) return
      mesh.close()
      mesh = undefined
      keyed = undefined
      if (mode === 'push') transmitting = false
      updateMic()
      expiry = window.setTimeout(leave, reservationMs)
    },
    resume: connect,
    snapshot(world: World) {
      const carried =
        room && live(world) ? carriedRadio(world.players[room.sessionId], keyed) : undefined
      const changed = radio !== carried || snapshot?.round !== world.round
      snapshot = world
      if (changed) {
        radio = carried
        if (keyed) return release()
        render()
      }
      publish()
    },
    update(people: Elf[], world: World, view: Matrix4, time: number) {
      remind(world, time)
      if (!mix && !dialog.open) return
      const conditions = voiceConditions(world, people[0])
      if (mix) {
        mix.update(people, world, view, time, conditions, mesh?.radios)
        checkInput(time)
        button.classList.toggle('speaking', speaking.has(room.sessionId))
      }
      if (dialog.open && !document.hidden && time >= renderAt) {
        const { storm, range } = conditions
        txt(
          reach,
          storm
            ? `Voices carry ${Math.round(range)} m in the storm.`
            : `Voices carry up to ${range} m.`,
        )
        showAudio()
        roster(people, conditions, time)
        renderAt = time + 180
      }
    },
  }
}

function packets(rate?: number) {
  return rate == null ? '—' : rate + ' pkt/s'
}
