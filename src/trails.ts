import * as T from 'three'
import { forestStage, timberModels } from './timber-view.ts'
import { timberTarget } from './game/timber.ts'
import { tune } from './game/rules.ts'
import { carvedStone, waterLight } from './water-light.ts'
import { brokenIce } from './broken-ice.ts'
import { forInstances } from './scene-draw.ts'
import type { World } from './game/world.ts'
import type { Elf } from './game/player.ts'
import { snowHeight } from './snow.ts'
import { dist, type Vec } from './game/geometry.ts'
import { alpine } from './alpine.ts'
import { creek, creekRocks, elevation, trailDistance, routes, limits } from './game/terrain.ts'
import {
  arch,
  birches,
  birchTrees,
  stands,
  riverSeed,
  bridge,
  cliffs,
  crane,
  orchard,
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
  groveDetail,
  timberDetail,
  treeDepth,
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
  const water = new T.ShaderMaterial({
    fog: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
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
      fen: { value: new T.Vector2(pond.x, pond.z) },
      fenOpening: { value: fenOpening },
      northOpening: { value: northOpening },
      southOpening: { value: southOpening },
      creek: { value: new T.Vector2(bridge.x, bridge.z) },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec3 here;
      void main(){
        here=(modelMatrix*vec4(position,1.)).xyz;
        vec4 mvPosition=viewMatrix*vec4(here,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec3 here;
      uniform float time;
      uniform float night;
      uniform sampler2D paint,waves;
      uniform sampler2D shade,contactAtlas;
      uniform vec2 snowCenter;
      uniform vec2 fen;
      uniform vec4 fenOpening, northOpening, southOpening;
      uniform vec2 creek;
      ${waterLight}
      void main(){
        vec2 w=here.xz;
        vec4 opening=w.x>0.?fenOpening:(w.y<creek.y?northOpening:southOpening);
        bool under=here.y<(w.x>0.?${pond.h - 0.025}:${creek.h - 0.025});
        if(!under && opening.z>0. && distance(w,opening.xy)<opening.z) discard;
        vec2 flow=w.x<0.?vec2(.004,.021):vec2(.008,-.005);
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
        float shelf=w.x<0.?abs(w.x-creek.x)*.22:length(w-fen)*.174;
        float shore=smoothstep(.38,1.,shelf+.117*broad.r);
        vec3 bed=mix(vec3(.011,.029,.073),vec3(.112,.222,.343),shore);
        vec2 bedPos=w.x<0.?vec2(1.2,.63)*(w-creek):w-fen;
        bed=bottomLight(bedPos,ray,n,shore,bed);
        bed+=vec3(.241,.386,.518)*ripple.b*(1.-.8*night);
        // Under a skin of ice, the blue of the pool dominates. The
        // refracted bed and caustics show through along the shallow edge.
        vec3 ice=mix(vec3(.021,.051,.106),vec3(.118,.262,.386),rim);
        vec3 lake=mix(ice,bed,(.055+.258*shore)*(1.-fresnel));
        lake+=vec3(.021,.043,.082)*broad.g+vec3(.016,.031,.055)*fine.r;
        lake*=mix(vec3(1.),vec3(.221,.347,.474),night);
        float sun=length(normalize(e.xz)-normalize(vec2(-.315,-1.)));
        float sparkle=smoothstep(.039,.237,broad.r+fine.g*.53);
        float glimmer=exp(-sun*33.)*exp(-abs(e.y-.25)*6.);
        lake+=glimmer*mix(vec3(.61,.31,.114),vec3(.167,.341,.454),night)*(.56+sparkle*2.64);
        float shine=cos(w.x*.714+w.y*.286+1.148*broad.r+.611*fine.g+time*.183);
        if(w.x>0.){
          lake=carving(here,e,lake);
          float wave=sin(w.y*.734+w.x*.107+time*.463+broad.g*1.57+fine.r*.773);
          lake+=night*pow(max(0.,shine+.149*wave),13.)*vec3(.008,.076,.058);
          lake+=.015*vec3(.32,.67,1.)*wave;
          float surge=length(w-fen)+.464*broad.g+.283*fine.r;
          lake+=vec3(.148,.267,.358)*smoothstep(5.17,5.536,surge)*(.37+.327*sin(surge*33.-time*.62));
        }
        lake+=sparkle*smoothstep(.147,.187,fine.r)*mix(vec3(.176,.203,.234),vec3(.047,.132,.159),night);
        float ink=texture2D(shade,(w+vec2(0.,36.))/144.+.5).r;
        lake*=1.-.814*ink;
        vec2 d=abs(w-creek);
        if(w.x<0.) {
          lake=arch(w-creek,e,lake);
          lake*=.228+.772*smoothstep(2.31,4.73,d.y);
          float streak=d.x+.852*broad.g+.616*fine.r;
          float foam=.66+.213*cos(streak*29.+time*.721);
          lake+=vec3(.067,.115,.191)*smoothstep(2.232,3.79,streak)*foam;
        }
        else if(!under) lake*=1.-.47*smoothstep(5.02,6.229,length(w-fen));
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
  const stream = new T.Mesh(new T.PlaneGeometry(9.874, 32.138), water)
  stream.rotation.x = -Math.PI * 0.5
  stream.position.set(creek.x, creek.h, creek.z)
  scene.add(pool, stream)
  const fen = brokenIce(scene, water, fenOpening, pond.h)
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
      uniform vec2 fen;
      uniform sampler2D paint;
      void main(){
        float side=abs(cameraPosition.z-here.z);
        vec2 k=here.xy*vec2(.037,.134)+vec2(time*.011,here.z*.73);
        float eddy=texture2D(paint,k).r-.5;
        float plume=texture2D(paint,k*vec2(2.76,1.912)+vec2(eddy*.171,-time*.014)).g-.5;
        float x=(here.x-fen.x)*.054;
        float y=(here.y-5.17+eddy*1.041+plume*.364+.264*cos(here.x*.725+time*.14))*.471;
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
function granite(m: Models, copper = false, distant = false) {
  const mat = m.painted.clone()
  mat.customProgramCacheKey = () =>
    distant ? 'peaks' : copper ? 'quarry-copper' : 'quarry-granite'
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
      s.vertexShader = s.vertexShader.replace(
        '#include <fog_vertex>',
        `
        #include <fog_vertex>
        #ifdef USE_FOG
          float ridgeHeight=smoothstep(36.,77.,-cameraPosition.z);
          vFogDepth=length(mvPosition.xyz)*mix(.634,.452,ridgeHeight);
        #endif`,
      )
    }
    if (copper)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 metal=diffuseColor.rgb*vec3(.399,.293,.188);
      outgoingLight+=metal*(.346+.461*daylight)+chip*metal;
      #include <opaque_fragment>
    `,
      )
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
    s.uniforms.origin = { value: new T.Vector2(bridge.x, bridge.z) }
    s.fragmentShader =
      'uniform sampler2D prints;uniform vec2 origin;\n' +
      s.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
      #include <normal_fragment_maps>
      if(abs(brush.z)<2.206 && brush.y>=1.27*(1.-brush.x*brush.x/25.)-.002){
        vec2 here=(brush.xz+origin+vec2(0.,36.))/144.+.5;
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

// Line up the gaps in the holly, reeds and bank stones on both shores.
const creekAccess = (z: number) => Math.abs(Math.abs(z - creek.z) - 6.1) < 1.4

// Gather small stones and winter foliage in patches instead of scattering
// individual pieces uniformly. Keep the runners clear, preserve the
// harvestable silhouettes and leave a full apron around each pickup.
function trailside(m: Models, slate: T.Material) {
  const r = random(38103),
    chipped = random(7947)
  const place = (
    name: string,
    x: number,
    z: number,
    size: number,
    depth = 0.04,
    yaw = r() * Math.PI * 2,
  ) => {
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
    } else {
      m.place(name, x, snowHeight(x, z) - depth, z, size, yaw, tint, false)
    }
  }
  function cluster(x: number, z: number, size: number, green = false) {
    const a = r() * Math.PI * 2,
      l = Math.cos(a),
      k = Math.sin(a)
    const low = patches.some(
      (p) => !p.tool && p.item !== 'berry' && (p.x - x) ** 2 + (p.z - z) ** 2 < 1.85 ** 2,
    )
    const height = size * (0.513 + r() * 0.312) * (low ? 0.61 : 1)
    m.place(
      'DriftRock',
      x,
      snowHeight(x, z) - height * 0.206,
      z,
      [size, height, size * (0.71 + r() * 0.413)],
      a,
      0xffffff,
      true,
      slate,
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
          if ((Math.abs(x) < 24 && z > -15) || trailDistance(x, z) < 2.071) continue
          if (Math.abs(x - bridge.x) < 5.16 && Math.abs(z - bridge.z) < 16.3) continue
          if (Math.hypot(x - pond.x, z - pond.z) < 7.181) continue
          if (patches.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 1.519 ** 2)) continue
          const green = x < -28 && z > -37
          if (r() < 0.573) cluster(x, z, 0.341 + r() * 0.571, green)
          else if (r() < 0.5 || green)
            place(green ? 'SnowFern' : 'GrassFan', x, z, 0.557 + r() * 0.427)
          else place('Scree', x, z, 0.581 + r() * 0.527)
        }
    }
  }
  // The mouth of Timber Run, the crane foot, and the crumbling west ledges.
  for (const [x, z, w] of [
    [7.86, -70.834, 0.783],
    [9.161, -71.143, 0.629],
    [9.087, -69.16, 0.943],
    [15, -69.18, 0.923],
    [14.647, -70.641, 0.66],
    [16.42, -70.203, 0.781],
    [15.093, -74.69, 0.807],
    [16.034, -74.29, 0.542],
    [17.54, -71.189, 0.866],
    [6.447, -76.13, 0.752],
    [7.02, -76.48, 0.534],
    [7.651, -73.21, 0.489],
    [16.211, -76.126, 0.596],
    [14.681, -65.638, 0.86],
    [12.941, -64.089, 0.954],
    [6.374, -82.913, 0.996],
    [-38.746, -81.951, 0.841],
    [-39.134, -82.711, 0.665],
    [-35.768, -81.949, 0.444],
    [-28.439, -76.685, 0.739],
    [-27.916, -76.566, 0.493],
    [-27.225, -77.447, 0.462],
    [-41.224, -72.18, 0.826],
    [-45.418, -82.674, 0.928],
    [-44.44, -81.147, 0.633],
    [-47.61, -81.805, 0.814],
    [-44.74, -72.222, 0.947],
    [-43.644, -82.339, 0.971],
    [-45.587, -71.923, 0.712],
    [-37.701, -84.114, 0.897],
  ])
    cluster(x, z, w)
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
  // The reeds root inside the pond, clear of the wisps on either bank.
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
  for (const [x, z] of [
    [-45, -26.4],
    [-47.911, -27.344],
    [-46.627, -25.716],
    [-51.071, -22.11],
    [-55.4, -21.267],
    [-51.183, -17.297],
    [-58.644, -26.81],
  ]) {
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
  const r = random(riverSeed)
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
  const close = treeMaterial(branch, undefined, groveDetail)
  const distant = treeMaterial(m.painted, groveDetail)
  const shadow = treeDepth(m.sceneryEye, groveDetail)
  const holly = add('HollyTree', orchard.x, orchard.z, 1, 0, close)
  const hollyFar = add('HollyTreeFar', orchard.x, orchard.z, 1, 0, distant)
  holly.customDepthMaterial = shadow
  hollyFar.receiveShadow = hollyFar.castShadow = false
  const stand = new T.InstancedMesh(m.geometry('BirchPair'), forInstances(close), birches.length)
  const standFar = new T.InstancedMesh(
    m.geometry('BirchPairFar'),
    forInstances(distant),
    birches.length,
  )
  stand.name = 'BirchPair'
  standFar.name = 'BirchPairFar'
  stand.receiveShadow = stand.castShadow = true
  stand.customDepthMaterial = treeDepth(m.sceneryEye, groveDetail)
  const pose = new T.Object3D()
  const birchPoses = birches.map(([x, z], i) => {
    pose.position.set(x, elevation(x, z), z)
    const plant = stands.get(birchTrees[i].id)!
    pose.scale.setScalar(plant.width)
    pose.rotation.y = plant.angle
    pose.updateMatrix()
    stand.setMatrixAt(i, pose.matrix)
    standFar.setMatrixAt(i, pose.matrix)
    return pose.matrix.clone()
  })
  // Cache bounds for the whole grove even if the first snapshot already
  // has stumps. Restoring a tree must also restore it at the screen edge.
  stand.computeBoundingSphere()
  standFar.computeBoundingSphere()
  scene.add(stand, standFar)
  landmark(m.make('HollowBridge', scene, bridge.x, bridge.h, bridge.z, 1, bridgeSnow(m, tracks)))
  const waterline = creek.h
  for (const [dx, dz, w, h] of creekRocks) {
    m.place(
      'DriftRock',
      bridge.x + dx,
      waterline - 0.17,
      bridge.z + dz,
      [w, h, w * 0.81],
      dx,
      0xffffff,
      true,
      slate,
    )
    m.place(
      'PoolIce',
      bridge.x + dx,
      waterline - 0.017,
      bridge.z + dz,
      [w * 1.261, 0.737, w * 1.269],
      dz,
    )
  }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 31; i++) {
      const z = bridge.z - 15 + i + r() * 0.231
      if (Math.abs(z - bridge.z) < 2.89) continue
      const breadth = 0.76 + 0.53 * r()
      const edge = 4.106 + 0.27 * Math.sin(z * 0.828 + sign) + 0.441 * r()
      const x = bridge.x + sign * edge
      const top = elevation(bridge.x + sign * 4.8, z)
      const h = Math.max(0.419, top - waterline + 0.182 + r() * 0.327)
      // Let snow run down to the water in a few gaps on each bank.
      const path = creekAccess(z)
      const depth = 0.78 + r() * 0.441,
        tilt = r() * 0.87
      if (!path) m.place('FrostBank', x, waterline - 0.132, z, [breadth, h, depth], tilt)
      if (!creekAccess(z + 0.377) && i % 3 === 1)
        m.place('Reeds', x - sign * 0.784, waterline - 0.124, z + 0.377, 1.37, Math.PI * 0.468)
      if (i % 4 !== 1)
        m.place(
          'PoolIce',
          x - sign * breadth * 0.841,
          waterline - 0.011,
          z - 0.19,
          [0.816, 1, 0.758 + r() * 0.521],
          r() * 5,
        )
      if (i % 3 === 0) {
        const sx = x - sign * (0.66 + r() * 0.814)
        const size: [number, number, number] = [0.44 + r() * 0.281, 0.199 + r() * 0.341, 0.453]
        const yaw = r() * 6
        if (!path) m.place('Shale', sx, waterline - 0.132, z, size, yaw)
      }
    }
  }
  for (const sign of [-1, 1])
    for (let i = 0; i < 9; i++) {
      const x = bridge.x - 4 + i
      const z = bridge.z + sign * (13.5 + r() * 0.973)
      const h = 0.66 + r() * 0.71,
        tilt = r() * 4
      if (Math.abs(x - creek.x) < 2) continue
      m.place('FrostBank', x, waterline - 0.13, z, [0.86, h, 0.783], tilt)
      if (i % 3 === 1) m.place('Reeds', x, waterline - 0.027, z - sign * 0.718, 1.191)
    }
  const gate = m.canopy(m.painted, 'roof')
  const archway = add('SpruceGate', arch.x, arch.z, 1, 0, gate)
  landmark(archway)
  const sprays = treeMaterial(gate, undefined, undefined, m)
  needleBounds(m.geometry('ArchSprays'))
  const foliage = m.make('ArchSprays', archway, 0, 0, 0, 1, sprays)
  foliage.castShadow = false
  m.make('ArchSpraysShadow', archway, 0, 0, 0, 1, gate).layers.set(sunLayer)
  const hoist = add('QuarryCrane', crane.x, crane.z, 1, -0.131)
  landmark(hoist)
  m.make('CraneBeacon', hoist, 0, 0, 0, 1, m.lit)
  glow(hoist, -1.55, 4.46, -0.926, 3.1, 0xff8e20, 0.826)
  const skyline = m.make('SplitPeaks', scene, 108.1, 14.917, -125.8, 1, granite(m, false, true))
  skyline.scale.set(1.965, 1.686, 1.218)
  skyline.rotation.y = -1.26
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
          [(w / nx) * 1.338, (high - low) / 3, (d / nz) * 1.34],
          r() * 0.349,
          new T.Color().setScalar(0.609 + r() * 0.731),
          true,
          slate,
        )
        if (j === nz - 1 && i % 3 === 0 && high - low > 2.61)
          m.place('IceFringe', x, high - 0.181, z + (d / nz) * 1.133, 0.92 + r() * 0.318)
        const dx = ((i === 0 ? -1 : i === nx - 1 ? 1 : 0) * w) / nx
        const dz = ((j === 0 ? -1 : j === nz - 1 ? 1 : 0) * d) / nz
        if (dx || dz) {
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
  // This row is scenery, not one of the solid cliffs on the switchbacks.
  // Keep it beyond the western trail and cut it away if the camera crosses it.
  const rimStone = m.canopy(slate)
  for (let i = 0; i < 32; i++) {
    const h = 1.31 + r() * 2.261,
      x = limits.left - 5.18 - r() * 2.24,
      z = -27 - i * 2.37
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
  let birchMask = -1
  return (now: number, me: Elf, eye: T.Vector3, s: World) => {
    const removed = birchTrees.reduce(
      (bits, p, i) => (forestStage(s, p.id, eye, now) ? bits | (1 << i) : bits),
      0,
    )
    if (removed !== birchMask) {
      birchMask = removed
      for (const batch of [stand, standFar]) {
        batch.count = 0
        for (const i of birchTrees.keys()) {
          if (!(removed & (1 << i))) batch.setMatrixAt(batch.count++, birchPoses[i])
        }
        batch.instanceMatrix.needsUpdate = true
      }
    }
    // Each birch has its own transition. Keep each batch while at least
    // one tree could use that representation.
    const orchardRange = dist(eye, orchard)
    holly.visible = orchardRange < furthest(groveDetail)
    hollyFar.visible = orchardRange > nearest(groveDetail)
    stand.visible = birchTrees.some((p) => dist(p, eye) < furthest(groveDetail))
    standFar.visible = birchTrees.some((p) => dist(p, eye) > nearest(groveDetail))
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
      mesh.castShadow = d < 54 ** 2
    }
    for (const { inlay } of stones) inlay.color.copy(night).lerp(day, m.daylight.value)
  }
}

// Each wisp has a curved tapering tail and its own short orbit. Its halo is
// independent of fog, so it stays legible during the heaviest storm.
function wisp(scene: T.Scene, patch: Patch, index: number) {
  const o = new T.Group()
  o.position.set(patch.x, elevation(patch.x, patch.z), patch.z)
  const heat = glow(o, 0, 1, 0, 2.49, 0x36ffd6, 0.779)
  const fire = glow(o, 0, 1, 0, 1.077, 0xffca66, 0.945)
  heat.material.fog = fire.material.fog = false
  const core = new T.Mesh(
    new T.SphereGeometry(0.083, 10, 7),
    new T.MeshBasicMaterial({ color: 0xfff8b4, fog: false }),
  )
  o.add(core)
  const geometry = new T.BufferGeometry()
  const strands = 3,
    steps = 29
  const points = new T.Float32BufferAttribute(new Float32Array(2 * steps * strands * 3), 3)
  points.setUsage(T.DynamicDrawUsage)
  const colours: number[] = [],
    indices: number[] = []
  for (let line = 0; line < strands; line++)
    for (let i = 0; i < steps; i++) {
      const k = 1 - i / (steps - 1)
      for (let j = 0; j < 2; j++)
        colours.push(
          0.147 + 0.91 * k ** 7,
          0.73 + 0.267 * k,
          0.57 - 0.374 * k ** 5,
          k ** 0.54 * (line === 0 ? 0.624 : 0.857),
        )
      const j = (line * steps + i) * 2
      if (i > 0) indices.push(j - 2, j - 1, j, j, j - 1, j + 1)
    }
  geometry.setIndex(indices)
  geometry.setAttribute('position', points)
  geometry.setAttribute('color', new T.Float32BufferAttribute(colours, 4))
  const wake = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      vertexColors: true,
      fog: false,
    }),
  )
  wake.frustumCulled = false
  o.add(wake)
  scene.add(o)
  return (s: World, me: Elf, now: number) => {
    o.visible = s.phase === 'working' && s.dusk && s.patches[patch.id] > 0 && dist(me, patch) < 58
    if (!o.visible) return
    const t = ((now * 0.0027) % 2000) + index * 2.33
    const x = 0.23 * Math.sin(t),
      y = 1.033 + 0.171 * Math.sin(t * 1.29),
      z = 0.202 * Math.cos(t * 0.914)
    heat.position.set(x, y, z)
    fire.position.copy(heat.position)
    core.position.copy(heat.position)
    core.scale.set(0.88, 1.68, 0.88)
    core.rotation.z = -0.479 - 0.242 * Math.cos(t)
    const yaw = me.yaw
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw)
    for (let line = 0; line < strands; line++)
      for (let i = 0; i < steps; i++) {
        const f = i / (steps - 1),
          u = 2 * (line * steps + i)
        const arc = Math.sin(f * Math.PI)
        const spread =
          (line === 0 ? 0 : line === 1 ? -1 : 1) *
          (0.081 + 0.068 * Math.cos(t * 0.73 + f * 4.3)) *
          arc
        const wave = t * 0.9 + f * 7.084
        const len = 0.947 * f + 0.216 * arc * Math.sin(wave) + spread
        const h = y + f * 0.971 + 0.166 * arc * Math.cos(wave) + spread
        const q = (line === 0 ? 0.071 : 0.019) * (0.63 + 0.51 * arc) * (1 - 0.7 * f)
        points.setXYZ(u, x + (len + q) * cos, h - q, z + (len + q) * sin)
        points.setXYZ(u + 1, x + (len - q) * cos, h + q, z + (len - q) * sin)
      }
    points.needsUpdate = true
  }
}
export function resources(scene: T.Scene, m: Models) {
  const wisps = patches.filter((p) => p.item === 'wisp').map((p, i) => wisp(scene, p, i))
  needleBounds(m.geometry('MarkedPine'))
  const pineParts = timberModels(scene, m)
  const pine = treeMaterial(m.canopy(m.painted), undefined, timberDetail, m)
  const timberFar = treeMaterial(m.painted, timberDetail, undefined, m)
  const cones = treeMaterial(m.painted, undefined, undefined, m)
  needleBounds(m.geometry('ConeBough'))
  const timberShadow = treeDepth(m.sceneryEye, timberDetail)
  const rock = granite(m),
    copper = granite(m, true)
  const sites = patches.filter((p) => !p.starter && p.item !== 'berry' && p.item !== 'wisp')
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
      scene.add(group)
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
      const crown = m.make('MarkedPine', scene, p.x, y, p.z, 1.13, timberFar)
      crown.name = 'MarkedPineMid'
      mesh.rotation.y = crown.rotation.y = i * 0.99
      mesh.castShadow = false
      const caster = m.make('MarkedPineShadow', mesh, 0, 0, 0, 1, pine)
      caster.layers.set(sunLayer)
      caster.customDepthMaterial = timberShadow
      crown.castShadow = crown.receiveShadow = false
      const spent = m.make('CutStump', scene, p.x, y, p.z, 1.13)
      return { p, mesh, spent, height: 1.781, crown, timber: pineParts(p, mesh.rotation.y) }
    }
    if (p.item === 'ore') {
      m.place('VeinRock', p.x, y, p.z, 1, i, 0xffffff, true, rock)
      const mesh = m.make('CopperVein', scene, p.x, y, p.z, 1, copper)
      mesh.rotation.y = i
      return { p, mesh, height: 1.657 }
    }
    const name =
      p.item === 'stick'
        ? 'GroundSticks'
        : p.item === 'stone'
          ? 'GroundStones'
          : p.item === 'ice'
            ? 'GroundIce'
            : 'Cones'
    const bough = p.high ? p.high * tune.liftHeight + 1.314 : 0
    const ground = p.high ? y + bough : snowHeight(p.x, p.z) - (p.item === 'stone' ? 0.004 : 0.026)
    if (p.trunk) {
      const yaw = Math.atan2(p.x - p.trunk.x, p.z - p.trunk.z)
      m.place(
        'ConeBough',
        p.trunk.x,
        ground,
        p.trunk.z,
        [1, 1, dist(p, p.trunk) / 3.6],
        yaw,
        0xffffff,
        true,
        cones,
      )
    }
    const mesh = m.make(name, scene, p.x, ground, p.z)
    if (!p.high) {
      const dx = snowHeight(p.x + 0.38, p.z) - snowHeight(p.x - 0.38, p.z)
      const dz = snowHeight(p.x, p.z + 0.38) - snowHeight(p.x, p.z - 0.38)
      mesh.rotation.set(-Math.atan2(dz, 0.76), i * 1.92, Math.atan2(dx, 0.76), 'ZXY')
    }
    return { p, mesh, height: p.high ? bough + 0.116 : p.item === 'ice' ? 0.924 : 0.682 }
  })
  const bushes = patches.filter((p) => p.item === 'berry' && !p.starter)
  const particle = new T.BufferGeometry()
  const points = new T.Float32BufferAttribute(
    new Float32Array((sites.length + bushes.length) * 3),
    3,
  )
  particle.setAttribute('position', points)
  const gems = new T.Points(
    particle,
    new T.PointsMaterial({
      color: 0xffdc75,
      size: 0.431,
      transparent: true,
      depthWrite: false,
      map: radial(['#fff', '#ffffff9f', '#ffffff21', '#ffffff00']),
      blending: T.AdditiveBlending,
    }),
  )
  gems.frustumCulled = false
  scene.add(gems)
  return (s: World, me: Elf, now: number, eye: Vec = me) => {
    for (const f of wisps) f(s, me, now)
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
        mesh.visible = !!remaining && (!tree || now < tree.at) && range < furthest(timberDetail)
        crown.visible =
          !!remaining && (!tree || now < tree.at || range >= 38) && range > nearest(timberDetail)
      } else mesh.visible = !!remaining && d < 38
      if (!mesh.visible) continue
      if (mesh instanceof T.Group) {
        const logs = Math.ceil((remaining * mesh.children.length) / p.capacity)
        mesh.children.forEach((child, j) => {
          child.visible = j < logs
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
