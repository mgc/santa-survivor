import * as T from 'three'
import * as original from '@original/scene.ts'
import * as lab from '@lab/scene.ts'
import { gameRenderer } from '@lab/canvas.ts'
import { rendererName, isSoftwareRenderer } from '@lab/graphics.ts'

const $ = (id) => document.getElementById(id)

// Turn the embedded assets into object URLs lazily. The models and their
// material loaders are the shipping ones, with separate base directories.
export function unpack() {
  const data = $('payload')
  const { setups, resources, aliases } = JSON.parse(data.textContent)
  data.remove()
  const cache = new Map()
  T.DefaultLoadingManager.setURLModifier((url) => {
    if (/^(blob|data):/.test(url)) return url
    const key = aliases[url] || url
    if (!cache.has(key)) {
      if (!resources[key]) throw Error('Missing model or texture ' + key)
      const type = key.endsWith('.glb')
        ? 'model/gltf-binary'
        : key.endsWith('.webp')
          ? 'image/webp'
          : 'image/png'
      const raw = atob(resources[key])
      const bytes = new Uint8Array(raw.length)
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
      cache.set(key, URL.createObjectURL(new Blob([bytes], { type })))
      delete resources[key]
    }
    return cache.get(key)
  })
  return setups
}

// Use separate contexts so the two material libraries never share cached
// programs. Only the selected context issues draw calls.
export async function start(name, camera, resize) {
  const api = name === 'lab' ? lab : original
  const canvas = document.createElement('canvas')
  const renderer = gameRenderer(canvas)
  canvas.id = name + '-canvas'
  canvas.hidden = true
  $('world').append(canvas)
  resize(renderer)
  const gl = renderer.getContext()
  // Query once while the default drawing buffer is bound.
  const multisamples = gl.getParameter(gl.SAMPLES)
  const gpu = rendererName(gl)
  $('device').textContent = gpu
  if (isSoftwareRenderer(gpu))
    $('helptext').textContent =
      'Software graphics · Enable hardware acceleration for smoother motion'
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    $('loading').hidden = false
    $('progress').hidden = true
    $('message').textContent = 'Graphics context lost. Reload to reopen the valley.'
  })
  const scene = new T.Scene()
  const models = await api.loadModels((fraction) => {
    $('progress').value = 60 * fraction
  })
  const art = await api.build(scene, renderer, camera, models, (fraction) => {
    $('progress').value = 60 + 30 * fraction
  })
  $('progress').value = 95
  await art.prepare(camera)
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let query = null,
    n = 0,
    since = 0
  const samples = []
  function resetMeter() {
    if (query) gl.deleteQuery(query)
    query = null
    samples.length = n = since = 0
    $('fps').textContent = $('gpu').textContent = '–'
    $('cost').hidden = !ext
  }
  function draw(s, people, dt) {
    const current = art.update(s, people, s.now, dt, camera)
    if (current) renderer.render(current, camera)
  }
  async function prepare(s, people) {
    draw(s, people, 1 / 60)
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    if (!fence) return
    try {
      while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED)
        await new Promise(requestAnimationFrame)
    } finally {
      gl.deleteSync(fence)
    }
  }
  function view(s, people, dt, stamp) {
    if (ext && gl.getParameter(ext.GPU_DISJOINT_EXT)) resetMeter()
    if (query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
      samples.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6)
      gl.deleteQuery(query)
      query = null
    }
    const sample = ext && !query && n % 6 === 0
    if (sample) {
      query = gl.createQuery()
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
    }
    draw(s, people, dt)
    if (sample) gl.endQuery(ext.TIME_ELAPSED_EXT)
    if (!since) {
      since = stamp
      return
    }
    n++
    if (stamp - since >= 1000) {
      $('fps').textContent = Math.round((1000 * n) / (stamp - since))
      if (samples.length) {
        samples.sort((a, b) => a - b)
        $('gpu').textContent = samples[Math.floor(samples.length / 2)].toFixed(2)
      }
      samples.length = n = 0
      since = stamp
    }
  }
  return { renderer, canvas, art, view, resetMeter, prepare, multisamples }
}
