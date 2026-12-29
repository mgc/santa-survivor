import { openMic } from '../../src/client/microphone.ts'

// Capture only on an explicit click. Discard a cancelled or interrupted
// take, including a permission prompt that resolves after the tab is hidden.
export async function recordCall(signal, started) {
  const track = await openMic(signal)
  let timer
  const stop = () => track.stop()
  signal.addEventListener('abort', stop, { once: true })
  try {
    signal.throwIfAborted()
    const recorder = new MediaRecorder(new MediaStream([track]))
    const chunks = []
    await new Promise((resolve, reject) => {
      recorder.ondataavailable = (event) => chunks.push(event.data)
      recorder.onstop = resolve
      recorder.onerror = reject
      track.enabled = true
      recorder.start()
      started()
      timer = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop()
        stop()
      }, 3000)
    })
    signal.throwIfAborted()
    return new Blob(chunks, { type: recorder.mimeType }).arrayBuffer()
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    stop()
  }
}
