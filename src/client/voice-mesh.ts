import type { VoiceMessage, VoiceSignal } from '../coop/voice.ts'
import type { World } from '../game/world.ts'
import { radioReceiver } from './radio.ts'
import { voiceConditions, voiceDistance } from './spatial.ts'
import { voiceStats } from './voice-stats.ts'

type Call = {
  pc: RTCPeerConnection
  early: string[]
  sender?: RTCRtpSender
  stats?: ReturnType<typeof voiceStats>
  detach?: () => void
}
type Link = {
  session: string
  seen: number
  attempt: number
  retry: number
  track: MediaStreamTrack | null
  viaRadio?: boolean
  call?: Call
}

// One pair of elves, one bidirectional audio connection. Seat order decides
// who offers, including on retries. Changing mics never needs a new offer.
export class VoiceMesh {
  private readonly session = crypto.randomUUID()
  private readonly links = new Map<string, Link>()
  private readonly id: string
  private readonly send: (signal: VoiceSignal) => void
  private readonly play: (id: string, track: MediaStreamTrack) => () => void
  private readonly timer: number
  private radio?: number
  readonly radios = new Map<string, number>()

  constructor(
    id: string,
    send: (signal: VoiceSignal) => void,
    play: (id: string, track: MediaStreamTrack) => () => void,
  ) {
    this.id = id
    this.send = send
    this.play = play
    this.timer = window.setInterval(() => this.check(), 1000)
    this.hello()
  }

  private hello() {
    this.send({ kind: 'hello', session: this.session, ...(this.radio && { radio: this.radio }) })
  }

  // Gate at the sender as well as fading at the listener. Keep ICE connected
  // across the boundary so walking back into range doesn't need another call.
  publish(world: World, mic?: MediaStreamTrack, radio?: number) {
    const me = world.players[this.id]
    const { spatial, range } = voiceConditions(world, me)
    if (radio !== this.radio) {
      this.radio = radio
      this.hello()
    }
    for (const [id, link] of this.links) {
      const other = world.players[id]
      if (!other?.connected || !me?.connected) {
        this.remove(id)
        continue
      }
      link.viaRadio = !!radioReceiver(world, me, other, radio)
      const track =
        mic && (!spatial || link.viaRadio || voiceDistance(me, other) < range) ? mic : null
      if (link.track === track) continue
      link.track = track
      const call = link.call
      if (call?.sender) void call.sender.replaceTrack(track).catch(() => this.drop(link, call))
    }
  }

  status(id: string) {
    const link = this.links.get(id)
    if (!link) return 'Off'
    if (link.call?.pc.connectionState === 'connected') return 'Connected'
    if (link.attempt > 1 || (link.attempt && !link.call)) return 'Retrying'
    return 'Connecting'
  }

  traffic(id: string, time: number) {
    const link = this.links.get(id)
    const call = link?.call
    if (!link || call?.pc.connectionState !== 'connected') return
    call.stats ??= voiceStats(call.pc)
    return {
      ...call.stats(time),
      attached: call.sender?.track?.readyState === 'live',
      viaRadio: link.viaRadio,
    }
  }

  private remove(id: string) {
    const link = this.links.get(id)
    if (link?.call) this.drop(link, link.call)
    this.links.delete(id)
    this.radios.delete(id)
  }

  close() {
    clearInterval(this.timer)
    this.send({ kind: 'bye', session: this.session })
    for (const id of this.links.keys()) this.remove(id)
  }

  private drop(link: Link, call: Call) {
    if (link.call !== call) return
    link.call = undefined
    call.pc.close()
    call.detach?.()
  }

  private check() {
    const now = performance.now()
    for (const [id, link] of this.links) {
      // Hellos come from the worker every two seconds. A missed goodbye,
      // browser crash or lost signaling connection must not leave a live mic.
      if (now - link.seen > 8000) {
        this.remove(id)
        continue
      }
      if (link.call?.pc.connectionState === 'connected') link.retry = now + 6000
      else if (this.id < id && now >= link.retry) this.start(id, link, link.attempt + 1)
    }
  }

  receive(m: VoiceMessage) {
    if ('to' in m && m.to !== this.session) return
    let link = this.links.get(m.id)
    if (m.kind === 'bye') {
      if (link?.session === m.session) this.remove(m.id)
      return
    }
    const caller = this.id < m.id
    if (link?.session !== m.session) {
      if (m.kind !== 'hello' && (link || caller || m.kind !== 'offer')) return
      this.remove(m.id)
      link = { session: m.session, seen: performance.now(), attempt: 0, retry: 0, track: null }
      this.links.set(m.id, link)
      if (caller) this.start(m.id, link, 1)
      else if (m.kind === 'hello') this.hello()
    }
    if (m.kind === 'hello') {
      link.seen = performance.now()
      if (m.radio) this.radios.set(m.id, m.radio)
      else this.radios.delete(m.id)
      return
    }
    if (m.kind === 'offer') {
      if (!caller && m.attempt > link.attempt) this.start(m.id, link, m.attempt, m.value)
      return
    }
    const call = link.call
    if (!call || link.attempt !== m.attempt) return
    if (m.kind === 'ice') {
      if (call.pc.remoteDescription) addIce(call.pc, m.value)
      else if (call.early.length < 32) call.early.push(m.value)
    } else if (caller && call.pc.signalingState === 'have-local-offer') {
      void remote(call, 'answer', m.value).catch(() => this.drop(link, call))
    }
  }

  private start(id: string, link: Link, attempt: number, offer?: string) {
    if (link.call) this.drop(link, link.call)
    link.attempt = attempt
    link.retry = performance.now() + Math.min(60000, 10000 * attempt)
    let pc: RTCPeerConnection
    try {
      pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] })
    } catch {
      // Some browsers expose the API but disallow opening a connection.
      // Leave this pair on the normal retry schedule. Other calls can continue.
      return
    }
    const call: Call = { pc, early: [] }
    link.call = call
    const send = (kind: 'offer' | 'answer' | 'ice', value: string) => {
      if (link.call === call)
        this.send({ session: this.session, to: link.session, kind, attempt, value })
    }
    pc.onicecandidate = ({ candidate }) => {
      if (candidate?.candidate) send('ice', candidate.candidate)
    }
    pc.ontrack = ({ track }) => {
      if (link.call === call && track.kind === 'audio') {
        call.detach?.()
        call.detach = this.play(id, track)
      }
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.drop(link, call)
    }
    const negotiate = async () => {
      if (offer) await remote(call, 'offer', offer)
      const audio = offer ? pc.getTransceivers()[0] : pc.addTransceiver('audio')
      audio.direction = 'sendrecv'
      call.sender = audio.sender
      await call.sender.replaceTrack(link.track)
      await pc.setLocalDescription()
      send(offer ? 'answer' : 'offer', pc.localDescription!.sdp)
    }
    void negotiate().catch(() => this.drop(link, call))
  }
}

function addIce(pc: RTCPeerConnection, candidate: string) {
  // One audio m-line. An unusable route shouldn't discard the others.
  void pc.addIceCandidate({ candidate, sdpMLineIndex: 0 }).catch(() => {})
}

async function remote(call: Call, type: 'offer' | 'answer', sdp: string) {
  await call.pc.setRemoteDescription({ type, sdp })
  for (const candidate of call.early.splice(0)) addIce(call.pc, candidate)
}
