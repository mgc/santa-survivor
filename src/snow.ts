import * as T from 'three'
import type { movingShadows } from './groundlight.ts'
import { alpine } from './alpine.ts'
import { gap } from './game/geometry.ts'
import { elevation, trailDistance, onBridge, onDeck, bridge } from './game/terrain.ts'
import { nearby } from './game/yard.ts'

// Microrelief stays below ankle height in the walking lanes. At the feet of
// solid trunks and walls the wind can build a higher bank. Ground props use
// this same surface when finding where a branch or stone rests.
function drifts(x: number, z: number) {
  const apron = T.MathUtils.smoothstep(Math.max(Math.abs(x) - 20, -z - 9), 0, 5.8)
  const road = apron === 0 ? 0 : trailDistance(x, z)
  let occlusion = 0,
    drift = 0
  for (const o of nearby(x, z)) {
    if (o.site === 'bench') continue
    const dx = Math.abs(x - o.x) - o.w,
      dz = Math.abs(z - o.z) - o.d
    if (dx > 2 || dz > 2) continue
    const d = Math.max(0, gap({ x, z }, o))
    occlusion = Math.max(occlusion, Math.max(0, 1 - d * 0.53) ** 2.73)
    if (
      o.site === 'forest' ||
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
  const h = elevation(x, z) + grain + 0.084 * berm - 0.034 * bed + (0.247 + 0.183 * wave) * drift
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
    red: light * (0.938 - 0.176 * ridge - 0.149 * occlusion + 0.103 * polished),
    green: light * (0.939 - 0.087 * ridge + 0.041 * polished),
    blue: light * (1.047 + 0.021 * ridge),
  }
}
export function snowHeight(x: number, z: number) {
  return onDeck(x, z) || onBridge(x, z) ? elevation(x, z) : drifts(x, z).h
}

// A fixed 144-metre square shares its exact UV mapping with tracks.ts.
export function snow(
  scene: T.Scene,
  tracks: T.Texture,
  paint: T.Texture,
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
    s.uniforms.paint = { value: paint }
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
    `,
      )
    s.fragmentShader =
      detail +
      '\nuniform sampler2D paint; uniform sampler2D shade,contactAtlas;uniform vec2 snowCenter;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
       #include <color_fragment>
       vec2 boot=texture2D(prints,place).rg;
       vec2 p=place*144.;
       vec2 edgeUV=abs(place-.5);
       float shadeLevel=texture2D(shade,place).r*(1.-smoothstep(.5,.513,max(edgeUV.x,edgeUV.y)));
       // Three distinct scales, from wind-sculpted banks to ice crystals.
       vec3 wash=texture2D(paint,p*.071).rgb-.5;
       vec3 fleck=texture2D(paint,p*vec2(.212,.276)+wash.rr*.026).rgb-.5;
       vec3 sugar=texture2D(paint,p*vec2(.69,.84)).rgb-.5;
       // Dry snow catches at the windward lip of each drift.
       float lip=texture2D(paint,vec2(p.x*.09-p.y*.062,p.y*.22+p.x*.145)+wash.gb*.056).r-.5;
       diffuseColor.rgb*=.992+.231*wash.r+.227*fleck.r+.367*sugar.r+.265*lip-.41*boot.r+.106*boot.g;
       diffuseColor.rgb+=vec3(.283,.105,-.124)*wash.r+vec3(.21,.083,-.056)*lip;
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
       vec2 grad=vec2(relief(place-dx)-relief(place+dx),relief(place-dx.yx)-relief(place+dx.yx));
       grad=grad*11.+vec2(.164*wash.r+lip*.184,.26*wash.b+lip*.36)+.395*fleck.rg+.742*sugar.rg;
       normal=normalize(normal+mat3(viewMatrix)*vec3(grad.x,0.,grad.y));`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
       // Roll off the highlights while retaining the blue in shaded ridges.
       vec3 flash = max(vec3(0.),outgoingLight-vec3(.592,.636,.852));
       outgoingLight -= flash*.569;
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
       float catchLight=pow(max(0.,sin(seed.x*17.+seed.y*7.-normalize(vViewPosition).y*24.)),8.);
       point*=1.-smoothstep(.15,.48,edge);
       outgoingLight += (1.11*glint+point*catchLight*.815)*outgoingLight;
       #include <opaque_fragment>`,
        )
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
  const tiles: { mesh: T.Mesh; x: number; z: number; high: T.BufferAttribute }[] = []
  for (let a = 0; a < 8; a++)
    for (let b = 0; b < 8; b++) {
      const cx = (a - 3.5) * side,
        cz = (b - 3.5) * side - 36
      const tile = new T.PlaneGeometry(side, side, dense, dense)
        .rotateX(-Math.PI / 2)
        .translate(cx, 0, cz)
      const p = tile.getAttribute('position'),
        c = new T.Float32BufferAttribute(new Float32Array(p.count * 3), 3)
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          z = p.getZ(i)
        const { h, red, green, blue } = drifts(x, z)
        const y = onDeck(x, z) ? -0.054 : onBridge(x, z) ? bridge.h - 1.59 : h
        p.setY(i, y)
        c.setXYZ(i, red, green, blue)
      }
      tile.setAttribute('color', c)
      tile.computeVertexNormals()
      const mesh = new T.Mesh(tile, surface)
      mesh.receiveShadow = true
      scene.add(mesh)
      tiles.push({ mesh, x: cx, z: cz, high: tile.index! })
    }
  // The last bootprint can be just two metres from the edge of the
  // heightfield. Join the hills to its exact vertices with the same painted
  // snow and shadow receiver. Thin successive rings away from the player.
  const hills = new T.Mesh(foothills(8 * dense), surface)
  hills.receiveShadow = true
  scene.add(hills)
  return (position: T.Vector3) => {
    for (const tile of tiles) {
      const d = (tile.x - position.x) ** 2 + (tile.z - position.z) ** 2
      tile.mesh.visible = d < 153 ** 2
      const indices = d < 27 ** 2 ? tile.high : low
      if (tile.mesh.geometry.index !== indices) tile.mesh.geometry.setIndex(indices)
    }
  }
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
      const cliff = Math.abs(h - alpine(x + 1, z)) + Math.abs(h - alpine(x, z + 1))
      const cap = T.MathUtils.smoothstep(h, 36, 54)
      const grain = 0.129 * Math.sin(x * 0.44 + z * 0.2) + 0.074 * Math.cos(2.79 * z + x)
      const r =
        0.713 + grain - 0.532 * T.MathUtils.smoothstep(cliff, 0.55, 1.434) * (1 - 0.84 * cap)
      const bank = fade < 1 ? drifts(x, z) : null
      vertices.push(x, h + (bank ? (bank.h - elevation(x, z)) * (1 - fade) : 0), z)
      colors.push(
        T.MathUtils.lerp(bank?.red ?? 0, r * 0.734, fade),
        T.MathUtils.lerp(bank?.green ?? 0, r * 0.869, fade),
        T.MathUtils.lerp(bank?.blue ?? 0, r * 1.122, fade),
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
