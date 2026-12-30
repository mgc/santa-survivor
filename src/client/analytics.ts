import { uuid, type Milestone, type Packet, type Play, type Problem } from '../analytics.ts'
import type { World } from '../game/world.ts'

// Track what this player actually reached. A late join on a results screen
// is a visit, not another player who completed the game.
export class Milestones {
  private player: string
  private emit: (event: Milestone) => void
  private current?: Play
  private stage: 0 | 1 | 2 = 0
  private errors = new Set<Problem>()

  constructor(player: string, emit: (event: Milestone) => void) {
    this.player = player
    this.emit = emit
    this.emit({ type: 'visit', stage: 0 })
  }

  private change(patch: Partial<Play>) {
    this.current = { ...this.current!, ...patch }
    this.emit(this.current)
  }

  error(code: Problem) {
    const stage = this.current
      ? this.current.result === 'open'
        ? 'game'
        : 'result'
      : this.stage
        ? 'lobby'
        : 'loading'
    if (!this.errors.has(code)) {
      this.errors.add(code)
      this.emit({ type: 'error', code, stage })
    }
    if (stage === 'game' && !this.current!.trouble) this.change({ trouble: true })
  }

  replay() {
    if (this.current && this.current.result !== 'open' && !this.current.again)
      this.change({ again: true })
  }

  observe(s: World) {
    if (!this.stage) {
      this.stage = 1
      this.emit({ type: 'visit', stage: 1 })
    }
    const old = this.current
    if (s.phase === 'waiting' || s.drill === 'ready') {
      if (old?.result === 'open') this.change({ result: 'restart' })
      this.current = undefined
      return
    }
    if (typeof s.runId !== 'string' || (old?.game !== s.runId && !uuid.test(s.runId))) return
    const result =
      s.drill === 'won' || s.drill === 'lost'
        ? s.drill
        : s.phase === 'vacation' || s.phase === 'freedom' || s.phase === 'defeat'
          ? s.phase
          : 'open'
    const same = old?.game === s.runId
    if (!same && result !== 'open') return
    // Count concurrent connected seats, never reservations or a later
    // visitor to the results screen. Emit only on a new high.
    let connected = 0
    if (result === 'open') {
      for (const id in s.players) if (s.players[id].connected) connected++
    }
    const startCrew = s.startCrew || (same && old.startCrew) || s.dayCrew || connected || 1
    const crew = Math.max(startCrew, s.dayCrew, connected, same ? old.crew : 1)
    const day = s.drill ? 0 : s.day
    const night = s.drill ? 0 : s.tally ? day : day - 1
    const gift = !s.drill && s.delivered > 0
    const siege =
      !s.drill &&
      (s.phase === 'siege' || s.phase === 'freedom' || (s.phase === 'defeat' && !!s.tally))
    // This runs on snapshots. No allocations, timers or network work between milestones.
    if (
      same &&
      old.crew === crew &&
      old.day === day &&
      old.night === night &&
      old.result === result &&
      (!gift || old.gift) &&
      (!siege || old.siege)
    )
      return

    if (this.stage !== 2) {
      this.stage = 2
      this.emit({ type: 'visit', stage: 2 })
    }
    this.current = {
      type: 'play',
      player: this.player,
      game: s.runId,
      days: s.drill ? 0 : s.days,
      level: s.drill ? 'practice' : s.difficulty,
      startCrew,
      crew,
      day,
      night,
      result,
      gift: gift || (same && old.gift),
      siege: siege || (same && old.siege),
      again: same && old.again,
      trouble: same && old.trouble,
    }
    this.emit(this.current)
  }
}

export let analytics: Milestones | undefined
const preference = 'santa-survivor:analytics'
const disabled = 'off'

export function startAnalytics() {
  if (
    import.meta.env.MODE !== 'production' ||
    location.origin !== 'https://santa.horse' ||
    window.top !== window ||
    navigator.webdriver ||
    ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)
  )
    return
  const setting = document.querySelector<HTMLInputElement>('#analytics-enabled')!
  const visit = crypto.randomUUID()
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src
  const build = /-([\w-]{8})\.js$/.exec(entry ?? import.meta.url)?.[1] ?? 'unknown'
  const queue: Milestone[] = []
  let timer = 0

  function flush() {
    clearTimeout(timer)
    timer = 0
    if (!queue.length) return
    const data: Packet = { v: 1, visit, build, events: queue.splice(0) }
    void fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(data),
    }).catch(() => {}) // Losing a measurement must never interrupt play.
  }

  function enqueue(event: Milestone) {
    queue.push(event)
    if (queue.length >= 8) flush()
    else if (!timer) timer = window.setTimeout(flush, 350)
  }

  function configure() {
    queue.length = 0
    analytics = undefined
    try {
      let id = localStorage.getItem(preference)
      setting.checked = id !== disabled
      if (setting.checked) {
        if (!id || !uuid.test(id)) {
          id = crypto.randomUUID()
          localStorage.setItem(preference, id)
        }
        analytics = new Milestones(id, enqueue)
      }
      document.getElementById('analytics-setting')!.hidden = false
    } catch {
      // No persistent storage, no tracking.
      setting.checked = false
    }
  }
  configure()
  setting.onchange = () => {
    if (!setting.checked) {
      analytics = undefined
      queue.length = 0
    }
    try {
      localStorage.setItem(preference, setting.checked ? crypto.randomUUID() : disabled)
      configure()
    } catch {
      setting.checked = false
    }
  }
  addEventListener('storage', (e) => {
    if (e.key === preference) configure()
  })
  addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush()
  })
  addEventListener('error', () => analytics?.error('script'))
  addEventListener('unhandledrejection', () => analytics?.error('promise'))
}
