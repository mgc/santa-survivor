import { marshfire, reflectedFire } from './marshfire.ts'
import * as T from 'three'
import { forestStage, timberModels } from './timber-view.ts'
import { cutHeight, timberPose, timberTarget } from './game/timber.ts'
import { grovePadding } from './tree-wind.ts'
import { carvedStone, waterLight } from './water-light.ts'
import { brokenIce } from './broken-ice.ts'
import { creekAccess, riverBanks, riverSheet } from './river.ts'
import { batchStock } from './stock.ts'
import { fixedInstances } from './scenery-view.ts'
import { trailSpruce } from './land.ts'
import type { World } from './game/world.ts'
import type { Elf } from './game/player.ts'
import { snowHeight } from './snow.ts'
import { snowSpace } from './snow-frame.ts'
import { dist, type Vec } from './game/geometry.ts'
import { alpine } from './alpine.ts'
import { winterSun } from './air.ts'
import { iceEdge } from './game/ice.ts'
import { southGate } from './game/valley.ts'
import {
  creek,
  elevation,
  trailDistance,
  routes,
  limits,
  mapCenter,
  valley,
  split,
  holly,
} from './game/terrain.ts'
import {
  arch,
  boughHeight,
  birches,
  birchTrees,
  stands,
  smallTrees,
  riverSeed,
  bridge,
  cliffs,
  crane,
  orchard,
  oreVeins,
  patches,
  pond,
  runes,
  type Patch,
} from './game/yard.ts'
import { Models, glow, radial, random, sunLayer } from './models.ts'
import {
  furthest,
  nearest,
  needleBounds,
  branchDepth,
  groveDepth,
  groveDetail,
  groveMaterial,
  timberDetail,
  treeMaterial,
} from './scenery-lod.ts'

// The shape and angle of the carvings are reused by the shallow
// reflection. No second camera or scene pass is needed for the water.
function fenStones(scene: T.Scene, m: Models, slate: T.Material) {
  return runes.map(([x, z, size, yaw], i) => {
    const inlay = new T.MeshBasicMaterial({ color: 0xffdc9a, side: T.DoubleSide })
    const granite = carvedStone(slate, m.banks, inlay.color, i)
    const stone = m.make('Menhir', scene, x, elevation(x, z), z, size, granite)
    stone.rotation.set(0, yaw, [-0.184, -0.021, 0.284][i], 'YXZ')
    stone.updateMatrixWorld()
    const letters = m.make('RuneInlay' + i, stone, 0, 0, 0, 1, inlay)
    letters.castShadow = false
    m.sunlight?.take(stone)
    return { inlay, plane: stone.matrixWorld.clone().invert() }
  })
}

function current(
  scene: T.Scene,
  m: Models,
  shade: T.Texture,
  stones: ReturnType<typeof fenStones>,
) {
  const fenOpening = new T.Vector4()
  const northOpening = new T.Vector4()
  const southOpening = new T.Vector4()
  const sun = winterSun().normalize()
  const water = new T.ShaderMaterial({
    fog: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      ...m.marsh,
      night: { value: 0 },
      rune: { value: stones.map((s) => s.plane) },
      time: { value: 0 },
      paint: { value: m.paint },
      waves: { value: m.ripples },
      banks: { value: m.banks },
      inlay: { value: stones[0].inlay.color },
      shade: { value: shade },
      contactAtlas: { value: m.shadows.texture },
      snowCenter: { value: m.shadows.center },
      mapCenter: m.mapCenter,
      waterSun: { value: sun },
      iceLevel: { value: new T.Vector2(pond.h, creek.h) },
      fenOpening: { value: fenOpening },
      northOpening: { value: northOpening },
      southOpening: { value: southOpening },
      creek: { value: new T.Vector2(bridge.x, bridge.z) },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec3 here;
      varying float channel;
      uniform vec2 fenCenter;
      flat varying vec2 sheet;
      void main(){
        // Broken ice exposes a separate pool below the frozen sheet.
        sheet=vec2(distance(modelMatrix[3].xz,fenCenter),modelMatrix[3].y);
        channel=uv.x;
        here=(modelMatrix*vec4(position,1.)).xyz;
        vec4 mvPosition=viewMatrix*vec4(here,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      ${snowSpace}
      varying vec3 here;
      uniform float time;
      uniform float night;
      uniform sampler2D paint,waves;
      uniform sampler2D shade,contactAtlas;
      uniform vec2 snowCenter;
      uniform vec2 iceLevel;
      uniform vec3 waterSun;
      varying float channel;
      flat varying vec2 sheet;
      uniform vec4 fenOpening, northOpening, southOpening;
      uniform vec2 creek;
      ${waterLight}
      ${reflectedFire}
      void main(){
        vec2 w=here.xz;
        bool atFen=sheet.x<7.;
        vec4 opening=atFen?fenOpening:(w.y<creek.y?northOpening:southOpening);
        bool under=sheet.y<(atFen?iceLevel.x:iceLevel.y)-.025;
        if(!under && opening.z>0. && distance(w,opening.xy)<opening.z) discard;
        bool course=!atFen&&!under;
        vec2 flow=course?vec2(0.):(atFen?vec2(.008,-.005):vec2(.004,.021));
        vec3 broad=texture2D(paint,w*.065-time*flow).rgb-.5;
        vec3 ripple=texture2D(waves,w*.318+time*flow.yx+broad.rr*.054).rgb;
        vec2 fine=texture2D(paint,w*.183+time*flow*.76+broad.rr*.041).rg-.5;
        vec3 ray=normalize(cameraPosition-here);
        vec2 slope=vec2(.058,.069)*broad.rg+vec2(.087,.083)*fine.gr-.019*(ripple.rg-.5);
        vec3 n=normalize(vec3(slope.x,1.,slope.y));
        vec3 e=reflect(-ray,n);
        float a=atan(e.z,e.x);
        float edge=.368+.126*abs(fract(7.*a+.074*sin(a*23.))-.5)+.054*cos(13.*a);
        float rim=smoothstep(edge-.142,edge+.092,e.y);
        // The viewing angle sets the balance of reflection and transmission.
        // Along the bank the shallower bed transmits more focused sunlight.
        float angle=clamp(dot(ray,n),0.,1.);
        float fresnel=.02+.98*pow(1.-angle,5.);
        float bank=course?abs(channel):abs(w.x-creek.x);
        float shelf=atFen?length(w-fenCenter)*.174:bank*.22;
        float shore=smoothstep(.38,1.,shelf+.117*broad.r);
        vec3 bed=mix(vec3(.011,.029,.073),vec3(.112,.222,.343),shore);
        vec2 bedPos=atFen?w-fenCenter:vec2(1.2,.63)*(w-creek);
        bed=bottomLight(bedPos,ray,n,shore,bed);
        bed+=vec3(.241,.386,.518)*ripple.b*(1.-.8*night);
        // Under a skin of ice, the blue of the pool dominates. The
        // refracted bed and caustics show through along the shallow edge.
        vec3 ice=mix(vec3(.021,.051,.106),vec3(.118,.262,.386),rim);
        vec3 lake=mix(ice,bed,(.055+.258*shore)*(1.-fresnel));
        lake+=vec3(.021,.043,.082)*broad.g+vec3(.016,.031,.055)*fine.r;
        lake*=mix(vec3(1.),vec3(.221,.347,.474),night);
        float sun=length(normalize(e.xz)-normalize(waterSun.xz));
        float sparkle=smoothstep(.039,.237,broad.r+fine.g*.53);
        float glimmer=exp(-sun*33.)*exp(-abs(e.y-waterSun.y)*6.);
        lake+=glimmer*mix(vec3(.61,.31,.114),vec3(.167,.341,.454),night)*(.56+sparkle*2.64);
        float shine=cos(w.x*.714+w.y*.286+1.148*broad.r+.611*fine.g+time*.183);
        if(atFen){
          lake=carving(here,e,lake);
          float wave=sin(w.y*.734+w.x*.107+time*.463+broad.g*1.57+fine.r*.773);
          lake+=night*pow(max(0.,shine+.149*wave),13.)*vec3(.008,.076,.058);
          lake+=.015*vec3(.32,.67,1.)*wave;
          float surge=length(w-fenCenter)+.464*broad.g+.283*fine.r;
          lake+=vec3(.148,.267,.358)*smoothstep(5.17,5.536,surge)*(.37+.327*sin(surge*33.-time*.62));
        }
        lake+=sparkle*smoothstep(.147,.187,fine.r)*mix(vec3(.176,.203,.234),vec3(.047,.132,.159),night);
        float ink=texture2D(shade,snowUV(w)).r;
        lake*=1.-.814*ink;
        if(!atFen) {
          float span=abs(w.y-creek.y);
          if(span<15.) lake=arch(w-creek,e,lake);
          lake*=.228+.772*smoothstep(2.31,4.73,span);
          float streak=bank+.852*broad.g+.616*fine.r;
          float foam=.66+.213*cos(streak*29.+(course?0.:time*.721));
          lake+=vec3(.067,.115,.191)*smoothstep(2.232,3.79,streak)*foam;
        }
        else if(!under) lake*=1.-.47*smoothstep(5.02,6.229,length(w-fenCenter));
        if(atFen) lake+=marshReflection(here,e);
        if(under) {
          // Exposed water lies below the chipped edge. Keep the reflected
          // runes or bridge arch, with a darker bed and short ripples.
          float r=length(w-opening.xy)/max(.001,opening.z);
          float wave=cos(32.*r-11.*opening.w+3.*broad.g);
          float foam=smoothstep(.83,1.,wave)*smoothstep(.21,.59,r);
          lake=lake*.36+vec3(.003,.029,.047)+vec3(.061,.139,.172)*foam;
          lake+=vec3(.053,.172,.221)*smoothstep(.72,.91,r);
        }
        else {
          vec2 uv=(w-snowCenter)/${2 * m.shadows.half}.+.5;
          lake*=1.-.9*texture2D(contactAtlas,uv).r;
        }
        gl_FragColor=vec4(lake,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  const pool = new T.Mesh(new T.CircleGeometry(6.38, 58), water)
  pool.rotation.x = -Math.PI * 0.5
  pool.position.set(pond.x, pond.h, pond.z)
  const stream = new T.Mesh(riverSheet(), water)
  stream.rotation.x = -Math.PI * 0.5
  stream.position.set(creek.x, creek.h, creek.z)
  scene.add(pool, stream)
  const fen = brokenIce(scene, water, fenOpening, pond.h, m.warmup)
  const north = brokenIce(scene, water, northOpening, creek.h)
  const south = brokenIce(scene, water, southOpening, creek.h)
  // Cold air pools under the trees behind the standing stones. Each
  // thin layer fades away if the player walks onto the rear bank.
  const mist = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    fog: true,
    uniforms: water.uniforms,
    vertexShader: water.vertexShader,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec3 here;
      uniform float time;
      uniform float night;
      uniform vec2 fenCenter,iceLevel;
      uniform sampler2D paint;
      void main(){
        float side=abs(cameraPosition.z-here.z);
        vec2 k=here.xy*vec2(.037,.134)+vec2(time*.011,here.z*.73);
        float eddy=texture2D(paint,k).r-.5;
        float plume=texture2D(paint,k*vec2(2.76,1.912)+vec2(eddy*.171,-time*.014)).g-.5;
        float x=(here.x-fenCenter.x)*.054;
        float y=(here.y-iceLevel.x-1.88+eddy*1.041+plume*.364+.264*cos(here.x*.725+time*.14))*.471;
        float envelope=smoothstep(2.371,9.781,side)*(1.-smoothstep(24.,51.,side));
        float haze=exp(-y*y*1.392)*(1.-smoothstep(.2,1.,abs(x)))*envelope;
        vec3 tint=mix(vec3(.524,.624,.881),vec3(.122,.207,.433),night);
        gl_FragColor=vec4(tint,haze*max(0.,.283+eddy*.618+plume*.417));
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  mist.forceSinglePass = true
  const curtain = new T.PlaneGeometry(38, 11)
  for (const dz of [-12.5, -18.25]) {
    const fog = new T.Mesh(curtain, mist)
    fog.position.set(pond.x, pond.h + 2.2, pond.z + dz)
    scene.add(fog)
  }

  return (now: number, s: World) => {
    water.uniforms.time.value = (now * 0.001) % 10000
    water.uniforms.night.value = 1 - m.daylight.value
    fen(s.iceHoles.fen, now, m.daylight.value)
    north(s.iceHoles.hollowNorth, now, m.daylight.value)
    south(s.iceHoles.hollowSouth, now, m.daylight.value)
  }
}

// Broad seams and small chips run diagonally through otherwise smooth
// fracture faces. Keep the pale snow lips free of exposed rock pigment.
function granite(m: Models, distant = false) {
  const mat = m.painted.clone()
  mat.customProgramCacheKey = () => (distant ? 'peaks' : 'quarry-granite')
  mat.onBeforeCompile = (s, r) => {
    m.painted.onBeforeCompile(s, r)
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      #ifdef DISTANT_RIDGE
        vec2 q=vec2(brush.x+.381*brush.z-.339*brush.y,brush.y-.6*brush.x+.481*brush.z)*.314;
      #else
        vec2 q=vec2(brush.x+.723*brush.z-.514*brush.y,brush.y+.138*brush.z);
      #endif
      vec3 strata=texture2D(paint,q*vec2(.126,.11)).rgb-.5;
      vec3 mica=texture2D(paint,vec2(q.x-.327*q.y,q.y)*vec2(.346,.22)+strata.rr*.067).rgb-.5;
      float face=1.-smoothstep(.264,.477,diffuseColor.b);
      float seam=abs(mica.b+.527*strata.g);
      float chip=smoothstep(.126,.186,mica.r+.541*strata.b);
      float tint=.878+.526*strata.r+.945*mica.r+.713*mica.g+.432*chip;
      tint+=.197*smoothstep(.12,.34,seam);
      diffuseColor.rgb*=mix(1.,max(.274,tint),face);
      normal=normalize(normal+face*(strata*.192+mica*.227));
    `,
    )
    if (distant) {
      s.fragmentShader = '#define DISTANT_RIDGE 1\n' + s.fragmentShader
      // Preserve the sunlit rim along the near side of the saddle and
      // let the opposite ridge dissolve into the haze above the yard.
      s.uniforms.mapCenter = m.mapCenter
      s.vertexShader =
        snowSpace +
        s.vertexShader.replace(
          '#include <fog_vertex>',
          `
        #include <fog_vertex>
        #ifdef USE_FOG
          float ridgeHeight=smoothstep(0.,41.,mapCenter.y-cameraPosition.z);
          vFogDepth=length(mvPosition.xyz)*mix(.634,.452,ridgeHeight);
        #endif`,
        )
    }
  }
  return mat
}

// The paved arch has packed snow only across its walking surface.
function bridgeSnow(m: Models, tracks: T.Texture) {
  const mat = m.painted.clone()
  mat.customProgramCacheKey = () => 'bridge-snow'
  mat.onBeforeCompile = (s, r) => {
    m.painted.onBeforeCompile(s, r)
    s.uniforms.prints = { value: tracks }
    s.uniforms.mapCenter = m.mapCenter
    s.uniforms.origin = { value: new T.Vector2(bridge.x, bridge.z) }
    s.fragmentShader =
      snowSpace +
      'uniform sampler2D prints;uniform vec2 origin;\n' +
      s.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
      #include <normal_fragment_maps>
      if(abs(brush.z)<2.206 && brush.y>=1.27*(1.-brush.x*brush.x/25.)-.002){
        vec2 here=snowUV(brush.xz+origin);
        vec3 p=texture2D(prints,here).rgb;
        diffuseColor.rgb*=1.-.473*p.r+.192*p.g*(1.-p.r);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65-.29*p.b,.004,.014),smoothstep(.02,.73,p.b));
        vec2 dx=vec2(1./4096.,0.);
        vec2 g=vec2(texture2D(prints,here+dx).r-texture2D(prints,here-dx).r,
          texture2D(prints,here+dx.yx).r-texture2D(prints,here-dx.yx).r);
        normal=normalize(normal+mat3(viewMatrix)*vec3(g.x,0.,g.y)*.867);
      }
    `,
      )
  }
  return mat
}

// A pile can land up to three metres from a vein. Allow another metre
// for the overhang of a rock so the copper stays visible on the snow.
const nearOre = (x: number, z: number) =>
  oreVeins.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 4 ** 2)

// Gather small stones and winter foliage in patches instead of scattering
// individual pieces uniformly. Keep the runners clear, preserve the
// harvestable silhouettes and leave a full apron around each pickup.
function trailside(m: Models, slate: T.Material) {
  // Cull after rolling each prop so the rest of the trail stays the same.
  const seed = valley.seed
  const r = random(38103 ^ seed),
    chipped = random(7947 ^ seed)
  const clear = (x: number, z: number, gap: number) =>
    trailDistance(x, z) >= gap &&
    iceEdge(x, z) > 0.71 &&
    valley.river.bank(x, z) > 0.24 &&
    (x - pond.x) ** 2 + (z - pond.z) ** 2 > pond.r ** 2
  const place = (
    name: string,
    x: number,
    z: number,
    size: number,
    depth = 0.04,
    yaw = r() * Math.PI * 2,
  ) => {
    if (!clear(x, z, 1.45)) return
    if (
      patches.some(
        (p) => !p.tool && p.item !== 'berry' && (p.x - x) ** 2 + (p.z - z) ** 2 < 1.12 ** 2,
      )
    )
      return
    const tint = new T.Color().setScalar(0.788 + r() * 0.418)
    if (patches.some((p) => p.item === 'stick' && (p.x - x) ** 2 + (p.z - z) ** 2 < 2.36 ** 2))
      return
    if (name === 'Scree') {
      const dx = Math.cos(yaw),
        dz = Math.sin(yaw)
      for (let i = 0; i < 6; i++) {
        const l = (chipped() - 0.5) * 1.74 * size,
          h = (chipped() - 0.5) * 0.733 * size
        const px = x + l * dx + h * dz,
          pz = z - l * dz + h * dx
        const scale = (0.058 + chipped() * 0.141) * size
        m.place(
          name,
          px,
          snowHeight(px, pz) - 0.025,
          pz,
          [scale, scale * 0.873, scale * 0.916],
          chipped() * Math.PI * 2,
          tint,
          false,
        )
      }
    } else if (!nearOre(x, z)) {
      m.place(name, x, snowHeight(x, z) - depth, z, size, yaw, tint, false)
    }
  }
  function cluster(x: number, z: number, size: number, green = false) {
    if (!clear(x, z, 1.47 + size * 0.69)) return
    let a = r() * Math.PI * 2,
      tilt = 0
    // Follow the fall line on steep shoulders. A level outcrop would
    // leave its downhill half suspended above the powder.
    const slopeX = elevation(x + 0.5, z) - elevation(x - 0.5, z)
    const slopeZ = elevation(x, z + 0.5) - elevation(x, z - 0.5)
    const grade = Math.hypot(slopeX, slopeZ)
    if (grade > 1.07) return
    if (grade > 0.19) {
      a = Math.atan2(-slopeZ, slopeX) + 0.54 * (a / (2 * Math.PI) - 0.5)
      tilt = Math.atan(grade)
    }
    const l = Math.cos(a),
      k = Math.sin(a)
    const low = patches.some(
      (p) => !p.tool && p.item !== 'berry' && (p.x - x) ** 2 + (p.z - z) ** 2 < 1.85 ** 2,
    )
    const height = size * (0.513 + r() * 0.312) * (low ? 0.61 : 1)
    const depth = size * (0.71 + r() * 0.413)
    if (!nearOre(x, z))
      m.place(
        'DriftRock',
        x,
        snowHeight(x, z) - height * 0.206,
        z,
        [size, height, depth],
        a,
        0xffffff,
        true,
        slate,
        tilt,
      )
    const sign = r() < 0.5 ? 1 : -1
    const t = size * (0.641 + r() * 0.348) * sign
    const dx = x + l * t,
      dz = z - k * t
    place('DriftRock', dx, dz, size * (0.329 + r() * 0.237), 0.09)
    if (green || r() < 0.251) place('SnowFern', dx - k * 0.372, dz - l * 0.264, 0.561 + r() * 0.546)
    else place('GrassFan', dx - k * 0.342, dz - l * 0.224, 0.724 + r() * 0.472)
    if (r() < 0.34) place('Rowan', x - 0.433 * k, z - 0.676 * l, 0.741 + r() * 0.271, 0.076)
    if (size > 0.678) place('Scree', dx - 0.184 * l, dz - 0.481 * k, 0.714 + r() * 0.361, 0.036, a)
  }
  // The trail itself is authored as a piecewise polyline. Sample it in
  // metres to retain the same density across bends and long straight runs.
  for (const trail of Object.values(routes)) {
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1],
        b = trail[i],
        dx = b.x - a.x,
        dz = b.z - a.z,
        len = Math.hypot(dx, dz)
      for (const side of [-1, 1])
        for (let offset = r() * 3.73; offset < len; offset += 2.18 + r() * 3.482) {
          const gap = side * (2.292 + r() * 1.529)
          const x = a.x + (dx * offset - dz * gap) / len,
            z = a.z + (dz * offset + dx * gap) / len
          if (Math.abs(x) < 24 && z > -15 && z < southGate.z + 1.6) continue
          if (trailDistance(x, z) < 2.071) continue
          if (Math.abs(x - bridge.x) < 5.16 && Math.abs(z - bridge.z) < 16.3) continue
          if (Math.hypot(x - pond.x, z - pond.z) < 7.181) continue
          if (patches.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 1.519 ** 2)) continue
          const green = (x - holly.x) ** 2 + (z - holly.z) ** 2 < 21 ** 2
          if (r() < 0.573) cluster(x, z, 0.341 + r() * 0.571, green)
          else if (r() < 0.5 || green)
            place(green ? 'SnowFern' : 'GrassFan', x, z, 0.557 + r() * 0.427)
          else place('Scree', x, z, 0.581 + r() * 0.527)
        }
    }
  }
  // The mouth of Timber Run, the crane foot, and the crumbling ledges.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const x = arch.x + side * (3.2 + r() * 1.93)
      cluster(x, arch.z + i * 1.22 - 3, 0.51 + r() * 0.53)
    }
  }
  for (const [x, z, w, d] of cliffs) {
    cluster(x + w * 0.58, z + d + 0.44, 0.59 + r() * 0.56)
    cluster(x - w * 0.79, z - d - 0.36, 0.47 + r() * 0.38)
  }
  // Sweep little drifts of golden grass around the meadow's long
  // flanks. Leave broad gaps, including a clear glide over the ice.
  for (const meadow of valley.meadows) {
    const c = Math.cos(meadow.yaw),
      s = Math.sin(meadow.yaw)
    const offset = r() * Math.PI * 2
    for (let i = 0; i < 18; i++) {
      const a = offset + 2.4 * i
      const radius = 0.58 + r() * 0.52
      const u = radius * meadow.rx * Math.cos(a)
      const v = radius * meadow.rz * Math.sin(a)
      const x = meadow.x + u * c - v * s
      const z = meadow.z + u * s + v * c
      if (radius > 0.86 && i % 3 === 1) cluster(x, z, 0.55 + 0.4 * r())
      if (i % 5 === 2) {
        place('Rowan', x, z, 1.02 + r() * 0.52)
        place('SnowFern', x - 0.31, z + 0.42, 0.78 + r() * 0.52)
      }
      for (let j = 0; j < 4; j++) {
        const spread = j * (0.31 + 0.38 * r())
        place(
          j < 2 ? 'GrassFan' : 'Straw',
          x + spread * c + r() * 0.43,
          z + spread * s + r() * 0.48,
          1.04 + r() * 0.73,
        )
      }
    }
  }
  for (const p of patches) {
    if (p.item === 'ore') {
      for (let j = 0; j < 5; j++) {
        const a = j * 2.41,
          x = p.x + Math.cos(a) * 1.214,
          z = p.z + Math.sin(a) * 1.182
        place('Scree', x, z, 0.842 + r() * 0.456, 0.038, -a + 1.571)
        if (j % 2) place('DriftRock', x, z, 0.381 + r() * 0.159, 0.118)
      }
    }
    if (p.item === 'berry' && !p.starter) {
      for (let j = 0; j < 3; j++) {
        const a = j * 2.18
        const x = p.x + Math.cos(a) * 0.661,
          z = p.z + Math.sin(a) * 0.622
        place(
          j === 2 ? 'DriftRock' : 'SnowFern',
          x,
          z,
          j === 2 ? 0.443 : 0.739 + r() * 0.279,
          0.084,
        )
      }
    }
  }
  // Low spurs and dark gaps of open water interrupt the frozen rim.
  // The reeds fringe the ice, leaving the centre clear for wandering wisps.
  for (const [u, v, size] of [
    [-5.673, -5.437, 1.115],
    [-4.416, -6.38, 1.029],
    [-2.97, -7.02, 1.076],
    [-2.198, -6.693, 0.692],
    [0.672, -7.143, 0.762],
    [2.54, -6.832, 1.184],
    [3.669, -6.259, 1.16],
    [6.416, -4.269, 1.088],
    [6.526, -3.741, 0.716],
    [7.924, -6.332, 1.321],
    [7.127, -6.183, 1.165],
    [-6.083, -6.887, 1.047],
    [6.792, 2.133, 0.792],
    [5.127, 5.067, 0.686],
    [-6.113, 4.426, 0.687],
    [-5.087, 4.343, 0.626],
    [-6.458, 9.183, 0.941],
    [-4.784, 10.987, 0.688],
    [4.288, 9.586, 1.073],
    [3.971, 10.135, 0.772],
    [6.134, 6.834, 0.872],
    [9.329, 2.356, 1.315],
    [10.029, 2.282, 0.866],
    [10.235, 0.813, 0.794],
  ])
    cluster(pond.x + u, pond.z + v, size)
  for (const [u, v] of [
    [-5.426, -2.886],
    [-4.687, 3.803],
    [4.36, 4.147],
    [4.142, -4.611],
    [5.596, -3.127],
    [-1.311, -6.381],
    [1.837, -6.221],
  ]) {
    const x = pond.x + u,
      z = pond.z + v
    m.place('DriftRock', x, pond.h - 0.136, z, [0.852, 0.98, 0.861], r() * 6, 0xffffff, true, slate)
  }

  // Holly and low ferns overhang the ice outside the crossings.
  for (const sign of [-1, 1]) {
    for (let i = -13; i <= 13; i++) {
      if (Math.abs(i) < 3) continue
      const x = bridge.x + sign * (4.748 + r() * 0.433)
      const z = bridge.z + i + r() * 0.518
      if (creekAccess(z)) continue
      if (i % 2 === 0) cluster(x, z, 0.645 + r() * 0.612, true)
      else place('SnowFern', x, z, 0.963 + r() * 0.535)
      if (i % 3 === 0) {
        place('Rowan', x + sign * 0.511, z - 0.174, 1.156)
        place('GrassFan', x - 0.357 * sign, z + 0.447, 0.931)
      }
    }
    for (const side of [-1, 1]) {
      const x = bridge.x + sign * 5.586,
        z = bridge.z + side * 2.426
      cluster(x, z, 0.686, true)
      place('GrassFan', x + 0.329 * sign, z + 0.719 * side, 0.953)
    }
  }
  for (const [u, v] of [
    [4, -7.4],
    [1.089, -8.344],
    [2.373, -6.716],
    [-2.071, -3.11],
    [-6.4, -2.267],
    [-2.183, 1.703],
    [-9.644, -7.81],
  ]) {
    const x = holly.x + u
    const z = holly.z + v
    cluster(x, z, 0.622 + r() * 0.617, true)
    place('SnowFern', x - 0.697, z + 0.679, 0.862 + r() * 0.253)
  }

  for (const [x, z] of birches) {
    cluster(x + 0.419, z + 0.237, 0.626 + r() * 0.341, true)
    place('SnowFern', x - 0.538, z + 0.083, 0.929)
    place('Rowan', x - 0.778, z - 0.386, 0.628)
  }
}

// Each art landmark sits on its corresponding solid or crossing. Small
// shoreline plants and fallen stones are deliberately below boot height.
export function landmarks(scene: T.Scene, m: Models, shade: T.Texture, tracks: T.Texture) {
  const r = random(riverSeed ^ valley.seed)
  const branch = m.canopy(m.painted)
  const slate = granite(m)
  trailside(m, slate)
  const add = (
    name: string,
    x: number,
    z: number,
    size = 1,
    yaw = 0,
    mat: T.Material = m.painted,
  ) => {
    const o = m.make(name, scene, x, elevation(x, z), z, size, mat)
    o.rotation.y = yaw
    return o
  }
  // The far meshes retain the painted colour and the large silhouettes.
  // Hysteresis prevents the detail from switching on every step if the
  // player is turning at the edge of one of these regions.
  const silhouettes: {
    mesh: T.Mesh
    x: number
    z: number
    full: T.BufferGeometry
    far: T.BufferGeometry
  }[] = []
  function landmark(mesh: T.Mesh, x = mesh.position.x, z = mesh.position.z) {
    silhouettes.push({ mesh, x, z, full: mesh.geometry, far: m.geometry(mesh.name + 'Far') })
  }
  needleBounds(m.geometry('HollyTree'), grovePadding)
  needleBounds(m.geometry('BirchPair'), grovePadding)
  const close = groveMaterial(branch, m)
  const distant = treeMaterial(m.painted, groveDetail)
  const shadow = groveDepth(m)
  const holly = add('HollyTree', orchard.x, orchard.z, 1, 0, close)
  const hollyFar = add('HollyTreeFar', orchard.x, orchard.z, 1, 0, distant)
  holly.customDepthMaterial = shadow
  m.sunlight?.take(holly)
  hollyFar.receiveShadow = hollyFar.castShadow = false
  // The grove spans both sides of the bridge. Filter each tree in the
  // two colour batches and in the sun, just like the stationary supplies.
  const grove = new T.Group()
  const birchDepth = groveDepth(m)
  const trees = birches.map(([x, z], i) => {
    const p = birchTrees[i]
    const { width, angle } = stands.get(p.id)!
    const y = elevation(x, z)
    const near = m.make('BirchPair', grove, x, y, z, width, close)
    const far = m.make('BirchPairFar', grove, x, y, z, width, distant)
    near.rotation.y = far.rotation.y = angle
    near.customDepthMaterial = birchDepth
    m.sunlight?.take(near, p.id)
    far.receiveShadow = far.castShadow = false
    return { p, near, far }
  })
  batchStock(scene, grove, m.view)
  const crossing = m.make(
    'HollowBridge',
    scene,
    bridge.x,
    bridge.h,
    bridge.z,
    1,
    bridgeSnow(m, tracks),
  )
  landmark(crossing)
  // The defeat camera can bring the distant snowy bridge into view for
  // the first time when pulling away from the fen.
  m.warmup.add(new T.Mesh(crossing.geometry, crossing.material))
  riverBanks(m, slate, r)
  const gate = m.canopy(m.painted, 'roof')
  const archway = add('SpruceGate', arch.x, arch.z, 1, 0, gate)
  landmark(archway)
  const sprays = treeMaterial(gate, undefined, undefined, m)
  needleBounds(m.geometry('ArchSprays'))
  const foliage = m.make('ArchSprays', archway, 0, 0, 0, 1, sprays)
  foliage.castShadow = false
  const archShadow = m.make('ArchSpraysShadow', archway, 0, 0, 0, 1, gate)
  archShadow.layers.set(sunLayer)
  archShadow.customDepthMaterial = branchDepth(m)
  needleBounds(archShadow.geometry)
  const hoist = add('QuarryCrane', crane.x, crane.z, 1, -0.131)
  landmark(hoist)
  for (const { mesh } of silhouettes) m.sunlight?.take(mesh)
  m.make('CraneBeacon', hoist, 0, 0, 0, 1, m.lit)
  glow(hoist, -1.55, 4.46, -0.926, 3.1, 0xff8e20, 0.826)
  // The twin horns stand behind the quarry, with the saddle facing
  // the approach from the square. Bury their roots in the outer ridge.
  const ray = new T.Vector2(split.x, split.z).normalize()
  const distance = 128 + ray.dot(m.mapCenter.value)
  const peakX = ray.x * distance,
    peakZ = ray.y * distance
  const skyline = m.make(
    'SplitPeaks',
    scene,
    peakX,
    elevation(peakX, peakZ) - 3.8,
    peakZ,
    1,
    granite(m, true),
  )
  skyline.scale.set(1.42 + r() * 0.46, 1.5 + r() * 0.35, 1.27)
  skyline.rotation.y = -Math.atan2(ray.x, -ray.y) - 0.36
  skyline.castShadow = skyline.receiveShadow = false
  // Stack close-set basalt columns with varying shoulders, carving distinct
  // shelves along each switchback without narrowing the route.
  for (const [cx, cz, w, d, h] of cliffs) {
    const nx = Math.max(1, Math.round((2 * w) / 1.45)),
      nz = Math.max(1, Math.round((2 * d) / 1.45))
    const cap = elevation(cx, cz) + h * 0.827
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        if (i * j !== 0 && i < nx - 1 && j < nz - 1 && r() < 0.37) continue
        const x = cx + w * ((2 * i + 1) / nx - 1),
          z = cz + d * ((2 * j + 1) / nz - 1)
        const low = elevation(x, z),
          high = cap + 0.483 * Math.sin(i * 0.873 + j * 0.216) + r() * 1.183
        m.place(
          'Basalt',
          x,
          low,
          z,
          [(w / nx) * 1.338, Math.max(0.25, (high - low) / 3), (d / nz) * 1.34],
          r() * 0.349,
          new T.Color().setScalar(0.609 + r() * 0.731),
          true,
          slate,
        )
        // Keep the old fringe's scale draw so the seeded cliffs and trail
        // details stay in place. Only harvestable ledges carry icicles.
        if (j === nz - 1 && i % 3 === 0 && high - low > 2.61) r()
        let dx = ((i === 0 ? -1 : i === nx - 1 ? 1 : 0) * w) / nx
        let dz = ((j === 0 ? -1 : j === nz - 1 ? 1 : 0) * d) / nz
        if (dx || dz) {
          // Tuck the decorative cliff foot back inside its solid near a vein.
          if (nearOre(x + dx, z + dz)) {
            dx *= 0.2
            dz *= 0.2
          }
          const u = x + dx * 0.812,
            v = z + dz * 0.847
          const base = elevation(u, v)
          if ((i + j) % 3 === 1 && high - low > 2.136) {
            const yaw = Math.atan2(dx, dz)
            const rise = Math.min(3.61, (high - low) * (0.531 + 0.159 * Math.cos(x + z)))
            m.place(
              'CliffRibs',
              u,
              base - 0.073,
              v,
              [0.979, rise, 0.976],
              yaw,
              0xffffff,
              true,
              slate,
            )
            if ((i + j) % 2) {
              const x1 = u + dx * 0.849,
                z1 = v + dz * 0.817
              m.place('GrassFan', x1, snowHeight(x1, z1) - 0.046, z1, 1.12, yaw, 0xffffff, false)
            }
          }

          const size = 0.48 + 0.37 * r(),
            rise = 1.169 + r() * 1.356
          m.place('Shale', u, base - 0.232, v, [size, rise, 0.735], r() * 6, 0xffffff, true, slate)
          const pu = u + dx * 0.834,
            pv = v + dz * 0.638
          m.place('Pebble', pu, elevation(pu, pv) - 0.132, pv, [0.581, 0.541, 0.547], r() * 6)
          if (r() < 0.582)
            m.place(
              'Shale',
              u - 0.236 * dx,
              high - 0.593,
              v - 0.326 * dz,
              [0.516, 0.589, 0.494],
              r() * 6,
              0xffffff,
              true,
              slate,
            )
        }
      }
  }
  // A final wall of basalt follows the outer rim nearest the quarry.
  // Cut it away if the camera crosses it.
  const rimStone = m.canopy(slate)
  const dx = split.x - mapCenter.x,
    dz = split.z - mapCenter.z
  const horizontal = Math.abs(dz) > Math.abs(dx)
  const center = T.MathUtils.clamp(horizontal ? dx : dz, -33, 33)
  for (let i = 0; i < 32; i++) {
    const h = 1.31 + r() * 2.261,
      edge = 5.18 + r() * 2.24,
      offset = center + (i - 15.5) * 2.37
    let x = dx < 0 ? limits.left - edge : limits.right + edge
    let z = mapCenter.z + offset
    if (horizontal) {
      x = mapCenter.x + offset
      z = dz < 0 ? limits.north - edge : limits.south + edge
    }
    m.place(
      'Basalt',
      x,
      alpine(x, z) - 0.82,
      z,
      [1.747, h, 2.126],
      r() * 1.371,
      0xffffff,
      true,
      rimStone,
    )
  }
  const stones = fenStones(scene, m, slate)
  for (let i = 0; i < 79; i++) {
    const a = (i * Math.PI * 2) / 79
    const radius = 5.792 + 0.449 * Math.sin(a * 5) + r() * 0.434
    const x = pond.x + Math.sin(a) * radius,
      z = pond.z + Math.cos(a) * radius
    if (i % 7 === 1 || i % 8 === 2) {
      const scale = 0.791 + r() * 0.833
      m.place('Reeds', x, pond.h - 0.122, z, scale, a)
    } else {
      const d = 0.177 + r() * 0.698
      const bank = i % 6 === 4 || Math.abs(a - Math.PI) < 0.531
      m.place(
        bank ? 'FrostBank' : 'Snowstone',
        x,
        pond.h - 0.137,
        z,
        [d, bank ? 0.48 + 0.473 * d : 0.183 + 0.276 * d, d * 0.913],
        a,
      )
      if (i % 3 === 1) {
        m.place(
          'PoolIce',
          x - Math.sin(a) * 0.718,
          pond.h - 0.028,
          z - Math.cos(a) * 0.718,
          [0.634, 0.866, 0.438],
          a,
        )
      }
    }
  }
  for (const [u, v, scale] of [
    [-6.9, -4.3, 1.22],
    [-1.86, -7.79, 0.77],
    [2.99, -7.52, 1.28],
    [7.351, -4.98, 1.162],
  ]) {
    const x = pond.x + u,
      z = pond.z + v
    m.place('FrostBank', x, elevation(x, z) - 0.386, z, scale, r() * 6)
  }
  const water = current(scene, m, shade, stones)
  const day = new T.Color(0xffcf88),
    night = new T.Color(0x7affdb)
  return (now: number, me: Elf, eye: T.Vector3, s: World) => {
    for (const { p, near, far } of trees) {
      const standing = !forestStage(s, p.id, eye, now)
      const range = dist(p, eye)
      near.visible = standing && range < furthest(groveDetail)
      far.visible = standing && range > nearest(groveDetail)
    }
    const orchardRange = dist(eye, orchard)
    holly.visible = orchardRange < furthest(groveDetail)
    hollyFar.visible = orchardRange > nearest(groveDetail)
    water(now, s)
    // Treat the twisted arch as one piece. A circular cutaway through its
    // layered bark would expose the inside as you pass a support. Leave
    // the overhead span alone on the open trail between the two trunks.
    const dx = me.x - eye.x,
      dz = me.z - eye.z
    const r2 = Math.max(0.001, dx * dx + dz * dz)
    const leg = (x: number) => {
      const cx = x - eye.x,
        cz = arch.z - eye.z
      const t = (cx * dx + cz * dz) / r2
      if (t >= 1 || t < -0.4) return 1
      const d = Math.hypot(cx - dx * Math.max(0, t), cz - dz * Math.max(0, t))
      return Math.max(T.MathUtils.smoothstep(t, 0.86, 1), T.MathUtils.smoothstep(d, 1.62, 2.44))
    }
    gate.opacity = Math.min(leg(arch.x - arch.halfSpan), leg(arch.x + arch.halfSpan))
    archway.visible = gate.opacity > 0.06
    for (const { mesh, x, z, full, far } of silhouettes) {
      const d = (me.x - x) ** 2 + (me.z - z) ** 2
      if (d > 42 ** 2) mesh.geometry = far
      else if (d < 38 ** 2) mesh.geometry = full
      mesh.castShadow = !m.sunlight && d < 54 ** 2
    }
    for (const { inlay } of stones) inlay.color.copy(night).lerp(day, m.daylight.value)
  }
}

// Freeze each root into the sloping underside of the existing birch limb
// or into the snow lip. Leave a long central shard until the last pickup.
function hangingIce(m: Models, stock: T.Group, p: Patch, rock: T.Material) {
  const { height, yaw } = p.iceMount!
  const y = elevation(p.x, p.z) + height
  const group = new T.Group()
  group.position.set(p.x, y, p.z)
  group.rotation.y = yaw
  group.updateMatrix()
  stock.add(group)
  m.icicleClusters.set(p.id, group)

  // Trace the underside once, before batching. The twig curves up at
  // the end and the irregular snowcap has a different depth at each tip.
  const support = new T.Mesh(m.geometry(p.trunk ? 'BirchPair' : 'IceLedge'), m.painted)
  if (p.trunk) {
    const { x, z, id } = p.trunk
    const { width, angle } = stands.get(id)!
    support.position.set(x, elevation(x, z), z)
    support.rotation.y = angle
    support.scale.setScalar(width)
    support.updateMatrixWorld()
  } else {
    m.place('IceLedge', p.x, y, p.z, 1, yaw, 0xffffff, true, rock)
    support.matrixWorld.copy(group.matrix)
  }
  const up = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 1, 0), 0, 1)
  const r = random(Math.round(100 * p.z))
  const spacing = p.trunk ? (p.capacity === 4 ? 0.167 : p.high ? 0.058 : 0.075) : 0.144
  for (let i = 0; i < p.capacity; i++) {
    const side = i % 2 ? 1 : -1
    const x = i ? (Math.ceil(i / 2) - 0.35 + 0.45 * r()) * side * spacing : 0
    const z = (r() - 0.5) * (p.trunk ? 0.062 : 0.21)
    // A short twig can miss an outer shard. Move it inward until the
    // ray meets wood, with the branch midpoint as a final anchor.
    let scale = 1
    let hit
    for (; scale > 0.125; scale *= 0.75) {
      up.ray.origin.set(x * scale, -0.5, z * scale).applyMatrix4(group.matrix)
      hit = up.intersectObject(support, false)[0]
      if (hit) break
    }
    const shard = m.make(
      'Icicle',
      group,
      x * scale,
      (hit?.point.y ?? y) - y + 0.012,
      z * scale,
      1,
      m.icicle,
    )
    const size = i ? 0.22 + 0.76 * r() ** 1.4 : 1.09
    const width = (0.51 + 0.56 * size) * (p.trunk ? 0.7 : 1)
    shard.scale.set(width, size, width)
    shard.rotation.y = r() * Math.PI * 2
  }
  return group
}

export function resources(scene: T.Scene, m: Models) {
  const wisps = marshfire(scene, m.marsh)
  needleBounds(m.geometry('MarkedPine'))
  needleBounds(m.geometry('MarkedPineShadow'))
  const pineParts = timberModels(scene, m)
  const pine = treeMaterial(m.canopy(m.painted), undefined, timberDetail, m)
  const timberFar = treeMaterial(m.painted, timberDetail, undefined, m)
  // Use the fir's cutaway and the same untinted instanced program. A
  // separate version can stall software rasterizers when it enters view.
  const branches = patches
    .filter((p) => p.item === 'cone')
    .map((p) => {
      const trunk = smallTrees.get(p.trunk!.id)!
      const base = elevation(trunk.x, trunk.z) + cutHeight
      const yaw = Math.atan2(p.x - trunk.x, p.z - trunk.z)
      const ground = elevation(p.x, p.z) + boughHeight(p.high!)
      const local = new T.Matrix4()
        .makeRotationY(yaw)
        .scale(new T.Vector3(1, 1, dist(p, trunk) / 3.6))
        .setPosition(0, ground - base, 0)
      const standing = local.clone().setPosition(trunk.x, ground, trunk.z)
      return { trunk, local, standing }
    })
  const boughs = new T.InstancedMesh(
    m.geometry('ConeBough'),
    treeMaterial(trailSpruce(m), undefined, undefined, m),
    branches.length,
  )
  boughs.name = 'ConeBough'
  boughs.frustumCulled = false
  boughs.castShadow = boughs.receiveShadow = true
  boughs.customDepthMaterial = branchDepth(m)
  boughs.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(boughs)
  const limbs = fixedInstances(boughs)
  const pivot = new T.Object3D()
  const align = new T.Matrix4()
  function drawBranches(s: World, now: number, eye: Vec) {
    for (const { trunk, local, standing } of branches) {
      if (s.patches[trunk.id] === 0 || dist(eye, trunk) > (m.low ? 60 : 105)) continue
      const f = s.timber[trunk.id]?.fall
      if (!f || now < f.at) {
        limbs.add(standing)
        continue
      }
      // Follow the same hinge as the falling crown, then break away on impact.
      if (f.settled || now >= f.impact + 180) continue
      const pose = timberPose(trunk, f, now)
      pivot.position.set(pose.x, pose.y, pose.z)
      pivot.rotation.set(-pose.tilt, -f.yaw, 0, 'YXZ')
      pivot.scale.setScalar(Math.min(1, (f.impact + 180 - now) / 180))
      pivot.updateMatrix()
      limbs.add(pivot.matrix.clone().multiply(align.makeRotationY(f.yaw)).multiply(local))
    }
    limbs.finish()
  }
  // A close branch can pass between the lens and the elf. Give its
  // hanging cones the same camera cutaway so they don't float in midair.
  const cones = m.canopy(m.painted)
  needleBounds(m.geometry('ConeBough'))
  const timberShadow = branchDepth(m, timberDetail)
  const rock = granite(m)
  const sites = patches.filter((p) => !p.starter && p.item !== 'berry' && p.item !== 'wisp')
  const stock = new T.Group()
  const views = sites.map((p, i) => {
    const y = elevation(p.x, p.z)
    if (p.item === 'wood' && !p.tool) {
      const group = new T.Group()
      group.position.set(p.x, snowHeight(p.x, p.z) - 0.022, p.z)
      group.rotation.order = 'ZXY'
      group.rotation.z = Math.atan2(
        snowHeight(p.x + 0.612, p.z) - snowHeight(p.x - 0.612, p.z),
        1.224,
      )
      group.rotation.x = -Math.atan2(
        snowHeight(p.x, p.z + 0.612) - snowHeight(p.x, p.z - 0.612),
        1.224,
      )
      group.rotation.y = i * 2.38
      stock.add(group)
      for (let k = 0; k < Math.min(p.capacity, 6); k++) {
        const row = k < 3 ? 0 : k < 5 ? 1 : 2
        const col = k < 3 ? k - 1 : k < 5 && p.capacity > 4 ? k - 3.5 : 0
        m.make('Log', group, col * 0.427, 0.211 + row * 0.366, 0.02 * k, 1.12)
      }
      const stump = m.make('CutStump', scene, p.x, y, p.z, 0.769)
      return { p, mesh: group, spent: stump, height: 1.336 }
    }
    if (p.item === 'wood') {
      const mesh = m.make('MarkedPine', scene, p.x, y, p.z, 1.13, pine)
      const crown = m.make('MarkedPine', stock, p.x, y, p.z, 1.13, timberFar)
      crown.name = 'MarkedPineMid'
      mesh.rotation.y = crown.rotation.y = i * 0.99
      mesh.castShadow = false
      const caster = m.make('MarkedPineShadow', mesh, 0, 0, 0, 1, pine)
      caster.layers.set(sunLayer)
      caster.customDepthMaterial = timberShadow
      crown.castShadow = crown.receiveShadow = false
      const spent = m.make('CutStump', scene, p.x, y, p.z, 1.13)
      const timber = pineParts(p, mesh, crown, caster, spent)
      // The sawmill trees get their taller proportions in pineParts.
      m.sunlight?.take(caster, p.id)
      return { p, mesh, spent, height: 1.781, crown, timber }
    }
    if (p.item === 'ore') {
      // Keep the broad fan visible from the winding Split Crown trail.
      const yaw = 0.31 + 0.62 * Math.sin(i * 2.4)
      m.place('VeinRock', p.x, y, p.z, 1, yaw, 0xffffff, true, rock)
      const mesh = m.make('CopperVein', stock, p.x, y, p.z, 1, m.copper)
      mesh.rotation.y = yaw
      return { p, mesh, height: 1.78 }
    }
    if (p.iceMount)
      return { p, mesh: hangingIce(m, stock, p, rock), height: p.iceMount.height - 1.1 }
    const name =
      p.item === 'stick'
        ? 'GroundSticks'
        : p.item === 'stone'
          ? 'GroundStones'
          : p.high
            ? 'Cones'
            : 'SoloCone'
    const bough = p.item === 'cone' ? boughHeight(p.high!) : 0
    const ground = bough ? y + bough : snowHeight(p.x, p.z) - (p.item === 'stone' ? 0.004 : 0.026)
    const mesh = m.make(name, stock, p.x, ground, p.z, 1, p.item === 'cone' ? cones : undefined)
    if (!bough) {
      const dx = snowHeight(p.x + 0.38, p.z) - snowHeight(p.x - 0.38, p.z)
      const dz = snowHeight(p.x, p.z + 0.38) - snowHeight(p.x, p.z - 0.38)
      mesh.rotation.set(-Math.atan2(dz, 0.76), i * 1.92, Math.atan2(dx, 0.76), 'ZXY')
    }
    return { p, mesh, height: bough ? bough + 0.116 : 0.682 }
  })
  batchStock(scene, stock, m.view)
  const bushes = patches.filter((p) => p.item === 'berry' && !p.starter)
  const particle = new T.BufferGeometry()
  const points = new T.Float32BufferAttribute(
    new Float32Array((sites.length + bushes.length) * 3),
    3,
  )
  particle.setAttribute('position', points)
  const gems = new T.Points(
    particle,
    m.canopy(
      new T.PointsMaterial({
        color: 0xffdc75,
        size: 0.431,
        transparent: true,
        depthWrite: false,
        map: radial(['#fff', '#ffffff9f', '#ffffff21', '#ffffff00']),
        blending: T.AdditiveBlending,
      }),
      'fir',
    ),
  )
  gems.frustumCulled = false
  scene.add(gems)
  return (s: World, me: Elf, now: number, eye: Vec = me) => {
    wisps(s, me, now, eye)
    drawBranches(s, now, eye)
    let n = 0
    for (const { p, mesh, spent, height, crown, timber } of views) {
      const d = dist(me, p)
      const remaining = s.phase === 'waiting' ? p.capacity : s.patches[p.id]
      if (spent) spent.visible = !remaining && d < 54
      if (crown) {
        const range = dist(eye, p)
        const tree = s.timber[p.id]
        const split = timber!(tree, remaining, range, now)
        if (split) {
          mesh.visible = crown.visible = false
          spent!.visible = range < 54
          const at = timberTarget(s, p, me)
          if (at && dist(me, at) < 24) points.setXYZ(n++, at.x, elevation(at.x, at.z) + 2.0, at.z)
          continue
        }
        const intact = p.tool === 'saw' || !tree || now < tree.at
        const near = !!remaining && range < furthest(timberDetail)
        mesh.visible = near && intact
        crown.visible = !!remaining && range > nearest(timberDetail)
        if (!near) continue
      } else {
        mesh.visible = !!remaining && d < 38
        if (!mesh.visible) continue
      }
      if (mesh instanceof T.Group) {
        const visible = Math.ceil((remaining * mesh.children.length) / p.capacity)
        mesh.children.forEach((child, j) => {
          child.visible = j < visible
        })
      }
      if (d > 24) continue
      points.setXYZ(
        n++,
        p.x,
        elevation(p.x, p.z) + height + 0.095 * Math.sin(now * 0.0029 + p.z),
        p.z,
      )
    }
    for (const p of bushes) {
      if (!s.patches[p.id] || dist(me, p) > 24) continue
      points.setXYZ(
        n++,
        p.x,
        elevation(p.x, p.z) + 1.84 + 0.095 * Math.sin(now * 0.0029 + p.z),
        p.z,
      )
    }
    particle.setDrawRange(0, n)
    points.needsUpdate = true
  }
}
