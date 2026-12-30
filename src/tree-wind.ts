import type * as T from 'three'
import type { Models } from './models.ts'

// A slow travelling gust bends the leader. Boughs then swing across
// their axes and lift into the wind. Only the light, exposed sprays
// ripple independently of the snow and cone stems on each bough.
// All wave frequencies are integers so the short clock wraps cleanly.
export const gust = /* glsl */ `
  uniform vec2 breeze;
  const vec2 downwind = vec2(.98744, .15799);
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

// In tree space the maximum displacement is bounded by .198 m of
// shared bend, .19 m of limb motion and .032 m of spray flutter.
export const windPadding = 0.43

export function bendTree(
  shader: T.WebGLProgramParametersWithUniforms,
  breeze: Models['breeze'],
  tied: boolean,
  shadow = false,
) {
  shader.uniforms.breeze = breeze
  shader.vertexShader =
    gust +
    (tied ? '' : 'attribute vec4 _wind;\n') +
    shader.vertexShader.replace(
      '#include <morphtarget_vertex>',
      `
      #include <morphtarget_vertex>
      if (treeD<42.) {
        #ifdef USE_INSTANCING
          mat4 trunk=instanceMatrix;
          float upright=1.;
        #else
          mat4 trunk=modelMatrix;
          // Ease the wind out as a felled tree settles on the ground.
          float upright=smoothstep(.12,.95,trunk[1].y*inversesqrt(.0001+dot(trunk[1].xyz,trunk[1].xyz)));
        #endif
        vec2 axis=normalize(trunk[0].xz+vec2(.00001,0.));
        vec2 wind=vec2(dot(axis,downwind),dot(axis,vec2(downwind.y,-downwind.x)));
        float lag=dot(trunk[3].xz,downwind)*.17;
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
