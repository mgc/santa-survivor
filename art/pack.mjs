import { bakeShadows } from './shadows.mjs'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { dedup, weld, meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
import sharp from 'sharp'
import { mkdir, readFile } from 'node:fs/promises'

// Carry normalized channels through Blender in two UV pairs. Convert
// before welding so shared positions at a hinge retain their own weights.
function packPairs(primitive, first, attribute) {
  const a = 'TEXCOORD_' + first
  const b = 'TEXCOORD_' + (first + 1)
  const left = primitive.getAttribute(a)
  const right = primitive.getAttribute(b)
  const pairs = new Uint8Array(left.getCount() * 4)
  for (let i = 0; i < left.getCount(); i++) {
    const values = [...left.getElement(i, []), ...right.getElement(i, [])]
    for (let j = 0; j < 4; j++) pairs[4 * i + j] = Math.round(values[j] * 255)
  }
  primitive.setAttribute(a, null).setAttribute(b, null)
  primitive.setAttribute(attribute, left.setType('VEC4').setArray(pairs).setNormalized(true))
  right.dispose()
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({
    'meshopt.encoder': MeshoptEncoder,
    'meshopt.decoder': MeshoptDecoder,
  })
await mkdir('public/models', { recursive: true })
for (const name of process.argv.slice(2)) {
  if (name === 'outpost' || name === 'landmarks') {
    const [map, width, height] =
      name === 'outpost' ? ['workshop', 128, 192] : ['banks', 512, 384]
    const pixels = await readFile('.work/' + map + '.rgb')
    await sharp(pixels, { raw: { width, height, channels: 3 } })
      .webp({ lossless: true, effort: 6 })
      .toFile('public/' + map + '.webp')
  }
  const doc = await io.read('.work/' + name + '.glb')
  for (const mesh of doc.getRoot().listMeshes()) {
    if (!mesh.listPrimitives()[0].getAttribute('COLOR_0'))
      throw Error('No vertex paint in ' + mesh.getName())
  }
  // Transfer the two strongest visible bulbs to one normalized vertex
  // attribute. No runtime traversal of the string or per-bulb light list.
  if (name === 'grove') {
    const tree = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === 'Yule')
    const primitive = tree.getMesh().listPrimitives()[0]
    const tips = primitive.getAttribute('TEXCOORD_1')
    primitive.setAttribute('TEXCOORD_1', null)
    primitive.setAttribute('_TIP', tips)
    packPairs(primitive, 2, '_BULBS')
  }
  if (name === 'landmarks') {
    for (const mesh of doc.getRoot().listMeshes()) {
      // The shadow wedges have no spray UVs.
      if (/^(BlueSpruce|FlagFir|MarkedPine|ArchSprays|ConeBough)(Shadow)?$/.test(mesh.getName()))
        packPairs(mesh.listPrimitives()[0], mesh.getName().endsWith('Shadow') ? 0 : 1, '_WIND')
    }
  }
  await doc.transform(
    dedup(),
    weld(),
    meshopt({
      encoder: MeshoptEncoder,
      level: 'medium',
      quantizePosition: 15,
      quantizeNormal: 10,
    }),
  )
  // Keep the sculptor's AO / roughness / metalness in one normalized,
  // four-byte vertex fetch. The spare byte can carry a deformation weight.
  for (const primitive of doc
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())) {
    const attr = primitive.getAttribute('_SURFACE')
    if (!attr || attr.getType() === 'VEC4') continue
    const weight = primitive.getAttribute('_HAIR') ?? primitive.getAttribute('_BREATH')
    const data = new Uint8Array(4 * attr.getCount())
    const v = []
    for (let i = 0; i < attr.getCount(); i++) {
      attr.getElement(i, v)
      for (let j = 0; j < 3; j++) data[4 * i + j] = Math.round(v[j] * 255)
      if (weight) data[4 * i + 3] = Math.round(weight.getScalar(i) * 255)
    }
    weight?.dispose()
    attr.setType('VEC4').setArray(data).setNormalized(true)
  }
  bakeShadows(doc)
  await io.write('public/models/' + name + '.glb', doc)
}
