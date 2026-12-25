import assert from 'node:assert/strict'
import test from 'node:test'
import { isSoftwareRenderer, rendererName } from '../src/graphics.ts'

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
