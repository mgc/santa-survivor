import * as T from 'three'
import type { Model } from './models.ts'

// The same bend must run in the wool, sun depth, and occluded silhouette passes.
// Each garment has its own uniforms, but all six elves share the programs.
const bend = /* glsl */ `
  uniform vec4 clothPose;
  uniform bool cap;
  vec3 bendCloth(vec3 p) {
    float swing = clothPose.x, run = clothPose.y, time = clothPose.z, fall = clothPose.w;
    if (cap) {
      float t = clamp((-p.x - .14) * 1.39, 0., 1.);
      return p + vec3(
        t * (swing * .16 - .039 * run) + t * t * .031 * sin(3.62 * time + 4. * t),
        t * (.184 * run + .059 * sin(time * 4. + t * 4.) + .036 * run * cos(time * 17. - 4. * t)),
        t * (run * .22 + .043 * sin(time * 2.6 - t * 3.) - .106 * fall)
      );
    }
    float t = clamp((1.143 - p.y) * 1.19, 0., 1.);
    float ripple = t * t * (.271 * run + .044 * sin(time * 5. - 3. * t + p.x * 10.));
    return p + vec3(
      t * (.31 * swing + .044 * sin(time * 3. - t * 3.) - .119 * t * run),
      .121 * t + ripple + .056 * t * run * sin(time * 18. - t * 5.),
      t * (.395 * run + .079 * sin(time * 3. + p.x * 7. - t * 4.) - .312 * fall)
    );
  }
`

export function cloth(mesh: Model, cap: boolean) {
  const pose = new T.Vector4()
  function deform<M extends T.Material>(original: M) {
    const material = original.clone()
    const key = original.customProgramCacheKey() + '-cloth'
    material.customProgramCacheKey = () => key
    material.onBeforeCompile = (shader, renderer) => {
      original.onBeforeCompile(shader, renderer)
      shader.uniforms.clothPose = { value: pose }
      shader.uniforms.cap = { value: cap }
      shader.vertexShader =
        bend +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed = bendCloth(transformed);',
        )
    }
    return material
  }
  mesh.material = deform(mesh.material)
  mesh.customDepthMaterial = deform(new T.MeshDepthMaterial())
  // Frustum tests only see the rest pose. Include a fully extended cape.
  mesh.geometry.computeBoundingSphere()
  mesh.geometry.boundingSphere!.radius += 1.25
  return { mesh, pose, deform }
}
