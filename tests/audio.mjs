// Test-only tap. Observe the real Web Audio mix without replacing the speakers,
// the clock, the random snow takes or the player's normal gesture to unlock.
export function monitorAudio() {
  const connect = AudioNode.prototype.connect
  const start = AudioBufferSourceNode.prototype.start
  let tap, recording
  const events = []
  AudioNode.prototype.connect = function (destination, ...rest) {
    const result = connect.call(this, destination, ...rest)
    if (destination === this.context.destination) {
      tap ??= this.context.createMediaStreamDestination()
      connect.call(this, tap)
    }
    return result
  }
  AudioBufferSourceNode.prototype.start = function (...args) {
    const result = start.apply(this, args)
    const seconds = this.buffer?.duration.toFixed(1)
    const name = { 0.7: 'clack', 0.8: 'slap', 1.9: 'mill', '2.0': 'step', 3.4: 'chime' }[seconds]
    const rate = this.playbackRate.value
    const event = { name, rate, state: this.context.state }
    if (name === 'step') {
      event.take = Math.floor(args[1] / (this.buffer.duration / 8))
      event.duration = args[2] / rate
      if (!recording && tap) {
        const recorder = new MediaRecorder(tap.stream, { mimeType: 'audio/webm;codecs=opus' })
        recording = new Promise((resolve) => {
          recorder.ondataavailable = async ({ data }) =>
            resolve(Array.from(new Uint8Array(await data.arrayBuffer())))
        })
        recorder.start()
        setTimeout(() => recorder.stop(), 5000)
      }
    }
    events.push(event)
    return result
  }
  window.readAudio = async () => ({ events, sample: await recording })
}

export async function audioReport(page, path) {
  const { default: assert } = await import('node:assert/strict')
  const { writeFile } = await import('node:fs/promises')
  const { events, sample } = await page.evaluate(() => window.readAudio())
  const counts = {}
  for (const event of events) {
    assert.equal(event.state, 'running')
    assert(event.name)
    counts[event.name] = (counts[event.name] || 0) + 1
  }
  const steps = events.filter((e) => e.name === 'step')
  assert(steps.length > 50)
  assert.equal(new Set(steps.map((e) => e.take)).size, 8)
  for (const [i, step] of steps.entries()) {
    assert.notEqual(step.take, steps[i - 1]?.take)
    assert(step.rate > 0.839 && step.rate < 1.041)
    assert(step.duration >= 0.15 && step.duration <= 0.195)
  }
  for (const name of ['slap', 'mill', 'clack', 'chime']) assert(counts[name] > 0, name + ' missing')
  assert(sample?.length > 1000, 'no captured mix')
  await writeFile(path + '.webm', Uint8Array.from(sample))
  const pitch = steps.map((e) => e.rate)
  return { counts, snowTakes: 8, minPitch: Math.min(...pitch), maxPitch: Math.max(...pitch) }
}
