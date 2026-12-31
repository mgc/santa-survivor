import * as T from 'three'
import { valley } from './game/terrain.ts'
import { snowSpace } from './snow-frame.ts'
import { winterWind } from './air.ts'
import { driftSize } from './game/snowpack.ts'
import { turbulence } from './noise.ts'
import { random } from './random.ts'
import type { Models } from './models.ts'
import type { snowLayer } from './snow-layer.ts'

// Thin sheets of powder lift off exposed snow and shear downwind close
// to the ground. Sample the same layer as the boots at each cross-section
// to crest hills and fade out in scoured areas, on the ice and under roofs.
export function spindrift(scene: T.Scene, m: Models, snow: ReturnType<typeof snowLayer>) {
  const sheet = new T.PlaneGeometry(1, 1, 27, 2)
  const g = new T.InstancedBufferGeometry()
  const rng = random(763 ^ (valley?.seed ?? 0))
  g.instanceCount = 72
  g.setIndex(sheet.index)
  g.setAttribute('position', sheet.getAttribute('position'))
  g.setAttribute(
    'seed',
    new T.InstancedBufferAttribute(Float32Array.from({ length: g.instanceCount * 4 }, rng), 4),
  )
  const uniforms = {
    clouds: { value: turbulence },
    mapCenter: m.mapCenter,
    snowPack: { value: snow.map },
    cover: snow.cover,
    axis: {
      value: valley ? winterWind() : new T.Vector2(0.9874, 0.158),
    },
    daylight: m.daylight,
    time: { value: 0 },
    travel: { value: 0 },
    strength: { value: 0 },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      ${snowSpace}
      uniform sampler2D snowPack;
      uniform float time, travel, cover, strength;
      uniform vec2 axis;
      attribute vec4 seed;
      varying vec4 sheet;
      varying float veil;
      void main() {
        vec2 lateral=vec2(-axis.y,axis.x);
        vec2 eye=vec2(dot(cameraPosition.xz,axis),dot(cameraPosition.xz,lateral));
        vec2 flow=vec2(travel*(2.63+2.49*seed.z),.22*sin(time*1.73+seed.w*31.));
        vec2 rel=(fract(seed.xy+(flow-eye)/37.)-.5)*37.;
        vec2 c=rel+eye;
        float u=position.x;
        float v=position.y+.5;
        float lengthwise=u*(3.9+5.14*seed.w);
        float eddy=sin(lengthwise*.82+8.*seed.y+time*1.6);
        vec2 p=axis*(c.x+lengthwise)+lateral*(c.y+.23*eddy);
        vec2 place=snowUV(p);
        vec4 layer=texture2D(snowPack,(place*${driftSize - 1}.+.5)/${driftSize}.);
        // Wind skims over the furrow instead of following the tracks down.
        float depth=layer.r*2.55*cover;
        float rise=v*(.59+seed.z*.664+.172*eddy);
        float h=layer.a*30.-2.+depth+rise-.04;
        veil=strength*(1.-smoothstep(11.,18.,length(rel)));
        veil*=smoothstep(.018,.127,depth)*(.68+.31*sin(time*2.78+seed.x*50.));
        vec2 tex=vec2(.061*lengthwise-.131*time,.67*v-.11*time)+seed.xy;
        sheet=vec4(tex,u,v);
        gl_Position=projectionMatrix*viewMatrix*vec4(p.x,h,p.y,1.);
      }`,
    fragmentShader: `
      uniform sampler2D clouds;
      uniform float daylight;
      varying vec4 sheet;
      varying float veil;
      void main() {
        float cloud=texture2D(clouds,sheet.xy).r;
        float curl=texture2D(clouds,2.56*sheet.xy+.21*cloud).r;
        float density=smoothstep(.31,.69,cloud+.42*curl-.21);
        float falloff=1.-smoothstep(.1,.96,sheet.w);
        float taper=1.-smoothstep(.144,.5,abs(sheet.z));
        float alpha=.593*veil*density*taper*falloff*smoothstep(.044,.378,sheet.w);
        vec3 color=mix(vec3(.214,.348,.612),vec3(.818,.896,1.),daylight);
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }`,
  })
  mat.forceSinglePass = true
  const plumes = new T.Mesh(g, mat)
  plumes.frustumCulled = false
  plumes.visible = false
  scene.add(plumes)
  return (now: number, dt: number, gust: number) => {
    plumes.visible = !m.low && gust > 0.24
    if (!plumes.visible) return
    const t = (now * 0.001) % 10000
    uniforms.time.value = t
    uniforms.strength.value = T.MathUtils.smoothstep(gust, 0.24, 0.97)
    uniforms.travel.value += Math.min(0.2, dt) * (0.68 + 0.48 * gust + 0.245 * Math.sin(t * 1.21))
  }
}
