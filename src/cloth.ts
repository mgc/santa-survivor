import * as T from 'three'
import type { Model, Models } from './models.ts'

// Share the cut of the coat, cap and cape across the normal and stencil
// draws. Local rest coordinates keep the caught powder attached to each
// embroidered fold until it shakes off. No extra overlay meshes.
export function winterWool(m: Models) {
  const frost = new T.Vector2()
  // The portrait studio has no snow or paint map. Its plain coat and
  // limbs can share a program, including the first result portrait.
  if (!m.paint.image) return { wool: m.wool, frost }
  const wool = m.wool.clone()
  wool.customProgramCacheKey = () => m.wool.customProgramCacheKey() + '-winter'
  wool.onBeforeCompile = (s, renderer) => {
    m.wool.onBeforeCompile(s, renderer)
    // Keep the same live value when switching to a cached High program.
    // Low omits the rest-position varying.
    s.uniforms.frostLine = { value: frost }
    if (m.low || !s.uniforms.paint) return
    s.fragmentShader =
      'uniform vec2 frostLine;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        if (frostLine.x + frostLine.y > .012) {
          vec2 rest = vec2(brush.x+.511*brush.z, brush.y-.64*brush.z);
          vec3 grain = texture2D(paint,mat2(1.54,-1.15,1.15,1.54)*rest).rgb-.5;
          float clump = texture2D(paint, rest*.49).g-.5;
          float loose = dot(grain,vec3(.87,.76,.61))+.61*clump;
          float hem = 1.-smoothstep(.0,.42,brush.y-.526*frostLine.x);
          float edge = smoothstep(.01,.27,frostLine.x);
          float hood = smoothstep(1.58,1.88,brush.y)*frostLine.y;
          float snow = smoothstep(.052,.339,loose-.045);
          float flecks = smoothstep(.0,.247,loose+.337*hem-.27);
          float coverage = .76*edge*hem*flecks+.72*hood*snow;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.834,1.)*(.94+.69*grain.r),coverage);
        }
      `,
      )
  }
  return { wool, frost }
}

// Follow the same warp as the silhouette without a second set of pose
// equations. Two short tangents span the local surface. Their cross
// product gives the inverse-transpose normal even under shear.
export function warpedNormal(warp: string) {
  return /* glsl */ `
    vec3 warpedNormal(vec3 p, vec3 n) {
      vec3 seed = abs(n.y)<.93 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
      vec3 a = normalize(cross(n,seed))*.003;
      vec3 b = cross(n,a);
      vec3 q = ${warp}(p);
      vec3 u = ${warp}(p+a)-q, v = ${warp}(p+b)-q;
      return normalize(cross(u,v));
    }
  `
}

// The same bend must run in the wool, sun depth, and occluded silhouette passes.
// Each garment has its own uniforms, but all elves share the programs.
export const drape = /* glsl */ `
  vec3 drape(vec3 p, vec4 clothPose, bool cap) {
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
        drape +
        `
        uniform vec4 clothPose;
        uniform bool cap;
        vec3 bendCloth(vec3 p){return drape(p, clothPose, cap);}
        ` +
        warpedNormal('bendCloth') +
        shader.vertexShader
          .replace(
            '#include <beginnormal_vertex>',
            '#include <beginnormal_vertex>\nobjectNormal = warpedNormal(position,objectNormal);',
          )
          .replace(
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
