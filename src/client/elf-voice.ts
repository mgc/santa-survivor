import source from './elf-pitch.js?raw'

// Register only on opt-in. A data URL lets the self-contained listening
// preview run this same processor from a local file.
const modules = new WeakMap<BaseAudioContext, Promise<void>>()
export async function prepareElfVoice(ctx: BaseAudioContext) {
  if (!ctx.audioWorklet) throw new Error('Audio worklets are unavailable')
  let ready = modules.get(ctx)
  if (!ready) {
    ready = ctx.audioWorklet.addModule(
      'data:text/javascript;charset=utf-8,' + encodeURIComponent(source),
    )
    modules.set(ctx, ready)
  }
  try {
    await ready
  } catch (error) {
    modules.delete(ctx)
    throw error
  }
}

// One processed track per speaker, shared by every in-range sender. The
// destination is a MediaStream only. Nothing loops back to the speakers.
export function elfMicrophone(input: MediaStreamAudioSourceNode, failed: () => void) {
  const ctx = input.context as AudioContext
  const output = ctx.createMediaStreamDestination()
  const [track] = output.stream.getAudioTracks()
  track.enabled = false
  let node: AudioWorkletNode
  try {
    output.channelCount = 1
    node = elfPitch(ctx)
    node.onprocessorerror = failed
    node.connect(output)
    input.connect(node)
  } catch (error) {
    track.stop()
    throw error
  }
  return {
    track,
    enable(active: boolean) {
      if (!active && track.enabled) node.port.postMessage('reset')
      track.enabled = active
    },
    close() {
      track.stop()
      input.disconnect(node)
      node.onprocessorerror = null
      node.port.postMessage('stop')
      node.disconnect()
    },
  }
}

export function elfPitch(ctx: BaseAudioContext) {
  return new AudioWorkletNode(ctx, 'elf-pitch', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
  })
}
