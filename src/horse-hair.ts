import * as T from 'three'
import type { Model, Models } from './models.ts'
import { coatFade, coatRange, groom, movingCoat, type HairRoot } from './hair-cards.ts'

// The cob's winter coat lies close. Let the cream blaze follow the nose,
// keeping the fringe above the eyes and the cheek straps in the clear.
function coat(name: string, { p, n, flow, color }: HairRoot) {
  const { x, y, z } = p
  if (name === 'HorseHead') {
    if (z < -0.563 || (Math.abs(x) > 0.123 && y > -0.165 && z < -0.13)) return 0
    if (color.z > 0.14) {
      flow.set(0.35 * x, -0.92, -1)
      return 0.033
    }
    if (Math.abs(x) < 0.116 && z < -0.17) return 0
    flow.set(x, -0.8, z < -0.22 ? -0.72 : 0.49)
    return 0.044
  }
  if (name === 'HorseEar') {
    flow.set(0.23, 1, -0.19)
    return 0.046
  }
  if (name === 'HorseBody') {
    if ((y > 1.03 && z > -0.65 && z < 0.94) || Math.abs(z) < 0.09) return 0
    flow.set(x * 0.39, -0.67, z > 0.78 ? 0.36 : 1)
    return 0.079
  }
  if (name === 'HorseNeck') {
    flow.set(x * 0.41, -1, 0.54)
    return 0.076
  }
  if (name === 'HorseSock' && y < -0.13) return 0
  if (y > 0 || n.y > 0.76) return 0
  flow.set(0.42 * x, -1, 0.18 + z)
  return 0.061
}

function horseGroom(parts: Model[]) {
  const axis = new T.Vector3(),
    edge = new T.Vector3()
  let start = 0,
    du = 0,
    dv = 0
  return groom(
    parts,
    ({ geometry, name }, face, a, b, c) => {
      const s = geometry.attributes._surface
      start = 255 * s.getW(a)
      // The baked occlusion rejects roots on the buried side of each curl.
      if (!start || s.getX(a) + s.getX(b) + s.getX(c) < 0.93) return 0
      if (start === 1) return name === 'HorseHead' || name === 'HorseEar' ? 1300 : 595
      // Every triangle runs between two rings of the sculpted lock. Comb
      // towards increasing weight, perpendicular to the common ring edge.
      du = 255 * s.getW(b) - start
      dv = 255 * s.getW(c) - start - du
      if (!du && !dv) return 0
      edge
        .subVectors(face.c, face.b)
        .multiplyScalar(du)
        .addScaledVector(axis.subVectors(face.b, face.a), -dv)
      face.getNormal(axis).cross(edge).normalize().negate()
      return name === 'HorseHead'
        ? 1320
        : name === 'HorseSock'
          ? 984
          : name === 'HorseTail'
            ? 1010
            : 873
    },
    (name, root, u, v) => {
      const { flow, n, p } = root
      root.phase = 0
      root.scatter = 0.18
      if (start === 1) return coat(name, root)
      root.phase = start + du * u + dv * v
      root.scatter = 0.09
      flow.copy(axis).addScaledVector(n, -axis.dot(n))
      if (name === 'HorseSock') return 0.097
      if (name === 'HorseHead') return p.y < 0.15 ? 0.068 : 0.123
      return name === 'HorseTail' ? 0.195 : 0.16
    },
  )
}

// Match the section byte in art/horse.py. Roots stay fixed as the wave
// runs out along the lock. Apply this in the same joint space for the
// carved volume, its shadow and the strands growing on it.
const motion = /* glsl */ `
  uniform vec4 hairMotion;
  uniform float hairFade;
  void flowHair(inout vec3 p, inout vec3 tangentHair, float code) {
    if (code<2. || code>=194.) return;
    float t=(mod(code,64.)-2.)/60.;
    float run=hairMotion.x, graze=hairMotion.y, across=hairMotion.z;
    float stride=hairMotion.w;
    float time=breeze.x;
    float phase=5.2*t+3.9*p.z+1.7*p.x;
    float ripple=sin(8.*time-phase);
    float beat=sin(stride-4.3*t-3.9*p.z);
    vec3 drift;
    if (code<64.) {
      // As the neck drops, gravity changes direction in neck space.
      drift=vec3(.124*across+(.042+.067*run)*ripple,
                 .107*graze+run*(.16+.086*beat)+.03*ripple,
                 -.419*graze+run*(.326+.068*beat)+.057*sin(6.*time-phase));
    } else if (code<128.) {
      drift=vec3(.067*across+.044*ripple,.046*run+.017*beat*run+.013*ripple,-.02*run);
    } else {
      // One wave travels down the tail. Give the whole cross section
      // the same displacement so the brush never splits when it swishes.
      drift=vec3(.237*across+(.113+.087*run)*sin(8.*time-5.8*t),
                 .034*sin(7.*time-5.*t)+run*(.165+.102*sin(stride-4.5*t)),
                 .052*sin(6.*time-4.9*t)+.081*run);
    }
    drift*=hairFade;
    float weight=t*t;
    p+=weight*drift;
    tangentHair=normalize(tangentHair+drift*t*(code<128.?1.82:1.12));
  }
`

export const horseDepth = 'horse-locks-depth'

export function horseHair(m: Models, parent: T.Group, parts: Model[]) {
  const uniforms = { hairMotion: { value: new T.Vector4() }, hairFade: { value: 1 } }
  const torso = parts[0]
  // Three sorts opaque draws by material id. Draw the solid locks first
  // so depth testing can reject the strands hidden behind them.
  const mat = m.finished.clone()
  const data = horseGroom(parts)
  const { mesh } = movingCoat(m, parent, parts, data, {
    name: 'HorseHair',
    height: 1.44,
    radius: 3.44,
    motion: { shader: motion, uniforms },
  })
  const locks = parts.filter((p) => ['HorseHead', 'HorseNeck', 'HorseTail'].includes(p.name))
  const depth = new T.MeshDepthMaterial({ colorWrite: false })
  function move(s: T.WebGLProgramParametersWithUniforms) {
    Object.assign(s.uniforms, uniforms)
    s.uniforms.breeze = m.breeze
    s.vertexShader =
      'uniform vec2 breeze;\n' +
      motion +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
       #include <begin_vertex>
       vec3 alongHair=vec3(0.,-1.,0.);
       flowHair(transformed,alongHair,_surface.w*255.);
    `,
      )
  }
  mat.customProgramCacheKey = () => m.finished.customProgramCacheKey() + '-horse-locks'
  mat.onBeforeCompile = (s, r) => {
    m.finished.onBeforeCompile(s, r)
    if (!m.low) move(s)
  }
  depth.customProgramCacheKey = () => horseDepth
  depth.onBeforeCompile = (s) => {
    s.vertexShader = 'attribute vec4 _surface;\n' + s.vertexShader
    move(s)
  }
  for (const part of locks) {
    part.material = mat
    part.customDepthMaterial = depth
    const g = part.geometry
    g.computeBoundingSphere()
    g.boundingSphere!.radius += 0.67
  }
  let drag = 0,
    cross = 0
  return (
    dt: number,
    fresh: boolean,
    gait: number,
    graze: number,
    cycle: number,
    turn: number,
    camera: T.Camera,
  ) => {
    const pos = parent.position
    const d2 =
      (pos.x - camera.position.x) ** 2 +
      (pos.z - camera.position.z) ** 2 +
      (pos.y + 1.44 - camera.position.y) ** 2
    const show = !m.low && d2 < coatRange ** 2
    if (mesh.visible !== show) {
      mesh.visible = show
      fresh = true
      for (const part of locks) {
        part.material = show ? mat : m.finished
        part.customDepthMaterial = show ? depth : torso.customDepthMaterial
      }
    }
    if (!show) return
    // Settle the carved locks with the strands so the material change
    // at the outer edge of the coat cannot snap the mane or the tail.
    uniforms.hairFade.value = coatFade(Math.sqrt(d2))
    const wind = m.breeze.value
    const yaw = parent.rotation.y
    const target = T.MathUtils.smoothstep(gait, 0.5, 13)
    const side = (Math.cos(yaw) - 0.16 * Math.sin(yaw)) * wind.y * 17 - turn * 0.33
    const k = fresh ? 1 : 1 - Math.exp(-dt * 6)
    drag += (target - drag) * k
    cross += (side - cross) * k
    uniforms.hairMotion.value.set(drag, graze, cross, cycle)
  }
}
