import * as T from 'three'
import { cabinOffset } from './game/outpost.ts'
import { valley } from './game/terrain.ts'
import { turbulence } from './noise.ts'

// Smoke and sparks from the cabin stove share one batch. Rise fastest
// in the hot column, drift downwind as the exhaust cools and
// disperse each parcel before recycling it at the lip. The geometry never
// changes and the curl field already belongs to the weather system.
export function cabinSmoke(scene: T.Scene, daylight: { value: number }) {
  const quad = new T.PlaneGeometry(1, 1)
  const geometry = new T.InstancedBufferGeometry()
  geometry.setIndex(quad.index)
  geometry.setAttribute('position', quad.getAttribute('position'))
  geometry.instanceCount = 24
  const time = { value: 0 },
    gust = { value: 0 }
  const plume = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        haze: { value: turbulence },
        crossWind: { value: valley.snow.wind },
        daylight,
        time,
        gust,
      },
      vertexShader: `
      uniform float daylight,time,gust,crossWind;
      varying vec2 disc,uvFlow;
      varying vec4 tint;
      varying float ember;
      #include <fog_pars_vertex>
      void main(){
        bool spark=gl_InstanceID>=18;
        float i=float(gl_InstanceID);
        float birth=i*(spark?1./6.:1./18.);
        float rate=spark?.442:.156;
        float a=fract(time*rate+birth);
        float sway=i*5.124+a*5.;
        float orbit=a*(.067+.353*a);
        float wind=(3.28+4.44*gust)*a*a;
        vec3 origin=vec3(${-14.13 + cabinOffset},7.99,-7.878);
        float height=(1.23*a-.23*a*a)*5.69;
        vec3 p=origin+vec3(wind+orbit*sin(sway),height,crossWind*wind+orbit*cos(sway));
        vec4 mvPosition=modelViewMatrix*vec4(p,1.);
        float extent=.863+2.83*a;
        disc=position.xy*2.;
        float angle=sway*.84;
        vec2 heading=vec2(cos(angle),sin(angle));
        uvFlow=mat2(heading.x,heading.y,-heading.y,heading.x)*position.xy*.63+vec2(i*.374,a*.364);
        float opacity=smoothstep(0.,.064,a)*(1.-smoothstep(.235,1.,a));
        vec3 vapor=mix(vec3(.139,.178,.294),vec3(.926,.737,.603),daylight);
        vapor+=vec3(.476,.147,.04)*(1.-daylight)*exp(-a*6.);
        tint=vec4(vapor,.56*opacity);
        ember=spark?1.:0.;
        if(spark){
          mvPosition.xy+=vec2(.32*sin(sway),.074*cos(sway));
          extent=.045+.075*(1.-a);
          tint=vec4(1.53,.45,.051,opacity*(.84-.57*daylight));
        }
        mvPosition.xy+=position.xy*extent;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
      fragmentShader: `
      uniform sampler2D haze;
      varying vec2 disc,uvFlow;
      varying vec4 tint;
      varying float ember;
      #include <fog_pars_fragment>
      void main(){
        float r=dot(disc,disc);
        float roll=texture2D(haze,uvFlow).r-.5;
        float fine=texture2D(haze,uvFlow*2.17).r-.5;
        float vapor=smoothstep(.0,.932,1.-r*1.21+1.29*roll+.44*fine);
        vapor*=1.-smoothstep(.6,1.,r);
        vec4 smoke=vec4(tint.rgb*(1.+.254*roll-.141*disc.x),vapor*tint.a);
        gl_FragColor=mix(smoke,vec4(tint.rgb,tint.a*exp(-5.*r)),ember);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    }),
  )
  plume.frustumCulled = false
  scene.add(plume)
  return (seconds: number, storm: number, cabin: boolean) => {
    time.value = seconds
    gust.value = storm
    plume.visible = cabin
  }
}
