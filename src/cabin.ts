import { kitchen, loftScale, loftX } from './game/interior.ts'
import { crownFor, online, type Crown, type World } from './game/world.ts'
import * as T from 'three'
import { crownMount } from './crown.ts'
import { center, forward } from './faces/geometry.ts'
import { features, sculpt, skinColor, targets } from './faces/head.ts'
import { compact } from './faces/light.ts'
import { defaults, sameFace, type Look } from './game/profile.ts'
import { random, type Models } from './models.ts'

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
    light.setXYZ(i, 0.4 + 0.53 * exposed, exposed, 0.6)
  }
  geometry.setAttribute('_surface', light)
  return geometry.rotateZ(-0.143).rotateX(-0.19).rotateY(0.075).translate(-0.015, 1.461, 0.269)
}

const wool = [
  0xb6293b, 0x30538b, 0x29704b, 0xcf7a23, 0x8853b3, 0x258e91, 0xdb327c, 0x86b526, 0x209ed9,
  0x292b37,
]
// Flame above the bedside wick in art/cabin.py.
const lantern = new T.Vector3(-2.7, 1.114, 2.42)

// One time source drives flame shape, halo and reflected light. Offset the
// firebox from the lantern so the two sides don't pulse in unison.
const firelight = /* glsl */ `
  float pulse(float t){
    return 1.+.082*sin(7.1*t)+.049*sin(11.4*t)+.029*cos(18.2*t);
  }
`

const surfaceVertex = /* glsl */ `
  uniform float age, sleeper, awake;
  uniform vec3 cloth,skin;
  attribute vec4 _surface;
  varying vec3 point, local, N, pigment, occlusion;
  void main(){
    local=position;
    vec3 p=position;
    if(sleeper!=0. && awake==0.){
      float lift=.009*sin(1.57*age+sleeper*1.8);
      p.y+=lift*smoothstep(.68,1.25,p.y)*(1.-smoothstep(.54,1.92,p.z));
    }
    point=(modelMatrix*vec4(p,1.)).xyz;
    N=mat3(modelMatrix)*normal;
    pigment=color.rgb;
    #ifdef USE_COLOR_ALPHA
      if(sleeper!=0.){
        if(color.a>.75) pigment=skin;
        else if(color.a>.25) pigment=cloth*color.r*2.;
      }
    #endif
    occlusion=_surface.xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
  }
`

const surfaceFragment = /* glsl */ `
  uniform float age, sleeper;
  uniform sampler2D paint;
  uniform vec3 lantern, firebox, stoveOrigin;
  varying vec3 point, local, N, pigment, occlusion;
  ${firelight}
  float sq(float x){return x*x;}
  float pool(vec2 p,vec2 center,vec2 radius){
    vec2 d=(p-center)/radius;
    return exp(-dot(d,d));
  }
  void main(){
    vec3 p=vec3(abs(point.x),point.yz);
    vec3 n=normalize(N);
    vec3 view=normalize(cameraPosition-point);
    if(dot(n,view)<0.) n=-n;
    vec3 lamp=(point.x<0.?lantern+vec3(.13,0.,.35):firebox)-point;
    float flicker=pulse(age+step(0.,point.x));
    float warm=flicker/(.33+dot(lamp,lamp));
    float glow=warm*(.11+.86*max(dot(n,normalize(lamp)),0.));
    vec3 moonDir=normalize(vec3(0.,3.0,-2.04)-point);
    float moon=max(dot(n,moonDir),0.)*(.16+.84*occlusion.z);
    vec3 base=pigment;
    vec2 uv=vec2(local.x+.37*local.z,local.y+.67*local.z);
    vec3 brush=texture2D(paint,uv*.83).rgb-.5;
    float ao=.13+.87*occlusion.x;
    vec3 fill=vec3(.08,.11,.26)*(.89+.47*n.y);
    vec3 light=fill+vec3(1.87,.69,.156)*glow+vec3(.235,.449,.915)*moon;
    float rim=pow(1.-clamp(dot(n,view),0.,1.),3.);
    vec3 spec=.032*rim*vec3(.56,.76,1.)+.36*rim*moon*vec3(.4,.58,1.);
    if(sleeper!=0.){
      float face=exp(-3.*sq(local.y-1.45)-2.2*sq(local.x)-2.*sq(local.z-.27));
      vec3 key=normalize(vec3(sign(point.x)*3.61,2.16,1.45)-point);
      float wrap=max(.0,.3+.7*dot(n,key));
      float diffuse=wrap*(.25+.75*occlusion.y);
      light+=vec3(1.63,.824,.394)*face*(.19+.97*diffuse);
      spec+=vec3(.133,.077,.031)*pow(max(0.,dot(n,normalize(key+view))),16.)*face*occlusion.y;
      base*=1.+.33*brush.x+.32*brush.z;
      if(local.z>.5 && local.y<1.3) {
        // Wool absorbs the direct light. The raised thread keeps its
        // champagne color through the dark folds.
        spec*=.56;
        light*=vec3(.88,.79,.72);
      }
      spec+=rim*vec3(.64,.23,.042)*warm;
    }else{
      vec2 board=abs(n.y)>.82?local.xz:uv;
      if(abs(n.y)<.55 && (p.z<-1.8 || local.z>1.95))board=board.yx;
      vec3 grain=texture2D(paint,board*vec2(.56,7.)+brush.y*.08).rgb-.5;
      base*=max(.34,1.+.72*brush.x+.62*brush.z+1.09*grain.x+.54*grain.z);
      float shelf=pool(p.xy,vec2(3.47,2.94),vec2(.97,.81))*exp(-.57*sq(p.z+1.21));
      light+=vec3(1.98,.823,.22)*shelf*flicker;
      light+=vec3(.24,.137,.063)*max(0.,n.z)*ao;
      float gleam=pow(max(0.,dot(n,normalize(view+normalize(lamp)))),24.);
      spec+=vec3(.71,.31,.084)*warm*(.19*rim+.43*gleam);
    }
    vec3 result=(base*light+spec)*ao;
    result*=mix(.63,1.1,smoothstep(.22,1.,ao)*(.6+.4*max(0.,dot(n,view))));
    result+=vec3(.003,.008,.019)*(.55+.45*n.y)+vec3(.048,.021,.008)*pow(max(0.,dot(n,normalize(lamp))),3.)*warm;
    if(sleeper==0. && p.z<-.64){
      result*=.68;
      result+=vec3(.012,.034,.077)*moon*ao;
    }
    if(p.y<.003){
      float shade=pool(p.xz,vec2(2.3,.95),vec2(1.02,1.65));
      float jamb=abs(mod(point.x-.31*p.z,.81)-.405);
      float bars=smoothstep(.018,.09,jamb)*smoothstep(.048,.15,abs(p.z-.37));
      float moonPool=pool(point.xz,vec2(.36,.2),vec2(1.41,1.35));
      result=vec3(.015,.023,.043)+.41*result+vec3(.055,.113,.196)*moonPool*bars;
      result*=max(.43,.98+brush.r*.6+brush.b*.62)*(1.-.94*shade);
      result*=1.-.91*pool(p.xz,vec2(1.97,2.),vec2(.44,.24));
      result*=1.-.88*pool(p.xz,vec2(1.3,1.1),vec2(.26,.28));
      result*=1.-.89*pool(point.xz,vec2(-1.09,1.34),vec2(.29,.21));
      result*=1.-.92*pool(point.xz,stoveOrigin.xz,vec2(.48,.46));
    }
    gl_FragColor=vec4(result/(1.+result*.74),1.);
    #include <colorspace_fragment>
  }
`

function winter(scene: T.Object3D, age: { value: number }, m: Models) {
  const paint = m.paint
  const sky = new T.Mesh(
    new T.PlaneGeometry(44, 26),
    new T.ShaderMaterial({
      uniforms: { age, paint: { value: paint } },
      vertexShader: `
      varying vec2 coord;
      void main(){
        coord=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
      fragmentShader: `
      uniform float age;
      uniform sampler2D paint;
      varying vec2 coord;
      float hash(vec2 p){return fract(45.32*fract(dot(fract(p*vec2(.343,.672)),vec2(12.34,4.23))));}
      void main(){
        vec2 q=coord/28.;
        vec3 c=mix(vec3(.099,.266,.46),vec3(.014,.027,.086),smoothstep(-.13,.26,q.y));
        float x=q.x*16.,t=age*.195;
        float y=q.y-.111-.035*sin(x+t)-.024*sin(2.2*x-t)-.005*sin(x*6.1+t)-.024*sin(x*3.14+t*.7);
        float ray=texture2D(paint,vec2(x*1.08+t*.16+y*.13,y*.64)).r;
        float silk=(.18+ray*1.14)*exp(-max(y,0.)*14.-max(-y,0.)*94.)*(.64+.27*sin(x*2.+t));
        c+=mix(vec3(.015,.744,.504),vec3(.225,.22,.65),smoothstep(.015,.12,y))*silk;
        vec2 star=q*92.;
        c+=smoothstep(.89,1.,hash(floor(star)))*exp(-85.*dot(fract(star)-.5,fract(star)-.5))*.84;
        vec2 disk=q-vec2(-.094,.194);
        float moon=length(disk);
        float crater=texture2D(paint,disk*29.).r;
        float maria=texture2D(paint,disk*9.).g;
        c+=vec3(.26,.3,.34)*exp(-29.*moon)+vec3(.9,.85,.73)*(.33+.45*crater+.28*maria)*(1.-smoothstep(.014,.0147,moon));
        gl_FragColor=vec4(c,1.);
      }
    `,
    }),
  )
  sky.position.set(0, 1.65, -20)
  // Let the opaque room occlude the forest and sky before shading them.
  sky.renderOrder = 2
  scene.add(sky)
  const rnd = random(274)
  // The same blue spruces players pass outside the cabin. Near and far rows
  // catch different amounts of moonlight through the blowing snow.
  const trees = new T.InstancedMesh(
    m.geometry('BlueSpruce'),
    new T.ShaderMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      uniforms: { needles: { value: m.needles } },
      vertexShader: `
      varying vec2 sprig;
      varying vec3 tint;
      void main(){
        vec4 p=instanceMatrix*vec4(position,1.);
        sprig=uv;
        float light=.55+.45*normal.y;
        float haze=smoothstep(4.,15.,-p.z);
        vec3 snow=vec3(.03,.09,.2)+sqrt(color.b)*light*vec3(.39,.53,.68);
        tint=mix(snow,vec3(.09,.225,.38),haze*.89);
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
      fragmentShader: `
      varying vec2 sprig;
      varying vec3 tint;
      uniform sampler2D needles;
      void main(){
        if(sprig.x>0. && texture2D(needles,sprig).r<.32)discard;
        gl_FragColor=vec4(tint,1.);
      }`,
    }),
    16,
  )
  for (let i = 0; i < 16; i++) {
    const z = i < 2 ? -4.7 : i < 7 ? -9 : -14.5
    const x = i < 2 ? (i === 0 ? -2.57 : 2.49) : i < 7 ? (i - 4) * 1.85 + 0.58 : (i - 11.5) * 1.83
    const h = i < 2 ? (i === 0 ? 2.72 : 2.48) : 1.53 + 0.86 * rnd()
    const k = (h + 1.53) / 7.75
    trees.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationY(6 * rnd())
        .scale(new T.Vector3(k, k, k))
        .setPosition(x, -1.53, z),
    )
  }
  trees.renderOrder = 1
  scene.add(trees)
  const flakes = new T.BufferGeometry()
  flakes.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Array.from({ length: 1800 }, () => rnd()),
      3,
    ),
  )
  const snow = new T.Points(
    flakes,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { age },
      vertexShader: `
      uniform float age;
      varying float alpha;
      void main(){
        vec3 p=vec3(position.x*11.-5.5,6.*fract(position.y-age*(.06+.04*position.x))-.8,-2.6-9.*position.z);
        p.x+=.26*sin(age*.87+p.y*.73+position.z*43.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=1.5+3.6*(1.-position.z);
        alpha=.8-.6*position.z;
      }
    `,
      fragmentShader: `
      varying float alpha;
      void main(){
        gl_FragColor=vec4(.81,.92,1.,alpha*(1.-smoothstep(.09,.5,length(gl_PointCoord-.5))));
      }
    `,
    }),
  )
  // The vertex shader distributes the unit cube well beyond its CPU bounds.
  snow.frustumCulled = false
  scene.add(snow)
}

function fires(scene: T.Object3D, age: { value: number }, stove: T.Group, kitchen = false) {
  function light(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    fragment: string,
    halo = false,
    parent: T.Object3D = scene,
  ) {
    const flame = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.ShaderMaterial({
        uniforms: { age },
        transparent: true,
        depthWrite: false,
        blending: halo ? T.AdditiveBlending : T.NormalBlending,
        vertexShader: `
        varying vec2 q;
        void main(){
          q=uv*2.-1.;
          vec4 p=modelViewMatrix*vec4(position,1.);
          // Pull scattering in front of the lantern bars on the same view ray.
          ${halo ? 'p.xyz*=.94;' : ''}
          gl_Position=projectionMatrix*p;
        }`,
        fragmentShader: `
        varying vec2 q;
        uniform float age;
        ${firelight}
        void main(){
          float t=age+${parent === stove || x > 0 ? '1.0' : '0.0'};
          float heat=pulse(t);
          ${fragment}
        }`,
      }),
    )
    flame.position.set(x, y, z)
    parent.add(flame)
    return flame
  }
  function candle(x: number, y: number, z: number, k: number) {
    light(
      x,
      y,
      z,
      0.154 * k,
      0.232 * k,
      `
    float h=q.y*.5+.5;
    float x=q.x+h*h*(.16*sin(t*6.)+.12*sin(t*10.2));
    float d=length(vec2(x*(1.7+h*h*4.),(q.y+.18)/heat));
    gl_FragColor=vec4(1.,.99-.53*d,.8-.78*d,1.-smoothstep(.68,.91,d));`,
    )
  }
  if (kitchen) {
    light(
      1.661,
      2.968,
      -0.57,
      1.82,
      1.82,
      `float d=length(q); gl_FragColor=vec4(vec3(1.,.54,.154),.53*exp(-4.76*d)+.88*exp(-17.*d));`,
      true,
    )
  } else {
    candle(lantern.x, lantern.y, lantern.z, 1)
    for (const [x, h] of [
      [-3.659, 0.29],
      [-3.44, 0.424],
      [-3.21, 0.19],
    ]) {
      candle(x, 2.77 + h, -1.405, 0.71)
      light(
        x,
        2.77 + h,
        -1.376,
        0.94,
        0.94,
        `gl_FragColor=vec4(1.,.5,.09,.79*heat*exp(-4.*length(q)));`,
        true,
      )
    }
  }
  const door = light(
    0,
    0.68,
    0.359,
    0.35,
    0.48,
    `
    float h=q.y*.5+.5;
    float x=q.x+.14*h*sin(t*4.-h*7.);
    float tips=.14*sin(x*9.+t*2.-h*8.)+.08*sin(14.*x-4.*t);
    float flame=h+.28*x*x+tips;
    vec3 c=mix(vec3(1.,.39,.04),vec3(.21,.046,.023),smoothstep(.33,1.,h));
    c+=vec3(.89,.51,.045)*(1.-smoothstep(.41,.73,flame));
    c+=vec3(.4,.27,.17)*(1.-smoothstep(.15,.55,flame));
    gl_FragColor=vec4(c*heat,1.);`,
    false,
    stove,
  )
  // The flame sits behind the grate. Its halo faces the camera and the
  // reflected light in the room follows the same point on the door.
  const firebox = door.getWorldPosition(new T.Vector3())
  for (const [x, y, z] of kitchen ? [firebox.toArray()] : [lantern.toArray(), firebox.toArray()]) {
    light(
      x,
      y,
      z,
      1.94,
      1.94,
      `
      float d=length(q);
      float shine=.34*exp(-2.9*d)+.72*exp(-8.*d)+.84*exp(-18.*d);
      shine*=${x > 0 ? '.6' : '1.'};
      gl_FragColor=vec4(vec3(1.,.52,.12)*shine*heat,1.-smoothstep(.67,1.,d));`,
      true,
    )
  }
  return firebox
}

// The day camera sits on the west side of the loft. Keep this lighting in
// cabinet coordinates so contact patches and the pools follow the scenery.
const kitchenFragment = /* glsl */ `
  uniform float age, sleeper, metal;
  uniform sampler2D paint;
  varying vec3 point, local, N, pigment, occlusion;
  ${firelight}
  float pool(vec2 p,vec2 center,vec2 radius){
    vec2 d=(p-center)/radius;
    return exp(-dot(d,d));
  }
  vec3 east(vec3 v){return vec3(v.z,v.y,-v.x);}
  void main(){
    vec3 p=east(point);
    vec3 n=normalize(east(N));
    vec3 view=normalize(east(cameraPosition-point));
    if(dot(n,view)<0.) n=-n;
    float ao=.09+.91*occlusion.x;
    float gloss=metal<0.?occlusion.z:metal;
    vec3 lamp=vec3(1.661,2.89,-.647)-p;
    vec3 stove=vec3(-1.22,.996,-.295)-p;
    vec3 window=vec3(-4.63,2.12,.993)-p;
    float warm=5.16/(1.17+1.42*dot(lamp,lamp));
    float heat=2.27*pulse(age+1.)/(.51+1.44*dot(stove,stove));
    float moon=2.74/(1.4+dot(window,window));
    float facing=max(0.,n.z);
    float rim=pow(1.-clamp(dot(n,view),0.,1.),3.);
    vec3 yellow=vec3(1.,.584,.24);
    vec3 flame=vec3(1.,.354,.063);
    vec3 blue=vec3(.276,.514,1.15);
    vec3 albedo=pigment;
    vec2 uv=abs(n.y)>.64?p.xz:vec2(p.x+p.z,p.y);
    vec3 brush=texture2D(paint,uv*.962).rgb-.5;
    vec2 grainUV=abs(n.x)>.74 || p.z< -1.61 || p.y<.003 ? uv.yx : uv;
    vec3 grain=texture2D(paint,grainUV*vec2(.52,6.3)+brush.r*.11).rgb-.5;
    float streak=grain.x+.54*grain.z;
    albedo*=max(.41,1.+.92*brush.x+.5*brush.z+streak*(sleeper!=0.?.35:1.-.57*gloss));
    vec3 light=vec3(.123,.11,.145)*(.94+.61*n.y)+vec3(.215,.119,.076)*facing;
    light+=yellow*warm*(.246+.91*max(0.,dot(n,normalize(lamp))));
    light+=flame*heat*(.21+.97*max(0.,dot(n,normalize(stove))));
    light+=blue*moon*(.16+.94*max(0.,dot(n,normalize(window))));
    vec3 halfLamp=normalize(view+normalize(lamp));
    float glint=pow(max(0.,dot(n,halfLamp)),29.);
    float sparkle=pow(max(0.,dot(n,normalize(view+normalize(stove)))),17.);
    vec3 spec=yellow*warm*((.091+.89*gloss)*glint+rim*.078);
    spec+=flame*heat*((.095+.54*gloss)*sparkle+rim*.069);
    spec+=blue*moon*rim*.127;
    if(sleeper!=0.){
      light+=vec3(.19,.261,.552);
      spec*=.32;
    }
    // The warm edge of the overhead light catches hammered copper, the
    // opposite edge picks up a narrow glint from the window.
    spec+=gloss*(yellow*.73*warm*pow(max(0.,dot(n,normalize(vec3(-.38,.47,1.)))),48.)
      +blue*.27*pow(max(0.,dot(n,normalize(vec3(.59,.073,1.)))),36.));
    vec3 c=(albedo*light+spec)*ao;
    if(p.z< -1.455) {
      float shelf=pool(vec2(max(abs(p.x-1.34)-1.41,0.),p.y),vec2(0.,2.23),vec2(.24,.18));
      c*=.65-.38*shelf;
    }
    if(p.y>1.149 && p.y<1.17 && p.x>-.67 && p.x<3.85 && n.y>.8) {
      float churn=pool(p.xz,vec2(2.89,-.785),vec2(.438,.351));
      c*=1.-.79*churn;
      c+=yellow*.226*pool(p.xz,vec2(1.536,-.62),vec2(1.53,.57))*(1.+streak);
    }
    if (p.x< -4.046) c+=vec3(.009,.026,.074)*moon;
    if(p.z< -.14 && p.y> .18 && p.y<1.064 && p.x>-.68 && p.x<3.743){
      c+=yellow*.153*albedo*ao;
    }
    if(p.y<.058 && n.y>.6) c*=.72;
    c*=1.-.22*smoothstep(3.17,5.2,abs(p.x));
    if(p.y<.058){
      // Silhouettes beneath the bench, turned feet, hearth and slippers.
      float shade=pool(vec2(max(abs(p.x-1.594)-1.97,0.),p.z),vec2(0.,-.68),vec2(.37,.66));
      float feet=pool(vec2(abs(p.x-1.594),p.z),vec2(2.012,-.37),vec2(.19,.164));
      float bed=pool(vec2(max(abs(p.x+3.18)-.986,0.),p.z),vec2(0.,-.68),vec2(.36,.88));
      float boots=pool(p.xz,vec2(-2.89,.438),vec2(.335,.19));
      float stones=pool(p.xz,vec2(-1.25,-.87),vec2(.621,.644));
      c*=1.-.93*max(max(shade,feet),max(bed,max(stones,boots)));
      float shafts=pool(p.xz,vec2(-3.68,1.64),vec2(1.27,.917));
      float bars=smoothstep(.025,.079,abs(mod(p.z-.52*p.x,.744)-.372));
      c+=vec3(.088,.176,.32)*shafts*bars*max(.35,1.+streak*1.42);
      c+=flame*.241*pool(p.xz,vec2(-1.245,-.13),vec2(.405,.805))*pulse(age+1.);
    }
    if(distance(p,vec3(1.661,3.026,-.745))<.49 && pigment.b>.295){
      c+=vec3(6.,2.68,.53);
    }
    c+=vec3(.004,.006,.016)*(.74+.36*n.y);
    gl_FragColor=vec4(c/(1.+c*.69),1.);
    #include <colorspace_fragment>
  }
`

function kitchenRoom(m: Models, age: { value: number }) {
  const kitchenScene = new T.Scene()
  kitchenScene.background = new T.Color(0x233856)
  const stage = new T.Group()
  kitchenScene.add(stage)
  const sky = new T.Group()
  sky.rotation.y = Math.PI / 2
  sky.position.set(-2.22, 0, -6.56)
  winter(sky, age, m)
  stage.add(sky)
  function surface(metal: number, quilt = false) {
    return new T.ShaderMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      uniforms: {
        age,
        awake: { value: 1 },
        paint: { value: m.paint },
        sleeper: { value: quilt ? 1 : 0 },
        cloth: { value: new T.Color(wool[1]) },
        skin: { value: new T.Color() },
        metal: { value: metal },
      },
      vertexShader: surfaceVertex,
      fragmentShader: kitchenFragment,
    })
  }
  const painted = surface(-1)
  const counter = new T.Mesh(m.geometry('Kitchen'), painted)
  counter.position.set((kitchen.x - loftX) * loftScale, 0, -0.82)
  stage.add(new T.Mesh(m.geometry('KitchenRoom'), painted), counter)
  const blue = new T.Group()
  blue.add(
    new T.Mesh(m.geometry('DreamOak'), surface(0)),
    new T.Mesh(m.geometry('DayQuilt'), surface(0, true)),
  )
  blue.position.set(-4.271, 0, -0.823)
  blue.rotation.y = 1.417
  blue.scale.setScalar(1.025)
  const stove = new T.Group()
  stove.add(new T.Mesh(m.geometry('DreamStove'), surface(0.58)))
  stove.position.set(-1.224, 0.18, -0.856)
  stove.scale.setScalar(1.196)
  stove.rotation.y = 0.095
  stage.add(blue, stove)
  fires(stage, age, stove, true)

  const occupants = new T.Group()
  occupants.scale.setScalar(loftScale)
  occupants.position.x = -loftX * loftScale
  const rim = new T.DirectionalLight(0xaacfff, 1.53)
  rim.position.set(-2.5, 3, -3)
  const lamp = new T.PointLight(0xffc57a, 7.4, 6)
  lamp.position.set(1.66, 2.98, -0.612)
  const fire = new T.PointLight(0xff923d, 3.1, 4.4)
  fire.position.set(-1.224, 0.993, -0.24)
  const lens = new T.PerspectiveCamera()
  stage.add(occupants, new T.HemisphereLight(0xffebdc, 0xf1b3a2, 1.39), rim, lamp, fire, lens)
  stage.rotation.y = -Math.PI / 2
  stage.updateMatrixWorld()
  function enter(seconds: number, view: T.PerspectiveCamera) {
    age.value = seconds
    lens.copy(view)
    lens.position.x -= loftX
    lens.position.multiplyScalar(loftScale)
    lens.updateMatrixWorld()
    return lens
  }
  return { kitchenScene, enter, occupants }
}

export function cabin(m: Models) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 16 / 9, 0.1, 40)
  const age = { value: 0 },
    awake = { value: 0 }
  const stove = new T.Group()
  stove.position.set(3.445, 0, 1.844)
  stove.rotation.y = -1.16
  stove.scale.setScalar(0.91)
  winter(scene, age, m)
  const firebox = fires(scene, age, stove)
  function surface(side = 0) {
    return new T.ShaderMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      uniforms: {
        age,
        awake,
        paint: { value: m.paint },
        sleeper: { value: side },
        cloth: { value: new T.Color() },
        lantern: { value: lantern },
        firebox: { value: firebox },
        stoveOrigin: { value: stove.position },
        skin: { value: new T.Color() },
      },
      vertexShader: surfaceVertex,
      fragmentShader: surfaceFragment,
    })
  }
  const wood = surface()
  stove.add(new T.Mesh(m.geometry('DreamStove'), wood))
  scene.add(stove)
  const gable = new T.Mesh(m.geometry('DreamGable'), wood)
  scene.add(gable, new T.Mesh(m.geometry('DreamLoft'), wood))
  const beds = [-1, 1].map((side) => {
    const bed = new T.Group()
    bed.position.set(side * 2.97, 0, -0.34)
    bed.rotation.y = -side * 0.47
    bed.scale.x = -side
    const linen = surface(side)
    const quilt = new T.Mesh(m.geometry('DreamQuilt'), linen)
    const head = new T.Mesh(m.geometry('DreamHead0'), linen)
    const cap = new T.Mesh(m.geometry('DreamCap'), linen)
    // Recreate the baked head pose from art/sleepers.mjs and rest() in
    // art/cabin.py. The crown now fits the same hairline as the live elf.
    const rest = new T.Group()
    rest.rotation.set(-0.19, 0.075, -0.143, 'YXZ')
    rest.rotateY(Math.PI)
    rest.scale.setScalar(1.18)
    const face = new T.Group()
    face.position.set(0, -center, forward)
    rest.add(face)
    const wear = crownMount(m, face, cap)
    bed.add(new T.Mesh(m.geometry('DreamOak'), wood), quilt, head, cap, rest)
    scene.add(bed)
    let previous: Look | undefined
    let custom: T.BufferGeometry | undefined
    return (look: Look, crown?: Crown) => {
      // Follow the breathing motion in surfaceVertex.
      const lift = 0.009 * Math.sin(1.57 * age.value + side * 1.8)
      rest.position.set(-0.015, 1.461 + lift, 0.269)
      wear(crown)
      const same = previous && sameFace(previous, look)
      if (same && previous?.color === look.color) return
      if (!same) {
        custom?.dispose()
        custom = sameFace(look, defaults[look.base]) ? undefined : sleepingHead(look)
        head.geometry = custom ?? m.geometry('DreamHead' + look.base)
      }
      linen.uniforms.cloth.value.setHex(wool[look.color])
      linen.uniforms.skin.value.copy(skinColor(look.skin))
      previous = look
    }
  })
  camera.rotation.x = 0.014
  let previous = 0
  function update(seconds: number, world: World, aspect: number) {
    age.value = seconds
    const [left, right] = online(world).sort((a, b) => a.i - b.i)
    beds[0](left?.profile ?? defaults[left?.i ?? 0], left && crownFor(world, left))
    beds[1](
      right?.profile ?? defaults[right?.i ?? (left?.i === 1 ? 0 : 1)],
      right && crownFor(world, right),
    )
    camera.position.set(0, 1.655, 8.64 - 0.28 * Math.exp(-seconds * 3))
    if (aspect !== previous) {
      previous = aspect
      // A taller gable and an off-axis lens give the mobile upgrade tree
      // space above the sleepers. Keep the elves in their true proportions.
      const portrait = 1 - T.MathUtils.smoothstep(aspect, 0.52, 1.16)
      gable.scale.y = 1 + 0.79 * portrait
      const halfWidth = 0.484 * T.MathUtils.clamp(aspect / 2.53, 1, 1.23)
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(halfWidth / aspect))
      camera.setViewOffset(aspect, 1, 0, -0.095 * portrait, aspect, 1)
    }
  }
  return { scene, camera, update, ...kitchenRoom(m, age) }
}
