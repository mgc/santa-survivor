import { indoors } from './game/interior.ts'
import { winterAir, winterShadows } from './air.ts'
import type { Models } from './models.ts'
import * as T from 'three'
import type { movingShadows } from './groundlight.ts'
import { alpine } from './alpine.ts'
import { gap } from './game/geometry.ts'
import {
  elevation,
  groundElevation,
  nearPond,
  pond,
  surfaceHeight,
  trailDistance,
  tileTrails,
  onBridge,
  onDeck,
  bridge,
} from './game/terrain.ts'
import { creekBanks, nearby } from './game/yard.ts'
import { iceEdge, nearIce } from './game/ice.ts'
import { lampShader } from './lamp-light.ts'
import { frostMap, glaze, polish, iceLight } from './ice-light.ts'

// Microrelief stays below ankle height in the walking lanes. At the feet of
// solid trunks and walls the wind can build a higher bank. Ground props use
// this same surface when finding where a branch or stone rests.
function drifts(x: number, z: number, paths?: ReturnType<typeof tileTrails>) {
  const apron = T.MathUtils.smoothstep(Math.max(Math.abs(x) - 20, -z - 9), 0, 5.8)
  const road = apron === 0 ? 0 : trailDistance(x, z, paths)
  // Keep the dark lip where the snow meets the water.
  let occlusion = 0,
    drift = 0
  if (nearPond(x, z)) {
    const shore = Math.max(0, Math.hypot(x - pond.x, z - pond.z) - pond.r)
    occlusion = Math.max(0, 1 - shore * 0.53) ** 2.73
  } else if (Math.abs(x - bridge.x) < 7 && Math.abs(z - bridge.z) < 20) {
    const shore = Math.max(0, Math.min(gap({ x, z }, creekBanks[0]), gap({ x, z }, creekBanks[1])))
    occlusion = Math.max(0, 1 - shore * 0.53) ** 2.73
  }
  for (const o of nearby(x, z)) {
    if (o.site === 'bench') continue
    const dx = Math.abs(x - o.x) - o.w,
      dz = Math.abs(z - o.z) - o.d
    if (dx > 2 || dz > 2) continue
    const d = Math.max(0, gap({ x, z }, o))
    occlusion = Math.max(occlusion, Math.max(0, 1 - d * 0.53) ** 2.73)
    if (
      o.site?.startsWith('forest') ||
      o.site === 'cabin' ||
      o.site === 'tree' ||
      o.h === 1.3 ||
      (o.h >= 3 && !o.site)
    )
      drift = Math.max(drift, Math.max(0, 1 - d * 0.56) ** 2)
  }
  const wave =
    0.33 * Math.sin(1.62 * x + 0.911 * z) +
    0.37 * Math.cos(0.86 * z + 0.6 * Math.sin(2.38 * x)) +
    0.31 * Math.cos(2.41 * x - 1.64 * z)
  const trail = road + 0.114 * wave + 0.052 * Math.sin(x * 1.86 - z * 0.85)
  const ridge = T.MathUtils.smoothstep(trail, 1.139, 2.129) * apron
  const berm = Math.max(0, 1 - Math.abs(trail - 1.861) * 1.614) * apron
  const bed = Math.max(0, 1 - Math.abs(trail - 1.382) * 3.467) * apron
  const polished = (1 - T.MathUtils.smoothstep(road, 1.03, 1.611)) * apron
  const grain = wave * (0.058 + 0.029 * ridge - 0.039 * polished)
  const edge = iceEdge(x, z)
  let h =
    groundElevation(x, z) + grain + 0.084 * berm - 0.034 * bed + (0.247 + 0.183 * wave) * drift
  if (edge < 0.76) {
    // Level the ice and roll up a low lip of windblown powder. Both
    // puddles are on the flat part of the yard, at elevation zero.
    const bank = 1 - T.MathUtils.smoothstep(Math.abs(edge - 0.27), 0, 0.38)
    h = h * T.MathUtils.smoothstep(edge, 0, 0.76) + bank * (0.058 + 0.022 * wave)
  }
  const light =
    0.942 -
    0.311 * occlusion +
    0.108 * wave -
    0.226 * ridge +
    0.211 * berm -
    0.214 * bed +
    0.073 * polished
  return {
    h,
    edge,
    red: light * (0.938 - 0.176 * ridge - 0.149 * occlusion + 0.103 * polished),
    green: light * (0.939 - 0.087 * ridge + 0.041 * polished),
    blue: light * (1.047 + 0.021 * ridge),
  }
}
export function snowHeight(x: number, z: number) {
  if (indoors({ x, z }) || onDeck(x, z) || onBridge(x, z)) return elevation(x, z)
  return surfaceHeight(x, z, drifts(x, z).h)
}

// A fixed 144-metre square shares its exact UV mapping with tracks.ts.
export function snow(
  scene: T.Scene,
  tracks: T.Texture,
  models: Models,
  shade: T.Texture,
  moving: ReturnType<typeof movingShadows>,
) {
  const surface = new T.MeshLambertMaterial({ vertexColors: true })
  const detail = `
   uniform sampler2D prints;
   varying vec2 place;
   float relief(vec2 uv){
     vec2 p=texture2D(prints,uv).rg;
     return -.088*p.r+.039*p.g*(1.-p.r);
   }`
  surface.onBeforeCompile = (s) => {
    s.uniforms.prints = { value: tracks }
    s.uniforms.paint = { value: models.paint }
    s.uniforms.daylight = models.daylight
    s.uniforms.lamps = models.lamps
    s.uniforms.shade = { value: shade }
    s.uniforms.contactAtlas = { value: moving.texture }
    s.uniforms.snowCenter = { value: moving.center }
    s.vertexShader =
      detail +
      '\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      place=(position.xz+vec2(0.,36.))/144.+.5;
      transformed.y+=relief(place);
      #ifdef YARD_ICE
        iceEdge=margin;
      #endif
    `,
      )
    s.fragmentShader =
      detail +
      `
      #ifndef YARD_ICE
        uniform float lamps;
      #endif
      uniform float daylight;
      uniform sampler2D paint,shade,contactAtlas;
      uniform vec2 snowCenter;
      ` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
       #include <color_fragment>
       vec4 stamp=texture2D(prints,place);
       vec3 boot=stamp.rgb;
       vec2 p=place*144.;
       vec2 edgeUV=abs(place-.5);
       vec2 ground=texture2D(shade,place).rg;
       float shadeLevel=ground.r*(1.-smoothstep(.5,.513,max(edgeUV.x,edgeUV.y)));
       // Three distinct scales, from wind-sculpted banks to ice crystals.
       vec3 wash=texture2D(paint,p*.071).rgb-.5;
       vec2 fleck=texture2D(paint,p*vec2(.212,.276)+wash.rr*.026).rg-.5;
       vec3 sugar=texture2D(paint,p*vec2(.69,.84)).rgb-.5;
       // Dry snow catches at the windward lip of each drift.
       float lip=texture2D(paint,vec2(p.x*.09-p.y*.062,p.y*.22+p.x*.145)+wash.gb*.056).r-.5;
       diffuseColor.rgb*=.992+.231*wash.r+.227*fleck.r+.367*sugar.r+.265*lip-.41*boot.r+.106*boot.g;
       diffuseColor.rgb+=vec3(.283,.105,-.124)*wash.r+vec3(.21,.083,-.056)*lip;
       #ifdef YARD_ICE
         ${glaze}
       #endif
       // A soaked edge, deeper centre and small flecks of snow showing
       // through. Keep both the boot relief and moving shadows intact.
       float stain=smoothstep(.022,.73,boot.b+.128*sugar.g*boot.b);
       vec3 red=mix(vec3(.754,.014,.026),vec3(.318,.002,.011),boot.b);
       diffuseColor.rgb=mix(diffuseColor.rgb,red*(1.+.412*sugar.r-.236*boot.r),stain);
       totalEmissiveRadiance+=vec3(.041,.00015,.00064)*stain;
       vec2 atlasUV=(p-vec2(72.,108.)-snowCenter)/${2 * moving.half}.+.5;
       float movingShade=texture2D(contactAtlas,atlasUV).r;
       float contact=1.-pow(1.-.963*shadeLevel,1.92);
       diffuseColor.rgb*=1.-contact*vec3(.968,.919,.791);
       diffuseColor.rgb*=1.-movingShade*vec3(.972,.934,.825);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
       #include <normal_fragment_maps>
       vec2 dx=vec2(1./4096.,0.);
       vec2 grad=vec2(0.);
       // Boot and runner stamps include a wide, solid alpha apron around
       // the raised lip. Undisturbed snow needs no four-neighbour reads.
       if(stamp.a>0.) grad=vec2(relief(place-dx)-relief(place+dx),relief(place-dx.yx)-relief(place+dx.yx));
       grad=grad*11.+vec2(.164*wash.r+lip*.184,.26*wash.b+lip*.36)+.419*fleck+.769*sugar.rg;
       normal=normalize(normal+mat3(viewMatrix)*vec3(grad.x,0.,grad.y));
       #ifdef YARD_ICE
         ${polish}
       #endif`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
       // Cool skylight in the furrows, warmer forward scattering on
       // raised powder. Ambient response remains visible in full shade.
       float openSnow=(1.-stain)*(1.-contact)*(1.-movingShade);
       // Blue-violet light from the sky reaches into the deep powder.
       outgoingLight+=reflectedLight.indirectDiffuse*vec3(.154,-.083,.143)*daylight;
       float sunlit=saturate(dot(reflectedLight.directDiffuse,vec3(.91,.84,.43)));
       vec3 eye=normalize(vViewPosition);
       #if NUM_DIR_LIGHTS > 0
         vec3 axis=directionalLights[0].direction;
         float scatter=pow(max(0.,-dot(eye,axis)),4.);
         float sparkle=pow(max(0.,dot(normal,normalize(eye+axis))),38.);
         outgoingLight += sunlit*openSnow*(.054*scatter+.132*sparkle)*directionalLights[0].color*.24;
       #endif
       // Roll off the highlights while retaining the blue in shaded ridges.
       vec3 flash = max(vec3(0.),outgoingLight-vec3(.592,.636,.852));
       outgoingLight -= flash*.569;
       outgoingLight += vec3(1.,.384,.071)*ground.g*openSnow*(1.16-.85*daylight)*lamps;
       float glint=pow(max(0.,sugar.g*.94+sugar.r*1.17),3.);
       // Tiny stable grains brighten briefly at grazing angles. Their
       // screen-space footprint fades before they can alias in the distance.
       vec2 cell=p*4.74;
       vec2 id=floor(cell);
       vec2 seed=fract(vec2(dot(id,vec2(.411,.719)),dot(id,vec2(.865,.391))));
       seed=fract((seed+seed.yx)*vec2(13.714,37.248)+seed*seed.yx*22.);
       vec2 q=(fract(cell)-(.18+.64*seed));
       float edge=max(.03,length(fwidth(cell)));
       float point=1.-smoothstep(.013,.054+edge*.42,length(q));
       float catchLight=pow(max(0.,sin(seed.x*17.+seed.y*7.-eye.y*24.)),8.);
       point*=1.-smoothstep(.15,.48,edge);
       outgoingLight += (1.11*glint+point*catchLight*1.18)*outgoingLight*openSnow;
       #ifdef YARD_ICE
         ${iceLight}
       #endif
       #include <opaque_fragment>`,
        )
    winterAir(s)
    winterShadows(s)
  }
  // Only the tiles touching a puddle need the extra sampler and varying.
  const icy = surface.clone()
  const frost = frostMap()
  icy.onBeforeCompile = (s, renderer) => {
    surface.onBeforeCompile(s, renderer)
    s.uniforms.frost = { value: frost }
    s.uniforms.firelight = { value: models.firelight }
    const prefix = '#define YARD_ICE\nvarying float iceEdge;\n'
    s.vertexShader = prefix + 'attribute float margin;\n' + s.vertexShader
    s.fragmentShader = prefix + lampShader + 'uniform sampler2D frost;\n' + s.fragmentShader
  }
  // Shared edge vertices keep changes in mesh detail watertight.
  const dense = 84,
    side = 18,
    simplify = 4
  const coarse: number[] = []
  function index(x: number, z: number) {
    return z * (dense + 1) + x
  }
  for (let z = 0; z < dense; z += simplify)
    for (let x = 0; x < dense; x += simplify) {
      const mid = index(x + simplify / 2, z + simplify / 2)
      const next = (dx: number, dz: number, ix: number, iz: number, border: boolean) => {
        const stride = border ? 1 : simplify
        for (let j = 0; j < simplify; j += stride)
          coarse.push(
            mid,
            index(dx + ix * (j + stride), dz + iz * (j + stride)),
            index(dx + ix * j, dz + iz * j),
          )
      }
      next(x, z, 1, 0, z === 0)
      next(x + simplify, z, 0, 1, x + simplify === dense)
      next(x + simplify, z + simplify, -1, 0, z + simplify === dense)
      next(x, z + simplify, 0, -1, x === 0)
    }
  const low = new T.Uint16BufferAttribute(coarse, 1)
  const tiles: {
    mesh: T.Mesh
    x: number
    z: number
    high: T.BufferAttribute
  }[] = []
  for (let a = 0; a < 8; a++)
    for (let b = 0; b < 8; b++) {
      const cx = (a - 3.5) * side,
        cz = (b - 3.5) * side - 36
      const tile = new T.PlaneGeometry(side, side, dense, dense)
        .rotateX(-Math.PI / 2)
        .translate(cx, 0, cz)
      const p = tile.getAttribute('position'),
        c = new T.Float32BufferAttribute(new Float32Array(p.count * 3), 3)
      tile.setAttribute('color', c)
      const frozen = nearIce(cx, cz, side / 2)
      if (frozen)
        tile.setAttribute('margin', new T.Float32BufferAttribute(new Float32Array(p.count), 1))
      const mesh = new T.Mesh(tile, frozen ? icy : surface)
      mesh.renderOrder = 3 // Depth-test snow against the crew, trees and architecture.
      mesh.receiveShadow = true
      scene.add(mesh)
      tiles.push({ mesh, x: cx, z: cz, high: tile.index! })
    }
  // The last bootprint can be just two metres from the edge of the
  // heightfield. Join the hills to its exact vertices with the same painted
  // snow and shadow receiver. Thin successive rings away from the player.
  // Height-dependent haze leaves the peaks catching the last light.
  // Use radial distance in the high country so the rock keeps the same
  // tone as the player turns the camera past it.
  const highland = surface.clone()
  highland.onBeforeCompile = (s, renderer) => {
    surface.onBeforeCompile(s, renderer)
    s.vertexShader = s.vertexShader.replace(
      '#include <fog_vertex>',
      `
        #include <fog_vertex>
        #ifdef USE_FOG
          float high=smoothstep(76.,101.,max(abs(position.x),abs(position.z+36.)));
          float mist=mix(.963,.431,smoothstep(15.,47.,position.y));
          vFogDepth=mix(vFogDepth,length(mvPosition.xyz)*mist,high);
        #endif`,
    )
  }
  const hills = new T.Mesh(foothills(8 * dense), highland)
  hills.renderOrder = 4
  hills.receiveShadow = true
  scene.add(hills)
  async function shape(progress: (fraction: number) => void) {
    const row = 8 * dense + 1
    if (models.horizon.length !== row * row)
      throw new Error('Horizon bake and snow grid do not match')
    for (const [index, { mesh, x: cx, z: cz }] of tiles.entries()) {
      // Yield between rows so compilation checks and the loading meter can run.
      if (index % 8 === 0) {
        progress(index / tiles.length)
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
      }
      const offset = ((index % 8) * row + Math.floor(index / 8)) * dense
      const paths = tileTrails(cx, cz, side)
      const tile = mesh.geometry
      const margin = tile.getAttribute('margin')
      const p = tile.getAttribute('position'),
        c = tile.getAttribute('color')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          z = p.getZ(i)
        const { h, red, green, blue, edge } = drifts(x, z, paths)
        margin?.setX(i, Math.min(4, edge))
        const y = onDeck(x, z) ? -0.054 : onBridge(x, z) ? bridge.h - 1.59 : h
        p.setY(i, y)
        const k = offset + Math.floor(i / (dense + 1)) * row + (i % (dense + 1))
        const shade = models.horizon[k] / 255
        c.setXYZ(
          i,
          red * (1 - 0.772 * shade),
          green * (1 - 0.639 * shade),
          blue * (1 - 0.432 * shade),
        )
      }
      tile.computeVertexNormals()
    }
    progress(1)
  }
  function update(position: T.Vector3) {
    for (const tile of tiles) {
      const d = (tile.x - position.x) ** 2 + (tile.z - position.z) ** 2
      tile.mesh.visible = d < 153 ** 2
      const indices = d < 27 ** 2 ? tile.high : low
      if (tile.mesh.geometry.index !== indices) tile.mesh.geometry.setIndex(indices)
    }
  }
  return { shape, update }
}

// A square ring runs clockwise, beginning at its north-west corner. The
// first row has one vertex per edge sample of the walkable snow. Farther
// out, a one- or two-segment fan joins each pair of rings without cracks.
function foothills(samples: number) {
  const vertices: number[] = [],
    colors: number[] = [],
    triangles: number[] = []
  let previous = 0
  function ring(radius: number, perSide: number) {
    const first = vertices.length / 3
    const count = 4 * perSide
    const fade = T.MathUtils.smoothstep(radius, 72, 89)
    for (let i = 0; i < count; i++) {
      const axis = Math.floor(i / perSide)
      const t = ((2 * (i % perSide)) / perSide - 1) * radius
      const x = axis === 0 ? t : axis === 1 ? radius : axis === 2 ? -t : -radius
      const z = (axis === 0 ? -radius : axis === 1 ? t : axis === 2 ? radius : -t) - 36
      const h = alpine(x, z)
      const dx = alpine(x + 1, z) - h
      const dz = alpine(x, z + 1) - h
      const slope = Math.hypot(dx, dz)
      // Keep a neutral slate base even on bare, steep facets. Painting
      // blue snow detail over black rock used to produce cyan streaks.
      const cap = T.MathUtils.smoothstep(h, 22, 46)
      const grain = 0.057 * Math.sin(x * 0.44 + z * 0.2) + 0.041 * Math.cos(1.31 * z + x)
      const snow = 1 - T.MathUtils.smoothstep(slope, 0.418 + cap * 0.317, 0.893 + cap * 0.388)
      // Wind packs a second layer along the high western shoulders.
      const wind = T.MathUtils.smoothstep(dx - 0.194 * Math.abs(dz), -0.238, 0.851)
      const r =
        0.298 + grain + snow * (0.441 + cap * 0.126) + cap * wind * (0.484 + 0.238 * snow)
      const bank = fade < 1 ? drifts(x, z) : null
      vertices.push(x, h + (bank ? (bank.h - elevation(x, z)) * (1 - fade) : 0), z)
      colors.push(
        T.MathUtils.lerp(bank?.red ?? 0, r * 0.86, fade),
        T.MathUtils.lerp(bank?.green ?? 0, r * 0.904, fade),
        T.MathUtils.lerp(bank?.blue ?? 0, r * 1.035, fade),
      )
    }
    if (previous) {
      const span = previous / count
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % count
        const a = first - previous + i * span,
          b = first - previous + next * span
        const c = first + i,
          d = first + next
        if (span === 2) triangles.push(a, a + 1, c, a + 1, b, d, a + 1, d, c)
        else triangles.push(a, b, c, b, d, c)
      }
    }
    previous = count
  }
  ring(72, samples)
  ring(72.24, samples / 2)
  ring(72.66, samples / 2)
  for (let d = 73.2; d < 83; d += 0.72) ring(d, samples / 4)
  for (let d = 84; d < 184; d += 1.86) ring(d, samples / 8)
  const hills = new T.BufferGeometry()
  hills.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  hills.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  hills.setIndex(triangles)
  hills.computeVertexNormals()
  return hills
}
