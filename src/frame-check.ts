import type { WebGLRenderer } from 'three'
import { tune } from './game/rules.ts'
import type { GraphicsControl } from './graphics.ts'

// Only the opt-in /check/ build calls this. Measurements stay in the tab.
// Both passes use the actual game renderer.
export function frameCheck(renderer: WebGLRenderer, gpu: string, graphics: GraphicsControl) {
  const gl = renderer.getContext()
  const warmup = 1800
  const duration = 5000
  const panel = document.createElement('section')
  panel.id = 'frame-check'
  panel.style.cssText = `position:fixed;top:calc(var(--inset) + 4.35rem);left:var(--inset);
    width:min(415px,94vw);max-height:calc(100dvh - 2 * var(--inset) - 4.35rem);overflow:auto;padding:15px 18px;
    border:1px solid #c79951;border-radius:9px;background:#061d27f5;
    font:14px/1.45 system-ui;color:#fff6dd;user-select:text;overflow-wrap:anywhere;
    box-shadow:0 4px 14px #04091444`
  panel.innerHTML = `<b style="font: bold 19px Georgia;color:#ffdb97">Performance check</b>
    <div id="check-status" role="status" style="margin:6px 0;color:#92f2cd"></div>
    <div id="check-report" style="white-space:pre-line;font:13px/1.48 system-ui"></div>
    <div id="check-actions" hidden style="margin-top:12px">
      <button id="check-copy">Copy report</button>
      <button id="check-run">Run again</button>
      <button id="check-scale">Try 50%</button>
    </div><div style="color:#bcd1db;font-size:12px;margin-top:8px">Results stay on this device.</div>`
  document.body.append(panel)
  const get = (id: string) => panel.querySelector<HTMLElement>('#check-' + id)!
  const status = get('status'),
    report = get('report'),
    buttons = get('actions')
  const scale = get('scale')
  let base = renderer.getPixelRatio()
  let start = -1,
    previous = -1,
    pass = 0,
    lastPacket = -1,
    lastTick = -1,
    lastLabel = -1
  let half = false,
    measured = 0
  const frames: number[] = [],
    work: number[] = [],
    packets: number[] = [],
    ticks: number[] = []
  const p95 = (values: number[]) =>
    values.length
      ? values
          .slice()
          .sort((a, b) => a - b)
          [Math.ceil(values.length * 0.95) - 1].toFixed(1)
      : 'n/a'
  function setHalf(value: boolean) {
    half = value
    renderer.setPixelRatio(base * (half ? 0.5 : 1))
    scale.textContent = half ? 'Restore 100%' : 'Try 50%'
  }
  function resetPass() {
    start = previous = lastPacket = lastTick = lastLabel = -1
    measured = 0
    frames.length = work.length = packets.length = ticks.length = 0
  }
  function run() {
    if (half) setHalf(false)
    base = renderer.getPixelRatio()
    buttons.hidden = true
    report.textContent = `${gpu}\nWindow ${innerWidth} × ${innerHeight} · DPR ${devicePixelRatio.toFixed(2)} · ${graphics.low ? 'Low' : 'High'}`
    status.textContent = 'Waiting for the yard…'
    pass = 0
    resetPass()
  }
  get('run').onclick = run
  get('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText('Santa Survivor · frame check\n' + report.textContent)
      status.textContent = 'Report copied'
    } catch {
      window.getSelection()?.selectAllChildren(report)
      status.textContent = 'Report selected. Copy it with Ctrl+C or ⌘C.'
    }
  }
  scale.onclick = () => {
    setHalf(!half)
    status.textContent = 'Playing at ' + (half ? '50%' : '100%') + ' resolution'
  }
  document.addEventListener('visibilitychange', () => {
    if (pass < 2) run()
  })
  function restart() {
    // The game has already applied the new quality or window size.
    half = false
    run()
  }
  window.addEventListener('resize', restart)
  run()
  return {
    panel,
    restart,
    packet(at: number, tickTime: number) {
      if (pass === 2 || previous < 0) return
      if (lastPacket >= 0) {
        packets.push(at - lastPacket)
        ticks.push(tickTime - lastTick)
      }
      lastPacket = at
      lastTick = tickTime
    },
    frame(time: number, elapsed: number) {
      if (pass === 2 || document.hidden) return
      if (start < 0) start = time
      const age = time - start
      const remaining = Math.max(0, Math.ceil((warmup + duration - age) / 1000))
      if (lastLabel !== remaining) {
        lastLabel = remaining
        status.textContent =
          'Hold the view steady · ' +
          (pass + 1) +
          '/2 · ' +
          (half ? '50%' : '100%') +
          ' · ' +
          remaining +
          's'
      }
      if (age < warmup) return
      if (previous >= 0) {
        measured += time - previous
        frames.push(time - previous)
        work.push(elapsed)
      }
      previous = time
      if (measured < duration) return
      const fps = (1000 * frames.length) / measured
      report.textContent +=
        '\n\n' +
        (half ? '50%' : '100%') +
        ' · ' +
        gl.drawingBufferWidth +
        ' × ' +
        gl.drawingBufferHeight +
        ' · ' +
        fps.toFixed(1) +
        ' FPS' +
        '\nFrame p95 ' +
        p95(frames) +
        ' ms · ' +
        frames.filter((ms) => ms > 50).length +
        ' over 50 ms' +
        '\nGame callback p95 ' +
        p95(work) +
        ' ms' +
        '\nUpdates ' +
        ((packets.length * 1000) / measured).toFixed(1) +
        '/' +
        tune.hz +
        ' per second' +
        '\nGap p95 · received ' +
        p95(packets) +
        ' ms · simulation ' +
        p95(ticks) +
        ' ms'
      pass++
      resetPass()
      setHalf(pass === 1)
      if (pass === 2) {
        buttons.hidden = false
        status.textContent = 'Done · Original resolution restored'
      }
    },
  }
}
