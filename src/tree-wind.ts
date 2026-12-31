import type * as T from 'three'
import type { Models } from './models.ts'
import { winterWind } from './air.ts'

// A slow travelling gust bends the leader. Boughs then swing across
// their axes and lift into the wind. Only the light, exposed sprays
// ripple independently of the snow and cone stems on each bough.
// All wave frequencies are integers so the short clock wraps cleanly.
export const gust = /* glsl */ `
  uniform vec2 breeze,downwind;
  float pressure(float lag) {
    return .5+.5*sin(2.*breeze.x-lag+.43*sin(breeze.x-.562*lag));
  }
  float force() {
    float speed=clamp(breeze.y/.041,0.,1.);
    return speed*(.245+.755*speed);
  }
  float leader(float load,float lag) {
    return .028+.148*load+.022*sin(3.*breeze.x-lag);
  }
`

// Use the same travelling wave on the full crown, the distant card
// and both shadow casters, even when a roll turns the prevailing wind.
export function treeWind(shader: T.WebGLProgramParametersWithUniforms, breeze: Models['breeze']) {
  shader.uniforms.breeze = breeze
  shader.uniforms.downwind = { value: winterWind() }
}

// In tree space the maximum displacement is bounded by .198 m of
// shared bend, .19 m of limb motion and .032 m of spray flutter.
export const windPadding = 0.43

// The uppermost icicle cluster is fused to a low fork of the birch.
// Keep the entire supporting face still, including its upper vertices.
export const grovePivot = 4.45
// The three orthogonal components of the bare crown are bounded by
// .198 m of downwind bow, .044 m across the wind and .054 m of lift.
export const grovePadding = 0.22

// Project a single world wind into each planting's local axes. A tree
// leaves its instance batch on the first cut. Ease the movement out
// as its model matrix tips from upright to horizontal.
const localWind = /* glsl */ `
  #ifdef USE_INSTANCING
    mat4 trunk=instanceMatrix;
    float upright=1.;
  #else
    mat4 trunk=modelMatrix;
    float upright=smoothstep(.12,.95,trunk[1].y*inversesqrt(.0001+dot(trunk[1].xyz,trunk[1].xyz)));
  #endif
  vec2 axis=normalize(trunk[0].xz+vec2(.00001,0.));
  vec2 wind=vec2(dot(axis,downwind),dot(axis,vec2(downwind.y,-downwind.x)));
  float lag=dot(trunk[3].xz,downwind)*.17;
`

// The bare trees have continuous, narrow forks. A smooth height and
// position field bends connected twigs, fruit and snow crust together.
// Leave the full-detail silhouette at rest before its distance fade.
export function bendGrove(shader: T.WebGLProgramParametersWithUniforms, breeze: Models['breeze']) {
  treeWind(shader, breeze)
  shader.vertexShader =
    gust +
    shader.vertexShader.replace(
      '#include <morphtarget_vertex>',
      `
      #include <morphtarget_vertex>
      if (position.y>${grovePivot} && treeD<35.) {
        ${localWind}
        float weight=smoothstep(${grovePivot},6.78,position.y)*upright*force();
        weight*=1.-smoothstep(22.,35.,treeD);
        float shake=sin(6.*breeze.x-lag-dot(position.xz,vec2(1.27,.72)));
        vec2 bow=wind*leader(pressure(lag),lag)+vec2(-wind.y,wind.x)*(.044*shake);
        transformed+=weight*vec3(bow.x,.054*shake,bow.y);
      }`,
    )
}

export function bendTree(
  shader: T.WebGLProgramParametersWithUniforms,
  breeze: Models['breeze'],
  tied: boolean,
  shadow = false,
) {
  treeWind(shader, breeze)
  shader.vertexShader =
    gust +
    (tied ? '' : 'attribute vec4 _wind;\n') +
    shader.vertexShader.replace(
      '#include <morphtarget_vertex>',
      `
      #include <morphtarget_vertex>
      if (treeD<42.) {
        ${localWind}
        float load=pressure(lag);
        ${
          tied
            ? `
        // The workshop fir has a string of lights pegged to the wood.
        // Its existing cutaway anchors identify the short, free ends.
        vec2 tip=(vec2(_tip.x,1.-_tip.y)-.5)*10.;
        float radius=length(tip);
        vec2 arm=tip/max(.1,radius);
        float bend=.18*smoothstep(.42,.98,dot(position.xz,arm)/max(.1,radius));
        float height=0.;`
            : `
        // The generator bakes one axis and hinge height per limb. All
        // vertices, including the shadow, share a continuous flex weight.
        vec2 arm=2.*_wind.rg-1.;
        float bend=_wind.b;
        float height=_wind.a;`
        }
        float phase=1.83*lag+dot(arm,vec2(3.11,2.43))+height*9.2;
        float swing=sin(7.*breeze.x-phase);
        vec2 across=vec2(arm.y,-arm.x);
        vec3 shift;
        shift.xz=wind*(height*leader(load,lag));
        shift.xz+=across*(dot(across,wind)*bend*(.046+.056*load+.044*swing));
        shift.y=bend*(dot(arm,wind)*(.018+.041*load)+.055*swing);
        ${
          shadow && !tied
            ? ''
            : `
        if (uv.x>0. && uv.y>.5) {
          float ripple=.031*sin(16.*breeze.x-2.*phase-dot(position,vec3(2.6,3.1,1.5)));
          shift+=ripple*vec3(wind.x*.56,.82,wind.y*.56);
        }`
        }
        transformed+=shift*(force()*upright*(1.-smoothstep(26.,42.,treeD)));
      }`,
    )
}
