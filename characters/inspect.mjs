// Read the JSON chunk only. Never fetch any of the asset's dependencies.
import { open } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export async function inspect(path) {
  const file = await open(path, 'r')
  try {
    const header = Buffer.alloc(20)
    const { bytesRead } = await file.read(header)
    const length = header.readUInt32LE(8)
    const size = header.readUInt32LE(12)
    if (
      bytesRead !== 20 ||
      header.toString('ascii', 0, 4) !== 'glTF' ||
      header.readUInt32LE(4) !== 2 ||
      header.toString('ascii', 16) !== 'JSON' ||
      size > length - 20 ||
      size > 64 * 1024 * 1024
    )
      throw Error('Expected GLB 2 with a JSON chunk up to 64 MiB')
    const raw = Buffer.alloc(size)
    if ((await file.read(raw)).bytesRead !== size) throw Error('Incomplete JSON chunk')
    const g = JSON.parse(raw.toString('utf8'))
    const meshes = g.meshes ?? []
    const animations = g.animations ?? []
    const primitives = meshes.flatMap((m) => m.primitives)
    const faces = primitives.map((p) => {
      const n = g.accessors[p.indices ?? p.attributes.POSITION].count
      const mode = p.mode ?? 4
      return mode === 4 ? n / 3 : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0
    })
    const channels = animations.flatMap((a) => a.channels)
    const skins = g.skins ?? []
    const joints = new Set(skins.flatMap((s) => s.joints))
    return {
      file: path,
      generator: g.asset.generator,
      bytes: length,
      jsonBytes: size,
      headerOnly: (await file.stat()).size < length,
      meshes: meshes.length,
      primitives: primitives.length,
      triangles: faces.reduce((n, f) => n + f, 0),
      images: g.images?.length ?? 0,
      skins: skins.length,
      uniqueJoints: joints.size,
      possibleFacialJoints: [...joints]
        .map((i) => g.nodes[i].name)
        .filter((n) => /eye|brow|lip|mouth|jaw|cheek/i.test(n)),
      morphs: meshes.flatMap((m, index) =>
        !m.primitives.some((p) => p.targets?.length)
          ? []
          : {
              mesh: m.name ?? g.nodes?.find((n) => n.mesh === index)?.name ?? index,
              count: Math.max(...m.primitives.map((p) => p.targets?.length ?? 0)),
              names: m.extras?.targetNames ?? [],
            },
      ),
      clips: animations.length,
      examples: animations.slice(0, 6).map((a) => a.name),
      paths: [...new Set(channels.map((c) => c.target.path))],
      weightChannels: channels.filter((c) => c.target.path === 'weights').length,
      extensions: g.extensionsUsed ?? [],
    }
  } finally {
    await file.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = process.argv.slice(2)
  if (!paths.length) paths.push('public/models/cast.glb')
  for (const path of paths) console.log(JSON.stringify(await inspect(path), null, 2))
}
