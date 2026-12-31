import * as T from 'three'
import type { Models } from './models.ts'
import { bendGrove, bendTree, windPadding } from './tree-wind.ts'
import { treeSurface, woodMaterial } from './tree-surface.ts'

// R stores coverage, G and B carry lighting and the type of surface,
// premultiplied by coverage to keep the background out of the mipmaps.
export const shootPaint = /* glsl */ `
  vec3 shootPaint(vec3 base,vec3 sampleData){
    vec2 tone=sampleData.gb/max(.062,sampleData.r);
    float wood=1.-smoothstep(.17,.348,tone.y);
    float ice=smoothstep(.709,.92,tone.y);
    vec3 blade=base*vec3(1.38,1.51,1.147)+vec3(.005,.009,.014);
    // The wax on a spruce needle reflects a little neutral light.
    // Keep the new bevels from turning cyan under the blue skylight.
    float wax=dot(blade,vec3(.24,.64,.12));
    blade=mix(blade,vec3(wax),.16);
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
export const lowSpruce: Band = [34, 38]
export const timberDetail: Band = [28, 34]
export const groveDetail: Band = [36, 44]

// The camera can move this far before the CPU refreshes instance lists.
export const sceneryTravel = 0.72
const stagger = 0.05
const fogEnd = 2.18
const slack = sceneryTravel + 0.12
export const nearest = ([start]: Band) => start / (1 + stagger)
export const furthest = ([, end]: Band) => end / (1 - stagger)
export const cardReachSquared = (furthest(lowSpruce) + slack) ** 2

// The shader already hides these trees entirely. Round outwards to whole
// metres so a strengthening squall doesn't rebuild every list every frame.
export function spruceReach(density: number) {
  const end = density > 0 ? Math.min(spruceFar[1], fogEnd / density) : spruceFar[1]
  return Math.ceil(Math.max(spruceNear[1], end) / (1 - stagger) + slack)
}

// Match the shader's per-tree stagger, with a few extra centimetres for
// differences in float precision and the GPU sine approximation.
const distanceScale = (x: number, z: number) => 1 + stagger * Math.sin(2.37 * x + 3.71 * z)

export function groundRangeSquared([, end]: Band, x: number, z: number) {
  return (end / distanceScale(x, z) + slack) ** 2
}

// Harvestable crowns have no distant card. Skip the entire crown only
// after even the last staggered tree has disappeared into the fog.
export function timberReach(density: number) {
  return density > 0 ? fogEnd / (density * (1 - stagger)) + 0.12 : Infinity
}

export function spruceRanges(x: number, z: number) {
  const scale = distanceScale(x, z)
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

// Reset before padding because all instances share the same geometry,
// including after a context reset.
export function needleBounds(geometry: T.BufferGeometry, padding = windPadding) {
  geometry.computeBoundingSphere()
  const sphere = geometry.boundingSphere!
  sphere.radius += padding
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
  foliage?: Pick<Models, 'needles' | 'breeze' | 'relief' | 'bark' | 'powder' | 'low'>,
  tied = false,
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
    base.customProgramCacheKey() +
    '-tree-' +
    enter +
    '-' +
    exit +
    (tied ? '-tied' : foliage ? '-needles' : '')
  mat.onBeforeCompile = (s, renderer) => {
    base.onBeforeCompile(s, renderer)
    // Every incoming batch is outside its shadow-receiving band.
    // Drop the bias transforms, shadow varyings and both PCF samplers.
    if (enter) {
      s.vertexShader = '#undef USE_SHADOWMAP\n' + s.vertexShader
      s.fragmentShader = '#undef USE_SHADOWMAP\n' + s.fragmentShader
    }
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
        distanceMask.xy *= 1. - smoothstep(1.55, ${fogEnd}, fogDensity * treeD);
      #endif
      if (distanceMask.x >= distanceMask.y) gl_Position = vec4(2., 2., 2., 1.);
    `,
        )
    s.fragmentShader = coverage(s.fragmentShader, msaa)
    if (foliage) {
      // On Low the bark and snow relief are smaller than a pixel for most
      // branches. Keep wind, painted needles and the same coverage cuts.
      if (closeDetail && !foliage.low) {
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
          `const float treeDetail = ${enter || foliage.low ? '0.' : '1.'};\n` + s.fragmentShader
      }
      s.uniforms.needles = { value: foliage.needles }
      s.uniforms.treeGrain = { value: foliage.relief }
      s.uniforms.treeBark = { value: foliage.bark }
      s.uniforms.freshPowder = foliage.powder
      bendTree(s, foliage.breeze, tied)
      // An MSAA edge may cover only one sample. Keep the needle UV
      // inside the triangle when the pixel center lies beyond the tip.
      s.vertexShader =
        'centroid varying vec2 sprig;\n' +
        s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nsprig=uv;')
      s.fragmentShader =
        '#define EVERGREEN\n' +
        shootPaint +
        treeSurface +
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
          vec3 slope=vec3(0.);
          float frost=0.;
          bool bark=sprig.x==0. && barkPaint(vColor.rgb);
          if(sprig.x>0.){
            vec3 cluster=texture2D(needles,sprig).rgb;
            ${msaa ? 'if(cluster.r<.16)discard;' : 'if(cluster.r < .323) discard;'}
            diffuseColor.a *= smoothstep(.048,.618,cluster.r);
            diffuseColor.rgb = shootPaint(diffuseColor.rgb,cluster);
            slope.x=treeDetail*clamp(2.7*(cluster.g-.56*cluster.r),-.42,.59);
            frost=treeDetail*smoothstep(.69,.94,cluster.b/max(.06,cluster.r));
          } else if(treeDetail>0.&&bark) {
            vec3 pigment=diffuseColor.rgb;
            slope=barkPlates(brush,distanceMask.z,treeDetail,pigment);
            diffuseColor.rgb=mix(diffuseColor.rgb,pigment,treeDetail);
          } else if(treeDetail>0.&&vColor.b>.094) {
            // Scoured snow along the upper shoulder. The second plane
            // keeps the hanging underside of a clump from stretching.
            vec2 lip=brush.xz+brush.y*vec2(.23,.48);
            vec2 crust=vec2(brush.x-.53*brush.z,brush.y-.37*brush.z);
            vec2 drape=texture2D(treeGrain,lip*.93).rg-.5;
            vec2 grain=texture2D(treeGrain,crust*2.73).rg-.5;
            vec2 dust=texture2D(paint,crust*1.49).rg-.5;
            vec2 fleck=texture2D(paint,vec2(brush.z-.31*brush.y,brush.x+.44*brush.y)*2.71).rg-.5;
            slope=treeDetail*(vec3(drape.x,dot(drape,vec2(.23,.48)),drape.y)*.64+
              vec3(grain,-dot(grain,vec2(.53,.37)))*.45);
            diffuseColor.rgb*=1.+treeDetail*(dot(dust+fleck,vec2(.23,.17))+.18*drape.y);
            frost=treeDetail*smoothstep(.142,.44,dust.y+fleck.g);
          }
        `,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `
          #include <normal_fragment_maps>
          if(sprig.x>0.) {
            normal*=faceDirection;
            normal=normalize(normal+slope.x*.36*cross(viewMatrix[1].xyz,normal));
            if(freshPowder*treeDetail>0.) {
              // Never fill the gaps in a needle spray. Frost binds to
              // the individual upward-facing blades and exposed ends.
              float exposure=.71*dot(normal,viewMatrix[1].xyz)+.32*sprig.y+.59*slope.x;
              float load=freshPowder*treeDetail*smoothstep(.46,1.14,exposure);
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.56,.73),.74*load);
              frost=max(frost,load);
            }
          } else if(treeDetail>0.) {
            normal=treeNormal(normal,brush,-vViewPosition,slope);
            if(bark) diffuseColor.rgb=dustBark(diffuseColor.rgb,normal,treeDetail);
          }
        `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
          // Transmitted light catches the tips of the thinnest green
          // shoots. The opaque snow layer above them stays cool.
          #if NUM_DIR_LIGHTS > 0
            if(frost>0.){
              vec3 halfRay=normalize(geometryViewDir+directionalLights[0].direction);
              float glimmer=pow(max(0.,dot(normal,halfRay)),12.);
              outgoingLight+=daylight*frost*(.045+.45*glimmer)*vec3(.82,.93,1.);
            }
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
export const windShadowProgram = 'wind-shadow'
export const needleShadowProgram = 'needle-shadow'

export function groveMaterial(base: T.MeshLambertMaterial, m: Models, standing = true) {
  const mat = treeMaterial(woodMaterial(m, base, true), undefined, groveDetail)
  const compile = mat.onBeforeCompile
  mat.onBeforeCompile = (s, renderer) => {
    compile(s, renderer)
    // A falling crown has no distant copy to take over. Switch just
    // the coverage at the cut, reusing the orchard's warmed program.
    const handoff = fade(groveDetail)
    s.uniforms.groveStanding = { value: standing }
    s.vertexShader =
      'uniform bool groveStanding;\n' +
      s.vertexShader.replace(handoff, '(groveStanding ? ' + handoff + ' : 1.)')
    bendGrove(s, m.breeze)
  }
  return mat
}

// Offline pruning removes hidden triangles from the workshop tree.
// Test the survivors against the same needle mask as the color pass.
export function needleDepth(m: Pick<Models, 'needles' | 'breeze' | 'sceneryEye'>) {
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  depth.customProgramCacheKey = () => needleShadowProgram
  depth.onBeforeCompile = (s) => {
    s.uniforms.needles = { value: m.needles }
    s.uniforms.sceneryEye = { value: m.sceneryEye }
    s.vertexShader =
      params +
      'attribute vec2 _tip; uniform vec2 sceneryEye; varying vec2 shootUV;\n' +
      s.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nshootUV=uv; float treeD=treeDistance(sceneryEye);',
      )
    bendTree(s, m.breeze, true, true)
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
function treeDepth(m: Pick<Models, 'sceneryEye' | 'breeze'>, end: Band, evergreen: boolean) {
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  // Share each depth program across all fade bands. Only the two
  // radii differ between the trunk and the other supports.
  depth.customProgramCacheKey = () => (evergreen ? windShadowProgram : treeShadowProgram)
  depth.onBeforeCompile = (s) => {
    s.uniforms.sceneryEye = { value: m.sceneryEye }
    s.uniforms.treeBand = { value: new T.Vector2(...end) }
    s.vertexShader =
      params +
      'uniform vec2 sceneryEye,treeBand;\n' +
      s.vertexShader
        .replace(
          '#include <uv_vertex>',
          '#include <uv_vertex>\nfloat treeD=treeDistance(sceneryEye);',
        )
        .replace(
          '#include <project_vertex>',
          `
        #include <project_vertex>
        distanceMask.xy = vec2(0., 1. - smoothstep(treeBand.x,treeBand.y,treeD));
        if (distanceMask.y <= 0.) gl_Position = vec4(2., 2., 2., 1.);
      `,
        )
    if (evergreen) bendTree(s, m.breeze, false, true)
    else bendGrove(s, m.breeze)
    s.fragmentShader = coverage(s.fragmentShader, false)
  }
  return depth
}

export function branchDepth(m: Pick<Models, 'sceneryEye' | 'breeze'>, end: Band = [295, 300]) {
  return treeDepth(m, end, true)
}

export function groveDepth(m: Pick<Models, 'sceneryEye' | 'breeze'>, end: Band = groveDetail) {
  return treeDepth(m, end, false)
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
