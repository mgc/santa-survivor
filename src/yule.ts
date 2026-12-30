import { treeMaterial, solidFirst } from './scenery-lod.ts'
import { garland, treeScale } from './tree-wire.ts'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { tree } from './game/yard.ts'
import { glow, type Models } from './models.ts'

// One draw carries the whole string, including the dark end. A delivery
// moves the boundary along the existing wire. The surface reflects the
// sky above it and the snow below, even when the filament is off.
function treeBulbs(m: Models, bulbs: T.Vector3[], pool: T.PointLight) {
  const paint = new T.MeshLambertMaterial({ color: 0xd47622 })
  const { bulbs: active, glass } = m
  const phase = { value: 0 }
  // The hand-painted tree and its snow caps receive spill from up to
  // two visible bulbs per vertex. Trace visibility in the resting
  // pose at build time. The slight motion of the tips carries it along.
  const boughs = m.painted.clone()
  boughs.onBeforeCompile = (shader, renderer) => {
    m.painted.onBeforeCompile(shader, renderer)
    shader.uniforms.activeBulbs = active
    shader.uniforms.glass = { value: glass }
    shader.vertexShader =
      'attribute vec4 _bulbs; uniform float activeBulbs; varying float spill;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec2 sources=step(_bulbs.xz*255.-.5,vec2(activeBulbs));
        spill=dot(sources,_bulbs.yw);
      `,
      )
    shader.fragmentShader =
      'uniform vec3 glass;varying float spill;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec3 warmth=glass*vec3(1.,.565,.137);
        vec3 glow=warmth*spill*(.58+.46*(1.-daylight))*(diffuseColor.rgb*2.61+.186);
        outgoingLight+=glow/(1.+.451*glow.r);
        #include <opaque_fragment>
      `,
      )
  }
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.activeBulbs = active
    shader.uniforms.glass = { value: glass }
    shader.uniforms.daylight = m.daylight
    shader.vertexShader =
      'uniform float activeBulbs; varying float onWire;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        onWire=step(float(gl_InstanceID)+.5,activeBulbs);
        transformed*=mix(.84,1.,onWire);
      `,
      )
    shader.fragmentShader =
      'uniform float daylight; uniform vec3 glass; varying float onWire;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec3 mirror=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
        float fresnel=1.-saturate(dot(geometryViewDir,normal));
        float cold=smoothstep(.04,.42,mirror.y);
        vec3 room=mix(vec3(1.,.74,.426),vec3(.47,.63,1.),cold);
        float band=1.-smoothstep(.01,.237,abs(mirror.y-.28));
        float glint=max(0.,dot(normal,normalize(vec3(-.43,.63,.8))));
        vec3 reflected=room*(.15+band*.51+fresnel*fresnel*.54+1.65*pow(glint,21.));
        vec3 copper=outgoingLight*.49+reflected*vec3(.718,.381,.154)*(.6+.4*daylight);
        vec3 lit=glass*(1.46-.84*fresnel)+reflected*.32;
        outgoingLight=mix(copper,lit,onWire);
        #include <opaque_fragment>
      `,
      )
  }
  const beads = new T.InstancedMesh(
    new T.SphereGeometry(0.084, 7, 6),
    m.canopy(paint, 'fir'),
    bulbs.length,
  )
  const transform = new T.Matrix4()
  bulbs.forEach((p, i) => beads.setMatrixAt(i, transform.makeTranslation(p)))
  const haze = new T.PointsMaterial({
    size: 1.05,
    blending: T.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  })
  haze.onBeforeCompile = (shader) => {
    shader.uniforms.phase = phase
    shader.vertexShader =
      'uniform float phase;varying float pulse;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        // Keep each glint on the skin of the glass.
        mvPosition.xyz-=normalize(mvPosition.xyz)*.072;
        gl_Position=projectionMatrix*mvPosition;
        pulse=.881+.215*sin(phase+dot(position,vec3(4.,7.,11.)));
      `,
      )
    shader.fragmentShader =
      'varying float pulse;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec2 p=abs(gl_PointCoord*2.-1.);
        float r=dot(p,p);
        float falloff=max(0.,1.-r);
        float streak=max(0.,1.-min(p.x,p.y)*8.);
        diffuseColor.a*=pulse*falloff*falloff*(1./(1.+15.*r)+.192*streak*streak);
      `,
      )
  }
  const lights = new T.BufferGeometry().setFromPoints(bulbs)
  const glints = new T.Points(lights, m.canopy(haze, 'fir'))
  return {
    boughs,
    beads,
    glints,
    update(win: boolean, ratio: number, now: number, assault: boolean) {
      active.value = Math.round(bulbs.length * (assault || win ? 1 : 0.158 + 0.842 * ratio))
      lights.setDrawRange(0, active.value)
      phase.value = (now * 0.0037) % (2 * Math.PI)
      glass.setHex(assault ? 0xff3411 : win ? 0xffed9f : 0xffce5d)
      pool.color.setHex(assault ? 0xff3411 : 0xffae27)
      pool.intensity = (active.value / bulbs.length) * (assault ? 21 : 15.7)
      glints.material.opacity = (win ? 1.45 : 1.031) * (1.24 - 0.42 * m.daylight.value)
      glints.material.color.setHex(assault ? 0xff3818 : 0xff901c)
    },
  }
}

export function yule(scene: T.Scene, m: Models) {
  const root = new T.Group()
  root.position.set(tree.x, 0, tree.z)
  root.scale.setScalar(treeScale)
  scene.add(root)
  const cord = m.canopy(new T.MeshLambertMaterial({ color: 0x573e25 }), 'fir')
  const { bulbs, wire } = garland()
  const strands = wire.map(
    (pts) => new T.TubeGeometry(new T.CatmullRomCurve3(pts), 94, 0.021, 4, false),
  )
  const wireMesh = new T.Mesh(mergeGeometries(strands), cord)
  root.add(wireMesh)
  // Keep the pool in world space even when the foreground boughs cut away.
  const pool = new T.PointLight(0xffae27, 0, 10, 1.45)
  pool.position.set(tree.x, 3.33, tree.z + 1.1)
  scene.add(pool)
  const garlandLights = treeBulbs(m, bulbs, pool)
  const leaves = treeMaterial(
    m.canopy(garlandLights.boughs, 'bough'),
    undefined,
    undefined,
    m,
    true,
  )
  const pine = m.make('Yule', root, 0, 0, 0, 1, leaves)
  pine.geometry = solidFirst(pine.geometry)
  root.add(garlandLights.beads, garlandLights.glints)
  const star = new T.Group()
  star.position.y = 8.84
  const outline: T.Vector3[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.352 : 0.855,
      t = (i * Math.PI) / 5
    outline.push(new T.Vector3(r * Math.sin(t), r * Math.cos(t), 0))
  }
  const edge = new T.MeshBasicMaterial({ color: 0xffc354 })
  const rod = new T.Object3D()
  const rods = new T.InstancedMesh(
    new T.CylinderGeometry(0.052, 0.052, outline[0].distanceTo(outline[1]) + 0.044, 8),
    edge,
    outline.length,
  )
  star.add(rods)
  const geom = new T.BufferGeometry(),
    v: number[] = [],
    colors: number[] = []
  for (let i = 0; i < 10; i++) {
    const a = outline[i],
      b = outline[(i + 1) % 10]
    rod.position.copy(a).lerp(b, 0.5)
    rod.rotation.z = -Math.atan2(a.x - b.x, a.y - b.y)
    rod.updateMatrix()
    rods.setMatrixAt(i, rod.matrix)
    v.push(0, 0, 0.26, a.x, a.y, 0, b.x, b.y, 0)
    const tint = new T.Color(i % 2 === 0 ? 0xffae24 : 0xffe661)
    colors.push(1, 0.932, 0.476, tint.r, tint.g, tint.b, tint.r, tint.g, tint.b)
  }
  geom.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const core = new T.Mesh(
    geom,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false }),
  )
  const light = glow(star, 0, 0, -0.26, 6.23, 0xff9b18, 0.71)
  star.add(core)
  root.add(star)
  const look = new T.Vector3()
  const update = (camera: T.Camera, win: boolean, ratio: number, now: number, assault: boolean) => {
    camera.getWorldDirection(look)
    star.rotation.y = Math.atan2(-look.x, -look.z)
    star.rotation.z = win ? 0.054 * Math.sin(now * 0.0026) : 0
    star.scale.setScalar(1 + Number(win) * 0.241)
    core.visible = light.visible = win || assault
    core.material.color.setHex(assault ? 0xff4732 : 0xffffff)
    edge.color.setHex(assault ? 0xff371f : win ? 0xffbd37 : 0xffcc6b)
    light.material.color.setHex(assault ? 0xfb321e : 0xffa717)
    light.material.opacity = 0.78 + 0.23 * Math.sin(now * 0.0041)
    garlandLights.update(win, ratio, now, assault)
  }
  // The glow points still mark delivery progress without 195 solid bulbs.
  update.light = pool
  update.setLow = (low: boolean) => {
    wireMesh.visible = garlandLights.beads.visible = !low
  }
  return update
}
