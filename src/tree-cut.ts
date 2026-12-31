import * as T from 'three'
import { cutHeight, oakRadius } from './game/timber.ts'

// Divide only the low trunk faces. Keep their original model coordinates
// for the grain and share the two resulting meshes at each standing scale.
// The existing end-grain discs close the stump and the moving shaft.
export function splitTimber(
  tree: T.BufferGeometry,
  end: T.BufferGeometry,
  butt: T.BufferGeometry,
  scale: number,
) {
  const blade = cutHeight / scale
  const xyz = new T.Vector3(),
    other = new T.Vector3()
  function side(upper: boolean) {
    const positions: number[] = [],
      normals: number[] = [],
      colors: number[] = [],
      indices: number[] = []
    const copy = (g: T.BufferGeometry, i: number, j = i, t = 0, factor = 1, offset = 0) => {
      const vertex = positions.length / 3
      function sample(name: string) {
        const a = g.getAttribute(name)
        xyz.fromBufferAttribute(a, i)
        if (i !== j) xyz.lerp(other.fromBufferAttribute(a, j), t)
        return xyz
      }
      sample('position')
        .multiplyScalar(factor)
        .setY(xyz.y + offset)
        .toArray(positions, vertex * 3)
      sample('normal').toArray(normals, vertex * 3)
      sample('color').toArray(colors, vertex * 3)
      return vertex
    }
    const y = tree.getAttribute('position')
    const faces = tree.index!
    const face: number[] = []
    for (let i = 0; i < faces.count; i += 3) {
      const a = faces.getX(i),
        b = faces.getX(i + 1),
        c = faces.getX(i + 2)
      // The crown already owns every triangle wholly above this height.
      if (Math.min(y.getY(a), y.getY(b), y.getY(c)) >= 4.3) continue
      face.length = 0
      for (let k = 0; k < 3; k++) {
        const u = faces.getX(i + k),
          v = faces.getX(i + ((k + 1) % 3))
        const from = y.getY(u),
          to = y.getY(v)
        if (from >= blade === upper) face.push(copy(tree, u))
        if (from >= blade !== to >= blade) face.push(copy(tree, u, v, (blade - from) / (to - from)))
      }
      if (face.length >= 3) indices.push(face[0], face[1], face[2])
      if (face.length === 4) indices.push(face[0], face[2], face[3])
    }
    const cap = upper ? butt : end
    const rim = upper ? 1 / 1.13 : oakRadius / 1.13
    const remap = new Map<number, number>()
    for (let i = 0; i < cap.index!.count; i++) {
      const a = cap.index!.getX(i)
      if (!remap.has(a)) remap.set(a, copy(cap, a, a, 0, rim, blade))
      indices.push(remap.get(a)!)
    }
    const mesh = new T.BufferGeometry()
    mesh.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    mesh.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    mesh.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    mesh.setIndex(indices)
    return mesh
  }
  return { stump: side(false), shaft: side(true) }
}

// Cut into the existing bark. The two cheeks meet at a chord partway
// through the trunk. Trace the eye ray to those planes so the fresh wood
// has depth when the camera moves, leaving every uncut texel untouched.
const wedge = /* glsl */ `
  vec3 eye = transpose(mat3(viewMatrix))*vViewPosition;
  vec3 chip = (cameraPosition-axeRoot.xyz)-eye;
  float radius = axeRoot.w;
  if (abs(chip.y) < .85*radius) {
    #ifdef FORKED_STEMS
      vec2 a = chip.xz - stems.xy;
      vec2 b = chip.xz - stems.zw;
      chip.xz = dot(a,a)<dot(b,b) ? a : b;
    #else
      #ifdef SPRUCE_CARD
        // Recover the near surface of the shaft on Low's flat sprite.
        vec2 face = normalize(cameraPosition.xz-axeRoot.xz);
        chip.xz += face*sqrt(max(0.,radius*radius-dot(chip.xz,chip.xz)));
      #endif
    #endif
    float into = dot(chip.xz,blade) - radius*.27;
    vec2 lips = vec2(chip.y,-chip.y)+into*vec2(.34,.64);
    if (lips.x>0. && lips.y>0. && dot(chip.xz,chip.xz)<1.96*radius*radius
      #ifndef FORKED_STEMS
        #ifdef SPRUCE_CARD
          && diffuseColor.r>1.1*diffuseColor.g
        #elif defined(EVERGREEN)
          && sprig.x==0. && vColor.r>1.1*vColor.g
        #else
          && vColor.r>1.1*vColor.g
        #endif
      #endif
    ) {
      eye = normalize(eye);
      float facing = dot(eye.xz,blade);
      vec2 travel = lips/max(vec2(.0001),vec2(eye.y,-eye.y)+facing*vec2(.34,.64));
      bool lower = travel.x < travel.y;
      vec3 wood = (chip-min(travel.x,travel.y)*eye)/radius;
      float ring = length(wood.xz);
      if (ring>1.24) discard;
      float grain = ring+.018*sin(11.*wood.x+3.*wood.z)+.013*sin(17.*wood.z);
      float lines = smoothstep(.74,.97,cos(42.*grain));
      float sap = smoothstep(.78,.94,grain);
      float bevel = lower ? .34 : .64;
      normal = normalize(mat3(viewMatrix)*vec3(blade.x*bevel,lower?1.:-1.,blade.y*bevel));
      float shade = .29+.71*smoothstep(.0,.55,dot(wood.xz,blade)-.27);
      vec3 amber = mix(vec3(.91,.31,.052),vec3(1.,.64,.25),sap);
      diffuseColor.rgb = amber * shade * (1.-.37*lines) * (lower ? 1.17 : .78);
    }
  }
`

export function axeCut(
  standing: T.Material,
  position: T.Vector3,
  radius: number,
  blade: T.Vector2,
  stems?: T.Vector4,
  card = false,
) {
  const cut = standing.clone()
  const anchor = new T.Vector4(position.x, position.y + cutHeight + 0.097, position.z, radius)
  const kind = stems
    ? '#define FORKED_STEMS\nuniform vec4 stems;\n'
    : card
      ? '#define SPRUCE_CARD\n'
      : ''
  cut.customProgramCacheKey = () => standing.customProgramCacheKey() + '-axe' + kind
  cut.onBeforeCompile = (s, renderer) => {
    standing.onBeforeCompile(s, renderer)
    s.uniforms.axeRoot = { value: anchor }
    s.uniforms.blade = { value: blade }
    if (stems) s.uniforms.stems = { value: stems }
    s.fragmentShader =
      kind +
      'uniform vec4 axeRoot; uniform vec2 blade;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        wedge + '\n#include <emissivemap_fragment>',
      )
  }
  return cut
}
