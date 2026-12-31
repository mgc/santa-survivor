import * as T from 'three'
import { random } from './random.ts'

// A shallow fracture with a wider, fainter seam below it. Paint these
// once, in metres, so mipmaps can soften the hairlines at grazing angles.
export function frostMap() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const rnd = random(8924)
  ctx.scale(64, 64)
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, 16, 16)
  ctx.lineCap = 'round'
  function crack(x: number, y: number, yaw: number, length: number, width: number, fork: boolean) {
    const n = Math.ceil(length / 0.31)
    for (let i = 0; i < n; i++) {
      const a = yaw + (rnd() - 0.5) * 0.78
      const d = (length / n) * (0.58 + rnd() * 0.84)
      const u = x + Math.cos(a) * d,
        v = y + Math.sin(a) * d
      const w = width * (1 - (0.82 * i) / n)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(u, v)
      ctx.lineWidth = w * 3.1
      ctx.strokeStyle = 'rgba(164,224,255,.16)'
      ctx.stroke()
      ctx.lineWidth = w
      ctx.strokeStyle = 'rgba(252,255,255,.91)'
      ctx.stroke()
      if (fork && rnd() < 0.26)
        crack(u, v, a + (rnd() < 0.5 ? -1 : 1), 0.28 + rnd(), w * 0.58, false)
      x = u
      y = v
      yaw += (rnd() - 0.5) * 0.53
    }
  }
  for (let i = 0; i < 29; i++) {
    const x = rnd() * 16,
      y = rnd() * 16,
      start = rnd() * 6.28
    for (let j = 0; j < 3; j++)
      crack(x, y, start + j * 2.1 + rnd() * 0.4, 0.72 + rnd() * 2.08, 0.013 + rnd() * 0.03, true)
  }
  // Groups of little air pockets trapped partway through freezing.
  for (let i = 0; i < 255; i++) {
    const x = rnd() * 16,
      y = rnd() * 16
    const size = 0.013 + rnd() ** 3 * 0.064
    for (let j = 0; j < 11; j++) {
      ctx.beginPath()
      ctx.arc(
        x + (rnd() - 0.5) * j * size,
        y + (rnd() - 0.5) * j * size,
        size / (j * 0.36 + 1),
        0,
        Math.PI * 2,
      )
      ctx.fillStyle = 'rgba(120,201,250,.37)'
      ctx.fill()
      ctx.lineWidth = 0.009
      ctx.strokeStyle = 'rgba(210,249,255,.6)'
      ctx.stroke()
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return map
}

// Share the actual snow, shadows, lanterns, stains and fog. Smooth only
// the wet part and keep a thin crust of white ice around its rim.
export const glaze = /* glsl */ `
  float edgeNoise=.23*wash.g+.15*fleck.g+.14*sugar.r;
  float inset=-iceEdge+edgeNoise;
  float frozen=smoothstep(-.065,.074,inset);
  float shore=inset+.36*wash.g+.28*lip+.24*sugar.r;
  float rime=1.-smoothstep(.04,.87,shore);
  vec3 groundIce=vec3(groundWorld.x,0.,groundWorld.y);
  bool inYard=abs(groundIce.x)<24. && groundIce.z>=0. && groundIce.z<24.;
  if(!inYard) groundIce.y=cameraPosition.y-(transpose(mat3(viewMatrix))*vViewPosition).y;
  vec3 eyeIce=normalize(cameraPosition-groundIce);
  vec2 traces=(p+vec2(.87,1.7)+.063*eyeIce.xz)/16.;
  vec3 veins=texture2D(frost,traces).rgb;
  // The dark edge and the displaced echo give the fissures depth.
  float hairline=texture2D(frost,traces+.003*eyeIce.xz).r;
  float crust=1.-smoothstep(.013,.089,abs(shore-.29));
  float white=saturate(.72*rime+.33*crust+1.04*veins.g+.87*max(0.,lip+.63*wash.r-.08));
  vec3 glass=vec3(.077,.354,.571)*(.97+.89*wash.g-.56*hairline+.43*lip);
  glass=mix(glass,vec3(.842,1.,1.11),white);
  diffuseColor.rgb=mix(diffuseColor.rgb,glass,frozen);
`

export const polish = /* glsl */ `
  vec2 scratches=vec2(.047*wash.r+.024*lip,.053*wash.b-.043*lip);
  scratches+=.016*fleck+.012*sugar.rg;
  normal=normalize(mix(normal,mat3(viewMatrix)*vec3(scratches.x,1.,scratches.y),frozen));
`

// Blue-white ribbons and the low sun's glint skim both polished ice
// on the ground and the individual facets of hanging or fallen icicles.
export const iceGlints = /* glsl */ `
  vec3 iceGlints(vec3 ray, vec3 blue, float fresnel, float relief, float sunlit, vec3 sun){
    float streak=sin(18.*ray.y+8.*ray.x+1.7*relief);
    float flare=max(0.,dot(ray,normalize(sun)));
    return blue*(.196+.38*fresnel)*smoothstep(.76,1.,streak)
      + vec3(1.,.72,.4)*pow(flare,136.)*sunlit*1.43;
  }
`

export const iceLight = /* glsl */ `
  if(frozen>0.){
    vec3 reflection=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
    float fresnel=pow(1.-saturate(dot(normal,eye)),4.);
    float clarity=frozen*(1.-stain)*(1.-movingShade)*(1.-.85*white);
    float sky=smoothstep(.12,.55,reflection.y+.13*wash.r);
    vec3 blue=mix(vec3(.32,.56,.79),vec3(.28,.65,1.),sky);
    blue*=mix(vec3(.12,.23,.51),vec3(1.),daylight);
    outgoingLight=mix(outgoingLight,blue,clarity*(.093+.57*fresnel));
    // Trace the reflected view to the wall under the eaves. The same
    // light field that illuminates the coats holds the glowing windows.
    if(inYard && reflection.z<-.12){
      vec3 wall=groundIce+reflection*((-3.97-groundIce.z)/reflection.z);
      float light=lampAt(wall).w;
      float shadow=(1.-smoothstep(4.,8.5,wall.y))*(1.-smoothstep(15.5,18.,abs(wall.x)));
      outgoingLight*=1.-.19*shadow*clarity;
      outgoingLight+=vec3(1.,.54,.165)*clarity*shadow*light*light*(.087+.057*(1.-daylight));
    }
    outgoingLight+=clarity*iceGlints(reflection,blue,fresnel,lip,sunlit,skySun);
    if(inYard && reflecting){
      vec2 blur=vec2(1.92,3.14)*scratches+.171*wash.gb;
      vec4 mirror=texture2D(lookingGlass,mirrorUV(groundIce.xz+blur));
      float weight=clarity*(.48+.31*fresnel)*(1.-smoothstep(27.,49.,length(vViewPosition)));
      vec3 light=mix(vec3(.39,.46,.69),vec3(.96,.851,.84),daylight);
      vec3 shine=mirror.rgb*mix(vec3(1.48-.68*daylight),light,mirror.a);
      outgoingLight=outgoingLight*(1.-weight*mirror.a)+shine*weight;
    }
    outgoingLight+=vec3(.24,.54,.61)*frozen*openSnow*(.073+.42*veins.b+.26*rime+.23*crust);
  }
`
