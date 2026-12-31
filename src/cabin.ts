import {
  beds,
  bedLength,
  bedWidth,
  gableZ,
  hearth,
  loftScale,
  loftX,
  readingNookZ,
  trunk,
} from './game/interior.ts'
import { crownFor, online, type World } from './game/world.ts'
import * as T from 'three'
import { compilePass, drawPixel } from './scene-draw.ts'
import { crownMount } from './crown.ts'
import { center, forward } from './faces/geometry.ts'
import { features, sculpt, skinColor, targets } from './faces/head.ts'
import { compact } from './faces/light.ts'
import { defaults, sameFace, type Look } from './game/profile.ts'
import type { Models } from './models.ts'
import type { Elf } from './game/player.ts'
import { skyConditions } from './light.ts'
import { cabinWindows, type Sky } from './cabin-windows.ts'

// Freeze the same blink and reclined pose as the baked DreamHead meshes
// (art/sleepers.mjs and art/cabin.py) for a player-designed face.
function sleepingHead(look: Look) {
  const { geometry, apply } = compact(sculpt(look, true))
  apply(
    features.map(() => 0),
    targets.map((key) => Number(key === 'Blink')),
  )
  geometry.translate(0, -center, forward).scale(-1.18, 1.18, -1.18)
  const position = geometry.attributes.position
  const light = new T.BufferAttribute(new Uint8Array(position.count * 4), 4, true)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    // Tuck long hair onto the pillow and shade the side against the bed.
    if (Math.abs(x) > 0.162 && y < -0.162 && z > 0)
      position.setZ(i, z - Math.min(0.23, 0.92 * (-y - 0.162)))
    const exposed = T.MathUtils.smoothstep(z, -0.18, 0.16)
    light.setXYZ(i, 0.4 + 0.53 * exposed, 0.81, 0)
  }
  geometry.setAttribute('_surface', light)
  return geometry.rotateZ(-0.143).rotateX(-0.19).rotateY(0.075).translate(-0.015, 1.461, 0.269)
}

const wool = [
  0xb6293b, 0x30538b, 0x29704b, 0xcf7a23, 0x8853b3, 0x258e91, 0xdb327c, 0x86b526, 0x209ed9,
  0x292b37,
]

// The low shelf stays above the chest and below the planning panel.
const shelfMount = new T.Vector3(trunk.x + 0.127, 1.66, gableZ)
// Flame centres in the model (art/loft.py), ordered from the window out.
const lanternPositions = [
  new T.Vector3(0.55, 0.407, 0.358).add(shelfMount),
  new T.Vector3(1.701, 1.134, gableZ + 0.727),
  new T.Vector3(-6.148, 1.8, -1.006),
  new T.Vector3(6.148, 1.8, -1.006),
  new T.Vector3(5.872, 2.36, readingNookZ - 0.534),
]
const flame = /* glsl */ `
  float pulse(float t){
    return 1.+.054*sin(7.1*t)+.034*sin(11.4*t)+.022*cos(18.2*t);
  }`

const surfaceVertex = /* glsl */ `
  uniform float lift,assigned;
  uniform vec3 cloth,skin;
  attribute vec4 _surface;
  varying vec3 point,local,N,pigment,finish;
  void main(){
    local=position;
    vec3 p=local;
    #ifdef LINEN
      // Only the occupied duvet and the hands resting on it have weight.
      p.y+=lift*_surface.w;
    #endif
    point=(modelMatrix*vec4(p,1.)).xyz;
    N=mat3(modelMatrix)*normal;
    pigment=color.rgb;
    #if defined(USE_COLOR_ALPHA) && !defined(ROOM) && !defined(OAK)
      if(color.a>.75) pigment=skin;
      else if(color.a>.32) pigment=cloth*color.r*2.;
      // The gold embroidery is a separate set of triangles. Collapse
      // them out of sight on a grey quilt, leaving the stitching alone.
      else if(color.a>.09 && assigned<.5) {
        gl_Position=vec4(0.,0.,-2.,1.);
        return;
      }
    #endif
    finish=_surface.xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
  }`

const surfaceFragment = /* glsl */ `
  uniform sampler2D paint;
  uniform float age,night,cloud,bounce,ambient;
  uniform vec3 lamps[6];
  varying vec3 point,local,N,pigment,finish;
  ${flame}

  float sq(float v){return v*v;}
  float pool(vec2 p,vec2 dimensions){
    vec2 d=p/dimensions;
    return exp(-dot(d,d));
  }
  // Light that comes through the gable casts a broken lozenge on the rug.
  float diamond(vec2 q){
    vec2 d=abs(fract(q*.5)*2.-1.);
    return smoothstep(.015,.139,abs(d.x-d.y));
  }
  void main(){
    vec3 n=normalize(N);
    vec3 view=normalize(cameraPosition-point);
    if(dot(n,view)<0.) n=-n;
    float rim=pow(1.-clamp(dot(n,view),0.,1.),3.);
    float ao=.085+.915*finish.x;
    float brass=finish.z;
    float day=(1.-night)*(1.-.56*cloud);
    float dusk=4.*night*(1.-night)*(1.-cloud);
    vec3 window=vec3(0.,2.725,-5.36)-point;
    vec3 dormer=vec3(6.67,2.12,${readingNookZ})-point;
    vec3 tint=mix(vec3(.106,.292,.814),vec3(1.54,1.76,2.26),day);
    tint=mix(tint,vec3(1.81,.717,.42),dusk);
    float cool=(.122+.878*max(0.,dot(n,normalize(window))))/(1.+.098*dot(window,window));
    float side=(.146+.854*max(0.,dot(n,normalize(dormer))))/(1.+.37*dot(dormer,dormer));
    // At bedtime the room loses its fill light. Keep the blue window
    // spill on the sleepers and let the two wicks light the near wood.
    vec3 light=mix(vec3(.092,.065,.087),vec3(.564,.466,.427),day)*(.97+.48*n.y);
    light+=vec3(.121,.07,.061)*max(n.z,0.);
    light=ambient*light+tint*(cool+.513*side)*(.56+.44*ambient);
    vec3 spec=rim*(cool+side)*tint*.112;
    vec3 base=pigment;
    vec2 uv=vec2(local.x+.43*local.z,local.y+.63*local.z);
    vec3 brush=texture2D(paint,uv*.914).rgb-.5;

    // Independent amber pools from each lantern. The falloff follows the
    // bulb, including the little brass highlights on the bed posts.
    for(int j=0;j<6;j++){
      vec3 v=lamps[j]-point;
      vec3 dir=normalize(v);
      float power=j<2?1.52:(j==5?2.83:j==4?2.417:3.28);
      float warm=power*pulse(age+1.655*float(j))/(.25+dot(v,v));
      warm*=mix(.12+.66/(1.+3.5*dot(v,v)),1.,ambient);
      // The firebox lights the room through the grate. Its iron casing
      // catches a little of the spill without glowing like the coals.
      if(j==5) warm*=.12+.88*smoothstep(.03,.68,dot(v,v));
      float direct=max(0.,dot(n,dir));
      vec3 gold=(j==5?vec3(1.86,.46,.077):vec3(1.62,.637,.169))*warm*(1.-day*.51);
      light+=gold*(.084+.943*direct);
      float shine=pow(max(0.,dot(n,normalize(view+dir))),24.);
      spec+=gold*(shine*(.034+.94*brass)+rim*(.034+.119*brass));
    }
    #if defined(ROOM) || defined(OAK)
      vec2 board=abs(n.y)>.71?local.xz:vec2(local.x+local.z,local.y);
      #ifdef ROOM
        if(point.y<.042 || (point.z<-4.21 && abs(n.z)>.7) || abs(n.x)>.71) board=board.yx;
      #endif
      vec3 grain=texture2D(paint,board*vec2(.42,5.32)+.088*brush.x).rgb-.5;
      base*=max(.48,1.+.47*brush.x+.33*brush.z+(1.-.78*brass)*(.73*grain.x+.51*grain.z));
      spec+=ambient*brass*vec3(1.,.612,.246)*(.33*rim+3.41*pow(max(0.,dot(n,normalize(vec3(-.51,.66,.62)))),23.));
      #ifdef OAK
        light+=ambient*vec3(.344,.176,.097)*(.22+.78*max(0.,n.y));
        ao=mix(ao,1.,bounce);
        base*=1.+bounce*(1.-finish.x);
        ao*=mix(.31,1.,smoothstep(.03,.342,point.y));
      #endif
      #ifdef ROOM
        float x=abs(point.x);
        float y=point.y,z=point.z;
        // Cold light catches the inside lip of the glass and the leading.
        if(abs(local.x)<2.22 && local.z< -5.27 && local.y>.35 && local.y<4.74-.617*abs(local.x)){
          spec+=tint*(.037+.163*rim);
        }
        // Lamplight reflected along the sloping rafters.
        light+=ambient*vec3(.68,.293,.116)*smoothstep(2.72,4.,y)*(.14+.86*max(n.z,0.));
        ao*=1.-.635*smoothstep(5.42,9.12,z);
        ao*=1.-.39*smoothstep(3.81,7.32,y);
        ao*=1.-.38*smoothstep(5.52,6.43,x)*(1.-smoothstep(.04,.72,y));
        if(y<.043){
          float row=min(abs(abs(z+.027)-.983),abs(abs(z-4.365)-.983));
          float under=smoothstep(2.638,3.386,x)*(1.-smoothstep(.58,1.08,row));
          float end=1.-smoothstep(.683,1.05,abs(x-2.919));
          float feet=sq((x-3.036)/.187)+sq((row-.641)/.167);
          ao*=1.-.85*max(under,end*(1.-smoothstep(-2.53,-2.17,z)));
          float stand=1.-smoothstep(.314,.566,abs(x-1.582));
          float chest=1.-smoothstep(.83,1.12,abs(x-4.77));
          float front=point.x<0.?-3.95:-3.59;
          ao*=1.-.81*max(stand*(1.-smoothstep(-4.52,-4.15,z)),chest*(1.-smoothstep(front-.11,front+.19,z)));
          float reflection=pool(vec2(x-2.474,z-1.16),vec2(.621,4.649));
          light+=vec3(3.09,1.421,.314)*reflection;
          spec+=vec3(.083,.026,.004)*reflection;
          vec2 q=vec2(point.x-.28*(z+2.44),z+1.078);
          float shaft=pool(q,vec2(1.52,2.93))*diamond(q*vec2(.747,.419));
          light+=tint*shaft*(.576+1.212*day);
          spec+=tint*(.018+.071*day)*shaft;
          ao*=1.-.74*exp(-feet);
          if(y>.004 && x<1.94){
            base*=.866+.129*brush.x+.116*brush.z;
            light+=vec3(.201,.159,.222);
            float line=abs(fract((x+z)*18.)-.5);
            base*=.96+.105*smoothstep(.12,.367,line);
          }
        }
        if(finish.y<.09) {
          gl_FragColor=vec4(1.,.884,.433,1.);
          return;
        }
      #endif
    #else
      base*=1.+.37*brush.x+.27*brush.z;
      vec3 key=normalize(vec3(-sign(point.x)*.52,.92,1.));
      float diffuse=.34+.66*max(0.,dot(n,key));
      light+=ambient*vec3(.592,.459,.379)*diffuse;
      spec*=.27;
      #ifdef LINEN
        // Two courses of stitching follow the round of the quilt.
        if(local.z>.65 && local.y>.552){
          float across=asin(clamp(local.x/.772,-.99,.99))*.683;
          vec2 tile=fract(vec2(across+local.z,across-local.z)*4.2)-.5;
          float crease=max(abs(tile.x),abs(tile.y));
          // Soft padding rises between paired stitch lines. The thread
          // catches the light on just one edge of each seam.
          float pad=1.-smoothstep(.13,.515,crease);
          float thread=smoothstep(.34,.43,crease)*(1.-smoothstep(.43,.49,crease));
          base*=.87+.224*pad-.34*smoothstep(.431,.516,crease)+.21*brush.z+
                .47*thread*(tile.x+tile.y);
          spec+=vec3(.032,.019,.012)*rim;
        }
        ao*=mix(.39,1.,smoothstep(.506,.947,local.y));
        ao*=mix(1.,.486,smoothstep(.55,.778,abs(local.x)));
      #endif
      #ifdef FACE
        light+=ambient*vec3(.745,.374,.221)*diffuse;
        spec+=vec3(.14,.29,.61)*rim*night*max(0.,dot(n,normalize(window)));
        spec+=vec3(.073,.037,.016)*pow(max(0.,dot(n,normalize(key+view))),19.);
      #endif
    #endif
    vec3 c=(light*base+spec)*ao+vec3(.003,.002,.007)*(.56+.44*n.y);
    gl_FragColor=vec4(c/(1.+.756*c),1.);
    #include <colorspace_fragment>
  }`

function stoveFire(stove: T.Group, sky: Sky) {
  // The fire sits between the iron door and the raised bars. Its world
  // position drives both the halo and the light falling on the blue bed.
  const door = new T.Mesh(
    new T.PlaneGeometry(0.35, 0.48),
    new T.ShaderMaterial({
      uniforms: sky,
      vertexShader: `
        varying vec2 q;
        void main(){
          q=uv*2.-1.;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 q;
        uniform float age;
        ${flame}
        void main(){
          float t=age+5.*1.655;
          float h=q.y*.5+.5;
          float x=q.x+.14*h*sin(t*4.-h*7.);
          float tips=.14*sin(x*9.+t*2.-h*8.)+.08*sin(14.*x-4.*t);
          float fire=h+.28*x*x+tips;
          vec3 c=mix(vec3(1.,.39,.04),vec3(.21,.046,.023),smoothstep(.33,1.,h));
          c+=vec3(.89,.51,.045)*(1.-smoothstep(.41,.73,fire));
          c+=vec3(.4,.27,.17)*(1.-smoothstep(.15,.55,fire));
          gl_FragColor=vec4(c*pulse(t),1.);
        }`,
    }),
  )
  door.position.set(0, 0.68, 0.359)
  stove.add(door)
  return door.getWorldPosition(new T.Vector3())
}

function lanterns(scene: T.Scene, sky: Sky, lamps: T.Vector3[]) {
  // The scattering is a camera-facing plane, drawn just ahead of the cage.
  lamps.forEach((centre, i) => {
    const halo = new T.Mesh(
      new T.PlaneGeometry(i < 2 ? 1.16 : 1.71, i < 2 ? 1.16 : 1.71),
      new T.ShaderMaterial({
        uniforms: { ...sky, seed: { value: i } },
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: `
          varying vec2 q;
          void main(){
            q=uv*2.-1.;
            vec4 v=modelViewMatrix*vec4(0.,0.,0.,1.);
            v.xy+=position.xy;
            v.xyz*=.964;
            gl_Position=projectionMatrix*v;
          }`,
        fragmentShader: `
          varying vec2 q;
          uniform float age,seed,night;
          ${flame}
          void main(){
            float heat=pulse(age+seed*1.655);
            float d=dot(q,q);
            vec3 c=(.38*exp(-4.3*d)+.61*exp(-23.*d))*vec3(1.,.468,.089);
            if(seed==5.) c*=.41;
            if(seed<2.){
              float x=q.x+q.y*q.y*.51*sin(7.*age);
              float shape=length(vec2(x*(2.+q.y*4.),q.y/heat));
              c+=vec3(1.,.98,.719)*(1.-smoothstep(.074,.156,shape));
            }
            gl_FragColor=vec4(c,(.67+.33*night)*heat*(1.-smoothstep(.63,1.,d)));
          }`,
      }),
    )
    halo.position.copy(centre)
    scene.add(halo)
  })
}

export function cabin(m: Models) {
  const scene = new T.Scene()
  scene.background = new T.Color(0x130e1e)
  const camera = new T.PerspectiveCamera(32, 16 / 9, 0.1, 48)
  const sky: Sky = {
    age: { value: 0 },
    night: { value: 1 },
    cloud: { value: 0 },
    storm: { value: 0 },
    snow: { value: 0 },
  }
  const gable = new T.Group()
  scene.add(gable)
  cabinWindows(gable, m, sky)
  const windowStockings = new T.Group()
  gable.add(windowStockings)
  const stove = new T.Group()
  stove.position.set(hearth.x, 0.168, hearth.z - 0.072)
  stove.rotation.y = -0.34
  stove.scale.setScalar(1.51)
  scene.add(stove)
  const lights = [...lanternPositions, stoveFire(stove, sky)]
  lanterns(scene, sky, lights)
  function fitWindow(scale: number, sill: number) {
    gable.scale.set(scale, scale, 1)
    gable.position.y = sill - 0.365 * scale
    // As the glass widens over the beds, clear the tips of the nightcaps.
    windowStockings.position.y = 2.37 + Math.min(0.3, 2 * (scale - 1))
  }
  const fill = { value: 1 }
  function surface(kind: 'ROOM' | 'OAK' | 'LINEN' | 'FACE' | 'KNIT', dyes = {}) {
    return new T.ShaderMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      defines: { [kind]: 1 },
      uniforms: {
        ...sky,
        ambient: fill,
        paint: { value: m.paint },
        lamps: { value: lights },
        bounce: { value: 0 },
        ...dyes,
      },
      vertexShader: surfaceVertex,
      fragmentShader: surfaceFragment,
    })
  }
  const room = surface('ROOM')
  gable.add(new T.Mesh(m.geometry('DreamGable'), room))
  scene.add(new T.Mesh(m.geometry('DreamLoft'), room))
  const ledge = new T.Mesh(m.geometry('DreamShelf'), room)
  ledge.position.copy(shelfMount)
  scene.add(ledge)
  const oak = surface('OAK')
  stove.add(new T.Mesh(m.geometry('DreamStove'), oak))
  // Use the workshop chest with its lid closed. Only the workshop copy
  // is connected to the shared inventory.
  // The chest's baked board vertices sit inside the metal bands. Restore
  // indirect light on the exposed wood between them without altering mill.glb.
  const walnut = surface('OAK', { bounce: { value: 0.73 } })
  const chest = m.make('TeamChest', scene, trunk.x, 0, trunk.z, 0.91, walnut)
  m.make('ChestLid', chest, 0, 0.854, -0.555, 1, oak)
  const rows = beds.map(({ side, z, end, pillowX, pillowZ, yaw }, i) => {
    const dyes = {
      cloth: { value: new T.Color() },
      skin: { value: new T.Color() },
      assigned: { value: 0 },
      lift: { value: 0 },
    }
    const frame = new T.Group()
    frame.position.set(pillowX, 0, pillowZ)
    frame.rotation.y = yaw
    frame.scale.x = -side
    // Fit the mattress to the frame without scaling the reclining elf.
    const bedding = new T.Group()
    bedding.scale.set(bedWidth / 1.714, 1, bedLength / 2.205)
    const quilt = new T.Mesh(m.geometry('DayQuilt'), surface('LINEN', dyes))
    bedding.add(new T.Mesh(m.geometry('DreamOak'), oak), quilt)
    frame.add(bedding)
    scene.add(frame)

    const stocking = new T.Mesh(m.geometry('Stocking'), surface('KNIT', dyes))
    stocking.scale.x = -side
    if (end) stocking.position.set(side * 2.47, 0, gableZ + 0.244)
    else {
      // Leave the open window seat clear on the right.
      const peg = z * loftScale
      stocking.position.set(side * 5.883, 3.175, peg)
      stocking.rotation.y = -side * 0.83
    }
    const wall = end ? windowStockings : scene
    wall.add(stocking)

    const faceMaterial = surface('FACE', dyes)
    const head = new T.Mesh(m.geometry('DreamHead0'), faceMaterial)
    const cap = new T.Mesh(m.geometry('DreamCap'), faceMaterial)
    // Match rest() in art/cabin.py and recline the whole assembly toward
    // the aisle. A customised face and a trophy follow the same pillow.
    const rest = new T.Group()
    rest.rotation.set(-0.19, 0.075, -0.143, 'YXZ')
    rest.rotateY(Math.PI)
    rest.scale.setScalar(1.18)
    rest.position.set(-0.015, 1.461, 0.269)
    const face = new T.Group()
    face.position.set(0, -center, forward)
    rest.add(face)
    const wear = crownMount(m, face, cap)
    const sleeper = new T.Group()
    sleeper.add(head, cap, rest)
    sleeper.position.set(0, -1.461, -0.269)
    const pillow = new T.Group()
    pillow.position.set(-0.012, end ? 1.376 : 1.324, 0.37)
    pillow.rotation.set(end ? -0.079 : -0.268, end ? 0.224 : -0.916, 0.042, 'YXZ')
    pillow.scale.setScalar(1.171)
    pillow.add(sleeper)
    frame.add(pillow)
    let previous: Look | undefined
    let custom: T.BufferGeometry | undefined
    return (world: World, player: Elf | undefined, dream: boolean) => {
      const look = player && (player.profile ?? defaults[i])
      const asleep =
        !!player && (dream || !!player.sleepRound || (world.phase === 'tally' && world.bedtime))
      dyes.assigned.value = look ? 1 : 0
      dyes.cloth.value.setHex(look ? wool[look.color] : 0x78777f)
      quilt.geometry = m.geometry(asleep ? 'DreamQuilt' : 'DayQuilt')
      pillow.visible = asleep
      dyes.lift.value = asleep ? 0.015 * Math.sin(1.57 * sky.age.value + i * 2.1) : 0
      if (!asleep || !look) return
      wear(crownFor(world, player))
      if (previous && sameFace(previous, look)) return
      custom?.dispose()
      custom = sameFace(look, defaults[look.base]) ? undefined : sleepingHead(look)
      head.geometry = custom ?? m.geometry('DreamHead' + look.base)
      dyes.skin.value.copy(skinColor(look.skin))
      previous = look
    }
  })

  // Live actors and dropped items use ordinary world coordinates, unlike
  // the static joinery. Never leave them in front of the upgrade window.
  const occupants = new T.Group()
  occupants.scale.setScalar(loftScale)
  occupants.position.x = -loftX * loftScale
  const ambient = new T.HemisphereLight(0xffecd6, 0xe9a78b, 1.43)
  const rim = new T.DirectionalLight(0xb4d7ff, 1.69)
  rim.position.set(-1.4, 3.8, -3.5)
  const lamp = new T.PointLight(0xffb763, 9.36, 8)
  lamp.position.set(2.88, 3.24, 2.42)
  scene.add(occupants, ambient, rim, lamp)

  function dressRoom(seconds: number, world: World, now: number, dream: boolean) {
    const { night, cloud, intensity, snow, storm } = skyConditions(world, now)
    fill.value = dream ? 0.12 : 1
    sky.age.value = seconds
    sky.night.value = dream ? 1 : night
    sky.cloud.value = dream ? 0 : cloud
    sky.storm.value = dream ? 0 : intensity
    sky.snow.value = dream || snow || storm ? 1 : 0
    m.daylight.value = 1 - sky.night.value
    rim.intensity = 1.37 + 1.468 * m.daylight.value
    ambient.intensity = fill.value * (1.38 + 0.51 * m.daylight.value)
    lamp.intensity = 9.74 + 0.63 * Math.sin(seconds * 7.1)
    occupants.visible = !dream
    const crew = online(world)
    rows.forEach((set, i) =>
      set(
        world,
        crew.find((p) => p.i === i),
        dream,
      ),
    )
  }
  const lens = new T.PerspectiveCamera()
  function enter(seconds: number, view: T.PerspectiveCamera, world: World, now: number) {
    dressRoom(seconds, world, now, false)
    fitWindow(1, 0.365)
    lens.copy(view)
    lens.position.x -= loftX
    lens.position.multiplyScalar(loftScale)
    lens.updateMatrixWorld()
    return lens
  }
  function update(seconds: number, world: World, aspect: number, compact = false) {
    dressRoom(seconds, world, world.now, true)
    // Look just over the nearer bedposts. The off-axis view retains the
    // verticals of the casement, with both faces just below the side panels.
    const depth = 7.54 + 0.354 * Math.exp(-seconds * 3)
    const width = Math.max(8.976, aspect * (compact ? 5.89 : 4.55))
    const height = width / aspect
    // Match #branches in night.css. Grow the gable around the glass on
    // narrow screens, independently of the sleepers and their furniture.
    const span = compact
      ? Math.min(0.89 * width, 0.62 * height)
      : aspect <= 1.4
        ? 0.55 * width
        : Math.min(0.495 * width, 0.87 * height)
    const pane = Math.max(1, span / 4.32)
    // The compact controls sit below the glass. Lift the sill only when
    // there's room for the faces between the window and those controls.
    const sill = compact ? T.MathUtils.clamp(0.39 * height - 2.15, 0.15, 2.02) : 0.26
    fitWindow(pane, sill)
    camera.position.set(0, 3.02, gableZ + depth)
    camera.near = height > 7.7 ? 0.08 : depth - 3.21
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan((0.5 * height) / depth))
    const middle = sill + 2.17 * pane
    const offset =
      (camera.position.y - middle) / height + (compact ? 0.134 : (0.034 * span) / height)
    camera.setViewOffset(aspect, 1, 0, offset, aspect, 1)
    camera.updateMatrixWorld()
  }

  // The driver can defer each program's setup until the first draw.
  // During tally use the real lighting, but draw only one example at a
  // time. Leave the sleeping poses and live occupants alone.
  const sampleLayer = 2
  const sampleEye = new T.PerspectiveCamera()
  sampleEye.layers.set(sampleLayer)
  for (const light of [ambient, rim, lamp]) light.layers.enable(sampleLayer)
  let samples: (T.Mesh | T.Points)[] | undefined
  let next = 0.85
  function prepare(age: number, renderer: T.WebGLRenderer, target: T.WebGLRenderTarget | null) {
    if (!samples) {
      compilePass(renderer, target, scene, camera)
      const kinds = new Map<string, T.Mesh | T.Points>()
      scene.traverse((mesh) => {
        if (!(mesh instanceof T.Mesh || mesh instanceof T.Points)) return
        const mat = mesh.material
        if (!(mat instanceof T.ShaderMaterial)) return
        // Beds reuse one shader per finish, with different uniform values.
        const kind = Object.keys(mat.defines)[0] ?? mat.fragmentShader
        if (!kinds.has(kind)) kinds.set(kind, mesh)
      })
      samples = [...kinds.values()]
      return
    }
    if (!samples.length || age < next) return
    const mesh = samples.pop()!
    const cull = mesh.frustumCulled
    try {
      mesh.layers.enable(sampleLayer)
      mesh.frustumCulled = false
      drawPixel(renderer, scene, sampleEye, target)
    } finally {
      mesh.layers.disable(sampleLayer)
      mesh.frustumCulled = cull
    }
    next = age + 0.18
  }
  return { scene, camera, update, enter, occupants, prepare }
}
