import { bakeShadows } from './shadows.mjs'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { dedup, weld, meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
import sharp from 'sharp'
import { mkdir, readFile } from 'node:fs/promises'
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
    const left = primitive.getAttribute('TEXCOORD_2')
    const right = primitive.getAttribute('TEXCOORD_3')
    const pairs = new Uint8Array(left.getCount() * 4)
    for (let i = 0; i < left.getCount(); i++) {
      const values = [...left.getElement(i, []), ...right.getElement(i, [])]
      for (let j = 0; j < 4; j++) pairs[4 * i + j] = Math.round(values[j] * 255)
    }
    primitive.setAttribute('TEXCOORD_2', null).setAttribute('TEXCOORD_3', null)
    primitive.setAttribute('_BULBS', left.setType('VEC4').setArray(pairs).setNormalized(true))
    right.dispose()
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
  // four-byte vertex fetch. No second UV set, material split or draw.
  for (const attr of doc
    .getRoot()
    .listMeshes()
    .flatMap((mesh) =>
      mesh.listPrimitives().map((primitive) => primitive.getAttribute('_SURFACE')),
    )) {
    if (!attr || attr.getType() === 'VEC4') continue
    const data = new Uint8Array(4 * attr.getCount())
    const v = []
    for (let i = 0; i < attr.getCount(); i++) {
      attr.getElement(i, v)
      for (let j = 0; j < 3; j++) data[4 * i + j] = Math.round(v[j] * 255)
    }
    attr.setType('VEC4').setArray(data).setNormalized(true)
  }
  bakeShadows(doc)
  await io.write('public/models/' + name + '.glb', doc)
}
