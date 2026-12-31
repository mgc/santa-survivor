import * as T from 'three'
import type { ValleyShadows } from './valley-shadows.ts'
import { valley } from './game/terrain.ts'

// For meshes that never receive shadows, omit the varyings, light-space
// transforms and filters even when other objects use the shadow map.
export function omitShadows(s: T.WebGLProgramParametersWithUniforms) {
  s.vertexShader = '#undef USE_SHADOWMAP\n' + s.vertexShader
  s.fragmentShader = '#undef USE_SHADOWMAP\n' + s.fragmentShader
}

export function winterWind() {
  return new T.Vector2(1, valley.snow.wind).normalize()
}

export function winterSun() {
  return new T.Vector3().fromArray(valley.sun)
}

// Approximate single scattering in the low sun's direction. Use the same
// angular lobe across snow, impostors and painted meshes, in display space
// alongside Three's exponential fog. No second scene render or history.
export function winterAir(shader: T.WebGLProgramParametersWithUniforms) {
  shader.uniforms.skySun = { value: winterSun() }
  shader.fragmentShader =
    'uniform vec3 skySun;\n' +
    shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `
    #include <fog_fragment>
    #ifdef FOG_EXP2
      vec3 sunRay = mat3(viewMatrix) * normalize(skySun);
      float cosSun = max(0., dot(-geometryViewDir, sunRay));
      float clearDay = daylight*(1.-smoothstep(.013,.028,fogDensity));
      float forwardScatter = cosSun*cosSun;
      forwardScatter *= forwardScatter*forwardScatter;
      vec3 sunset = mix(vec3(1.,.341,.111),vec3(1.,.63,.293),daylight);
      float skyLight = forwardScatter*clearDay;
      float distanceFog = smoothstep(9.,87.,vFogDepth);
      float lowSun = smoothstep(4.,32.,vFogDepth);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, sunset+vec3(.31),
        skyLight*(.14*lowSun+.29*distanceFog));
    #endif
  `,
    )
}

// Combine neighboring texels with hardware depth comparisons. A 3×3
// kernel [1 1.5 1] on both axes straddles up to four texel centers per
// axis at fractional coordinates. Four linear reads cover the 4×4 set.
// The kernel follows the receiver in light space as the camera pans.
const filtered = T.ShaderChunk.shadowmap_pars_fragment.replace(
  /vec2 radius = shadowRadius \* texelSize;[\s\S]*?\) \* 0\.2;/,
  `vec2 texel = shadowCoord.xy * shadowMapSize - .5;
   vec2 f = fract(texel);
   vec2 origin = texel - f + .5;
   vec2 a = 2.5 - 1.5*f, b = 1.+1.5*f;
   vec2 l = (origin-(1.-f)/a)*texelSize;
   vec2 r = (origin+1.+f/b)*texelSize;
   float depth = shadowCoord.z;
   shadow = (
     a.y * (a.x * texture(shadowMap, vec3(l,depth))
          + b.x * texture(shadowMap, vec3(r.x,l.y,depth)))
   + b.y * (a.x * texture(shadowMap, vec3(l.x,r.y,depth))
          + b.x * texture(shadowMap, vec3(r,depth)))
   ) / 12.25;`,
)
// Both Lambert and the metallic finish vanish behind the terminator.
const visible = T.ShaderChunk.lights_fragment_begin
  .replace(
    'directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap',
    'directLight.visible && receiveShadow && dot(geometryNormal,directLight.direction)>0. ) ? getShadow( directionalShadowMap',
  )
  // The mill, tree and coal have small, finite pools of light. Outside
  // their reach Three's attenuation is exactly zero. Skip the power,
  // normalization and BRDF there, and the whole loop body for a dark lamp.
  .replace(
    /getPointLightInfo\([^;]+;[\s\S]*?RE_Direct\([^;]+;/,
    `if (pointLight.color != vec3(0.)) {
      vec3 delta = pointLight.position - geometryPosition;
      if (pointLight.distance <= 0. || dot(delta, delta) < pointLight.distance * pointLight.distance) {
        $&
      }
    }`,
  )
// Reuse the interpolated, normal-biased light coordinate. The two views
// have parallel axes and differ only in their origins and scale.
const combined = /* glsl */ `
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform highp sampler2DShadow valleyMap;
  uniform mat4 liveToMap;
  uniform bool inValley;
  float winterShadow(sampler2DShadow live, vec2 size, float power, float bias,
                     float radius, vec4 coord) {
    // Share the four live depth reads between the yard and other views.
    float fade=1., still=1.;
    if (inValley) {
      vec4 fixedCoord=liveToMap*coord;
      still=getShadow(valleyMap,vec2(textureSize(valleyMap,0)),power,-.00017,1.,fixedCoord);
      vec2 edge=abs(coord.xy-.5);
      fade=1.-smoothstep(.415,.5,max(edge.x,edge.y));
      if(still<=0. || fade<=0.) return still;
    }
    return min(still,getShadow(live,size,power*fade,bias,radius,coord));
  }
#else
  #define winterShadow getShadow
#endif
`
export function winterShadows(shader: T.WebGLProgramParametersWithUniforms, cache?: ValleyShadows) {
  if (cache) {
    shader.uniforms.valleyMap = { value: cache.target.depthTexture }
    shader.uniforms.liveToMap = { value: cache.liveToMap }
    shader.uniforms.inValley = cache.active
  }
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <shadowmap_pars_fragment>', cache ? filtered + combined : filtered)
    .replace(
      '#include <lights_fragment_begin>',
      cache
        ? visible.replace('getShadow( directionalShadowMap', 'winterShadow( directionalShadowMap')
        : visible,
    )
}
