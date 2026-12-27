import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { duration } from './acting.js'

// The game stores quantized attributes, including a padded fourth normal lane.
// For interchange, unpack those and omit shader-only properties and helpers.
function portable(source) {
  const g = new T.BufferGeometry()
  g.setIndex(source.index)
  for (const semantic of ['position', 'color', 'normal']) {
    const attr = source.getAttribute(semantic)
    const clean = new T.Float32BufferAttribute(new Float32Array(attr.count * 3), 3)
    const v = new T.Vector3()
    for (let i = 0; i < attr.count; i++) {
      v.fromBufferAttribute(attr, i)
      if (semantic === 'normal') {
        if (v.lengthSq() === 0) v.set(0, 0, -1)
        v.normalize()
      }
      if (semantic === 'color') v.clampScalar(0, 1)
      clean.setXYZ(i, v.x, v.y, v.z)
    }
    g.setAttribute(semantic, clean)
  }
  g.morphAttributes = source.morphAttributes
  g.morphTargetsRelative = source.morphTargetsRelative
  return g
}

// Bake local transforms from the actual IK solve. There is no humanoid
// skeleton here. GLB players can animate ordinary nodes and morph weights.
export async function exportClip(actor, expression, action) {
  const material = new T.MeshStandardMaterial({
    name: 'Pigment',
    side: T.DoubleSide,
    vertexColors: true,
    roughness: 0.78,
  })
  const records = []
  const meshes = new Map()
  actor.sample(0, expression, action)
  function copy(source) {
    if (!source.visible || (source.isMesh && !source.geometry.hasAttribute('color'))) return
    if (source.isMesh && !meshes.has(source.geometry))
      meshes.set(source.geometry, portable(source.geometry))
    const node = source.isMesh ? new T.Mesh(meshes.get(source.geometry), material) : new T.Group()
    node.name = (source.name || 'Joint') + '_' + records.length
    node.position.copy(source.position)
    node.scale.copy(source.scale)
    node.quaternion.copy(source.quaternion)
    const data = { position: [], quaternion: [], scale: [] }
    if (node.morphTargetInfluences) {
      node.morphTargetInfluences.fill(0)
      data.morphTargetInfluences = []
    }
    records.push({ source, node, data })
    for (const child of source.children) {
      const part = copy(child)
      if (part) node.add(part)
    }
    return node
  }
  const root = copy(actor.rig.root)
  const times = Array.from({ length: duration * 30 + 1 }, (_, i) => i / 30)
  for (const t of times) {
    actor.sample(t, expression, action)
    for (const { source, data } of records) {
      for (const [prop, values] of Object.entries(data)) values.push(...source[prop])
    }
  }
  const tracks = []
  for (const { node, data } of records) {
    for (const [prop, values] of Object.entries(data)) {
      const stride = values.length / times.length
      if (
        prop !== 'morphTargetInfluences' &&
        values.every((v, i) => Math.abs(values[i % stride] - v) < 0.000001)
      )
        continue
      const Track =
        prop === 'quaternion'
          ? T.QuaternionKeyframeTrack
          : prop === 'morphTargetInfluences'
            ? T.NumberKeyframeTrack
            : T.VectorKeyframeTrack
      tracks.push(new Track(node.name + '.' + prop, times, values))
    }
  }
  const clip = new T.AnimationClip(action + '_' + expression, duration, tracks)
  return new GLTFExporter().parseAsync(root, { binary: true, animations: [clip] })
}
