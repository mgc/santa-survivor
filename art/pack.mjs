import { bakeShadows } from './shadows.mjs'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { dedup, weld, meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
import { mkdir } from 'node:fs/promises'
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
await mkdir('public/models', { recursive: true })
for (const name of process.argv.slice(2)) {
  const doc = await io.read('.work/' + name + '.glb')
  for (const mesh of doc.getRoot().listMeshes()) {
    if (!mesh.listPrimitives()[0].getAttribute('COLOR_0'))
      throw Error('No vertex paint in ' + mesh.getName())
  }
  await doc.transform(
    dedup(),
    weld(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15, quantizeNormal: 10 }),
  )
  bakeShadows(doc)
  await io.write('public/models/' + name + '.glb', doc)
}
