// Local-only preview. No production data, Access credentials or dashboard bypass.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { getPlatformProxy } from 'wrangler'
import { random } from '../src/random.ts'
import { dashboard } from '../worker/dashboard.ts'
import { day, filters, report } from '../worker/report.ts'

const local = await getPlatformProxy({ persist: false, remoteBindings: false, envFiles: [] })
const db = local.env.ANALYTICS
const schema = await readFile('migrations/0001_milestones.sql', 'utf8')
await db.batch(
  schema
    .split(';')
    .filter((s) => s.trim())
    .map((s) => db.prepare(s)),
)
const now = Math.floor(Date.now() / 1000)
const roll = random(123)
const pick = (a) => a[Math.floor(roll() * a.length)]
const entries = []
for (let i = 0; i < 430; i++) {
  const first = Math.floor(now - (2 + roll() * 25) * day)
  const country = pick(['US', 'CA', 'GB', 'FI', 'DE', 'US', 'US', 'ES', 'BR', 'FR'])
  const plays = pick([1, 1, 1, 1, 1, 2, 2, 3, 5])
  if (roll() < 0.36)
    entries.push(
      db
        .prepare('INSERT INTO visits VALUES (?, ?, ?)')
        .bind(crypto.randomUUID(), first, pick([0, 1, 1])),
    )
  for (let n = 0; n < plays; n++) {
    const started = first + Math.floor(n * day * roll() * 2)
    if (started > now) break
    const days = pick([0, 5, 5, 5, 12, 12])
    const crew = roll() < (plays === 1 ? 0.4 : 0.7) ? Math.floor(2 + 9 * roll() ** 4) : 1
    const startCrew = crew > 1 && roll() < 0.34 ? Math.ceil(roll() * (crew - 1)) : crew
    const night = Math.min(days, Math.floor(roll() ** 2 * days * (plays === 1 ? 1.25 : 3)))
    const result = !days
      ? pick(['won', 'lost', 'lost'])
      : night === days
        ? pick(['vacation', 'freedom', 'defeat'])
        : pick(['open', 'open', 'defeat', 'restart'])
    const gift = days && (night > 0 || roll() < 0.4)
    const level = days ? (days === 5 ? 'easy' : pick(['medium', 'hard'])) : 'practice'
    const game = crypto.randomUUID()
    for (let seat = 0; seat < crew; seat++) {
      const issue = roll() < 0.05
      const visit = crypto.randomUUID()
      entries.push(db.prepare('INSERT INTO visits VALUES (?, ?, ?)').bind(visit, started, 2))
      if (issue)
        entries.push(
          db
            .prepare("INSERT INTO issues VALUES (?,?, 'game', 'Demo',?)")
            .bind(visit, pick(['context', 'disconnect', 'script']), started),
        )
      entries.push(
        db
          .prepare('INSERT INTO plays VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
          .bind(
            game,
            i + '-' + seat,
            started,
            started,
            country,
            days,
            level,
            startCrew,
            crew,
            Math.min(days, night + 1),
            night,
            +gift,
            +(days && night === days && result !== 'vacation'),
            result,
            +(days && !['open', 'restart'].includes(result) && roll() < 0.33),
            +issue,
          ),
      )
    }
  }
}
while (entries.length) await db.batch(entries.splice(0, 80))

const server = createServer(async (req, res) => {
  const range = filters(new URL(req.url, 'http://localhost').searchParams, now)
  const html = dashboard(await report(db, range), range)
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(html.replace('Private dashboard', 'Preview · sample data'))
})
server.listen(+(process.env.PORT || 4243), '127.0.0.1', () => {
  console.log('Sample data only · http://127.0.0.1:' + server.address().port + '/admin/analytics')
})
process.once('SIGTERM', () => server.close(() => local.dispose()))
