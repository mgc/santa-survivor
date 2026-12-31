import { lightFen } from './marshfire.ts'
import { indoors } from './game/interior.ts'
import { driftSample, snowDepth, maxDepth, yardDrift } from './game/snowpack.ts'
import { layerShader, lightBeacon, snowLayer } from './snow-layer.ts'
import { snowSpace } from './snow-frame.ts'
import { winterAir, winterShadows } from './air.ts'
import type { Models } from './models.ts'
import * as T from 'three'
import type { movingShadows } from './groundlight.ts'
import { sceneryIndex } from './scenery-index.ts'
import { alpine } from './alpine.ts'
import { valleyHorizon } from './horizon.ts'
import { gap, type Obstacle, type Vec } from './game/geometry.ts'
import {
  elevation,
  mapCenter,
  valley,
  groundElevation,
  nearPond,
  pond,
  surfaceHeight,
  trailDistance,
  onBridge,
  onDeck,
  bridge,
} from './game/terrain.ts'
import { creekBanks, obstacles, onYard } from './game/yard.ts'
import { coarseStep, dense, side, snowGrid, stride } from './snow-grid.ts'
import { iceEdge } from './game/ice.ts'
import { lampShader } from './lamp-light.ts'
import { frostMap, glaze, polish, iceGlints, iceLight } from './ice-light.ts'
import { mirrorUV, type iceMirror } from './ice-mirror.ts'

// Snow banks reach less than two metres from a solid. Use a much
// smaller neighbourhood than collision rays, and classify each solid
// once before shading the half-million vertices.
type Shelter = { solid: Obstacle; raised: boolean }
const banks = sceneryIndex<Shelter>(2)
onYard(() => {
  banks.clear()
  for (const solid of obstacles) {
    const { x, z, w, d, site, h } = solid
    if (site === 'bench') continue
    const raised =
      !!site?.startsWith('forest') ||
      site === 'cabin' ||
      site === 'tree' ||
      h === 1.3 ||
      (h >= 3 && !site)
    banks.add({ solid, raised }, x, z, w + 2, d + 2)
  }
})

// Microrelief stays below ankle height in the walking lanes. At the feet of
// solid trunks and walls the wind can build a higher bank. Ground props use
// this same surface when finding where a branch or stone rests.
function drifts(x: number, z: number) {
  // Ease the packed lane into the courtyard at each open gate.
  const rear = valley?.south ? z - valley.south.z + 5.3 : 0
  const outside = Math.max(Math.abs(x) - 20, -z - 9, rear)
  const apron = T.MathUtils.smoothstep(outside, 0, 5.8)
  const road = apron === 0 ? 0 : trailDistance(x, z)
  // Keep the dark lip where the snow meets the water.
  let shadeGap = Infinity,
    driftGap = Infinity
  if (nearPond(x, z)) {
    shadeGap = Math.hypot(x - pond.x, z - pond.z) - pond.r
  } else if (valley && Math.abs(x - bridge.x) < 12) {
    shadeGap = valley.river.bank(x, z)
  } else if (Math.abs(x - bridge.x) < 7 && Math.abs(z - bridge.z) < 20) {
    shadeGap = Math.min(gap({ x, z }, creekBanks[0]), gap({ x, z }, creekBanks[1]))
  }
  for (const { solid, raised } of banks.at(x, z)) {
    const dx = Math.abs(x - solid.x) - solid.w,
      dz = Math.abs(z - solid.z) - solid.d
    if (dx > 2 || dz > 2) continue
    const d = gap({ x, z }, solid)
    shadeGap = Math.min(shadeGap, d)
    if (raised) driftGap = Math.min(driftGap, d)
  }
  const occlusion = shadeGap < 2 ? Math.max(0, 1 - Math.max(0, shadeGap) * 0.53) ** 2.73 : 0
  const drift = driftGap < 2 ? Math.max(0, 1 - Math.max(0, driftGap) * 0.56) ** 2 : 0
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
  const base = groundElevation(x, z)
  let h = base + grain + 0.084 * berm - 0.034 * bed + (0.247 + 0.183 * wave) * drift
  // A finger of settled snow remains even on the clearest mornings.
  // The rest of this drift is compressible and follows the snowfall.
  const crest = yardDrift(x, z)
  h += 0.134 * crest
  if (edge < 0.76) {
    // Smooth away the snow relief without losing a meadow's elevation.
    const bank = 1 - T.MathUtils.smoothstep(Math.abs(edge - 0.27), 0, 0.38)
    h = base + (h - base) * T.MathUtils.smoothstep(edge, 0, 0.76) + bank * (0.058 + 0.022 * wave)
  }
  const light =
    0.942 -
    0.311 * occlusion +
    0.108 * wave +
    0.14 * crest -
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
export function snowHeight(x: number, z: number, cover = 0) {
  if (indoors({ x, z }) || onDeck(x, z) || onBridge(x, z)) return elevation(x, z)
  return surfaceHeight(x, z, drifts(x, z).h) + snowDepth(x, z, cover)
}

// The valley's 144-metre square shares its exact UV mapping with tracks.ts.
export function snow(
  scene: T.Scene,
  tracks: T.Texture,
  models: Models,
  shade: T.Texture,
  moving: ReturnType<typeof movingShadows>,
  mirror: ReturnType<typeof iceMirror>,
) {
  const surface = new T.MeshLambertMaterial({ vertexColors: true })
  const layer = snowLayer()
  const detail = `
   uniform sampler2D prints;
   varying vec2 place;
   varying vec2 powderOffset;
   uniform vec2 snowPattern;
   float relief(vec4 p){
     return -.088*p.r+.039*p.g*(1.-p.r);
   }`
  surface.onBeforeCompile = (s) => {
    // A smooth offset in world space breaks up the small repeating
    // flecks under side lighting. Leave footprints, ice and Classic on
    // their original projections. No extra fragment texture samples.
    s.uniforms.snowPattern = { value: new T.Vector2(valley ? 1 : 0, valley?.snow.phase ?? 0) }
    s.uniforms.mapCenter = models.mapCenter
    s.uniforms.snowPack = { value: layer.map }
    s.uniforms.cover = layer.cover
    s.uniforms.roll = layer.roll
    s.uniforms.prints = { value: tracks }
    s.uniforms.paint = { value: models.paint }
    s.uniforms.daylight = models.daylight
    s.uniforms.lamps = models.lamps
    s.uniforms.shade = { value: shade }
    s.uniforms.contactAtlas = { value: moving.texture }
    s.uniforms.snowCenter = { value: moving.center }
    s.vertexShader =
      layerShader +
      detail +
      '\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      place=snowUV(position.xz);
      vec2 groundPos=position.xz;
      powderOffset=snowPattern.x*(
        .74*sin(groundPos*vec2(.32,.43)+groundPos.yx*vec2(.39,-.28)+snowPattern.y)
        +.146*sin(groundPos*vec2(1.16,-1.07)+groundPos.yx*vec2(-.84,-1.21)-snowPattern.y)
      );
      vec4 print=texture2D(prints,place);
      transformed.y+=relief(print)+displace(place,print);
      #ifdef YARD_ICE
        iceEdge=margin;
      #endif
    `,
      )
    s.fragmentShader =
      snowSpace +
      detail +
      `
      #ifndef YARD_ICE
        uniform float lamps;
      #endif
      uniform float daylight;
      uniform float cover;
      varying vec3 fresh;
      float trench(vec2 uv) {
        vec4 p=texture2D(prints,uv);
        float bank=p.g*(1.-p.r)*(1.-smoothstep(.02,.35,p.a));
        return relief(p)+fresh.x*(.082*max(0.,cover-p.a)*bank-min(cover,p.a));
      }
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
       vec2 groundWorld=snowWorld(place);
       vec2 edgeUV=abs(place-.5);
       vec2 ground=texture2D(shade,place).rg;
       float shadeLevel=ground.r*(1.-smoothstep(.5,.513,max(edgeUV.x,edgeUV.y)));
       // Three distinct scales, from wind-sculpted banks to ice crystals.
       vec3 wash=texture2D(paint,p*.071).rgb-.5;
       vec2 fleck=texture2D(paint,(p+powderOffset.yx)*vec2(.212,.276)+wash.rr*.026).rg-.5;
       vec3 sugar=texture2D(paint,(p+powderOffset)*vec2(.69,.84)).rgb-.5;

       // Dry snow catches at the windward lip of each drift.
       float lip=texture2D(paint,vec2(p.x*.09-p.y*.062,p.y*.22+p.x*.145)+wash.gb*.056).r-.5;
       float compression=fresh.x*min(stamp.a,cover);
       float powder=fresh.x*max(0.,cover-stamp.a);
       float grain=snowPattern.x;
       #ifdef YARD_ICE
         grain*=smoothstep(0.,.85,iceEdge);
       #endif
       // Resolve the broad banks first. Soften the fine grains on
       // sheltered powder, retaining individual sparkles nearby.
       float packing=grain*saturate(boot.r+compression*1.8);
       float loose=grain*saturate(.80+.63*powder+.5*wash.g+.66*lip-.67*packing);
       float contrast=1.-.63*loose;
       diffuseColor.rgb*=.992+.231*wash.r*contrast+.227*fleck.r*contrast+.367*sugar.r*contrast+.265*lip*contrast-.41*boot.r+.106*boot.g;
       diffuseColor.rgb+=(vec3(.283,.105,-.124)*wash.r+vec3(.21,.083,-.056)*lip)*contrast;
       diffuseColor.rgb*=1.-vec3(.091,.014,.008)*loose;
       // A second projection keeps ice lenses legible on the steep walls
       // of a cut, where the fine surface grains stretch into long lines.
       float wall=smoothstep(.0,.14,compression)*smoothstep(.0,.23,powder);
       if(wall>0.){
         vec3 crust=texture2D(paint,vec2(p.x+p.y*.64,p.y-p.x*.781+compression*1.69)*.46).rgb-.5;
         diffuseColor.rgb*=1.+wall*(.57*crust.r+.41*crust.g);
         sugar=mix(sugar,crust,wall);
       }
       diffuseColor.rgb*=1.-vec3(.51,.403,.212)*min(1.,compression);
       diffuseColor.rgb+=vec3(.135,.083,.051)*powder*(.69+lip+.38*boot.g);
       #ifdef YARD_ICE
         ${glaze}
       #endif
       // A soaked edge, deeper centre and small flecks of snow showing
       // through. Keep both the boot relief and moving shadows intact.
       float stain=smoothstep(.022,.73,boot.b+.128*sugar.g*boot.b);
       vec3 red=mix(vec3(.754,.014,.026),vec3(.318,.002,.011),boot.b);
       diffuseColor.rgb=mix(diffuseColor.rgb,red*(1.+.412*sugar.r-.236*boot.r),stain);
       totalEmissiveRadiance+=vec3(.041,.00015,.00064)*stain;
       vec2 atlasUV=(groundWorld-snowCenter)/${2 * moving.half}.+.5;
       float movingShade=texture2D(contactAtlas,atlasUV).r;
       float contact=(1.-pow(1.-.963*shadeLevel,1.92))*(1.-.9*smoothstep(.028,.336,powder));
       diffuseColor.rgb*=1.-contact*vec3(.968,.919,.791);
       diffuseColor.rgb*=1.-movingShade*vec3(.972,.934,.825);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
       #include <normal_fragment_maps>
       vec2 dx=vec2(1./4096.,0.);
       vec2 grad=vec2(0.);
       // Only a touched texel needs the four neighbouring height reads.
       if(stamp.a+stamp.r+stamp.g>0.) grad=vec2(trench(place-dx)-trench(place+dx),trench(place-dx.yx)-trench(place+dx.yx));
       // Wind-blown powder has soft highlights. A compressed bootprint
       // catches a tighter glint. Geometry and trench normals stay sharp.
       float detail=1.-.73*loose-.32*packing;
       grad=grad*11.+fresh.yz*max(0.,cover-stamp.a)
            +vec2(.164*wash.r+lip*.184,.26*wash.b+lip*.36)*detail
            +.419*fleck*detail+.769*sugar.rg*detail;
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
         float gloss=38.-17.*loose+48.*packing;
         float sparkle=pow(max(0.,dot(normal,normalize(eye+axis))),gloss);
         // Wrap a little of the incident light over raised powder,
         // keeping contact shadows and the ice reflection intact.
         float slant=1.-saturate(dot(normal,axis));
         float rim=slant*slant*loose*(.029+.057*scatter);
         outgoingLight+=rim*openSnow*sunlit*directionalLights[0].color*vec3(.84,.62,.46);
         outgoingLight += sunlit*openSnow*(.054*scatter+(.132+.112*packing)*sparkle)*directionalLights[0].color*.24;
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
       outgoingLight += (1.11*glint+point*catchLight*1.18)*(1.-.24*loose-.57*packing)*outgoingLight*openSnow;
       #ifdef YARD_ICE
         ${iceLight}
       #endif
       #include <opaque_fragment>`,
        )
    winterAir(s)
    winterShadows(s, models.sunlight)
    lightFen(s, models.marsh)
    lightBeacon(s, layer)
  }
  // Only the tiles touching a puddle need the extra sampler and varying.
  const icy = surface.clone()
  const frost = frostMap()
  icy.onBeforeCompile = (s, renderer) => {
    surface.onBeforeCompile(s, renderer)
    s.uniforms.frost = { value: frost }
    s.uniforms.firelight = { value: models.firelight }
    s.uniforms.lookingGlass = { value: mirror.texture }
    s.uniforms.reflecting = mirror.enabled
    const prefix = '#define YARD_ICE\nvarying float iceEdge;\n'
    s.vertexShader = prefix + 'attribute float margin;\n' + s.vertexShader
    s.fragmentShader =
      prefix +
      lampShader +
      mirrorUV +
      iceGlints +
      'uniform bool reflecting; uniform sampler2D frost,lookingGlass;\n' +
      s.fragmentShader
  }
  const grid = snowGrid(scene, surface, icy)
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
          vec2 radial=abs(position.xz-mapCenter);
          float high=smoothstep(76.,101.,max(radial.x,radial.y));
          float mist=mix(.963,.431,smoothstep(15.,47.,position.y));
          vFogDepth=mix(vFogDepth,length(mvPosition.xyz)*mist,high);
        #endif`,
    )
  }
  const full = foothills()
  const hills = new T.Mesh(full.geometry, highland)
  let sparse: typeof full | undefined
  // Rerolls retire the scene with High restored. Its optional Low mesh
  // is no longer attached when the scene disposes the active geometry.
  full.geometry.addEventListener('dispose', () => sparse?.geometry.dispose())
  let skyline = full
  hills.renderOrder = 4
  hills.receiveShadow = true
  scene.add(hills)
  async function shape(progress: (fraction: number) => void) {
    const horizon = valley ? valleyHorizon() : models.horizon
    if (horizon.length !== stride * stride)
      throw new Error('Horizon bake and snow grid do not match')
    // Use the same float grid as the original 18-metre planes and horizon bake.
    const offset = Float32Array.from({ length: dense + 1 }, (_, i) => side * (i / dense - 0.5))
    for (const { row, tiles, position, color, margin } of grid.rows) {
      progress(row / grid.rows.length)
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      for (const { column, x: cx, z: cz, bounds } of tiles) {
        let bottom = Infinity,
          top = -Infinity
        for (let j = 0; j <= dense; j++) {
          const z = Math.fround(cz + offset[j])
          for (let i = 0; i <= dense; i++) {
            const x = Math.fround(cx + offset[i])
            const k = column * dense + j * stride + i
            const { h, red, green, blue, edge } = drifts(x, z)
            const y = onDeck(x, z) ? -0.054 : onBridge(x, z) ? bridge.h - 1.59 : h
            if (!(i % 2 || j % 2)) {
              const u = (column * dense + i) / 2,
                v = (row * dense + j) / 2
              driftSample(u, v)
              layer.bed(u, v, y)
            }
            bottom = Math.min(bottom, y)
            top = Math.max(top, y)
            position.setXYZ(k, x, y, z)
            margin?.setX(k, Math.min(4, edge))
            const shade = horizon[row * dense * stride + k] / 255
            color.setXYZ(
              k,
              red * (1 - 0.772 * shade),
              green * (1 - 0.639 * shade),
              blue * (1 - 0.432 * shade),
            )
          }
        }
        bounds.min.set(cx - side / 2, bottom, cz - side / 2)
        bounds.max.set(cx + side / 2, top, cz + side / 2)
      }
    }
    layer.finish()
    grid.finish()
    progress(1)
  }
  return {
    shape,
    update(camera: T.Camera, cover: number, focus: Vec) {
      layer.cover.value = cover
      skyline.update(grid.update(camera, cover, focus))
    },
    maps: { shade, tracks, frost, layer },
    setLow(materials?: { snow: T.MeshLambertMaterial; ice: T.MeshLambertMaterial }) {
      grid.setLow(materials)
      // Sample the same outer rings at the spacing of the valley's edge.
      skyline = materials ? (sparse ??= foothills(true)) : full
      hills.geometry = skyline.geometry
      hills.material = materials?.snow ?? highland
    },
  }
}

// A square ring runs clockwise, beginning at its north-west corner. The
// first row has one vertex per edge sample of the walkable snow. Farther
// out, a one- or two-segment fan joins each pair of rings without cracks.
export function foothills(low = false) {
  const samples = (stride - 1) / (low ? coarseStep : 1)
  const vertices: number[] = [],
    colors: number[] = [],
    triangles: number[] = []
  const strips: number[] = [0]
  let previous = 0
  function ring(radius: number, perSide: number) {
    const first = vertices.length / 3
    const count = 4 * perSide
    const fade = T.MathUtils.smoothstep(radius, 72, 89)
    for (let i = 0; i < count; i++) {
      const axis = Math.floor(i / perSide)
      const t = ((2 * (i % perSide)) / perSide - 1) * radius
      const x = mapCenter.x + (axis === 0 ? t : axis === 1 ? radius : axis === 2 ? -t : -radius)
      const z = mapCenter.z + (axis === 0 ? -radius : axis === 1 ? t : axis === 2 ? radius : -t)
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
      const facing = valley ? dx + valley.snow.wind * dz : dx
      const wind = T.MathUtils.smoothstep(facing - 0.194 * Math.abs(dz), -0.238, 0.851)
      const r = 0.298 + grain + snow * (0.441 + cap * 0.126) + cap * wind * (0.484 + 0.238 * snow)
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
      strips.push(triangles.length)
    }
    previous = count
  }
  ring(72, samples)
  if (low) {
    ring(73, samples / 2)
    ring(76, samples / 4)
    for (let d = 79; d < 150; d += 5) ring(d, samples / 8)
  } else {
    ring(72.24, samples / 2)
    ring(72.66, samples / 2)
    for (let d = 73.2; d < 83; d += 0.72) ring(d, samples / 4)
    for (let d = 84; d < 184; d += 1.86) ring(d, samples / 8)
  }
  const hills = new T.BufferGeometry()
  hills.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  hills.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  hills.setIndex(triangles)
  hills.computeVertexNormals()
  return mountainArc(hills, strips)
}

// The camera only sees an arc of the mountains. Group the triangles by
// compass bearing after smoothing the shared normals. Every ring, even
// the coarsest, has a multiple of seven intervals per side.
function mountainArc(geometry: T.BufferGeometry, strips: number[]) {
  const sectors = 4 * 7
  const original = geometry.index!.array
  const span = original.length / sectors
  // Duplicate only the indices, so an arc crossing the north-west corner
  // is still one draw and a turn never needs a new upload.
  const order = new Uint16Array(2 * original.length)
  const p = new T.Vector3()
  const bounds = Array.from({ length: sectors }, (_, sector) => {
    const box = new T.Box3()
    let k = sector * span
    for (let row = 1; row < strips.length; row++) {
      const size = (strips[row] - strips[row - 1]) / sectors
      const first = strips[row - 1] + sector * size
      for (let j = first; j < first + size; j++) {
        const vertex = original[j]
        box.expandByPoint(p.fromBufferAttribute(geometry.attributes.position, vertex))
        order[k++] = vertex
      }
    }
    box.min.y -= 0.088
    box.max.y += maxDepth * 1.25 + 0.04
    return box
  })
  order.copyWithin(original.length, 0, original.length)
  geometry.setIndex(new T.BufferAttribute(order, 1))
  geometry.setDrawRange(0, original.length)
  function update(view: T.Frustum) {
    // Skip the longest run outside the view, including a possible seam.
    let start = 0,
      hidden = 0,
      run = 0
    for (let i = 0; i < sectors * 2 && run < sectors; i++) {
      run = view.intersectsBox(bounds[i % sectors]) ? 0 : run + 1
      if (run > hidden) {
        start = (i + 1) % sectors
        hidden = run
      }
    }
    geometry.setDrawRange(start * span, (sectors - hidden) * span)
  }
  return { geometry, update }
}
