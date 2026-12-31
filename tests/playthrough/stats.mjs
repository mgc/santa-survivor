const round = (x) => +x.toFixed(3)
export const diff = (arr) => arr.slice(1).map((v, i) => v - arr[i])
export const mean = (v) => round(v.reduce((a, b) => a + b, 0) / v.length)
export function stats(values) {
  if (!values.length) return
  const ordered = values.toSorted((a, b) => a - b)
  const pct = (p) => round(ordered[Math.ceil(ordered.length * p) - 1])
  return {
    n: values.length,
    mean: mean(values),
    p50: pct(0.5),
    p95: pct(0.95),
    p99: pct(0.99),
    max: pct(1),
  }
}
export function analyze({ frames, snapshots, segments }) {
  const out = {}
  for (const [name, { start, end, bytes, down, up, host, packets }] of Object.entries(segments)) {
    const inside = ({ at }) => at >= start && at < end
    const f = frames.filter(inside)
    const s = snapshots.filter(inside)
    if (f.length < 2 || s.length < 2) throw Error('Too short: ' + name)
    // Consecutive rAF timestamps count frame intervals. The callback
    // duration is wall time on the page, excluding the simulation worker.
    const gaps = diff(f.map((v) => v.t))
    const ticks = diff(s.map((v) => v.at))
    // fireAt remains set after the shot, including across segment boundaries.
    const previousFire = snapshots.findLast((v) => v.at < start)?.fire
    out[name] = {
      seconds: round((end - start) / 1000),
      fps: round(((f.length - 1) * 1000) / (f.at(-1).t - f[0].t)),
      interval: stats(gaps),
      over25: gaps.filter((x) => x > 25).length,
      over50: gaps.filter((x) => x > 50.01).length,
      cpu: stats(f.map((v) => v.cpu)),
      gpu: stats(f.map((v) => v.gpu).filter((x) => x !== undefined)),
      hz: round(((s.length - 1) * 1000) / (s.at(-1).at - s[0].at)),
      delivery: stats(ticks),
      tick: stats(diff(s.map((v) => v.now))),
      clientUpKBs: round(up / (end - start)),
      hostUpKBs: round(host / (end - start)),
      messages: round((1000 * packets) / (end - start)),
      relayInKBs: round(bytes / (end - start)),
      clientInKBs: round(down / (end - start)),
      crew: Math.min(...s.map((v) => v.crew)),
      moving: mean(s.map((v) => v.moving)),
      enemies: stats(s.map((v) => v.enemies)),
      minions: stats(s.map((v) => v.minions).filter(Number.isFinite)),
      draws: stats(f.map((v) => v.draws).filter(Number.isFinite)),
      triangles: stats(f.map((v) => v.triangles).filter(Number.isFinite)),
      minStanding: Math.min(...s.map((v) => v.alive)),
      bodies: Math.max(...s.map((v) => v.corpses)),
      peakFlashes: Math.max(...s.map((v) => v.flashes)),
      ...(name.startsWith('fen') && { wisps: stats(s.map((v) => v.wisps)) }),
      ...(['tow', 'horse'].includes(name) && {
        speed: stats(s.map((v) => v.speed)),
        turn: stats(s.map((v) => Math.abs(v.turn))),
        ...(name === 'tow' && {
          pace: stats(s.map((v) => v.pace)),
          rope: stats(s.map((v) => v.rope)),
        }),
        travel: round(Math.hypot(s.at(-1).x - s[0].x, s.at(-1).z - s[0].z)),
      }),
      ...(s[0].santa && {
        revives: new Set(s.flatMap((v) => v.revives)).size,
        arrows: stats(s.map((v) => v.arrows)),
        attacking: mean(s.map((v) => v.fired)),
      }),
      santa: [s[0].santa, s.at(-1).santa],
      shots: new Set(s.map((v) => v.fire).filter((t) => t && t !== previousFire)).size,
    }
  }
  return out
}

export function transitions({ frames, snapshots, resultAt, days = 5 }) {
  const rows = {}
  for (const [name, phase, day] of [
    ['opening', 'working', 1],
    ['night', 'tally', 1],
    ['upgrades', 'snowflake', 1],
    ['dawn', 'working', 2],
    ['lastBell', 'tally', days],
    ['siege', 'siege', days],
    ['freedom', 'freedom', days],
    ['score', 'freedom', days],
    ['defeat', 'defeat', days],
  ]) {
    const first = snapshots.find((v) => v.phase === phase && v.day === day)
    if (!first) continue
    const t = name === 'score' ? resultAt : first.at
    if (t === undefined) continue
    const subset = frames.filter((v) => v.at >= t - 100 && v.at < t + 1500)
    if (subset.length < 2) continue
    const gaps = diff(subset.map((v) => v.t))
    const worst = Math.max(...gaps),
      i = gaps.indexOf(worst)
    // A stalled compositor can stop animation callbacks while the page
    // continues to process worker messages at the usual rate.
    const from = subset[i].at
    const to = subset[i + 1].at
    const received = snapshots.filter((v) => v.at >= from && v.at < to)
    rows[name] = {
      at: round(t),
      wallGap: round(to - from),
      snapshots: received.length,
      maxDelivery: stats(diff(received.map((v) => v.at)))?.max,
      worst: round(worst),
      before: round(subset[i].cpu),
      after: round(subset[i + 1].cpu),
      peak: round(Math.max(...subset.map((v) => v.cpu))),
      offset: round(subset[i + 1].at - t),
      over25: gaps.filter((x) => x > 25).length,
    }
  }
  return rows
}
