// Check the actual uniforms and instance count at the WebGL draw. Run
// separately from performance samples. No synchronous getUniform or readPixels.
export function checkWisps() {
  const proto = WebGL2RenderingContext.prototype
  const shaders = new WeakSet()
  const programs = new WeakMap()
  const uniforms = new WeakMap()
  const draws = (window.wispDraws = [])
  let current
  function wrap(key, inspect) {
    const fn = proto[key]
    proto[key] = function (...args) {
      const result = fn.apply(this, args)
      inspect(result, ...args)
      return result
    }
  }
  wrap('shaderSource', (_, shader, source) => {
    if (source.includes('vec4 wisp=fires[gl_InstanceID/')) shaders.add(shader)
  })
  wrap('attachShader', (_, program, shader) => {
    if (shaders.has(shader)) programs.set(program, {})
  })
  wrap('useProgram', (_, program) => (current = programs.get(program)))
  wrap('getUniformLocation', (location, program, key) => {
    if (location && programs.has(program)) uniforms.set(location, key)
  })
  wrap('uniformMatrix4fv', (_, location, transpose, data) => {
    if (current) current[uniforms.get(location)] = data.slice()
  })
  wrap('uniform4fv', (_, location, data) => {
    if (current && uniforms.get(location)?.startsWith('fires')) current.fires = data.slice()
  })
  function transform(m, [x, y, z, w]) {
    return [0, 1, 2, 3].map((i) => x * m[i] + y * m[4 + i] + z * m[8 + i] + w * m[12 + i])
  }
  wrap('drawElementsInstanced', (_, mode, count, type, offset, instances) => {
    if (!current?.fires) return
    const { viewMatrix, projectionMatrix, fires } = current
    let visible = 0,
      edge = 0
    for (let i = 0; i < instances / 225; i++) {
      const [x, y, z] = fires.slice(4 * i, 4 * i + 3)
      const eye = transform(viewMatrix, [x, y, z, 1])
      const [a, b, c, w] = transform(projectionMatrix, eye)
      if (w > 0 && Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) <= w && eye[2] < -2.3) visible++
      edge = Math.max(edge, Math.abs(a / w), Math.abs(b / w))
    }
    draws.push({ at: performance.now(), instances, visible, edge })
  })
}
