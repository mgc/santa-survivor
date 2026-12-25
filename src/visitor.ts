import * as T from 'three'
import { Models, type Model } from './models.ts'
import { tune } from './game/rules.ts'
import { type World } from './game/world.ts'

export function visitor(scene: T.Scene, m: Models, renderer: T.WebGLRenderer) {
  const ink = new T.MeshBasicMaterial({
    color: 0x050a1b,
    transparent: true,
    fog: true,
    side: T.DoubleSide,
  })
  ink.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 shroud;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nshroud=position;',
      )
    shader.fragmentShader =
      'varying vec3 shroud;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
   float h=shroud.y+.21*cos(shroud.x*3.+shroud.z*7.);
   float mist=1.-smoothstep(-.2,3.2,h);
   outgoingLight+=mix(vec3(0.),vec3(.072,.126,.28),mist);
   diffuseColor.a*=smoothstep(.12,1.65,h);
   #include <opaque_fragment>
  `,
      )
  }
  const figure = m.make('Visitor', scene, 1.74, 0.16, -15.2, 0.966, ink)
  figure.castShadow = false
  figure.visible = false
  // Project a copy of the actual silhouette onto the workshop's timber and
  // snow. Render the mask once. Only its projection moves during the last beat.
  const silhouette = new T.Scene()
  const projection = new T.OrthographicCamera(-5, 5, 9, 0, 0.01, 15)
  projection.position.set(0, 0, 5)
  const stamp = new T.Mesh(
    figure.geometry,
    new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide }),
  )
  silhouette.add(stamp)
  const rt = new T.WebGLRenderTarget(512, 512)
  renderer.setRenderTarget(rt)
  renderer.render(silhouette, projection)
  renderer.setRenderTarget(null)
  const timing = { value: 0 },
    eclipse = { value: 0 }
  const roof = scene.getObjectByName('Workshop') as Model
  const wood = m.painted.clone()
  wood.customProgramCacheKey = () => 'cast-antlers'
  wood.onBeforeCompile = (s, r) => {
    m.painted.onBeforeCompile(s, r)
    s.uniforms.mask = { value: rt.texture }
    s.uniforms.sweep = timing
    s.uniforms.eclipse = eclipse
    s.fragmentShader =
      'uniform sampler2D mask;uniform float sweep;uniform float eclipse;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
    float center=mix(16.,-4.,smoothstep(.0,.83,sweep));
    vec2 shadowUV=vec2((brush.x-center+.4*brush.z)/16.+.5,(brush.y+5.1+brush.z*.23)/13.);
    float silhouette=texture2D(mask,shadowUV).r;
    outgoingLight*=mix(vec3(1.),vec3(.085,.12,.29),max(silhouette*eclipse,smoothstep(.63,1.,sweep)));
    #include <opaque_fragment>
  `,
      )
  }
  roof.material = wood
  return (s: World, now: number) => {
    const left = s.deadline - now
    figure.visible = (s.phase === 'working' || s.phase === 'lost') && left < tune.visitor
    ink.opacity = 0.91 * (1 - T.MathUtils.smoothstep(left, tune.visitor - 8500, tune.visitor))
    // A brief passing shadow can be beaten. The final sweep stays on the mill.
    const warning = s.phase === 'working' ? T.MathUtils.smoothstep(tune.omen - left, 0, 3500) : 0
    timing.value =
      s.phase === 'lost' ? T.MathUtils.smoothstep(now - s.ended, 390, 1920) : warning * 0.623
    eclipse.value = s.phase === 'lost' ? 1 : 0.83 * (1 - T.MathUtils.smoothstep(warning, 0.72, 1))
  }
}
