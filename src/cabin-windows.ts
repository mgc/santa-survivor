import * as T from 'three'
import { gableZ, readingNookZ } from './game/interior.ts'
import { random, type Models } from './models.ts'

export type Sky = Record<'age' | 'night' | 'cloud' | 'storm' | 'snow', { value: number }>

// Both real openings look onto the same small stage of valley spruces.
// Keep the horizon anchored to the glass as the camera moves in to dream.
export function cabinWindows(scene: T.Group, m: Models, sky: Sky) {
  const uniforms = { ...sky, paint: { value: m.paint } }
  const horizon = new T.Mesh(
    new T.PlaneGeometry(86, 48),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec3 world;
        varying vec3 frame;
        void main(){
          world=(modelMatrix*vec4(position,1.)).xyz;
          frame=vec3(modelMatrix[3].xy,modelMatrix[0].x);
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader: `
        varying vec3 world;
        varying vec3 frame;
        uniform float age,night,cloud;
        uniform sampler2D paint;
        float hash(vec2 p){return fract(45.32*fract(dot(fract(p*vec2(.343,.672)),vec2(12.34,4.23))));}
        void main(){
          vec3 ray=world-cameraPosition;
          vec2 glass=(cameraPosition.xy+ray.xy*((${gableZ}-cameraPosition.z)/ray.z)-frame.xy)/frame.z;
          if(glass.x>4.8) {
            vec3 at=cameraPosition+ray*((6.67-cameraPosition.x)/ray.x);
            glass=vec2(at.z-${readingNookZ},at.y+.157);
          }
          float h=glass.y;
          if(h<.1 || h>4.71)discard;
          float dusk=4.*night*(1.-night);
          float high=smoothstep(1.,4.6,h);
          vec3 blue=mix(vec3(.93,.966,1.),vec3(.233,.62,.946),high);
          vec3 indigo=mix(vec3(.039,.116,.243),vec3(.001,.004,.041),high);
          vec3 c=mix(blue,indigo,night);
          c=mix(c,mix(vec3(1.,.516,.232),vec3(.234,.156,.39),high),.9*dusk);
          float x=glass.x,t=age*.16;
          float y=(h-2.74)*.21-.062*sin(2.31*x+t)-.031*sin(5.1*x-t)-.006*sin(14.*x+t);
          float rayNoise=texture2D(paint,vec2(x*3.23+t*.13+y*.24,y*.42)).r;
          float silk=(.16+rayNoise*1.6)*exp(-max(y,0.)*7.-max(-y,0.)*54.)*(.51+.28*sin(5.*x+t));
          vec2 star=glass*9.4;
          float stars=smoothstep(.88,1.,hash(floor(star)))*exp(-76.*dot(fract(star)-.5,fract(star)-.5));
          vec2 disk=glass-vec2(-1.304,3.577);
          float moon=length(disk);
          float crater=texture2D(paint,disk*5.).r;
          float maria=texture2D(paint,disk*1.2).g;
          vec3 orb=vec3(.136,.216,.36)*exp(-7.7*moon)+vec3(.985,.94,.846)*
            (.072+.543*crater+.56*maria)*(1.-smoothstep(.138,.145,moon));
          c+=smoothstep(.56,.94,night)*(orb+stars+mix(vec3(.002,.81,.419),vec3(.072,.086,.48),smoothstep(.028,.242,y))*silk);
          float vapour=texture2D(paint,glass*vec2(.21,.65)+vec2(t*.022,0.)).g;
          c=mix(c,mix(vec3(.694,.814,.92),vec3(.09,.156,.343),night)*(.84+.32*vapour),cloud);
          float hill=1.69+.16*sin(2.*x)+.083*sin(5.*x)+.046*sin(11.*x);
          c=mix(c,mix(vec3(.62,.819,.97),vec3(.033,.072,.175),night),1.-smoothstep(hill-.04,hill+.019,h));
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    }),
  )
  horizon.position.z = -18
  horizon.renderOrder = 2
  scene.add(horizon)

  const rnd = random(274)
  // Only plant inside either window's field of view. Keep the side trees
  // far enough outside the reading nook that their boughs clear the walls.
  const forest = [
    // x, z, height of the crown
    [-1.65, -7.17, 2.66],
    [1.47, -7.17, 2.48],
    [-2.4, -9.6, 1.63],
    [-0.627, -9.6, 2.07],
    [1.16, -9.6, 1.94],
    [2.94, -9.6, 2.25],
    [-2.88, -14.5, 1.92],
    [-0.96, -14.5, 1.55],
    [0.96, -14.5, 2.18],
    [2.88, -14.5, 1.62],
    [8.66, -1.43, 2.12],
    [9.8, -1.54, 2.38],
    [10.94, -5.34, 1.89],
  ]
  const trees = new T.InstancedMesh(
    m.geometry('BlueSpruce'),
    new T.ShaderMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      uniforms: { ...sky, needles: { value: m.needles } },
      vertexShader: `
        uniform float night,cloud;
        varying vec2 sprig;
        varying vec3 tint;
        void main(){
          vec4 p=instanceMatrix*vec4(position,1.);
          sprig=uv;
          float sun=clamp(.59+.49*normal.y+.14*normal.x,.22,1.);
          float haze=smoothstep(6.,16.,-p.z);
          vec3 cold=mix(vec3(.68,.835,1.),vec3(.042,.117,.271),night);
          vec3 dusk=vec3(1.,.417,.171)*4.*night*(1.-night)*sun;
          vec3 snow=mix(vec3(.024,.146,.164),vec3(.009,.029,.085),night)+
            color.b*sun*(cold*1.39+.61*dusk);
          tint=mix(snow,cold+.18*dusk,min(.966,.12+.67*haze+.47*cloud));
          gl_Position=projectionMatrix*modelViewMatrix*p;
        }`,
      fragmentShader: `
        varying vec2 sprig;
        varying vec3 tint;
        uniform sampler2D needles;
        void main(){
          if(sprig.x>0. && texture2D(needles,sprig).r<.32)discard;
          gl_FragColor=vec4(tint,1.);
          #include <colorspace_fragment>
        }`,
    }),
    forest.length,
  )
  for (let i = 0; i < trees.count; i++) {
    const [x, z, h] = forest[i]
    const base = x > 6 ? -3.312 : -1.73
    const k = (h - base) / 7.75
    trees.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationY(6 * rnd())
        .scale(new T.Vector3(k, k, k))
        .setPosition(x, base, z),
    )
  }
  trees.renderOrder = 1
  scene.add(trees)

  const flakes = new T.BufferGeometry()
  flakes.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Array.from({ length: 3300 }, () => rnd()),
      3,
    ),
  )
  const snow = new T.Points(
    flakes,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `
        uniform float age,storm,snow;
        varying float alpha;
        void main(){
          float f=position.z;
          vec3 p=vec3(11.*fract(position.x+age*storm*.23)-4.8,
            6.2*fract(position.y-age*(.076+.049*position.x+.037*storm))-.818,-5.69-8.35*f);
          p.x+=.224*sin(age*.87+p.y*.73+f*43.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
          gl_PointSize=1.56+3.45*(1.-f);
          alpha=snow*(.83-.52*f);
        }`,
      fragmentShader: `
        varying float alpha;
        void main(){
          gl_FragColor=vec4(.897,.95,1.,alpha*(1.-smoothstep(.082,.5,length(gl_PointCoord-.5))));
        }`,
    }),
  )
  // Distribution happens in the shader, beyond the CPU bounds of the seeds.
  snow.frustumCulled = false
  scene.add(snow)

  // A feathered bloom of rime on the inside of the leaded glass. Leave the
  // centre clear for the animated branches on the upgrade screen.
  const frost = new T.Mesh(
    new T.PlaneGeometry(4.35, 4.34),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `
        varying vec2 q;
        void main(){
          q=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform sampler2D paint;
        uniform float night;
        varying vec2 q;
        void main(){
          float edge=min(2.175-abs(q.x),min(2.17+q.y,2.17-q.y-.617*abs(q.x)));
          // Clip the frost to the pitched glass. Otherwise it can shine
          // through seams in the simplified boards above the window.
          if(edge<0.)discard;
          vec3 ice=texture2D(paint,vec2(q.x+q.y*.65,q.y)*2.14).rgb;
          vec3 crystal=texture2D(paint,vec2(q.x-q.y*.82,q.y)*vec2(19.,4.)+ice.x*.177).rgb;
          float depth=.079*(ice.r+ice.g)+.177*crystal.b+.15*ice.b;
          float rime=1.-smoothstep(.013,.112+depth,edge);
          gl_FragColor=vec4(.741,.901,1.,.019+rime*(.14+.423*crystal.g+.067*night));
        }`,
    }),
  )
  frost.position.set(0, 2.535, gableZ + 0.029)
  frost.renderOrder = 3
  scene.add(frost)
}
