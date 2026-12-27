import * as T from 'three'
import type { Models } from './models.ts'

// The renderer uses horizontal metres from the chase camera to the trunk.
// The CPU only chooses which batches can contribute. Both sides of a blend
// compute the same coverage every frame, even between instance list updates.
export type Band = readonly [number, number]
export const spruceNear: Band = [16, 20]
export const spruceFar: Band = [47, 59]
export const timberDetail: Band = [28, 34]
export const groveDetail: Band = [36, 44]

// The camera can move this far before the CPU refreshes instance lists.
export const sceneryTravel = 1.44
const stagger = 0.05
export const nearest = ([start]: Band) => start / (1 + stagger)
export const furthest = ([, end]: Band) => end / (1 - stagger)

// Match the shader's per-tree stagger, with a few extra centimetres for
// differences in float precision and the GPU sine approximation.
export function spruceRanges(x: number, z: number) {
  const scale = 1 + stagger * Math.sin(2.37 * x + 3.71 * z)
  const slack = sceneryTravel + 0.12
  return {
    nearEnd: (spruceNear[1] / scale + slack) ** 2,
    midStart: (spruceNear[0] / scale - slack) ** 2,
    midEnd: (spruceFar[1] / scale + slack) ** 2,
  }
}

// Position is stable through harvesting, list compaction and camera turns.
// The same root must give both representations the same stagger and noise.
const params = `
  flat varying vec3 distanceMask;
  float distanceScale(vec2 root) {
    distanceMask.z = fract(dot(root, vec2(.117, .389)));
    return 1. + ${stagger} * sin(dot(root, vec2(2.37, 3.71)));
  }
  float treeDistance(vec2 eye) {
    #ifdef USE_INSTANCING
      vec2 root = instanceMatrix[3].xz;
    #else
      vec2 root = modelMatrix[3].xz;
    #endif
    return length(eye - root) * distanceScale(root);
  }`
const noise = `
  #include <clipping_planes_fragment>
  float threshold = fract(52.982 * fract(dot(floor(gl_FragCoord.xy),
                     vec2(.06711056, .00583715)) + distanceMask.z));
`
const mask =
  noise +
  `
  if (threshold < distanceMask.x || threshold >= distanceMask.y) discard;
`
function coverage(shader: string, msaa = false) {
  return (
    'flat varying vec3 distanceMask;\n' +
    shader.replace(
      '#include <clipping_planes_fragment>',
      msaa
        ? noise +
            `
        if(distanceMask.y < 1.) diffuseColor.a *= clamp(distanceMask.y + (threshold-.5)*.25, 0., 1.);
      `
        : mask,
    )
  )
}

function fade([a, b]: Band) {
  return `1. - smoothstep(${a.toFixed(1)}, ${b.toFixed(1)}, treeD)`
}

// At maximum gust the sum of the two waves moves a tip at most
// .041 * 1.29 metres along an almost unit vector. Reset before padding
// because all the instances share one geometry, including after a reset.
export function needleBounds(geometry: T.BufferGeometry) {
  geometry.computeBoundingSphere()
  const sphere = geometry.boundingSphere!
  sphere.radius += 0.06
  return sphere
}

export function treeMaterial(
  base: T.MeshLambertMaterial,
  enter?: Band,
  exit?: Band,
  foliage?: Pick<Models, 'needles' | 'breeze' | 'relief'>,
) {
  const mat = base.clone()
  mat.alphaToCoverage = true
  mat.customProgramCacheKey = () =>
    base.customProgramCacheKey() + '-tree-' + enter + '-' + exit + (foliage ? '-needles' : '')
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
      distanceMask.xy = vec2(${enter ? fade(enter) : '0.'}, ${exit ? fade(exit) : '1.'});
      ${msaa ? 'distanceMask.xy = vec2(0., min(1., 2. * (distanceMask.y - distanceMask.x)));' : ''}
      #ifdef FOG_EXP2
        // Match the hills' radial haze at long range. The last trees dissolve
        // at 137–193 m in sun, closer in snow and whiteouts.
        vFogDepth = mix(vFogDepth, length(mvPosition.xyz), smoothstep(18., 57., treeD));
        distanceMask.xy *= 1. - smoothstep(1.55, 2.18, fogDensity * treeD);
      #endif
      if (distanceMask.x >= distanceMask.y) gl_Position = vec4(2., 2., 2., 1.);
    `,
      )
    s.fragmentShader = coverage(s.fragmentShader, msaa)
    if (foliage) {
      s.uniforms.needles = { value: foliage.needles }
      s.uniforms.treeGrain = { value: foliage.relief }
      s.uniforms.breeze = foliage.breeze
      // An MSAA edge may cover only one sample. Keep the needle UV
      // inside the triangle when the pixel center lies beyond the tip.
      s.vertexShader =
        'uniform vec2 breeze; centroid varying vec2 sprig;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          sprig=uv;
          // The snow rests on the stiff branch. Only the projecting tips
          // move. World position sets the phase of the travelling gust.
          if (uv.x>0. && uv.y>.5) {
            #ifdef USE_INSTANCING
              vec3 twig=(instanceMatrix*vec4(position,1.)).xyz;
            #else
              vec3 twig=(modelMatrix*vec4(position,1.)).xyz;
            #endif
            float delay=dot(twig,vec3(.49,.86,.32));
            float wave=sin(3.*breeze.x-delay)+.29*sin(8.*breeze.x-2.*delay);
            transformed+=vec3(.61,.78,.16)*(wave*breeze.y);
          }
        `,
        )
      s.fragmentShader =
        'uniform sampler2D needles,treeGrain; centroid varying vec2 sprig;\n' +
        s.fragmentShader
          .replace(
            '#include <color_fragment>',
            `
          #include <color_fragment>
          float ridge=0.;
          if(sprig.x>0.){
            float needle = texture2D(needles,sprig).r;
            ${msaa ? '' : 'if(needle < .293) discard;'}
            diffuseColor.a *= smoothstep(.035,.511,needle);
            diffuseColor.rgb *= (.53+1.43*needle)*vec3(.84,1.34,.99);
          }else if(vColor.r>vColor.g*1.22&&vColor.r-vColor.b>.022){
            // Project the timber grain around the trunk and over the roots.
            // Two axes keep the knots continuous without a polar seam.
            vec3 wood=brush*vec3(.467,.117,.467);
            vec3 east=texture2D(treeGrain,wood.xy).rgb-.5;
            vec3 north=texture2D(treeGrain,wood.zy+.431).rgb-.5;
            float around=abs(brush.x)/(.04+abs(brush.x)+abs(brush.z));
            vec3 bark=mix(east,north,around);
            ridge=clamp(1.37*bark.b+.382*bark.r,-.4,.44);
            diffuseColor.rgb*=1.+ridge*1.18;
          }
        `,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `
          #include <normal_fragment_maps>
          vec3 tangent=cross(viewMatrix[1].xyz,normal);
          normal=normalize(normal+ridge*.29*tangent);
        `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
          // Transmitted light catches the tips of the thinnest green
          // shoots. The opaque snow layer above them stays cool.
          #if NUM_DIR_LIGHTS > 0
            if(sprig.x>0.){
              float side=max(0.,-dot(geometryViewDir,directionalLights[0].direction));
              float rim=side*side;
              outgoingLight+=daylight*(.05+.79*rim*rim)*diffuseColor.rgb*vec3(1.17,1.,.46);
            }
          #endif
          #include <opaque_fragment>
        `,
          )
    }
  }
  return mat
}

export const treeShadowProgram = 'tree-shadow'

// The depth pass sees the sun's camera. Use the actual eye for distance
// and the shadow-map texels for a fixed pattern as the viewer moves.
export function treeDepth(eye: T.Vector2, end: Band) {
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  // One depth program serves every fade band, even for a landmark
  // first seen far from the workshop. Only the two radii differ.
  depth.customProgramCacheKey = () => treeShadowProgram
  depth.onBeforeCompile = (s) => {
    s.uniforms.sceneryEye = { value: eye }
    s.uniforms.treeBand = { value: new T.Vector2(...end) }
    s.vertexShader =
      params +
      'uniform vec2 sceneryEye,treeBand;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        float treeD = treeDistance(sceneryEye);
        distanceMask.xy = vec2(0., 1. - smoothstep(treeBand.x,treeBand.y,treeD));
        if (distanceMask.y <= 0.) gl_Position = vec4(2., 2., 2., 1.);
      `,
      )
    s.fragmentShader = coverage(s.fragmentShader, false)
  }
  return depth
}

// A single mesh fades into the snow. Keep the original full-detail radius
// fixed and stagger only the far edge. Share one program across distances.
export function groundMaterial(base: T.Material, band: Band, eye: T.Vector2, shadow = false) {
  const mat = shadow
    ? new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
    : base.clone()
  mat.alphaToCoverage = !shadow
  mat.customProgramCacheKey = () =>
    shadow ? 'ground-shadow' : base.customProgramCacheKey() + '-ground'
  mat.onBeforeCompile = (s, renderer) => {
    if (!shadow) base.onBeforeCompile(s, renderer)
    s.uniforms.sceneryEye = { value: eye }
    s.uniforms.groundBand = { value: new T.Vector2(...band) }
    s.vertexShader =
      params +
      'uniform vec2 sceneryEye, groundBand;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        vec2 root = instanceMatrix[3].xz;
        float end = groundBand.y / distanceScale(root);
        float amount = 1. - smoothstep(groundBand.x, end, distance(sceneryEye, root));
        distanceMask.xy = vec2(0., amount);
        if (amount <= 0.) gl_Position = vec4(2., 2., 2., 1.);
        `,
      )
    s.fragmentShader = coverage(
      s.fragmentShader,
      !shadow && renderer.getContext().getContextAttributes()?.antialias,
    )
  }
  return mat
}
