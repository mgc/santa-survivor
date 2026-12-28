import assert from 'node:assert/strict'
import test from 'node:test'
import { isSoftwareRenderer, rendererName, GraphicsRate } from '../src/graphics.ts'

test('detects CPU renderers, including the Windows playtest report', () => {
  for (const name of [
    'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    'ANGLE (Microsoft, D3D11 WARP, D3D11)',
    'llvmpipe (LLVM 15.0.7, 256 bits)',
    'softpipe',
    'Mesa OffScreen Software Rasterizer',
    'Apple Software Renderer',
  ])
    assert.equal(isSoftwareRenderer(name), true, name)
})

test('leaves physical GPUs and generic or masked descriptions alone', () => {
  for (const name of [
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Microsoft Corporation, D3D12 (NVIDIA GeForce RTX 4080), OpenGL 4.6)',
    'ANGLE (Intel, Intel(R) UHD Graphics 620, D3D11)',
    'Mesa AMD Radeon RX 6700 XT (RADV NAVI22)',
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)',
    'WebKit WebGL',
    'Mozilla',
    '',
  ])
    assert.equal(isSoftwareRenderer(name), false, name)
})

test('reads the actual renderer when allowed and handles missing or disabled debug info', () => {
  const context = {
    RENDERER: 0x1f01,
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 0x9246 }),
    getParameter: (id: number) => (id === 0x9246 ? 'SwiftShader' : 'WebKit WebGL'),
  }
  assert.equal(rendererName(context), 'SwiftShader')
  assert.equal(rendererName({ ...context, getExtension: () => null }), 'WebKit WebGL')
  const restricted = {
    ...context,
    getExtension() {
      throw new Error('Access denied')
    },
  }
  assert.equal(isSoftwareRenderer(rendererName(restricted)), false)
})

test('Low caps 3D pixel work at any aspect ratio and never enlarges small canvases', () => {
  const rate = new GraphicsRate()
  for (const [w, h] of [
    [3840, 2160],
    [1280, 720],
    [685, 566],
    [3440, 1440],
    [411, 920],
  ]) {
    const ratio = rate.lowPixelRatio(w, h)
    const pixels = Math.floor(ratio * w) * Math.floor(ratio * h)
    assert(pixels <= 480 * 270)
    assert(pixels > 0.98 * 480 * 270)
  }
  assert.equal(rate.lowPixelRatio(320, 180), 1)
})

test('a slow welcome needs two consecutive seconds under 20 FPS after the reveal', () => {
  for (const fps of [1, 5, 12, 19, 20, 30, 60, 120]) {
    const rate = new GraphicsRate()
    for (let n = 0; n <= 3 * fps; n++) {
      assert.equal(
        rate.frame(Math.round((n * 1000) / fps), false) === 'low',
        fps < 20 && n === 3 * fps,
      )
    }
  }
})

test('a hitch, recovery, or time spent away from the visible welcome cannot cause a fallback', () => {
  const rate = new GraphicsRate()
  assert(!rate.frame(0, false))
  assert(!rate.frame(5000, false))
  for (let i = 1; i <= 50; i++) assert(!rate.frame(5000 + i * 20, false))
  assert(!rate.frame(7000, false))
  rate.reset()
  for (let i = 0; i < 30; i++) assert(!rate.frame(72000 + i * 100, false))
  assert(rate.frame(75000, false))
})

test('only Low can scale its drawing buffer, with a longer wait to scale back up', () => {
  const rate = new GraphicsRate()
  const width = () => 1920 * rate.lowPixelRatio(1920, 1080)
  const sample = (start: number, fps: number, seconds: number) => {
    let changes = 0
    for (let i = 0; i <= fps * seconds; i++) {
      const action = rate.frame(start + Math.round((i * 1000) / fps), true)
      assert.notEqual(action, 'low')
      if (action === 'resize') changes++
    }
    return changes
  }
  assert.equal(width(), 480)
  assert.equal(sample(0, 20, 3), 1)
  assert.equal(width(), 384)
  assert.equal(sample(4000, 30, 10), 0)
  assert.equal(sample(15000, 60, 4), 0)
  assert.equal(sample(19000, 60, 3), 1)
  assert.equal(width(), 480)
  sample(23000, 5, 30)
  assert.equal(width(), 256)
  sample(55000, 60, 60)
  assert.equal(width(), 864)
})
