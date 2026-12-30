import validator from 'gltf-validator'
import sharp from 'sharp'
import { readFile, readdir } from 'node:fs/promises'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import assert from 'node:assert/strict'
await MeshoptDecoder.ready
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const nodeNames = new Set()
for (const file of await readdir('public/models')) {
  if (!file.endsWith('.glb')) continue
  const data = await readFile('public/models/' + file)
  const doc = await io.readBinary(data)
  // Runtime lookup uses a shared registry for all loaded GLBs. Reject two
  // distinct assets with the same node name, regardless of download order.
  const nodes = doc.getRoot().listNodes()
  for (const node of nodes) {
    if (!node.getMesh()) continue
    const name = node.getName()
    assert(name && !nodeNames.has(name), file + ' has missing or duplicate mesh name ' + name)
    nodeNames.add(name)
    const source = node.getExtras().castsFor
    if (source) {
      const parent = nodes.find((o) => o.getName() === source)
      assert(parent, name + ' is missing its painted mesh')
      const [original] = parent.getMesh().listPrimitives()
      const [caster] = node.getMesh().listPrimitives()
      // The runtime pairs the new indices with the original vertex buffer.
      assert.equal(caster.getAttribute('POSITION'), original.getAttribute('POSITION'))
      assert.deepEqual(node.getWorldMatrix(), parent.getWorldMatrix())
      const count = caster.getIndices().getCount()
      assert(count > 0 && count < original.getIndices().getCount(), name + ' is not reduced')
    }
    for (const primitive of node.getMesh().listPrimitives()) {
      assert(primitive.getAttribute('COLOR_0'), name + ' has no vertex paint')
      const mask = /^(YuleHood|YuleJaw|YuleGlove|YuleArm|YuleMantle|YuleBoot)$/.test(name)
      const finished = ['cast.glb', 'mill.glb', 'outpost.glb', 'kit.glb', 'horse.glb'].includes(file)
      if (!source && (mask || name.startsWith('Guard') || finished)) {
        const surface = primitive.getAttribute('_SURFACE')
        assert(surface && surface.getNormalized(), name + ' missing normalized surface data')
        assert.equal(surface.getType(), 'VEC4')
        assert.equal(surface.getCount(), primitive.getAttribute('POSITION').getCount())
        const packed = surface.getArray()
        assert(packed instanceof Uint8Array, name + ' needs a four-byte surface')
        let occluded = false,
          exposed = false,
          metal = false,
          dielectric = false
        for (let i = 0; i < packed.length; i += 4) {
          assert(packed[i + 1] > 0, name + ' has no roughness')
          occluded ||= packed[i] < 80
          exposed ||= packed[i] > 220
          metal ||= packed[i + 2] > 205
          dielectric ||= packed[i + 2] === 0
        }
        if (mask || ['MagicMill', 'SleepingCabin', 'Eaves', 'Deck'].includes(name)) {
          assert(process.env.FAST || (occluded && exposed), name + ' missing baked AO range')
          assert(metal && dielectric, name + ' is missing a surface class')
        }
      }
      if (
        ['BlueSpruce', 'FlagFir', 'MarkedPine', 'ArchSprays', 'ConeBough', 'Yule'].includes(
          name,
        )
      ) {
        const uv = primitive.getAttribute('TEXCOORD_0')
        assert(uv, name + ' is missing its needle mask')
        if (name === 'Yule') {
          const tip = primitive.getAttribute('_TIP')
          const lights = primitive.getAttribute('_BULBS')
          assert.equal(tip.getCount(), uv.getCount())
          assert.equal(tip.getType(), 'VEC2')
          assert.equal(lights.getCount(), uv.getCount())
          assert(lights.getNormalized() && lights.getArray() instanceof Uint8Array)
        }
        const v = []
        let sprigs = 0
        for (let i = 0; i < uv.getCount(); i++) sprigs += Number(uv.getElement(i, v)[0] > 0)
        assert(sprigs > 0 && sprigs < uv.getCount(), name + ' needs solid and masked faces')
      }
    }
  }
  const ext = doc
    .getRoot()
    .listExtensionsUsed()
    .find((e) => e.extensionName === 'EXT_meshopt_compression')
  ext?.dispose()
  const result = await validator.validateBytes(await io.writeBinary(doc))
  const { numErrors, numWarnings, messages } = result.issues
  console.log(
    file,
    data.length,
    'bytes',
    doc.getRoot().listMeshes().length,
    'meshes',
    numErrors,
    'errors',
    numWarnings,
    'warnings',
  )
  if (numErrors || numWarnings) console.log(messages.slice(0, 3))
  assert.equal(numErrors, 0)
}

// These linear channels have specific meanings in the shaders. A color
// conversion, a flip or a missing slice can still leave a valid image file.
for (const [name, width, height] of [
  ['paint', 512, 512],
  ['relief', 512, 512],
  ['ripples', 256, 256],
  ['bark', 512, 512],
  ['needles', 1024, 768],
  ['horizon', 673, 673],
  ['workshop', 128, 192],
  ['banks', 512, 384],
]) {
  const image = sharp('public/' + name + '.webp')
  const { data, info } = await image.clone().raw().toBuffer({ resolveWithObject: true })
  assert.deepEqual([info.width, info.height, info.channels], [width, height, 3], name)
  const { channels } = await image.stats()
  assert(
    channels.every((c) => c.max - c.min > 64),
    name + ' is missing data',
  )
  if (name === 'relief' || name === 'ripples' || name === 'bark') {
    for (const c of channels.slice(0, 2)) {
      assert(
        Math.abs(c.mean - 127.5) < 2 && c.stdev > 8,
        name + ' needs centered slopes in R and G',
      )
    }
    if (name === 'ripples')
      assert(channels[2].max > 220 && channels[2].mean < 80, 'lost caustic highlights')
  }
  if (name === 'horizon') {
    const shade = (x, z) =>
      data[
        (Math.round(((z + 108) / 144) * (height - 1)) * width +
          Math.round(((x + 72) / 144) * (width - 1))) *
          3
      ]
    assert(
      shade(-12, -3.4) > shade(2, 17) + 60,
      'the cabin should block more sky than the open yard',
    )
  }
  if (name === 'banks') {
    const pixel = (x, y, c) => data[(x + y * width) * 3 + c]
    const glyphs = []
    for (let i = 0; i < 3; i++) {
      let bright = 0
      for (let y = 0; y < 192; y++)
        for (let x = 128 * i; x < 128 * (i + 1); x++) {
          if (pixel(x, y, 1) > 127) {
            bright++
            assert(pixel(x, y, 2) > 190, 'inscription should lie on stone')
          }
        }
      assert(bright > 300, 'lost a rune in the reflection')
      glyphs.push(bright)
    }
    assert.equal(new Set(glyphs).size, 3, 'the three inscriptions should be different')
    for (const row of [192, 288]) {
      assert(pixel(256, row + 12, 2) === 0, 'lost the opening under the bridge')
      assert(pixel(256, row + 72, 2) > 192, 'missing bridge parapet')
    }
  }
  if (name === 'needles') {
    // A second transparent tile, a swapped channel or a color transform
    // can still give a valid file. Test what the cutout shaders consume.
    const tiles = [
      { area: 0, ice: 0 },
      { area: 0, ice: 0 },
    ]
    for (let i = 0; i < data.length; i += 3) {
      const x = (i / 3) % width
      const tile = tiles[Number(x >= width / 2)]
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      assert(g <= r + 3 && b <= r + 3, 'spruce paint must be premultiplied')
      tile.area += r / 255
      if (r > 165 && b > r * 0.779) tile.ice++
    }
    const [dense, rime] = tiles
    assert(dense.area > rime.area && rime.area > width * height * 0.073, 'missing needle cover')
    assert(rime.ice > dense.ice + 80, 'lost frost on the spruce tips')
  }
  if (name === 'workshop') {
    const contrast = []
    for (let j = 0; j < 3; j++) {
      let variation = 0
      for (let y = j * 64; y < (j + 1) * 64; y++)
        for (let x = 0; x < width; x++) {
          const p = (x + y * width) * 3
          const q = (((x + 1) % width) + y * width) * 3
          for (let c = 0; c < 3; c++) variation += Math.abs(data[p + c] - data[q + c])
        }
      contrast.push(variation)
    }
    assert(
      contrast[0] > contrast[1] && contrast[1] > contrast[2] && contrast[2] > 0,
      'probe slices should get progressively softer with roughness',
    )
  }
  console.log(name + '.webp', width + 'x' + height, 'channels verified')
}
