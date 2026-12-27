import type * as T from 'three'

// Three convolved levels of the workshop probe. The horizontal axis
// repeats. Clamp the latitude half a texel inside each level to avoid
// filtering across poles. Relight the sky and snow separately from the lamps.
export const workshopProbe = /* glsl */ `
  uniform sampler2D workshopProbe;
  vec3 interior(vec3 ray, float roughness, float day, float light) {
    float slice=clamp((roughness-.26)/.21,0.,2.);
    float layer=min(1.,floor(slice));
    vec2 uv=vec2(.5+atan(ray.x,ray.z+.00001)*.15915494,
      (layer+clamp(.5-asin(clamp(ray.y,-1.,1.))*.31830989,.0078125,.9921875))/3.);
    vec3 a=texture2D(workshopProbe,uv).rgb;
    vec3 b=texture2D(workshopProbe,uv+vec2(0.,1./3.)).rgb;
    vec3 gain=mix(a*a,b*b,slice-layer)*vec3(8.,1.5,2.5);
    vec3 outside=gain.g*vec3(.95,.87,.86)+gain.b*vec3(.49,.67,1.);
    return light*vec3(1.43,.631,.203)*gain.r+
      mix(vec3(.146,.246,.514),vec3(1.),day)*outside;
  }
`

// The mill and garments share the ordinary forward light list, shadow tests,
// fog, clipping and stencil passes. Replace only their response to a light.
// The vertex data is linear AO, perceptual roughness and metalness.
const response = /* glsl */ `
  #include <lights_lambert_pars_fragment>
  varying vec3 finish;
  vec3 f0;
  float rough, occlusion, conductor;
  void illuminate(const in IncidentLight source, const in vec3 pos, const in vec3 n,
                  const in vec3 v, const in vec3 coat, const in LambertMaterial mat,
                  inout ReflectedLight sum) {
    if (!source.visible) return;
    float nl = saturate(dot(n, source.direction));
    if (nl <= 0.) return;
    float nv = max(.002, dot(n,v));
    vec3 h = normalize(v+source.direction);
    float nh = saturate(dot(n,h));
    float vh = saturate(dot(v,h));
    // GGX distribution and the fast height-correlated Smith visibility fit.
    float alpha = rough*rough;
    float a2 = alpha*alpha;
    float den = nh*nh*(a2-1.)+1.;
    float D = RECIPROCAL_PI*a2/(den*den);
    float V = .5/max(.001, mix(2.*nl*nv, nl+nv, alpha));
    vec3 F = F_Schlick(f0,1.,vh);
    // The cone of visible sky contracts inside joints. In particular keep
    // grazing light out of the recesses between the teeth of the gears.
    float aperture = inversesqrt(max(.001,1.-occlusion));
    float micro = saturate(nl*aperture);
    vec3 energy = source.color*nl;
    sum.directDiffuse += energy*BRDF_Lambert(mat.diffuseColor)*(1.-F)*mix(.71,1.,micro);
    sum.directSpecular += energy*F*(D*V*micro);
  }
  #undef RE_Direct
  #define RE_Direct illuminate
`

const setup = /* glsl */ `
  #include <lights_lambert_fragment>
  // Untagged costume parts (e.g. the wolf mask) are matte.
  vec3 orm = finish.g > .0 ? finish : vec3(1.,.84,0.);
  occlusion = mix(.24,1.,orm.r);
  conductor = orm.b;
  rough = clamp(orm.g+.15*ink.g,.26,.96);
  // Increase the lobe width where a pixel spans several surface normals.
  vec3 dn = fwidth(normal);
  rough = min(1.,rough + min(.24,.17*dot(dn,dn)));
  f0 = mix(vec3(.034), diffuseColor.rgb, conductor);
  material.diffuseColor *= 1.-conductor;
`

const reflection = /* glsl */ `
  // Analytic, roughness-filtered sky, snow and warm interior. The horizon
  // test uses the unperturbed surface to stop light leaking under bevels.
  float nv = saturate(dot(normal,geometryViewDir));
  vec3 reflected = reflect(-geometryViewDir,normal);
  vec3 r = inverseTransformDirection(reflected,viewMatrix);
  float width = .06+.54*rough*rough;
  float sky = smoothstep(-width,width,r.y);
  vec3 radiance = mix(vec3(.45,.52,.71),vec3(.18,.37,.78),sky);
  radiance *= mix(vec3(.15,.24,.48),vec3(1.),daylight);
  float strip = 1.-smoothstep(.0,width+.1,abs(r.y-.13));
  radiance += vec3(1.,.55,.17)*strip*(1.41-.68*rough);
  #ifdef HAS_WORKSHOP
    // Parallax-correct the engine bay. Project the reflected direction
    // onto the room's box and look up that point from the probe centre.
    if (conductor > .05 && timber.x> -3.3 && timber.z< -3.64 && timber.y<4.5) {
      vec3 wall = mix(vec3(-3.4,.0,-11.1),vec3(15.4,4.63,-3.52),step(vec3(0.),r));
      vec3 hit = (wall-timber)/(r+mix(vec3(-.0001),vec3(.0001),step(vec3(0.),r)));
      vec3 at = timber + r*max(0.,min(hit.x,min(hit.y,hit.z)));
      vec3 ray = normalize(at-vec3(7.3,2.22,-6.16));
      radiance = mix(radiance,1.42*interior(ray,rough,daylight,lamps),.95);
    }
  #endif
  float visibility = saturate(pow(nv+occlusion,exp2(-16.*rough-1.))-1.+occlusion);
  float horizon = saturate(1.+dot(reflected,nonPerturbedNormal));
  vec3 envF = f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.);
  vec3 spec = radiance*envF*(visibility*horizon*horizon*mix(.32,1.,conductor)) + reflectedLight.directSpecular;
  outgoingLight += spec/(1.+.49*spec);
  #include <opaque_fragment>
`

export function finishSurface(shader: T.WebGLProgramParametersWithUniforms, probe?: T.Texture) {
  if (probe) {
    shader.uniforms.workshopProbe = { value: probe }
    shader.fragmentShader = '#define HAS_WORKSHOP\n' + workshopProbe + shader.fragmentShader
  }
  shader.vertexShader =
    'attribute vec4 _surface; varying vec3 finish;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nfinish=_surface.rgb;',
    )
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      // A shallow, object-locked hammered/woven finish. Keep the
      // unperturbed normal for the horizon test below.
      vec3 relief=mat3(viewMatrix)*vec3(ink.g, ink.b, ink.r);
      normal=normalize(normal+relief*(.087-.033*finish.b));
    `,
    )
    .replace('#include <lights_lambert_pars_fragment>', response)
    .replace('#include <lights_lambert_fragment>', setup)
    .replace('#include <opaque_fragment>', reflection)
}
