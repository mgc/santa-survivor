import * as T from 'three'
import { skinColor } from './faces/head.ts'
import { random, type Models } from './models.ts'

const wool = [0xb6293b, 0x30538b, 0x29704b, 0xcf7a23, 0x8853b3, 0x258e91]

// One time source drives flame shape, halo and reflected light. Offset the
// firebox from the lantern so the two sides don't pulse in unison.
const firelight = /* glsl */ `
  float pulse(float t){
    return 1.+.082*sin(7.1*t)+.049*sin(11.4*t)+.029*cos(18.2*t);
  }
`

const surfaceVertex = /* glsl */ `
  uniform float age, sleeper;
  uniform vec3 cloth,skin;
  attribute vec4 _surface;
  varying vec3 point, local, N, pigment, occlusion;
  void main(){
    local=position;
    vec3 p=position;
    if(sleeper!=0.){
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
  uniform vec3 firebox, stoveOrigin;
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
    vec3 lamp=(point.x<0.?vec3(-2.68,1.12,2.39):firebox)-point;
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

function winter(scene: T.Scene, age: { value: number }, m: Models) {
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
        gl_Position=projectionMatrix*viewMatrix*p;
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
    const x =
      i < 2 ? (i === 0 ? -2.57 : 2.49) : i < 7 ? (i - 4) * 1.85 + 0.58 : (i - 11.5) * 1.83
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
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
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

function fires(scene: T.Scene, age: { value: number }, stove: T.Group) {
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
  candle(-2.806, 1.114, 2.04, 1)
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
  for (const [x, y, z] of [[-2.806, 1.1, 2.04], firebox.toArray()]) {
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

export function cabin(m: Models) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 16 / 9, 0.1, 40)
  const age = { value: 0 }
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
        paint: { value: m.paint },
        sleeper: { value: side },
        cloth: { value: new T.Color() },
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
    const head = new T.Mesh(m.geometry('DreamHead0'), linen)
    bed.add(
      new T.Mesh(m.geometry('DreamOak'), wood),
      new T.Mesh(m.geometry('DreamQuilt'), linen),
      head,
    )
    scene.add(bed)
    let previousSeat = -1
    return (seat: number) => {
      if (seat === previousSeat) return
      previousSeat = seat
      head.geometry = m.geometry('DreamHead' + seat)
      linen.uniforms.cloth.value.setHex(wool[seat])
      linen.uniforms.skin.value = skinColor(seat)
    }
  })
  camera.rotation.x = 0.014
  let previous = 0
  function update(seconds: number, seats: number[], aspect: number) {
    age.value = seconds
    beds[0](seats[0] ?? 0)
    beds[1](seats[1] ?? (seats[0] === 1 ? 0 : 1))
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
  return { scene, camera, update }
}
