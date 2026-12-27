import validator from 'gltf-validator'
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
