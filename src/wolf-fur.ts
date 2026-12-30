import * as T from 'three'
import { indoors } from './game/interior.ts'
import type { Model, Models } from './models.ts'
import { random } from './random.ts'

// Four tufts, each drawn as a handful of small locks with finer guard hairs.
// Store pigment premultiplied by coverage to keep the mipmaps free of halos.
function strands() {
  const width = 96,
    height = 160,
    atlas = 4 * width
  const pixels = new Uint8Array(2 * atlas * height)
  const rand = random(41271)
  for (let tile = 0; tile < 4; tile++) {
    for (let clump = 0; clump < 9; clump++) {
      const root = 0.17 + (0.66 * (clump + rand())) / 9
      const tip = 0.5 + 0.66 * (root - 0.5) + 0.11 * (rand() - 0.5)
      const sweep = 0.085 * (rand() - 0.5)
      const reach = 0.66 + 0.25 * rand() - 0.47 * Math.abs(root - 0.5)
      for (let hair = 0; hair < 7; hair++) {
        const start = root + (rand() - 0.5) * 0.19
        const end = tip + (rand() - 0.5) * (hair ? 0.095 : 0.36)
        const arc = sweep + (rand() - 0.5) * 0.048
        const shade = 0.116 + 0.849 * rand()
        const length = Math.min(0.99, reach * (hair ? 0.76 + 0.32 * rand() : 1.24))
        const breadth = hair ? 0.85 + rand() * 1.41 : 1.27
        for (let y = 0; y < length * height; y++) {
          const u = y / (length * height)
          const x = width * (start + (end - start) * u + arc * 4 * u * (1 - u))
          const radius = breadth * (0.5 - 0.47 * u * u) * Math.min(1, 6 * u)
          for (let i = Math.floor(x) - 2; i <= x + 2; i++) {
            const a = Math.min(1, radius + 0.5 - Math.abs(i + 0.5 - x))
            if (a <= 0 || i < 1 || i >= width - 1) continue
            const j = 2 * (y * atlas + width * tile + i)
            pixels[j] = Math.round(255 * a + (1 - a) * pixels[j])
            pixels[j + 1] = Math.round(255 * a * shade + (1 - a) * pixels[j + 1])
          }
        }
      }
    }
  }
  const map = new T.DataTexture(pixels, atlas, height, T.RGFormat)
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.generateMipmaps = true
  map.anisotropy = 2
  map.needsUpdate = true
  return map
}

// The blunt ends of the carved haunch locks need their own coat.
function haunch(z: number, nz: number) {
  return z > 0.26 && z < 0.36 && nz < -0.7
}

// Combing follows the original tuft shapes in art/beasts.py. Coordinates
// are in the owning joint's frame, +Z from the bridge of the nose to the tail.
function comb(name: string, p: T.Vector3, n: T.Vector3, color: T.Vector3, flow: T.Vector3) {
  const { x, y, z } = p
  const side = Math.sign(x)
  const ax = Math.abs(x)
  if (name === 'WolfTorso') {
    if (haunch(z, n.z)) {
      n.set(0.52 * side, 0.19, -0.7).normalize()
      flow.set(1.08 * side, -0.05, 0.87)
      return 0.163
    }
    // Discard inward-facing surfaces of the overlapping shoulder locks.
    if (
      x * n.x + (y - 0.11) * n.y < -0.035 ||
      (ax < 0.206 && y > -0.07 && y < 0.28 && z < -0.13)
    )
      return 0
    if (z < -0.52 && y < 0.16 && color.z > 0.24) {
      flow.set(0.29 * side, -1, 0.31)
      return 0.143
    }
    flow.set((z > 0.16 && z < 0.34 ? 0.56 : 0.23) * side, 0.88 * (y - 0.33), 1)
    return z > 0.45 ? 0.142 : 0.175
  }
  if (name === 'WolfBrush') {
    if ((x - 0.065 * z) * n.x + (y + 0.35 * z) * n.y < -0.015) return 0
    flow.set(0.18 + 0.36 * side, -0.65 + 0.38 * z, 1)
    return 0.172
  }
  // Keep the dark fur on the outer rim of the eye, clear of the pupil.
  if (name === 'WolfMask' && ax > 0.211 && z < -0.18 && y > 0 && color.z < 0.03) {
    flow.set(side, 2.4 * y - 0.16, 0.51)
    return 0.047
  }
  // The warm ear lining only has wisps at its base. Leave nose leather,
  // lips, teeth, tongue and claws clean.
  if (name === 'WolfEar') {
    if (color.x > color.z && y > 0.117) return 0
    flow.set(0.32, 1, 0.45)
    return color.x > color.z ? 0.039 : 0.062
  }
  if (color.z < 0.041 || color.x > color.z) return 0
  if (name === 'WolfMask') {
    if (z < -0.595 || (z < -0.25 && y < -0.096)) return 0
    if (x * n.x + (y - 0.045) * n.y < -0.029) return 0
    if (ax > 0.19 && z > -0.26) {
      flow.set(0.86 * side, 2.12 * y - 0.26, 0.87)
      return 0.133
    }
    if (y < 0.097 && z < -0.27) {
      if (color.z < 0.156 && y < -0.03) return 0
      if (ax > 0.087 && y > 0.005 && z > -0.36) return 0
      flow.set(x * 3, 0.215, 1)
      return z < -0.4 ? 0.054 : 0.039
    }
    flow.set(4.4 * x, 0.51, 0.85)
    return 0.084
  }
  if (name === 'WolfJaw') {
    if (y > (z < -0.418 ? -0.101 : -0.072) || n.y > 0.15) return 0
    if (n.z < -0.72) {
      flow.set(0.4 * side, -0.75, 0.21)
      return 0.028
    }
    flow.set(0.14 * side, -0.24, 1)
    return z < -0.29 ? 0.043 : 0.059
  }
  if (name === 'WolfPaw') {
    if (y < -0.018) return 0
    flow.set(0.3 * side, -0.48, -1)
    return 0.059
  }
  flow.set(0.09 * side, -1, 0.21 + z)
  return name === 'WolfThigh' ? 0.101 : 0.072
}

// Short hair needs more roots per square metre to cover the skin.
const densities: Record<string, number> = {
  WolfTorso: 412,
  WolfBrush: 420,
  WolfMask: 1700,
  WolfEar: 1790,
  WolfPaw: 1120,
  WolfJaw: 3960,
}

// Sample the indexed coat once on load. Each card occupies four short GPU
// attributes, shared by the entire pack for the lifetime of these meshes.
function groom(parts: Pick<Model, 'name' | 'geometry'>[]) {
  const rand = random(19171)
  const roots: number[] = [],
    directions: number[] = [],
    normals: number[] = [],
    colors: number[] = []
  const face = new T.Triangle(),
    shade = new T.Triangle(),
    pigment = new T.Triangle()
  function sample(triangle: T.Triangle, out: T.Vector3, u: number, v: number) {
    return out
      .copy(triangle.a)
      .multiplyScalar(1 - u)
      .addScaledVector(triangle.b, u - v)
      .addScaledVector(triangle.c, v)
  }
  const p = new T.Vector3(),
    n = new T.Vector3(),
    c = new T.Vector3()
  const flow = new T.Vector3(),
    work = new T.Vector3()
  for (const [joint, { name, geometry }] of parts.entries()) {
    const { position, normal, color } = geometry.attributes
    const faces = geometry.index!
    const density = densities[name] ?? 635
    for (let i = 0; i < faces.count; i += 3) {
      const a = faces.getX(i),
        b = faces.getX(i + 1),
        d = faces.getX(i + 2)
      face.setFromAttributeAndIndices(position, a, b, d)
      const cap = name === 'WolfTorso' && haunch(face.a.z, normal.getZ(a))
      const count = Math.floor((cap ? 2100 : density) * face.getArea() + rand())
      if (!count) continue
      shade.setFromAttributeAndIndices(normal, a, b, d)
      pigment.setFromAttributeAndIndices(color, a, b, d)
      for (let k = 0; k < count; k++) {
        const u = Math.sqrt(rand()),
          v = u * rand()
        sample(face, p, u, v)
        sample(shade, n, u, v).normalize()
        sample(pigment, c, u, v)
        const length = comb(name, p, n, c, flow) * (0.72 + 0.52 * rand())
        if (length <= 0) continue
        flow.addScaledVector(work.set(rand() - 0.5, rand() - 0.5, rand() - 0.5), 0.36)
        flow.addScaledVector(n, -Math.min(0, flow.dot(n)))
        if (flow.lengthSq() < 0.001) continue
        flow.normalize()
        c.multiplyScalar(255 * (0.86 + 0.28 * rand()))
        roots.push(p.x, p.y, p.z, joint)
        directions.push(flow.x * 32767, flow.y * 32767, flow.z * 32767, length * 32767 * 4)
        normals.push(127 * n.x, 127 * n.y, 127 * n.z, 0)
        colors.push(Math.min(255, c.x), Math.min(255, c.y), Math.min(255, c.z), 255 * rand())
      }
    }
  }
  // Stable subsets at lower detail. A prefix must still cover all joints.
  const size = roots.length / 4
  const order = new Uint32Array(size)
  for (let i = 0; i < size; i++) {
    const j = Math.floor(rand() * (i + 1))
    order[i] = order[j]
    order[j] = 4 * i
  }
  function pack(src: number[], dst: T.TypedArray, normalized = true) {
    for (let i = 0; i < size; i++) {
      const j = order[i]
      dst[4 * i] = src[j]
      dst[4 * i + 1] = src[j + 1]
      dst[4 * i + 2] = src[j + 2]
      dst[4 * i + 3] = src[j + 3]
    }
    return new T.InstancedBufferAttribute(dst, 4, normalized)
  }
  return {
    mask: parts.findIndex((p) => p.name === 'WolfMask'),
    torso: parts.findIndex((p) => p.name === 'WolfTorso'),
    position: new T.Float32BufferAttribute(
      [-0.5, 0, 0, 0.5, 0, 0, -0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, 1, 0, 0.5, 1, 0],
      3,
    ),
    // Bent strip followed by the flat version using just the four corners.
    index: new T.Uint16BufferAttribute(
      [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 0, 1, 4, 4, 1, 5],
      1,
    ),
    root: pack(roots, new Float32Array(roots.length), false),
    tuft: pack(directions, new Int16Array(directions.length)),
    coatNormal: pack(normals, new Int8Array(normals.length)),
    color: pack(colors, new Uint8Array(colors.length)),
  }
}

const cache = new WeakMap<Models, ReturnType<typeof groom>>()
let atlas: T.DataTexture | undefined
const fields = /* glsl */ `
  centroid varying vec2 lockUV;
  flat varying vec3 fiber;
  flat varying float coverage;
  flat varying float maskHair;
`

// Loose and worn skins share a material. Match detail() using the current
// draw's transform, even on consecutive draws with no uniform refresh.
const fittedPose = /* glsl */ `
  float d = length(modelViewMatrix[3].xyz);
  float bend = 1.-smoothstep(3.,6.,d);
  float fade = 1.-smoothstep(10.,15.,d);
  float limit = density*(1.17-.7*smoothstep(3.,9.,d))*fade;
  vec4 pose = vec4(0.,0.,limit,fade/(.17*density));
  vec3 worldStem = (modelMatrix*vec4(stem,1.)).xyz;
`

function coat(m: Models, data: ReturnType<typeof groom>, joints: T.Matrix4[]) {
  const { mask, torso } = data
  const rigid = torso < 0
  const g = new T.InstancedBufferGeometry()
  g.setIndex(data.index)
  g.setDrawRange(0, 12)
  g.setAttribute('position', data.position)
  g.setAttribute('root', data.root)
  g.setAttribute('tuft', data.tuft)
  g.setAttribute('normal', data.coatNormal)
  g.setAttribute('color', data.color)
  const dense = data.root.count
  g.instanceCount = dense
  const pose = new T.Vector4()
  const bend = { value: 1 }
  const mat = m.smooth.clone()
  mat.alphaToCoverage = true
  mat.customProgramCacheKey = () => `wolf-fur-${joints.length}-${mask}-${torso}`
  mat.onBeforeCompile = (s, r) => {
    m.smooth.onBeforeCompile(s, r)
    s.uniforms.coat = { value: (atlas ??= strands()) }
    s.uniforms.breeze = m.breeze
    s.uniforms.joint = { value: joints }
    if (rigid) s.uniforms.density = { value: dense }
    else {
      s.uniforms.pose = { value: pose }
      s.uniforms.bend = bend
    }
    const msaa = r.getContext().getContextAttributes()?.antialias
    s.vertexShader =
      fields +
      /* glsl */ `
      attribute vec4 root, tuft;
      uniform mat4 joint[${joints.length}];
      ${rigid ? 'uniform float density;' : 'uniform vec4 pose; uniform float bend;'}
      uniform vec2 breeze;
    ` +
      s.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
        mat4 bone = joint[int(root.w)];
        vec3 objectNormal = normalize(mat3(bone)*normal);
      `,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
        float t = position.y;
        // The fourth color channel carries twist.
        float roll = 2.*color.a-1.;
        vColor.a = 1.;
        float len = .25*tuft.w;
        vec3 stem = (bone*vec4(root.xyz,1.)).xyz;
        ${rigid ? fittedPose : 'vec3 worldStem = stem;'}
        vec3 comb = mat3(bone)*tuft.xyz;
        vec3 side = cross(objectNormal,comb);
        vec3 spread = normalize(side+.23*roll*objectNormal);
        float mane = root.w==${torso}. ? smoothstep(.03,.51,root.y) : 0.;
        float lift = .33 + .11*roll + mane*.28*pose.x - .33*dot(comb,objectNormal);
        float wave = sin(7.*breeze.x-3.4*worldStem.x-.54*worldStem.z);
        vec3 wind = vec3(1.,.08,.16)*breeze.y*(2.25+wave);
        wind.y += pose.y*.093;
        ${rigid ? 'wind = transpose(mat3(modelMatrix))*wind;' : ''}
        vec3 transformed = stem + len * (
           spread * ((.71+.15*t)*position.x) + comb * t +
           objectNormal * (t*(lift+.18*bend*(1.-t))-.026) +
           t*mix(1.,t,bend)*wind*tuft.w);
        fiber = normalize(mat3(modelViewMatrix)*(comb+lift*objectNormal));
        lockUV = vec2((float(gl_InstanceID%4)+position.x+.5)*.25,t);
        maskHair = root.w==${mask}. ? 1. : 0.;
        coverage = clamp((pose.z-float(gl_InstanceID))*pose.w,0.,1.);
      `,
        )
        .replace(
          '#include <fog_vertex>',
          /* glsl */ `
        #include <fog_vertex>
        // The roots facing away are buried. Keep a generous allowance
        // for the wispy edge and the moving crest.
        vec3 view = cameraPosition-worldStem;
        vec3 worldNormal = ${rigid ? 'normalize(mat3(modelMatrix)*objectNormal)' : 'objectNormal'};
        float facing = dot(view,worldNormal)*inversesqrt(.00001+dot(view,view));
        coverage *= smoothstep(-.72,-.49,facing);
        if (coverage < .06) gl_Position = vec4(2., 2., 2., 1.);
      `,
        )
    s.fragmentShader =
      fields +
      'uniform sampler2D coat;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        #include <color_fragment>
        vec2 sampleHair=texture2D(coat,lockUV.xy).rg;
        float hair=sampleHair.r*coverage*smoothstep(.008,.26,lockUV.y);
        if(hair<${msaa ? '.08' : '.41'})discard;
        diffuseColor.a*=hair;
        float tone=sampleHair.g/max(.02,sampleHair.r);
        diffuseColor.rgb*=(.26+1.37*tone)*(.76+.68*lockUV.y);
      `,
        )
        .replace(
          '#include <normal_fragment_begin>',
          /* glsl */ `
        // Use the skin normal on both sides of a lock.
        vec3 normal = normalize(vNormal);
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
        vec3 sky = mix(vec3(.49,.65,1.),vec3(1.,.79,.61),daylight);
        float side = 1.-abs(dot(normal,dir));
        float along = dot(fiber,normalize(dir+axis));
        float lobe = pow(saturate(1.-along*along),9.);
        outgoingLight += maskHair * (.14+.11*daylight+.13*side*side)*diffuseColor.rgb;
        outgoingLight+=sqrt(diffuseColor.rgb)*sky*(.13*lobe+.19*side*side)*(.41+lockUV.y);
        #include <opaque_fragment>
      `,
        )
  }
  function detail(d: number) {
    // Ease the centre pair onto the straight edge before dropping them.
    bend.value = 1 - T.MathUtils.smoothstep(d, 3, 6)
    if (bend.value > 0) g.setDrawRange(0, 12)
    else g.setDrawRange(12, 6)
    // A moving band at the end of the list fades each tuft completely
    // before dropping it from the draw. Thin the pack first, then the outline.
    const near = 1 - T.MathUtils.smoothstep(d, 3, 9)
    const fade = 1 - T.MathUtils.smoothstep(d, 10, 15)
    pose.z = dense * (0.47 + 0.7 * near) * fade
    pose.w = fade / (0.17 * dense)
    g.instanceCount = Math.min(dense, Math.ceil(pose.z))
  }
  return { g, mat, detail, pose }
}

export function wolfFur(m: Models, parent: T.Group, parts: Model[]) {
  const data = cache.get(m) ?? groom(parts)
  cache.set(m, data)
  const { g, mat, detail, pose } = coat(
    m,
    data,
    parts.map((p) => p.matrixWorld),
  )
  const mesh = new T.Mesh(g, mat)
  mesh.name = 'WolfFur'
  mesh.receiveShadow = true
  // Joint matrices already include the root. Give each wolf its own
  // conservative bound and instance count, even though the buffers are shared.
  mesh.matrixWorldAutoUpdate = false
  const bounds = (g.boundingSphere = new T.Sphere(new T.Vector3(), 2.47))
  mesh.intersectsFrustum = (f) => {
    if (m.low) return false
    bounds.center.setFromMatrixPosition(parent.matrixWorld)
    bounds.center.y += 0.8
    const dx = bounds.center.x - m.sceneryEye.x,
      dz = bounds.center.z - m.sceneryEye.y
    return (
      (indoors(parent.position) || dx * dx + dz * dz < 15 * 15) && f.intersectsSphere(bounds)
    )
  }
  mesh.onBeforeRender = (_, __, camera) => detail(bounds.center.distanceTo(camera.position))
  parent.add(mesh)
  return (crouch: number, beat: number) => {
    pose.x = crouch
    pose.y = beat
  }
}

// Comb in the animal's original coordinates, before mirroring either ear
// or fitting the mask to the elf. Only the four fur-bearing parts are needed.
export function wolfskinFur(m: Models, parts: { name: string; matrix: T.Matrix4 }[]) {
  const data = groom(parts.map(({ name }) => ({ name, geometry: m.geometry(name) })))
  const { g, mat, detail } = coat(
    m,
    data,
    parts.map((p) => p.matrix),
  )
  g.boundingSphere = new T.Sphere(new T.Vector3(), 1.1)
  return (item: Model) => {
    const mesh = new T.Mesh(g, mat)
    mesh.name = 'WolfskinFur'
    mesh.receiveShadow = true
    mesh.intersectsFrustum = (f) => !m.low && f.intersectsObject(mesh)
    const center = new T.Vector3()
    mesh.onBeforeRender = (_, __, camera) =>
      detail(center.setFromMatrixPosition(mesh.matrixWorld).distanceTo(camera.position))
    item.add(mesh)
  }
}
