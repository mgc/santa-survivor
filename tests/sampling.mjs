// Animation frame intervals measured on the client under test.
export function frames(page, ms) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        let begin = 0,
          last = 0
        const values = []
        function frame(t) {
          if (!begin) begin = t
          if (last) values.push(t - last)
          last = t
          if (t - begin < ms) return requestAnimationFrame(frame)
          const ordered = [...values].sort((a, b) => a - b)
          const pct = (q) => Number(ordered[Math.ceil(ordered.length * q) - 1].toFixed(2))
          resolve({
            visible: !document.hidden,
            ms: +(t - begin).toFixed(1),
            count: values.length,
            meanFps: +((1000 * values.length) / (t - begin)).toFixed(2),
            median: pct(0.5),
            p95: pct(0.95),
            p99: pct(0.99),
            worst: pct(1),
            over25: values.filter((x) => x > 25).length,
            over50: values.filter((x) => x > 50).length,
            intervals: values.map((x) => +x.toFixed(2)),
          })
        }
        requestAnimationFrame(frame)
      }),
    ms,
  )
}

// Only requested on long playthroughs. Take like-for-like samples in
// the yard, before beginning work each morning and just after a replay.
// Collect in Chromium to exclude garbage that varies with sweep timing.
// Heap usage does not include all graphics allocations or process memory.
export async function retained(crew, report, when) {
  if (process.env.PROFILE_CLIENTS !== '1') return
  const views = await Promise.all(
    crew.map(async ({ page, ctx, p }) => {
      const client = await ctx.newCDPSession(page)
      try {
        const { usedSize: before } = await client.send('Runtime.getHeapUsage')
        await client.send('HeapProfiler.collectGarbage')
        const { usedSize, backingStorageSize } = await client.send('Runtime.getHeapUsage')
        const { documents, nodes, jsEventListeners } = await client.send('Memory.getDOMCounters')
        return {
          name: p.name,
          before,
          usedSize,
          backingStorageSize,
          documents,
          nodes,
          jsEventListeners,
        }
      } finally {
        await client.detach()
      }
    }),
  )
  const log = (report.retained ??= [])
  log.push({ when, day: crew[0].s.day, views })
}
