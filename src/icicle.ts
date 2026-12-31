import type * as T from 'three'
import { iceGlints } from './ice-light.ts'

// Sample the pond's caustics inside the crystal along a refracted ray.
// Keep both layers in shard space so they turn with a falling piece.
// The opaque pass also handles intersecting tips without a sorting pass.
export function shadeIcicle(s: T.WebGLProgramParametersWithUniforms, ripples: T.Texture) {
  s.uniforms.iceGrain = { value: ripples }
  const layers = 'varying vec2 skin, core;\n'
  s.vertexShader =
    layers +
    s.vertexShader.replace(
      '#include <project_vertex>',
      `
      #include <project_vertex>
      mat3 basis = mat3(modelViewMatrix);
      #ifdef USE_INSTANCING
        basis *= mat3(instanceMatrix);
      #endif
      vec3 ray = refract(normalize(mvPosition.xyz), normalize(transformedNormal), 1./1.31);
      ray *= mat3(normalize(basis[0]), normalize(basis[1]), normalize(basis[2]));
      vec3 inner = position + ray * length(position.xz);
      skin = vec2(position.x+.72*position.z, position.y) * vec2(2.4, .47);
      core = vec2(inner.z-.68*inner.x, inner.y) * vec2(3.1, .81);
      `,
    )
  s.fragmentShader =
    layers +
    iceGlints +
    'uniform sampler2D iceGrain;\n' +
    s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 frost = texture2D(iceGrain, skin).rgb;
      float veins = texture2D(iceGrain, core + .038*frost.rg).b;
      vec3 face = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
      vec3 n = normalize(mix(normal,face,.63) + .16*(frost.rgr-.5));
      vec3 ray = inverseTransformDirection(reflect(-dir,n), viewMatrix);
      float fresnel = .018 + .982*pow(1.-saturate(dot(dir,n)),5.);
      // The dark tree line sits between the sky and the snowfield.
      vec3 sky = mix(vec3(.07,.16,.26), vec3(.67,.86,1.), smoothstep(.1,.35,ray.y));
      sky += vec3(.42,.57,.68)*(1.-smoothstep(-.38,-.08,ray.y));
      vec3 light = mix(vec3(.26,.39,.65),vec3(1.),daylight);
      outgoingLight += light * (diffuseColor.rgb * (.31+veins) + sky*(.18+.88*fresnel)
        + iceGlints(ray, .32*sky, fresnel, frost.r-.5, 1.65*daylight, skySun));
      #include <opaque_fragment>
      `,
    )
}
