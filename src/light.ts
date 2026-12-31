import * as T from 'three'
import { duskDuration } from './game/campaign.ts'
import { squall, weatherNow } from './game/snowpack.ts'
import type { World } from './game/world.ts'
import type { Elf } from './game/player.ts'
import { cabin, deck } from './game/yard.ts'
import { elevation, valley } from './game/terrain.ts'
import { winterSun, winterWind } from './air.ts'
import { splitMix } from './random.ts'
import sunSettings from '../art/sun.json' with { type: 'json' }
import { glow, mix, random, sunLayer, type Models } from './models.ts'
import { lampShader, trailShader } from './lamp-light.ts'
import { turbulence } from './noise.ts'
import { ValleyShadows } from './valley-shadows.ts'
import { shadowSize } from './scene-draw.ts'
import { highPixelRatio } from './graphics.ts'

// Intersect a direction in world space with a shallow layer of clouds.
// Wind moves this horizontal field over the valley. Longitude is used
// only for the periodic waves in the aurora so there is no south seam.
const skyShader = `
 uniform sampler2D pigment;
 uniform sampler2D clouds;
 uniform vec3 mist,skySun;
 uniform vec4 weatherFrame;
 uniform vec2 moonAxis;
 uniform float night;
 uniform float weather;
 uniform float victory;
 uniform float time;
 varying vec3 dir;

 vec3 moonlight(vec3 sky,vec3 ray,vec3 axis,float radius,float strength){
  float orb=length(ray-axis);
  sky+=strength*vec3(.135,.21,.385)*exp(-orb*13.);
  if(orb<radius+.001){
    vec3 east=normalize(cross(axis,vec3(0.,1.,0.)));
    vec2 disc=vec2(dot(ray,east),dot(ray,cross(east,axis)))/radius;
    vec3 grain=texture2D(pigment,disc*.226+vec2(.18,.27)).rgb;
    float maria=smoothstep(.39,.624,grain.r*.86+.14*grain.g);
    float rim=smoothstep(.88,.994,length(disc));
    vec3 lunar=mix(vec3(.347,.46,.687),vec3(.971,.978,1.),.852*maria+.148*grain.b);
    sky=mix(sky,mix(lunar,vec3(.948,.985,1.),rim),strength*(1.-smoothstep(radius-.001,radius+.001,orb)));
  }
  return sky;
 }

 void main(){
  vec3 ray=normalize(dir);
  float slope=smoothstep(.036,.695,ray.y);
  vec3 sun=normalize(skySun);
  float light=length(ray-sun);
  float warmth=exp(-light*3.37);
  float twilight=4.*night*(1.-night);
  float h=max(0.,ray.y);
  mat2 frame=mat2(weatherFrame.x,-weatherFrame.y,weatherFrame.y,weatherFrame.x);
  vec2 layer=frame*ray.xz*.42/(h+sqrt(h*h+.033))+weatherFrame.zw;
  vec2 cloud=layer+time*vec2(.0004,-.0001);
  // A whole number of texture repeats per clock cycle avoids a jump
  // during a long session, including the much faster high wisps.
  float curlNoise=texture2D(clouds,layer.yx*1.662+time*vec2(-.0002,.0007)).r-.5;
  vec2 drift=cloud+curlNoise*.022;
  float bank=texture2D(clouds,drift).r;
  vec2 high=mat2(1.84,-1.19,1.85,3.82)*layer+time*vec2(.0012,-.0002);
  float roll=texture2D(clouds,high).r-.5;
  vec3 fleck=texture2D(pigment,high*.5).rgb-.5;
  float density=.5+.83*(bank-.5)+.576*roll+.245*fleck.r;
  float cloudCover=smoothstep(.551,.712,density+.181*weather)*smoothstep(.044,.242,h);
  float edge=texture2D(clouds,drift+frame*sun.xz*.013).r;
  float rim=clamp(.31+5.74*(bank-edge)+.624*roll+.634*fleck.g,0.,1.);
  vec3 c=mix(vec3(.621,.712,.989),vec3(.096,.349,.874),sqrt(slope));
  c+=vec3(.522,.146,-.399)*warmth;
  c+=vec3(.933,.424,.162)*exp(-light*10.);
  c=mix(c,vec3(.484,.581,.827)*(1.-.38*slope),weather*.78);
  c+=vec3(3.,2.6,.963)*(1.-smoothstep(.017,.019,light))*(1.-weather);
  vec3 cloudTint=mix(vec3(.521,.614,.819),vec3(1.,.954,.873),rim);
  cloudTint+=warmth*vec3(.725,.241,-.107);
  float phase=time*.062831853;
  float curl=0., aurora=0., star=0.;
  vec3 glow=vec3(0.);
  // The day sky needs neither the curtains, the moon nor the star field.
  if(night>0. || victory>0.){
    // The two folded bands share a current but slide past one another.
    // Sweep the fine striations along the folds, never straight down the sky.
    float a=atan(ray.x,-ray.z);
    float turn=sin(a*3.0-phase)+.42*sin(a*7.+phase*.71);
    curl=a+.56*ray.y+.13*turn+.078*sin(ray.y*7.1+phase);
    float arch=.316+.116*sin(4.*curl+phase)+.053*cos(7.*curl-phase);
    // The retreat looks up the lane. Keep the lower fold across the gap
    // between rooftops as the camera settles and the light changes.
    if(victory>0.){
      curl=a+.38*(ray.y-.43)+.069*sin(ray.y*15.+phase*.47-1.59);
      arch=.461+.086*sin(6.*curl+phase)+.041*sin(16.*curl+.55-2.*phase);
    }
    aurora=ray.y-arch-.014*fleck.r;
    float sweep=.684+.164*cos(curl*12.+phase)+.083*sin(curl*23.-phase);
    float wisp=texture2D(pigment,vec2(ray.x+.016*sin(phase),ray.z*.351+aurora*.184)).r-.5;
    float ribbon=exp(-abs(aurora)*mix(48.,14.,step(0.,aurora)));
    float velvet=exp(-abs(aurora)*mix(23.,6.,step(0.,aurora)));
    float crest=exp(-abs(aurora+.011)*121.);
    float halo=.114+.054*cos(5.*curl-2.*phase);
    float veil=exp(-abs(aurora-halo)*19.);
    glow=vec3(.024,.451,.37)*(ribbon+.423*crest);
    glow+=vec3(.061,.233,.338)*(velvet+.52*veil);
    glow+=vec3(.138,.099,.215)*veil;
    glow*=max(.03,sweep+.397*wisp)*smoothstep(.037,.173,ray.y);
    glow*=1.-smoothstep(.66,.915,ray.y);
    vec2 grid=(frame*ray.xz)*(187./(1.+h));
    float seed=fract(sin(dot(floor(grid),vec2(12.71,37.5)))*431.69);
    float starSize=.194+.075*step(.995,seed);
    star=step(.963,seed)*smoothstep(.08,.277,h)*(1.-smoothstep(0.,starSize,length(fract(grid)-.5)));
    vec3 dusk=mix(vec3(.089,.138,.31),vec3(.002,.006,.031),slope);
    dusk+=(glow+star*.71)*(.95-.54*weather);
    vec3 moon=normalize(vec3(moonAxis.x,.11+.246*smoothstep(.32,.963,night),moonAxis.y));
    dusk=moonlight(dusk,ray,moon,.032,smoothstep(.389,.79,night)*(1.-weather*.91));
    vec3 shade=mix(vec3(.061,.095,.183),vec3(.119,.196,.307),rim);
    shade+=glow*.31+vec3(.14,.163,.23)*exp(-length(ray-moon)*6.);
    c=mix(c,dusk,night);
    cloudTint=mix(cloudTint,shade,night);
  }
  vec3 sunset=vec3(.638,.192,.041)*twilight*exp(-h*2.59)*(.152+.848*exp(-light*1.826));
  c+=sunset*(1.-weather);
  cloudTint+=sunset*(1.35+rim)*(.733-.493*weather);
  float squall=smoothstep(.753,.98,weather);
  c=mix(c,cloudTint,cloudCover*(.765-.27*night+.158*weather));
  c=mix(c,mix(mist,vec3(.19,.253,.392)*(1.-night*.83),.68*slope+.17*edge),.86*squall);
  // In dense fog the cloud bases disappear into the same haze as
  // the foothills, leaving the higher part of the sky readable.
  float haze=smoothstep(.089,.832,weather)*(1.-smoothstep(.251,.635,h));
  c=mix(c,mist,haze*.976);
  if(victory>0.){
    float streak=texture2D(pigment,vec2(ray.x*.61,ray.y*2.3-ray.x*.31)+.076*fleck.rr).r-.5;
    float rise=smoothstep(.266,.518,ray.y+.18*streak-.087*ray.x);
    vec3 dawn=mix(vec3(.97,.29,.135),vec3(.009,.02,.082),rise);
    dawn=mix(dawn,vec3(.006,.012,.056),smoothstep(-.24,.243,-ray.x));
    float fibres=.747+.187*sin(curl*138.+.71*phase)+.272*texture2D(pigment,vec2(1.919*ray.x,aurora*.42)).g;
    dawn+=vec3(.61,.982,.65)*glow*fibres+star*.79;
    dawn=moonlight(dawn,ray,normalize(vec3(-.351,.554,-1.)),.035,1.);
    c=mix(c,dawn,victory);
  }
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`

// Particle diameter scales with the drawing buffer. The projected fall
// velocity gives each flake a short, camera-relative exposure streak.
function snowflakes(scene: T.Scene, renderer: T.WebGLRenderer, m: Models) {
  const n = 20500,
    rng = random(371 ^ (valley?.seed ?? 0))
  const seeds = new Float32Array(n * 3)
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng()
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const veil = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        gust: { value: 0 },
        crossWind: { value: valley ? valley.snow.wind - 0.16 : 0 },
        travel: { value: 0 },
        resolution: { value: 1 },
        daylight: m.daylight,
        lamps: m.lamps,
        firelight: { value: m.firelight },
        trail: { value: m.trail },
        mapCenter: m.mapCenter,
        flashPosition: m.flashPosition,
        flashEnergy: m.flashEnergy,
        sunMap: { value: m.sun.shadow.map!.depthTexture },
        sunView: { value: m.sun.shadow.matrix },
        valleyMap: { value: m.sunlight!.target.depthTexture },
        valleyView: { value: m.sunlight!.worldToMap },
      },
      transparent: true,
      depthWrite: false,
      vertexShader:
        lampShader +
        trailShader +
        `
      uniform float time,gust,travel,resolution,daylight,crossWind;
      uniform vec3 flashPosition,flashEnergy;
      uniform highp sampler2DShadow sunMap;
      uniform highp sampler2DShadow valleyMap;
      uniform mat4 sunView, valleyView;
      varying vec4 tint;
      varying vec3 streak;
      void main(){
        vec3 area=vec3(34.,18.,34.);
        vec3 s=position;
        float weight=.47+.63*position.y;
        float a=2.*time+position.z*50., b=.82*time+position.x*87.;
        vec3 calm=vec3(.03,-.083,.005), wind=vec3(.157,-.051,.025);
        calm.z+=calm.x*crossWind;
        wind.z+=wind.x*crossWind;
        vec3 velocity=(calm+wind*gust)*weight;
        s+=(time*calm+travel*wind)*weight;
        // Split into tumbling clumps and fast airborne powder, each with
        // a different crosswind. Flutter changes direction continuously.
        float eddy=2.81*time+position.y*57.;
        float curl=sin(eddy)*.024;
        s.x+=.02*sin(a)+curl;
        s.y+=.023*cos(eddy);
        s.z+=.025*cos(b)+.032*sin(eddy*.68);
        vec3 p=(fract(s-cameraPosition/area)-.5)*area;
        vec3 world=p+cameraPosition;
        vec3 eye=mat3(viewMatrix)*p;
        float d=length(p);
        bool inside=world.x>${deck.left} && world.x<${deck.right} && world.z<-3.2 && world.z>-11.5 && world.y<5.;
        inside=inside||(abs(world.x-(${cabin.x}))<4. && abs(world.z+7.8)<3.73 && world.y<5.);
        if(d>16.9 || inside || eye.z>-.1){
          gl_Position=vec4(2.,2.,2.,1.);
          gl_PointSize=1.;
          return;
        }
        gl_Position=projectionMatrix*vec4(eye,1.);
        // The velocity includes the derivative of the lateral flutter.
        vec3 motion=mat3(viewMatrix)*(area*(velocity+
          vec3(.04*cos(a)+.06744*cos(eddy),-.06463*sin(eddy),.06115*cos(.68*eddy)-.0205*sin(b))));
        vec2 flow=(motion.xy-motion.z*eye.xy/eye.z)*vec2(1.,-1.);
        float flake=fract(position.x*137.6+position.z*41.7);
        float blur=1.-smoothstep(.7,3.,d);
        float diameter=.017+.054*flake*flake+.019*blur+.005*gust;
        float exposure=length(flow)*(.004+.006*fract(position.y*121.2));
        float scale=diameter+exposure;
        streak=vec3(normalize(flow+vec2(.0001,0.)),.5*exposure/scale);
        gl_PointSize=resolution*clamp(scale*1080./d,1.4,28.);
        float alpha=smoothstep(.67,2.32,d)*(1.-smoothstep(11.,17.,d));
        #ifdef LIGHT_SNOW
        tint=vec4(mix(vec3(.62,.71,.89),vec3(.98,1.,1.),daylight),alpha*.84);
        #else
        vec3 coord=(sunView*vec4(world,1.)).xyz;
        vec3 cached=(valleyView*vec4(world,1.)).xyz;
        float sunlight=min(texture(sunMap,coord),texture(valleyMap,cached));
        vec3 sky=mix(vec3(.49,.636,.904),vec3(.887,.944,1.),daylight);
        vec3 color=sky+sunlight*(.13+.087*daylight)*vec3(1.,.74,.368);
        vec3 ray=lanternRay(world);
        color+=vec3(1.,.294,.062)*min(1.2,lanternPower(dot(ray,ray))*2.48);
        if(abs(world.x)<19.2 && abs(world.z+6.)<7.2 && world.y<9.3) {
          float amber=lampAt(world).w;
          color=mix(color,vec3(1.2,.913,.49),smoothstep(.09,.92,amber));
        }
        // The coal, frost ring and muzzle flare light nearby flakes. Shade
        // once per particle so the whole exposure streak takes the same tint.
        vec3 toFlash=flashPosition-world;
        float dd=dot(toFlash,toFlash);
        float falloff=max(0.,1.-dd/64.);
        color+=flashEnergy*(falloff*falloff/(5.3+dd));
        tint=vec4(color,alpha*(.514+.376*flake)*(1.-.56*blur));
        #endif
      }`,
      fragmentShader: `
      varying vec4 tint;
      varying vec3 streak;
      void main(){
        vec2 q=gl_PointCoord-.5;
        q-=streak.xy*clamp(dot(q,streak.xy),-streak.z,streak.z);
        float distance=length(q)/(.5-streak.z);
        gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.09,1.,distance)));
      }`,
    }),
  )
  veil.frustumCulled = false
  // Low draws a sparser flurry through the same points, without lamps or
  // shadow texture. A disabled shadow pass has no depth image to sample.
  const lit = veil.material
  const simple = new T.ShaderMaterial({
    defines: { LIGHT_SNOW: 1 },
    uniforms: lit.uniforms,
    vertexShader: lit.vertexShader,
    fragmentShader: lit.fragmentShader,
    transparent: true,
    depthWrite: false,
  })
  veil.visible = false
  scene.add(veil)
  let previous = 0
  return (time: number, intensity: number, active: boolean) => {
    // Integrate the changing wind speed. Multiplying the absolute room
    // clock by the current gust would fling the whole field between frames.
    const dt = T.MathUtils.clamp(time - previous, 0, 0.25)
    previous = time
    const gust = intensity * (0.91 + 0.13 * Math.sin(time * 1.21) + 0.055 * Math.sin(time * 2.64))
    const uniforms = lit.uniforms
    uniforms.travel.value += gust * dt
    veil.visible = active
    if (!active) return
    veil.material = m.low ? simple : lit
    const count = m.low ? 680 + 2950 * intensity : 1780 + (n - 1780) * intensity
    g.setDrawRange(0, Math.round(count))
    uniforms.time.value = time
    uniforms.gust.value = gust
    uniforms.resolution.value = renderer.domElement.height / 1080
  }
}
export function lighting(s: T.Scene, renderer: T.WebGLRenderer, m: Models) {
  const { paint, sun } = m
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const mist = new T.FogExp2(0xacbee3, 0.014)
  s.fog = mist
  const horizon = winterSun()
  const weatherFrame = new T.Vector4(1, 0, 0, 0)
  const moonAxis = new T.Vector2(-0.097, -1)
  if (valley) {
    // Rotate the texture plane, preserving its seamless clock cycle.
    // The pattern travels opposite its (+4,-1) lookup velocity.
    const wind = winterWind()
    const angle = Math.atan2(wind.y, wind.x) - Math.atan2(1, -4)
    const roll = splitMix(valley.seed ^ 0x9ec01495)
    weatherFrame.set(Math.cos(angle), Math.sin(angle), roll(), roll())
    moonAxis.set(horizon.x, horizon.z)
  }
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
        clouds: { value: turbulence },
        mist: { value: mist.color },
        skySun: { value: horizon },
        weatherFrame: { value: weatherFrame },
        moonAxis: { value: moonAxis },
      },
      vertexShader:
        'varying vec3 dir;void main(){dir=position;gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww;}',
      fragmentShader: skyShader,
    }),
  )
  // Draw after opaque scenery. Only fragments still at the far plane
  // need to evaluate the sky, including on ultrawide displays.
  skydome.renderOrder = 6
  // A little low winter sun blooms through the needles. Both discs
  // live in the sky shader, behind even the farthest ridge.
  const halo = glow(s, 0, 0, 0, 20.4)
  const ember = glow(s, 0, 0, 0, 7.38)
  halo.material.fog = ember.material.fog = false
  const apricot = new T.Color(0xff8a23)
  const pearl = new T.Color(0x67caff)
  const hemi = new T.HemisphereLight()
  sun.castShadow = true
  sun.shadow.camera.layers.enable(sunLayer)
  // PCF reads only the native depth texture. Pair it with a renderable
  // R8 attachment. Even the larger map stays within the original budget
  // with a four-byte depth allocation. Avoid reallocating on each resize.
  // Choose the High shadow size even when the first frame will be Low.
  // The target is allocated on the GPU only when shadows are used.
  const canvas =
    renderer.getPixelRatio() < 1
      ? renderer.getSize(new T.Vector2()).multiplyScalar(highPixelRatio()).floor()
      : renderer.domElement
  const size = shadowSize(canvas, renderer.capabilities.maxTextureSize)
  sun.shadow.mapSize.set(size, size)
  const depth = new T.DepthTexture(size, size, T.UnsignedIntType)
  depth.compareFunction = T.LessEqualCompare
  depth.magFilter = depth.minFilter = T.LinearFilter
  sun.shadow.map = new T.WebGLRenderTarget(size, size, {
    format: T.RedFormat,
    depthTexture: depth,
  })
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
  s.add(skydome, sun, sun.target, hemi)
  const colors = [
    0xffc886, 0x93b5ff, 0xff8c3d, 0x98b6ef, 0x6685c9, 0xffde93, 0xbab6c9, 0x6879a9, 0x91b1dd,
    0x334f7e, 0xbecbe6, 0xd5dbf2, 0xb2c6f6,
  ].map((v) => new T.Color(v))
  const azimuth = new T.Vector3().fromArray(valley?.sun ?? sunSettings.direction).normalize()
  m.sunlight = new ValleyShadows(azimuth, renderer.capabilities.maxTextureSize)
  const flakes = snowflakes(s, renderer, m)
  const u = new T.Vector3(0, 1, 0).cross(azimuth).normalize(),
    v = new T.Vector3().crossVectors(azimuth, u)
  function update(world: World, me: Elf, now: number, camera: T.Camera) {
    const t = (now * 0.001) % 10000
    // A team wipe can happen while the sun is still high. Hold the light
    // at the moment they fell, even while the replay vote is open.
    const early = world.phase === 'defeat' && world.deadline > 0
    const remaining = world.deadline - (early ? world.started : now)
    const duskMs = duskDuration(world.days, world)
    const n =
      world.phase === 'waiting'
        ? 0
        : world.phase === 'working' || early
          ? T.MathUtils.smoothstep(duskMs - remaining, -25000, duskMs * 0.73)
          : world.phase === 'freedom'
            ? 0.73
            : 1
    const weather = weatherNow(world, now)
    const storm = weather === 'storm',
      fog = weather === 'fog',
      snow = weather === 'snow'
    const intensity = squall(world, now)
    const cloud = storm ? 0.36 + 0.61 * intensity : fog ? 0.76 : snow ? 0.28 : 0
    const dusk = 4 * n * (1 - n)
    halo.position.copy(camera.position).addScaledVector(horizon, 34)
    ember.position.copy(camera.position).addScaledVector(horizon, 50)
    halo.material.color.copy(apricot).lerp(pearl, n)
    ember.material.color.copy(halo.material.color)
    const glare = (1 - cloud) * (1 - T.MathUtils.smoothstep(n, 0.36, 0.878))
    halo.material.opacity = glare * 0.85
    ember.material.opacity = glare * 0.94
    skydome.position.copy(camera.position)
    skydome.material.uniforms.night.value = n
    const retreat = world.phase === 'freedom'
    halo.visible = ember.visible = !retreat && glare > 0
    skydome.material.uniforms.time.value = retreat ? (now - world.started) * 0.001 : t
    skydome.material.uniforms.weather.value = cloud
    skydome.material.uniforms.victory.value = retreat ? 0.975 : 0
    // Texel-aligned shadow map follows the crew out onto the ridge.
    const center = sun.target.position
    center.set(me.x, elevation(me.x, me.z) + 0.7, me.z)
    const x = (center.dot(u) * size) / 60,
      y = (center.dot(v) * size) / 46
    center
      .addScaledVector(u, ((Math.round(x) - x) * 60) / size)
      .addScaledVector(v, ((Math.round(y) - y) * 46) / size)
    sun.position.copy(center).addScaledVector(azimuth, 62)
    sun.color
      .copy(colors[0])
      .lerp(colors[1], n)
      .lerp(colors[2], dusk * 0.67)
      .lerp(colors[11], cloud * 0.3)
    sun.intensity = mix(5.88, 1.86, n) * (1 - cloud * 0.54 - intensity * 0.245)
    hemi.color
      .copy(colors[3])
      .lerp(colors[4], n)
      .lerp(colors[12], cloud * 0.39)
    hemi.groundColor.copy(colors[6]).lerp(colors[7], n)
    hemi.intensity = mix(1.89, 1.19, n) * (1 + 0.18 * cloud + 0.056 * intensity)
    mist.color
      .copy(colors[8])
      .lerp(colors[10], cloud * 0.83)
      .lerp(colors[3], intensity * 0.61)
      .lerp(colors[9], n)
    mist.density = storm ? 0.017 + 0.034 * intensity : fog ? 0.028 : snow ? 0.016 : 0.0113
    if (s.fog instanceof T.Fog) {
      s.fog.near = 21 - 13 * intensity
      s.fog.far = 40 - 12 * intensity
    }
    flakes(t, intensity, storm || (!m.low && (snow || world.phase === 'siege')))
    return n
  }
  return {
    update,
    prepare() {
      // Low skips the High program batch. Include its unlit flakes in
      // the one-pixel warm-up, before the first storm starts.
      if (m.low) flakes(0, 0, true)
    },
  }
}
