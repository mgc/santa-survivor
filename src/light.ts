import * as T from 'three'
import { tune } from './game/rules.ts'
import type { World } from './game/world.ts'
import type { Elf } from './game/player.ts'
import { elevation } from './game/terrain.ts'
import { tree } from './game/yard.ts'
import { glow, mix, random } from './models.ts'

// A sky painted in angular space. The clouds, stars, sun, moon, and aurora
// have no fixed location on the near slopes a player can walk up to.
const skyShader = `
 uniform sampler2D pigment;
 uniform float night;
 uniform float weather;
 uniform float victory;
 uniform float time;
 varying vec3 dir;
 void main(){
  vec3 ray=normalize(dir);
  float slope=smoothstep(.04,.62,ray.y);
  float a=atan(ray.x,-ray.z);
  vec2 cloud=vec2(.15915494*a,ray.y*.814+.061*sin(3.*a)+.022*cos(6.*a));
  cloud+=time*vec2(.00094,-.00016);
  vec3 fleck=texture2D(pigment,cloud+ray.xz*.054).rgb-.5;
  float brush=texture2D(pigment,cloud*vec2(2.,2.51)+fleck.rr*.073).r-.5;
  vec3 c=mix(vec3(.487,.517,.826),vec3(.086,.234,.633),sqrt(slope));
  vec3 sun=normalize(vec3(-.315,.192,-1.));
  float light=length(ray-sun);
  float warmth=exp(-light*3.37);
  c+=vec3(.459,.087,-.429)*warmth;
  c+=vec3(.792,.318,.11)*exp(-light*10.);
  float wash=smoothstep(-.065,.195,brush*.39+fleck.r);
  c=mix(c,vec3(.908,.838,.946)+warmth*vec3(.344,-.071,-.39),wash*.41);
  c=mix(c,vec3(.483,.581,.817)*(1.-.45*slope),weather*.82);
  c+=vec3(3.,2.6,.963)*(1.-smoothstep(.017,.019,light))*(1.-weather);
  // The two folded bands share a current but slide past one another.
  // Sweep the fine striations along the folds, never straight down the sky.
  float phase=time*.061;
  float turn=sin(a*3.0-phase)+.42*sin(a*7.+phase*.71);
  float curl=a+.56*ray.y+.13*turn+.078*sin(ray.y*7.1+phase);
  float arch=.316+.116*sin(4.*curl+phase)+.053*cos(7.*curl-phase);
  // The retreat looks up the lane. Keep the lower fold across the gap
  // between rooftops as the camera settles and the light changes.
  if(victory>0.){
    curl=a+.38*(ray.y-.43)+.069*sin(ray.y*15.+phase*.47-1.59);
    arch=.461+.086*sin(6.*curl+phase)+.041*sin(16.*curl+.55-2.*phase);
  }
  float aurora=ray.y-arch-.014*fleck.r;
  float sweep=.684+.164*cos(curl*12.+phase)+.083*sin(curl*23.-phase);
  float wisp=texture2D(pigment,vec2(.22*curl+.016*phase,aurora*.184)).r-.5;
  float ribbon=exp(-abs(aurora)*mix(48.,14.,step(0.,aurora)));
  float velvet=exp(-abs(aurora)*mix(23.,6.,step(0.,aurora)));
  float crest=exp(-abs(aurora+.011)*121.);
  float halo=.114+.054*cos(5.*curl-2.*phase);
  float veil=exp(-abs(aurora-halo)*19.);
  vec3 glow=vec3(.024,.451,.37)*(ribbon+.423*crest);
  glow+=vec3(.061,.233,.338)*(velvet+.52*veil);
  glow+=vec3(.138,.099,.215)*veil;
  glow*=max(.03,sweep+.397*wisp)*smoothstep(.037,.173,ray.y);
  glow*=1.-smoothstep(.66,.915,ray.y);
  vec2 grid=vec2(a,ray.y)*135.;
  float h=fract(sin(dot(floor(grid),vec2(12.71,37.5)))*431.69);
  float star=step(.953,h)*(1.-smoothstep(0.,.154,length(fract(grid)-.5)));
  vec3 dusk=mix(vec3(.089,.138,.316),vec3(.004,.011,.051),slope);
  dusk+=(glow+star*.71)*(.95-.54*weather);
  float moon=length(ray-normalize(vec3(-.315,.192,-1.)));
  dusk+=vec3(.28,.46,.81)*exp(-moon*12.);
  dusk+=vec3(.82,.935,1.)*(1.-smoothstep(.017,.019,moon));
  if(victory>0.){
  float streak=texture2D(pigment,vec2(a*.61,ray.y*2.3-a*.31)+.076*fleck.rr).r-.5;
  float rise=smoothstep(.266,.518,ray.y+.18*streak-.087*ray.x);
  vec3 dawn=mix(vec3(.97,.29,.135),vec3(.009,.02,.082),rise);
  dawn=mix(dawn,vec3(.006,.012,.056),smoothstep(-.24,.243,-ray.x));
  float fibres=.747+.187*sin(curl*138.+.71*phase)+.272*texture2D(pigment,vec2(1.919*curl,aurora*.42)).g;
  dawn+=vec3(.61,.982,.65)*glow*fibres+star*.79;
  vec3 axis=normalize(vec3(-.351,.554,-1.));
  float orb=length(ray-axis);
  dawn+=vec3(.098,.154,.34)*exp(-orb*13.);
  if(orb<.036){
    vec3 east=normalize(cross(axis,vec3(0.,1.,0.)));
    vec2 disc=vec2(dot(ray,east),dot(ray,cross(east,axis)))/.035;
    vec3 grain=texture2D(pigment,disc*.226+vec2(.18,.27)).rgb;
    float maria=smoothstep(.39,.624,grain.r*.86+.14*grain.g);
    float rim=smoothstep(.88,.994,length(disc));
    vec3 lunar=mix(vec3(.347,.46,.687),vec3(.971,.978,1.),.852*maria+.148*grain.b);
    dawn=mix(dawn,mix(lunar,vec3(.948,.985,1.),rim),1.-smoothstep(.034,.036,orb));
  }
  c=mix(mix(c,dusk,night),dawn,victory);
  }else c=mix(c,dusk,night);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`

function snowflakes(scene: T.Scene) {
  const n = 3900,
    rng = random(371)
  const seeds = new Float32Array(n * 3)
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng()
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const veil = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, gust: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float time;
      uniform float gust;
      varying float alpha;
      void main(){
        float weight=.6+.4*position.y;
        vec3 s=position;
        vec3 area=vec3(34.,18.,34.);
        s.x+=time*(.03+.132*gust)*weight+.02*sin(time*2.+s.z*50.);
        s.y-=time*(.083+.066*gust)*weight;
        s.z+=.025*cos(time*.82+position.x*87.);
        vec3 p=(fract(s-cameraPosition/area)-.5)*area;
        vec3 world=p+cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        float d=length(p);
        alpha=smoothstep(1.,3.,d)*(1.-smoothstep(11.,17.,d))*weight;
        if(world.x>-3.5 && world.x<15.5 && world.z<-3.2 && world.z>-11.5 && world.y<5.) alpha=0.;
        gl_PointSize=clamp(27.*weight/max(1.,d),1.,6.);
      }`,
      fragmentShader: `
      uniform float gust;
      varying float alpha;
      void main(){
        vec2 q=gl_PointCoord-.5;
        q.y+=gust*q.x*.6;
        q.y*=1.+gust;
        gl_FragColor=vec4(.90,.94,1.,alpha*(1.-smoothstep(.15,.5,length(q)))*.9);
      }`,
    }),
  )
  veil.frustumCulled = false
  scene.add(veil)
  return (time: number, storm: boolean, active: boolean) => {
    veil.visible = active
    g.setDrawRange(0, storm ? n : 1250)
    veil.material.uniforms.time.value = time
    veil.material.uniforms.gust.value = Number(storm)
  }
}
export function lighting(s: T.Scene, renderer: T.WebGLRenderer, paint: T.Texture) {
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const skydome = new T.Mesh(
    new T.SphereGeometry(202, 48, 28),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        night: { value: 0 },
        time: { value: 0 },
        weather: { value: 0 },
        victory: { value: 0 },
        pigment: { value: paint },
      },
      vertexShader:
        'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: skyShader,
    }),
  )
  // The sun's rim sits behind the nearest two ridges of the forest.
  // Two soft glows catch the needles crossing the light.
  const disk = new T.Mesh(
    new T.SphereGeometry(1.14, 28, 18),
    new T.MeshBasicMaterial({ color: 0xffffc9, fog: false, depthWrite: false, transparent: true }),
  )
  const halo = glow(s, 0, 0, 0, 20.4)
  const ember = glow(s, 0, 0, 0, 7.38)
  halo.material.fog = ember.material.fog = false
  const horizon = new T.Vector3(-0.315, 0.192, -1)
  const apricot = new T.Color(0xff8a23)
  const pearl = new T.Color(0x67caff)
  const cream = new T.Color(0xfffcd0)
  const mistBlue = new T.Color(0xd3f8ff)
  s.add(disk)
  const sun = new T.DirectionalLight(),
    hemi = new T.HemisphereLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(3072, 3072)
  Object.assign(sun.shadow.camera, {
    left: -30,
    right: 30,
    top: 23,
    bottom: -23,
    near: 0.17,
    far: 129,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.023
  sun.shadow.bias = -0.00016
  sun.shadow.radius = 2.38
  s.fog = new T.FogExp2(0xacbee3, 0.014)
  s.add(skydome, sun, sun.target, hemi)
  const gold = new T.PointLight(0xffae27, 0, 10, 1.45)
  gold.position.set(tree.x, 3.33, tree.z + 1.1)
  s.add(gold)
  const colors = [
    0xffc48d, 0x889fff, 0xffa852, 0x9da6ff, 0x718ddb, 0xffde93, 0xc9a7ad, 0x6c69a5, 0x829cd6,
    0x445e97, 0xbecbe6, 0xd5dbf2, 0xb2c6f6,
  ].map((v) => new T.Color(v))
  const flakes = snowflakes(s)
  const azimuth = new T.Vector3(-32, 18.8, -39).normalize()
  const u = new T.Vector3(0, 1, 0).cross(azimuth).normalize(),
    v = new T.Vector3().crossVectors(azimuth, u)
  return (world: World, me: Elf, now: number, camera: T.Camera, progress: number) => {
    const t = (now * 0.001) % 10000
    const remaining = world.deadline - now
    const n =
      world.phase === 'waiting'
        ? 0
        : world.phase === 'working'
          ? T.MathUtils.smoothstep(tune.duskStart - remaining, -25000, tune.duskStart * 0.73)
          : world.phase === 'freedom'
            ? 0.73
            : 1
    const storm = world.weather === 'storm',
      fog = world.weather === 'fog',
      snow = world.weather === 'snow'
    const cloud = storm ? 0.89 : fog ? 0.76 : snow ? 0.28 : 0
    const dusk = 4 * n * (1 - n)
    disk.position.copy(camera.position).addScaledVector(horizon, 64)
    halo.position.copy(camera.position).addScaledVector(horizon, 34)
    ember.position.copy(camera.position).addScaledVector(horizon, 50)
    disk.material.color.copy(cream).lerp(mistBlue, n)
    halo.material.color.copy(apricot).lerp(pearl, n)
    ember.material.color.copy(halo.material.color)
    disk.material.opacity = 1 - cloud
    halo.material.opacity = (1 - cloud) * (0.85 - 0.48 * n)
    ember.material.opacity = (1 - cloud) * (0.94 - 0.459 * n)
    skydome.position.copy(camera.position)
    skydome.material.uniforms.night.value = n
    const retreat = world.phase === 'freedom'
    disk.visible = halo.visible = ember.visible = !retreat
    skydome.material.uniforms.time.value = retreat ? (now - world.started) * 0.001 : t
    skydome.material.uniforms.weather.value = cloud
    skydome.material.uniforms.victory.value = retreat ? 0.975 : 0
    // Texel-aligned shadow map follows the crew out onto the ridge.
    const center = sun.target.position
    center.set(me.x, elevation(me.x, me.z) + 0.7, me.z)
    const x = (center.dot(u) * 3072) / 60,
      y = (center.dot(v) * 3072) / 46
    center
      .addScaledVector(u, ((Math.round(x) - x) * 60) / 3072)
      .addScaledVector(v, ((Math.round(y) - y) * 46) / 3072)
    sun.position.copy(center).addScaledVector(azimuth, 62)
    sun.color
      .copy(colors[0])
      .lerp(colors[1], n)
      .lerp(colors[2], dusk * 0.67)
      .lerp(colors[11], cloud * 0.3)
    sun.intensity = mix(5.27, 1.74, n) * (1 - cloud * 0.54)
    hemi.color
      .copy(colors[3])
      .lerp(colors[4], n)
      .lerp(colors[12], cloud * 0.39)
    hemi.groundColor.copy(colors[6]).lerp(colors[7], n)
    hemi.intensity = mix(2.12, 1.504, n) * (1 + 0.18 * cloud)
    const mist = s.fog as T.FogExp2
    mist.color
      .copy(colors[8])
      .lerp(colors[10], cloud * 0.83)
      .lerp(colors[9], n)
    mist.density = storm ? 0.032 : fog ? 0.028 : snow ? 0.016 : 0.0113
    gold.intensity = progress * 15.7
    flakes(t, storm, storm || snow || world.phase === 'siege')
    return n
  }
}
