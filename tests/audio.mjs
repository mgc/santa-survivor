// Test-only tap. Observe the real Web Audio mix without replacing the speakers,
// the clock, the random snow takes or the player's normal gesture to unlock.
export function monitorAudio(survey = false) {
  // Track the actual decoded sounds. Many new clips share a duration.
  const urls = new WeakMap()
  const read = Response.prototype.arrayBuffer
  Response.prototype.arrayBuffer = async function (...args) {
    const bytes = await read.apply(this, args)
    if (this.url.includes('/sound/')) urls.set(bytes, this.url.split('/').at(-1).split('.')[0])
    return bytes
  }
  const decode = BaseAudioContext.prototype.decodeAudioData
  BaseAudioContext.prototype.decodeAudioData = async function (bytes, ...args) {
    const b = await decode.call(this, bytes, ...args)
    urls.set(b, urls.get(bytes))
    return b
  }
  const connect = AudioNode.prototype.connect
  const start = AudioBufferSourceNode.prototype.start
  let tap, recording
  const events = []
  const path = new WeakMap()
  const voices = new Map()
  // The long runs retain cue boundaries and fader values.
  // Count bootsteps without holding their samples in memory. Measure the real sources, including the tail of a fading cue.
  const passages = [],
    current = new Map()
  const music = new Set(['daybreak', 'blue-hour', 'dreams', 'last-stand', 'victory', 'loss'])
  const weather = new Set([
    'forest',
    'gust',
    'birds',
    'raven',
    'snowfall',
    'snowdrift',
    'flake',
    'chorus',
    'howl',
    'december',
  ])
  const counts = {}
  if (survey) {
    setInterval(() => {
      for (const [voice, entry] of current) {
        const level = path.get(voice).gain.value
        entry.peak = Math.max(entry.peak, level)
        if (level > 0.01) {
          if (entry.first === undefined) entry.first = Date.now()
          entry.last = Date.now()
        }
      }
    }, 200)
    window.readScore = () => {
      const origin = passages[0].at
      const seconds = (t) => Math.round((t - origin) / 10) / 100
      return {
        counts,
        seconds: seconds(Date.now()),
        passages: passages.map((e) => ({
          name: e.name,
          at: seconds(e.at),
          offset: +e.offset.toFixed(2),
          loop: e.loop,
          ...(e.peak !== undefined
            ? {
                peak: +e.peak.toFixed(4),
                first: e.first && seconds(e.first),
                last: e.last && seconds(e.last),
                end: e.end && seconds(e.end),
              }
            : {}),
        })),
      }
    }
  }
  window.readCues = () => events
  window.mixer = (name) => {
    const src = voices.get(name)
    if (!src) return null
    const nodes = []
    let node = src
    while ((node = path.get(node))) {
      if (node.gain) nodes.push(node.gain.value)
      if (nodes.length > 6) break
    }
    return nodes
  }
  AudioNode.prototype.connect = function (destination, ...rest) {
    const result = connect.call(this, destination, ...rest)
    path.set(this, destination)
    if (!survey && destination === this.context.destination) {
      tap ??= this.context.createMediaStreamDestination()
      connect.call(this, tap)
    }
    return result
  }
  AudioBufferSourceNode.prototype.start = function (...args) {
    const result = start.apply(this, args)
    const name = urls.get(this.buffer)
    const rate = this.playbackRate.value
    if (!survey) voices.set(name, this)
    const event = {
      name,
      rate,
      state: this.context.state,
      at: Date.now(),
      loop: this.loop,
      offset: args[1] || 0,
      channels: this.buffer.numberOfChannels,
      seconds: this.buffer.duration,
    }
    if (survey) {
      counts[name] = (counts[name] || 0) + 1
      if (music.has(name)) {
        event.peak = 0
        current.set(this, event)
        this.addEventListener(
          'ended',
          () => {
            current.delete(this)
            event.end = Date.now()
          },
          { once: true },
        )
      }
      if (weather.has(name) || music.has(name) || name === 'bell') passages.push(event)
      return result
    }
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
  for (const name of ['slap', 'mill', 'clack', 'chime', 'forest', 'gust', 'daybreak', 'wrap'])
    assert(counts[name] > 0, name + ' missing')
  assert(sample?.length > 1000, 'no captured mix')
  await writeFile(path + '.webm', Uint8Array.from(sample))
  const pitch = steps.map((e) => e.rate)
  return { counts, snowTakes: 8, minPitch: Math.min(...pitch), maxPitch: Math.max(...pitch) }
}

// Optional evidence recording. Preserve the live Web Audio output on its
// original destination. Also tap the post-compressor mix on the game page.
// We don't have access to a microphone and never ask for one.
export function recordMix(bits = 112000) {
  const link = AudioNode.prototype.connect
  let started = false
  AudioNode.prototype.connect = function (target, ...options) {
    const result = link.call(this, target, ...options)
    if (started || target !== this.context.destination) return result
    const ctx = this.context
    const copy = ctx.createMediaStreamDestination()
    link.call(this, copy)
    const recorder = new MediaRecorder(copy.stream, {
      mimeType: 'audio/webm;codecs=opus',
      audioBitsPerSecond: bits,
    })
    const chunks = []
    recorder.addEventListener('dataavailable', (e) => chunks.push(e.data))
    const start = () => {
      if (started || ctx.state !== 'running') return
      started = true
      const at = Date.now()
      recorder.start(1000)
      window.takeMix = () =>
        new Promise((resolve, reject) => {
          const through = Date.now()
          recorder.addEventListener('stop', () => {
            const r = new FileReader()
            r.onload = () => resolve({ at, through, bytes: r.result.split(',')[1] })
            r.onerror = reject
            r.readAsDataURL(new Blob(chunks, { type: recorder.mimeType }))
          })
          recorder.stop()
        })
    }
    ctx.addEventListener('statechange', start)
    start()
    return result
  }
}
