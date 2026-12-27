import * as T from 'three'

// The renderer uses horizontal metres from the chase camera to the trunk.
// The CPU only chooses which batches can contribute. Both sides of a blend
// compute the same coverage every frame, even between instance list updates.
export type Band = readonly [number, number]
export const spruceNear: Band = [16, 20]
export const spruceFar: Band = [47, 59]
export const timberDetail: Band = [28, 34]
export const groveDetail: Band = [36, 44]

const stagger = 0.05
export const nearest = ([start]: Band) => start / (1 + stagger)
export const furthest = ([, end]: Band) => end / (1 - stagger)

// Position is stable through harvesting, list compaction and camera turns.
// The same root must give both representations the same stagger and noise.
const params = `
  varying vec3 treeMask;
  float treeDistance(vec2 eye) {
    #ifdef USE_INSTANCING
      vec2 root = instanceMatrix[3].xz;
    #else
      vec2 root = modelMatrix[3].xz;
    #endif
    treeMask.z = fract(dot(root, vec2(.117, .389)));
    return length(eye - root) * (1. + ${stagger} * sin(dot(root, vec2(2.37, 3.71))));
  }`
const noise = `
  #include <clipping_planes_fragment>
  float sampleTree = fract(52.982 * fract(dot(floor(gl_FragCoord.xy),
                     vec2(.06711056, .00583715)) + treeMask.z));
`
const mask =
  noise +
  `
  if (sampleTree < treeMask.x || sampleTree >= treeMask.y) discard;
`
function fade([a, b]: Band) {
  return `1. - smoothstep(${a.toFixed(1)}, ${b.toFixed(1)}, treeD)`
}

export function treeMaterial(base: T.MeshLambertMaterial, enter?: Band, exit?: Band) {
  const mat = base.clone()
  mat.alphaToCoverage = true
  mat.customProgramCacheKey = () => base.customProgramCacheKey() + '-tree-' + enter + '-' + exit
  mat.onBeforeCompile = (s, renderer) => {
    base.onBeforeCompile(s, renderer)
    const msaa = renderer.getContext().getContextAttributes()?.antialias
    // With one sample, assign complementary pixels to the two meshes.
    // With multisampling the hardware gives them the same coverage mask,
    // so keep one solid while the other ramps up or down. Dither by one
    // 4x MSAA sample to hide the steps without opening holes in the crown.
    s.vertexShader =
      params +
      `
      #ifdef FOG_EXP2
        uniform float fogDensity;
      #endif
    ` +
      s.vertexShader.replace(
        '#include <fog_vertex>',
        `
      #include <fog_vertex>
      float treeD = treeDistance(cameraPosition.xz);
      treeMask.xy = vec2(${enter ? fade(enter) : '0.'}, ${exit ? fade(exit) : '1.'});
      ${msaa ? 'treeMask.xy = vec2(0., min(1., 2. * (treeMask.y - treeMask.x)));' : ''}
      #ifdef FOG_EXP2
        // Match the hills' radial haze at long range. The last trees dissolve
        // at 137–193 m in sun, closer in snow and whiteouts.
        vFogDepth = mix(vFogDepth, length(mvPosition.xyz), smoothstep(18., 57., treeD));
        treeMask.xy *= 1. - smoothstep(1.55, 2.18, fogDensity * treeD);
      #endif
      if (treeMask.x >= treeMask.y) gl_Position = vec4(2., 2., 2., 1.);
    `,
      )
    s.fragmentShader =
      'varying vec3 treeMask;\n' +
      s.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        msaa
          ? noise +
              `
        if(treeMask.y < 1.) diffuseColor.a *= clamp(treeMask.y + (sampleTree-.5)*.25, 0., 1.);
      `
          : mask,
      )
  }
  return mat
}

// The depth pass sees the sun's camera. Use the actual eye for distance
// and the shadow-map texels for a fixed pattern as the viewer moves.
export function treeDepth(eye: T.Vector2, end: Band) {
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  depth.customProgramCacheKey = () => 'tree-shadow-' + end
  depth.onBeforeCompile = (s) => {
    s.uniforms.treeEye = { value: eye }
    s.vertexShader =
      params +
      'uniform vec2 treeEye;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        float treeD = treeDistance(treeEye);
        treeMask.xy = vec2(0., ${fade(end)});
        if (treeMask.y <= 0.) gl_Position = vec4(2., 2., 2., 1.);
      `,
      )
    s.fragmentShader =
      'varying vec3 treeMask;\n' +
      s.fragmentShader.replace('#include <clipping_planes_fragment>', mask)
  }
  return depth
}
