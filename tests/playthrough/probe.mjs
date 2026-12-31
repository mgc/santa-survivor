// Installed before the game loads. Keep samples on the measured page until
// the end of the run. No canvas readbacks, screenshots or full-world polling.
export function probe({ relay, gpu, ice, draws }) {
  const frames = []
  const snapshots = []
  const queries = []
  // The score board can wait for a first rendered frame. Record the actual
  // reveal rather than inferring it from the worker's end-of-game clock.
  let resultAt
  addEventListener('DOMContentLoaded', () => {
    const outcome = document.querySelector('#outcome')
    const reveal = new MutationObserver(() => {
      if (outcome.hidden) return
      resultAt = performance.now()
      reveal.disconnect()
    })
    reveal.observe(outcome, { attributeFilter: ['hidden'] })
  })
  let gl, ext, id, corpses, flashes, patches
  // Optional draw accounting. Keep it out of the uninstrumented timings.
  if (draws) {
    const proto = WebGL2RenderingContext.prototype
    for (const [name, count, instances] of [
      ['drawElements', 1],
      ['drawArrays', 2],
      ['drawElementsInstanced', 1, 4],
      ['drawArraysInstanced', 2, 3],
    ]) {
      const draw = proto[name]
      proto[name] = function (...args) {
        const row = frames.at(-1)
        if (row && this.canvas.id === 'yard') {
          row.draws = (row.draws ?? 0) + 1
          if (args[0] === this.TRIANGLES)
            row.triangles =
              (row.triangles ?? 0) +
              (args[count] * (instances === undefined ? 1 : args[instances])) / 3
        }
        return draw.apply(this, args)
      }
    }
  }
  const raf = requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (fn) =>
    raf((t) => {
      const last = frames.at(-1)
      const row = last?.t === t ? last : { t, at: performance.now(), cpu: 0 }
      if (row !== last) frames.push(row)
      let query
      if (gpu && id && row !== last) {
        if (!gl) {
          gl = document.querySelector('#yard').getContext('webgl2')
          ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
          if (!ext) throw Error('Missing WebGL timer queries')
        }
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('Disjoint timer')
        while (
          queries.length &&
          gl.getQueryParameter(queries[0].query, gl.QUERY_RESULT_AVAILABLE)
        ) {
          const item = queries.shift()
          item.row.gpu = gl.getQueryParameter(item.query, gl.QUERY_RESULT) / 1e6
          gl.deleteQuery(item.query)
        }
        query = gl.createQuery()
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
      }
      const t0 = performance.now()
      fn(t)
      row.cpu += performance.now() - t0
      if (query) {
        gl.endQuery(ext.TIME_ELAPSED_EXT)
        queries.push({ query, row })
      }
    })

  window.Worker = class extends Worker {
    constructor(url, options) {
      super(url, options)
      if (options?.name === 'difficulty-forecast') return
      this.addEventListener('message', ({ data: { type, data: s } }) => {
        if (type === 'join') id = s.sessionId
        if (type !== 'snap') {
          if (type === 'join' || type === 'error' || type === 'drop')
            window.notice(JSON.stringify({ type, data: s }))
          return
        }
        const at = performance.now()
        const crew = Object.values(s.players).filter((p) => p.connected)
        const me = s.players[id]
        const boss = s.enemies.find((e) => e.kind === 'santa')
        corpses = s.corpses ?? corpses
        flashes = s.flashes ?? flashes
        patches = s.patches ?? patches
        const m = s.horse?.motion
        const v = s.sleds.find((v) => v.hitched)
        snapshots.push({
          ...(v && { rope: Math.hypot(m.x - v.x, m.z - v.z) }),
          ...(me.horse && {
            seat: me.horse,
            saddle: s.horse.riders.length,
            speed: Math.hypot(m.vx, m.vz),
            turn: m.turnRate,
            riders: v?.riders.length,
            wood: v?.cargo[0]?.items?.length,
            pace: v && Math.hypot(v.vx, v.vz),
            carried: v?.riders.filter(
              (id) =>
                s.players[id].sled === v.id &&
                Math.hypot(s.players[id].x - v.x, s.players[id].z - v.z) < 0.8,
            ).length,
          }),
          ...(ice && {
            ice: patches.ice3,
            shards: s.dropped.filter((d) => d.source === 'ice3').length,
          }),
          wisps: s.dusk
            ? Object.keys(patches).filter((k) => k.startsWith('wisp') && patches[k]).length
            : 0,
          fired: crew.filter((p) => p.fireAt && s.now - p.fireAt < 2000).length,
          revives: flashes.filter((f) => f.kind === 'revive').map((f) => f.id),
          arrows: Object.keys(s.arrows).length,
          at,
          now: s.now,
          phase: s.phase,
          day: s.day,
          dusk: s.dusk,
          crew: crew.length,
          dayCrew: s.dayCrew,
          hp: me.hp,
          x: me.x,
          z: me.z,
          fire: me.fireAt,
          enemies: s.enemies.length,
          minions: s.enemies.filter((e) => e.kind === 'minion' && e.hp > 0).length,
          corpses: corpses.length,
          flashes: flashes.length,
          moving: crew.filter((p) => Math.hypot(p.vx, p.vz) > 1).length,
          alive: crew.filter((p) => p.hp > 0).length,
          santa: boss?.hp,
          maxHp: boss?.maxHp,
          attack: boss?.attack,
          tell: boss?.attackAt,
          near: boss && Math.hypot(me.x - boss.x, me.z - boss.z),
        })
        // Only the local controls need to reach the keyboard driver.
        window.notice(
          JSON.stringify({
            type: 'snap',
            data: {
              phase: s.phase,
              difficulty: s.difficulty,
              day: s.day,
              round: s.round,
              now: s.now,
              players: { [id]: me },
            },
          }),
        )
      })
    }
    postMessage(m, ...args) {
      super.postMessage(m?.url && 'practice' in m ? { ...m, url: relay } : m, ...args)
    }
  }
  window.results = () => ({
    timeOrigin: performance.timeOrigin,
    frames,
    snapshots,
    resultAt,
    wispDraws: window.wispDraws,
    visible: !document.hidden,
  })
}
