import * as T from 'three'
import type { Models } from './models.ts'

// R stores coverage, G and B carry lighting and the type of surface,
// premultiplied by coverage to keep the background out of the mipmaps.
export const shootPaint = /* glsl */ `
  vec3 shootPaint(vec3 base,vec3 sampleData){
    vec2 tone=sampleData.gb/max(.062,sampleData.r);
    float wood=1.-smoothstep(.17,.348,tone.y);
    float ice=smoothstep(.709,.92,tone.y);
    vec3 blade=base*vec3(1.38,1.51,1.147)+vec3(.005,.009,.014);
    blade=mix(blade,vec3(.119,.054,.024),wood);
    blade+=ice*vec3(.25,.37,.481);
    return blade*(.18+2.26*tone.x*tone.x);
  }
`

// The renderer uses horizontal metres from the chase camera to the trunk.
// The CPU only chooses which batches can contribute. Both sides of a blend
// compute the same coverage every frame, even between instance list updates.
export type Band = readonly [number, number]
export const spruceNear: Band = [16, 20]
export const spruceFar: Band = [43, 59]
export const timberDetail: Band = [28, 34]
export const groveDetail: Band = [36, 44]

// The camera can move this far before the CPU refreshes instance lists.
export const sceneryTravel = 0.72
const stagger = 0.05
export const nearest = ([start]: Band) => start / (1 + stagger)
export const furthest = ([, end]: Band) => end / (1 - stagger)

// Match the shader's per-tree stagger, with a few extra centimetres for
// differences in float precision and the GPU sine approximation.
export function spruceRanges(x: number, z: number) {
  const scale = 1 + stagger * Math.sin(2.37 * x + 3.71 * z)
  const slack = sceneryTravel + 0.12
  // Both meshes have the same silhouette. Only the near shader runs
  // during the detail fade. The middle copy starts at the exact cut.
  const cut = spruceNear[1] / scale
  return {
    nearEnd: (cut + slack) ** 2,
    midStart: (cut - slack) ** 2,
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
// Low uses a single-sample target even on an antialiased canvas.
function multisampled(renderer: T.WebGLRenderer) {
  const target = renderer.getRenderTarget()
  return target ? target.samples > 1 : renderer.getContext().getContextAttributes()?.antialias
}
function coverage(shader: string, msaa = false) {
  return (
    'flat varying vec3 distanceMask;\n' +
    shader.replace(
      '#include <clipping_planes_fragment>',
      msaa
        ? noise +
            `
        float cover = distanceMask.y;
        float spread = min(.25, 2.*min(cover,1.-cover));
        diffuseColor.a *= cover + (threshold-.5)*spread;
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

// Bark and snow write depth before the masked sprays. Keep a single draw
// and preserve triangle order within each set. Share the vertex buffers
// without changing the input to the atlas bake or the shadow geometry.
export function solidFirst(source: T.BufferGeometry) {
  const geometry = new T.BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes))
    geometry.setAttribute(name, attribute)
  const { uv } = source.attributes
  const faces = source.index!
  const order = faces.clone()
  let index = 0
  for (const needles of [false, true]) {
    for (let i = 0; i < faces.count; i += 3) {
      if (uv.getX(faces.getX(i)) > 0 !== needles) continue
      order.setX(index++, faces.getX(i))
      order.setX(index++, faces.getX(i + 1))
      order.setX(index++, faces.getX(i + 2))
    }
  }
  geometry.setIndex(order)
  needleBounds(geometry)
  return geometry
}

export function treeMaterial(
  base: T.MeshLambertMaterial,
  enter?: Band,
  exit?: Band,
  foliage?: Pick<Models, 'needles' | 'breeze' | 'relief'>,
) {
  // Both near batches use the same vertex buffer. Fade fine shading and
  // then switch the program on one exact distance, so a needle can never
  // be drawn twice, fan out or fall between two sets of coverage samples.
  const closeDetail = foliage && !enter ? exit : undefined
  const cut = (band: Band) => `1. - step(${band[1].toFixed(1)}, treeD)`
  const outgoing = exit ? (closeDetail ? cut(exit) : fade(exit)) : '1.'
  const incoming = enter ? (foliage ? cut(enter) : fade(enter)) : '0.'
  const mat = base.clone()
  mat.alphaToCoverage = true
  mat.customProgramCacheKey = () =>
    base.customProgramCacheKey() + '-tree-' + enter + '-' + exit + (foliage ? '-needles' : '')
  mat.onBeforeCompile = (s, renderer) => {
    base.onBeforeCompile(s, renderer)
    const msaa = multisampled(renderer)
    // The distant impostor has a different silhouette. Hand off at the
    // centre of its band with both the card and the crown fully covered.
    const [start, end] = spruceFar
    const middle = (start + end) / 2
    const a = msaa && enter === spruceFar ? fade([start, middle]) : incoming
    const b = msaa && exit === spruceFar ? fade([middle, end]) : outgoing
    const covered = enter === spruceFar || exit === spruceFar ? '1.' : '2.'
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
      s.vertexShader
        .replace(
          '#include <uv_vertex>',
          '#include <uv_vertex>\nfloat treeD = treeDistance(cameraPosition.xz);',
        )
        .replace(
          '#include <fog_vertex>',
          `
      #include <fog_vertex>
      distanceMask.xy = vec2(${a}, ${b});
      ${msaa ? `distanceMask.xy = vec2(0., min(1., ${covered} * (distanceMask.y - distanceMask.x)));` : ''}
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
      if (closeDetail) {
        // Give high-frequency detail a longer approach than the CPU
        // batching window. Finish before either program changes hands.
        const first = (closeDetail[0] * 0.625).toFixed(1)
        const last = (closeDetail[1] - 0.125).toFixed(3)
        const detail = 'flat varying float treeDetail;\n'
        s.vertexShader =
          detail +
          s.vertexShader.replace(
            '#include <color_vertex>',
            `#include <color_vertex>
          treeDetail = 1. - smoothstep(${first}, ${last}, treeD);`,
          )
        s.fragmentShader =
          detail +
          s.fragmentShader.replace(
            'directionalLightShadow.shadowIntensity,',
            'directionalLightShadow.shadowIntensity*treeDetail,',
          )
      } else {
        s.fragmentShader =
          `const float treeDetail = ${enter ? '0.' : '1.'};\n` + s.fragmentShader
      }
      s.uniforms.needles = { value: foliage.needles }
      s.uniforms.treeGrain = { value: foliage.relief }
      s.uniforms.breeze = foliage.breeze
      // An MSAA edge may cover only one sample. Keep the needle UV
      // inside the triangle when the pixel center lies beyond the tip.
      s.vertexShader =
        'uniform vec2 breeze; centroid varying vec2 sprig;\n' +
        s.vertexShader.replace(
          '#include <morphtarget_vertex>',
          `
          #include <morphtarget_vertex>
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
            transformed+=vec3(.61,.78,.16)*(wave*breeze.y*(1.-smoothstep(24.,46.,treeD)));
          }
        `,
        )
      s.fragmentShader =
        '#define EVERGREEN\n' +
        shootPaint +
        'uniform sampler2D needles,treeGrain; centroid varying vec2 sprig;\n' +
        s.fragmentShader
          .replace(
            'outgoingLight+=edging*',
            'outgoingLight+=edging*(sprig.x>0.? .036 : smoothstep(.059,.227,diffuseColor.b))*',
          )
          .replace(
            '#include <color_fragment>',
            `
          #include <color_fragment>
          float ridge=0.;
          if(sprig.x>0.){
            vec3 cluster=texture2D(needles,sprig).rgb;
            ${msaa ? 'if(cluster.r<.16)discard;' : 'if(cluster.r < .323) discard;'}
            diffuseColor.a *= smoothstep(.048,.618,cluster.r);
            diffuseColor.rgb = shootPaint(diffuseColor.rgb,cluster);
            ridge=treeDetail*clamp(2.7*(cluster.g-.56*cluster.r),-.42,.59);
          } else if(vColor.r>vColor.g*1.22&&vColor.r<vColor.g*5.3&&vColor.r-vColor.b>.022){
            // Project the timber grain around the trunk and over the roots.
            // Two axes keep the knots continuous without a polar seam.
            vec3 wood=brush*vec3(.467,.117,.467);
            vec3 east=texture2D(treeGrain,wood.xy).rgb-.5;
            vec3 north=texture2D(treeGrain,wood.zy+.431).rgb-.5;
            float around=abs(brush.x)/(.04+abs(brush.x)+abs(brush.z));
            vec3 bark=mix(east,north,around);
            ridge=(.729+.271*treeDetail)*clamp(1.37*bark.b+.382*bark.r,-.4,.44);
            diffuseColor.rgb*=1.+ridge*1.18;
          } else if(treeDetail>0.&&vColor.b>.094) {
            vec2 slope=texture2D(treeGrain,(brush.xz+brush.y*vec2(.23,.48))*1.17).rg-.5;
            vec2 dust=texture2D(paint,vec2(brush.x-.53*brush.z,brush.y-.37*brush.z)*1.41).rg-.5;
            ridge=treeDetail*(slope.x*.49+slope.y*.38+dust.y);
            diffuseColor.rgb*=1.+treeDetail*dot(dust,vec2(.261,.198));
          }
        `,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `
          #include <normal_fragment_maps>
          if(sprig.x>0.) normal*=faceDirection;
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
              outgoingLight+=daylight*(.061+.696*rim*rim)*diffuseColor.rgb*vec3(1.17,1.,.46);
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
export const needleShadowProgram = 'needle-shadow'

// Offline pruning removes hidden triangles from the workshop tree.
// Test the survivors against the same needle mask as the color pass.
export function needleDepth(needles: T.Texture) {
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  depth.customProgramCacheKey = () => needleShadowProgram
  depth.onBeforeCompile = (s) => {
    s.uniforms.needles = { value: needles }
    s.vertexShader =
      'varying vec2 shootUV;\n' +
      s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nshootUV=uv;')
    s.fragmentShader =
      'varying vec2 shootUV; uniform sampler2D needles;\n' +
      s.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
       #include <clipping_planes_fragment>
       if(shootUV.x>0.&&texture2D(needles,shootUV).r<.323)discard;
      `,
      )
  }
  return depth
}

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
export function groundMaterial(
  base: T.Material,
  band: Band,
  view: Pick<Models, 'sceneryEye' | 'low'>,
  shadow = false,
) {
  const mat = shadow ? new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }) : base.clone()
  mat.alphaToCoverage = !shadow
  mat.customProgramCacheKey = () =>
    shadow ? 'ground-shadow' : base.customProgramCacheKey() + '-ground'
  mat.onBeforeCompile = (s, renderer) => {
    if (!shadow) base.onBeforeCompile(s, renderer)
    s.uniforms.sceneryEye = { value: view.sceneryEye }
    s.uniforms.groundBand = { value: view.low ? new T.Vector2(9, 12) : new T.Vector2(...band) }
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
    s.fragmentShader = coverage(s.fragmentShader, !shadow && multisampled(renderer))
  }
  return mat
}
