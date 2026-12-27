// Clock and snapshot playback shared by the forest and character benchmarks.
import assert from 'node:assert/strict'
import { Shift } from '../src/game/shift.ts'

export function replay() {
  let seed = 4711
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const raf = window.requestAnimationFrame.bind(window)
  const time = performance.now.bind(performance)
  let worker,
    tick = 10000,
    frame
  window.Worker = class {
    constructor() {
      worker = this
      queueMicrotask(() => this.onmessage({ data: { type: 'ready' } }))
    }
    postMessage(m) {
      if (!m.url) return
      performance.now = () => tick
      window.requestAnimationFrame = (fn) => {
        frame = fn
        return 1
      }
      this.onmessage({ data: { type: 'join', data: { roomId: 'replay', sessionId: 'me' } } })
    }
    terminate() {}
  }
  window.booted = () => !!frame
  window.measure = async ({ s, poses, capture, slot, smoke, walk, frameOnly }) => {
    const gl = document.querySelector('#yard').getContext('webgl2')
    const ext = !frameOnly && gl.getExtension('EXT_disjoint_timer_query_webgl2')
    if (!capture && !frameOnly && !ext) throw Error('This benchmark requires WebGL 2 GPU timers')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const driver = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
    const queries = [],
      gpu = [],
      cpu = [],
      intervals = []
    function collect() {
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('GPU timer disjoint')
      while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = queries.shift()
        gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6)
        gl.deleteQuery(q)
      }
    }
    if (capture) {
      // Capture composited browser images separately. The reference
      // uses an alpha channel, so a raw PNG would unpremultiply the
      // coverage around needles and produce a false bright fringe.
      const atStart = window.programLinks
      if (walk) {
        let i = 0
        const move = () => {
          Object.assign(s.players.me, poses[i])
          if (s.sleds[0]) Object.assign(s.sleds[0], poses[i])
        }
        move()
        window.travel = (until) => {
          for (; i < until; i++) {
            tick += 1000 / 60
            s.now += 1000 / 60
            if (i % 2 === 0) {
              move()
              worker.onmessage({ data: { type: 'snap', data: structuredClone(s) } })
            }
            window.draws = { calls: 0, triangles: 0 }
            frame(tick)
          }
          if (gl.getError()) throw Error('WebGL failure during visibility test')
          return window.draws
        }
      }
      for (let i = 0; i < (smoke ? 4 : 36); i++) {
        tick += 1000 / 60
        s.now += 1000 / 60
        worker.onmessage({ data: { type: 'snap', data: structuredClone(s) } })
        window.draws = { calls: 0, triangles: 0 }
        frame(tick)
      }
      if (capture === 'movie') {
        // Render two actual game updates per film frame. This path is
        // separate from both the stills and the performance samples.
        window.advance = (pose) => {
          Object.assign(s.players.me, pose)
          for (let i = 0; i < 2; i++) {
            tick += 1000 / 60
            s.now += 1000 / 60
            if (!i) worker.onmessage({ data: { type: 'snap', data: structuredClone(s) } })
            frame(tick)
          }
          if (gl.getError()) throw Error('WebGL failure in motion capture')
        }
      }
      if (gl.getError()) throw Error('WebGL failure during capture')
      return {
        driver,
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        samples: gl.getParameter(gl.SAMPLES),
        alpha: gl.getContextAttributes().alpha,
        postLoadLinks: window.programLinks - atStart,
        shadowStorage: window.shadowStorage,
        ...window.draws,
      }
    }
    let previous
    for (let i = -60; i < poses.length; i++) {
      const stamp = await new Promise(slot === undefined ? raf : (fn) => parent.nextFrame(slot, fn))
      tick += 1000 / 60
      s.now += 1000 / 60
      if (i % 2 === 0) {
        const pose = poses[Math.max(i, 0)]
        Object.assign(s.players.me, pose)
        if (s.sleds[0]) Object.assign(s.sleds[0], pose)
        worker.onmessage({ data: { type: 'snap', data: structuredClone(s) } })
      }
      if (i >= 0) {
        intervals.push(stamp - previous)
        if (ext) {
          const q = gl.createQuery()
          queries.push(q)
          gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
        }
      }
      const start = time()
      frame(tick)
      if (i >= 0) {
        cpu.push(time() - start)
        if (ext) gl.endQuery(ext.TIME_ELAPSED_EXT)
      }
      previous = stamp
      if (ext) collect()
    }
    // Uncapped animation callbacks can fire many times before the GPU has
    // finished the last query. Drain outside the timed interval in wall time.
    gl.flush()
    const deadline = time() + 5000
    while (queries.length && time() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 4))
      collect()
    }
    const error = gl.getError()
    if (error || queries.length || (ext && !gpu.some((ms) => ms > 0)))
      throw Error('Incomplete GPU sample, error ' + error + ', pending ' + queries.length)
    return {
      driver,
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      gpu,
      cpu,
      intervals,
      // For optional correlation with a separate local telemetry log.
      lastCallback: performance.timeOrigin + previous,
    }
  }
}

export function route(points, yaw, sled, round) {
  const game = new Shift(8127),
    now = 1734999236000
  for (const id of ['me', 'friend']) game.join(id, now)
  for (const id of ['me', 'friend']) game.press(id, { round: 0, key: 'ready', seq: 1, yaw }, now)
  const s = game.s
  assert.equal(s.phase, 'working')
  Object.assign(s, { weather: 'sun', round, started: now - 60000, deadline: now + 240000 })
  Object.assign(s.players.me, { yaw, aim: yaw, face: yaw, ack: 100000 })
  if (sled) {
    s.players.me.sled = ++s.serial
    s.players.me.y = 0.57
    s.sleds.push({ id: s.serial, cargo: [], riders: ['me'], pusher: '', yaw })
  }
  // Traverse each segment in proportion to its length, using the same
  // camera yaw on every run. The chase camera handles the slopes and walls.
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z))
  const length = lengths.reduce((a, b) => a + b)
  const step = length / 300
  let segment = 0,
    pos = 0
  const poses = Array.from({ length: 300 }, (_, i) => {
    while (i * step - pos > lengths[segment]) pos += lengths[segment++]
    const a = points[segment],
      b = points[segment + 1]
    const dx = (b.x - a.x) / lengths[segment],
      dz = (b.z - a.z) / lengths[segment]
    return {
      x: a.x + dx * (i * step - pos),
      z: a.z + dz * (i * step - pos),
      vx: dx * 60 * step,
      vz: dz * 60 * step,
    }
  })
  return { s, poses }
}
