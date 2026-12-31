import * as T from 'three'
import type { Models } from './models.ts'
import type { Product } from './game/items.ts'
import type { Running } from './game/machine.ts'

// The image in the tank and the solid toy on the belt share the same mesh.
export const toyMeshes: Record<Product, string> = {
  car: 'Roadster',
  robot: 'Robot',
  console: 'Console',
  walkieTalkie: 'WalkieTalkie',
  bird: 'Bird',
  train: 'Train',
}

export function millPreview(glass: T.Mesh, m: Models) {
  // Keep the workshop out of the image when the near wall clears. The
  // cylinder and toy both reuse existing buffers, with no render target.
  const backing = new T.Mesh(
    glass.geometry,
    new T.MeshBasicMaterial({ side: T.BackSide, color: 0x07152f }),
  )
  const pivot = new T.Group()
  const time = { value: 0 }
  const light = new T.ShaderMaterial({
    uniforms: { time, ...T.UniformsUtils.clone(T.UniformsLib.fog) },
    vertexColors: true,
    fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec3 eye, n;
      varying float paint, height;
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        eye=-mvPosition.xyz;
        n=normalMatrix*normal;
        paint=dot(color.rgb,vec3(.30,.59,.11));
        height=position.y;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float time;
      varying vec3 eye, n;
      varying float paint, height;
      void main(){
        vec3 normal=normalize(n);
        float rim=1.-abs(dot(normal,normalize(eye)));
        float sheen=.5+.5*cos(12.*height-2.6*time);
        float intensity=.068+.35*sqrt(paint)+.061*normal.y+.055*sheen;
        vec3 c=vec3(.015,.56,.92)*intensity;
        c+=vec3(.38,.92,.82)*rim*rim;
        c+=vec3(.94,1.,.84)*(smoothstep(.36,.83,rim)+.13*pow(sheen,18.));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  const toy = new T.Mesh(m.geometry(toyMeshes.car), light)
  toy.name = 'AuroraToy'
  pivot.add(toy)
  glass.add(backing, pivot)
  pivot.visible = backing.visible = false
  const size = new T.Vector3()
  let current: Running['id'] | undefined
  const dropMs = 340
  let drop = 0
  return (job: Running | null, untilOpen: number, dt: number) => {
    if (!job) {
      pivot.visible = backing.visible = false
      current = undefined
      return 0
    }
    // Rotate on a local clock. A wand changing the job's deadline must
    // never snap the image backwards or send the model spinning faster.
    if (job.id !== current) {
      current = job.id
      time.value = drop = 0
      const geometry = m.geometry(toyMeshes[job.kind])
      toy.geometry = geometry
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      const bounds = geometry.boundingBox!
      bounds.getCenter(toy.position).negate()
      bounds.getSize(size)
      // Fit the full diagonal even when the train turns broadside. Leave
      // room above and below for the radio antenna and a gentle hover.
      pivot.scale.setScalar(Math.min(1.08 / size.y, 1.4 / Math.hypot(size.x, size.z)))
    } else time.value += dt
    // Once released, keep falling even if a wand expires mid-drop and
    // extends the deadline. Never reappear as the doors swing open.
    if (drop > 0) drop += (1000 * dt) / dropMs
    drop = Math.min(1, Math.max(drop, 1 - untilOpen / dropMs))
    pivot.visible = backing.visible = drop < 1
    if (drop === 1) return 0
    pivot.rotation.y = -0.59 + time.value * 0.54
    pivot.position.y = 0.036 * Math.sin(time.value * 2.2) - 1.28 * drop * drop
    return T.MathUtils.smoothstep(time.value, 0, 0.68) * (1 - T.MathUtils.smoothstep(drop, 0.52, 1))
  }
}
