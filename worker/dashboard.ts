import { problems } from '../src/analytics.ts'
import {
  date,
  day,
  options,
  type Filters,
  type Games,
  type Players,
  type Report,
} from './report.ts'
import { styles } from './styles.ts'

const format = new Intl.NumberFormat('en-US')
const number = (n: number) => format.format(n)
const ratio = (n: number, base: number) => (base ? Math.round((1000 * n) / base) / 10 : 0)
const percent = (n: number, base: number) => (base ? ratio(n, base) + '%' : '–')
const sum = <T, K extends keyof T>(rows: T[], key: K) =>
  rows.reduce((n, r) => n + Number(r[key]), 0)
const wins = (g: Games) => ['vacation', 'freedom', 'won'].includes(g.outcome)
const finished = (g: Games) => wins(g) || ['defeat', 'lost'].includes(g.outcome)
const bar = (value: number, total: number, color = '') =>
  `<div class="track ${color}" aria-hidden="true"><i style="width:${ratio(value, total)}%"></i></div>`
const metric = (title: string, value: number, hint: string) =>
  `<article><h2>${title}</h2><strong>${number(value)}</strong><small>${hint}</small></article>`
const empty = (message: string) => `<p class="empty">${message}</p>`

function controls({ mode, from, to, now }: Filters) {
  const today = Math.floor(now / day) * day
  const end = date(to)
  const span = (days: number, label: string) => {
    const start = days ? today - (days - 1) * day : 0
    return `<a ${from === start && to === today ? 'aria-current="page"' : ''}
      href="?mode=${mode}${start ? '&amp;from=' + date(start) : ''}">${label}</a>`
  }
  return `<div class="filters">
    <nav aria-label="Date ranges">${span(7, '7 days')}${span(30, '30 days')}${span(0, 'All time')}</nav>
    <form method="get">
      <label>From<input type="date" name="from" value="${from ? date(from) : ''}"></label>
      <label>To<input type="date" name="to" value="${end}"></label>
      <select name="mode" aria-label="Game type">${options
        .map(
          ([value, label]) =>
            `<option value="${value}" ${value === mode ? 'selected' : ''}>${label}</option>`,
        )
        .join('')}</select>
      <button>Apply</button>
    </form>
  </div>`
}

function overview({ games, players }: Report, range: Filters) {
  const count = sum(players, 'players'),
    repeaters = sum(players, 'repeaters')
  const frequent = sum(players, 'frequent'),
    again = sum(games, 'again')
  const eligible = sum(
    games.filter((g) => g.days && finished(g)),
    'games',
  )
  return `<div class="metrics">
    ${metric(
      'Unique players',
      count,
      !range.from && range.mode === 'all'
        ? 'Distinct browser IDs'
        : number(
            sum(
              players.filter((p) => p.cohort !== 'prior'),
              'players',
            ),
          ) + ' first-time players',
    )}
    ${metric('Unique games', sum(games, 'games'), number(sum(games, 'coop')) + ' co-op games')}
    ${metric('Returning players', repeaters, percent(repeaters, count) + ' of players')}
    ${metric('3+ games in 7 days', frequent, percent(frequent, count) + ' of players')}
    ${metric('Play again', again, eligible ? percent(again, eligible) + ' of finished campaigns' : 'No finished campaigns')}
  </div>`
}

function teams(games: Games[]) {
  const total = sum(games, 'games')
  if (!total) return empty('No games in this selection.')
  const average = games.reduce((n, g) => n + g.games * g.peak, 0) / total
  const largest = Math.max(...games.map((g) => g.peak))
  const rows = Array.from({ length: largest }, (_, i) => {
    const size = i + 1
    const start = sum(
      games.filter((g) => g.start_crew === size),
      'games',
    )
    const peak = sum(
      games.filter((g) => g.peak === size),
      'games',
    )
    return `<tr><th scope="row">${size === 1 ? 'Solo' : size}</th>
      <td>${number(start)}</td><td>${number(peak)}</td>
      <td class="meter">${bar(peak, total)}</td><td>${percent(peak, total)}</td></tr>`
  }).join('')
  return `<p>Average peak <b>${average.toFixed(1)}</b> players · Largest team <b>${largest}</b></p>
    <table><thead><tr><th>Players</th><th>Start</th><th>Peak</th><th colspan="2">Peak share</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <small>Each game counts once in each column. Peak is the most connected players at the same time. Reserved seats don’t count.</small>`
}

function progress(games: Games[]) {
  const runs = games.filter((g) => g.days)
  const total = sum(runs, 'games')
  if (!total) return empty('No campaigns in this selection.')
  const max = Math.max(...runs.map((g) => g.days))
  const reached = (n: number) =>
    sum(
      runs.filter((g) => g.night >= n),
      'games',
    )
  const rows = Array.from({ length: max + 1 }, (_, n) => {
    const base = sum(
      runs.filter((g) => g.days >= n),
      'games',
    )
    const count = reached(n)
    const lost = sum(
      runs.filter((g) => g.night === n && g.outcome === 'inactive'),
      'games',
    )
    return `<tr><th scope="row">${n ? 'Night ' + n : 'Start'}</th>
      <td class="meter">${bar(count, base)}</td><td>${number(count)}</td>
      <td>${percent(count, base)}</td><td class="lost">${lost ? number(lost) : '–'}</td></tr>`
  }).join('')
  return `<table><thead><tr><th>Milestone</th><th colspan="2">Reached</th><th>Share</th><th>Left</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <p>${number(sum(runs, 'gift'))} delivered a gift · ${number(sum(runs, 'siege'))} faced Santa</p>
    <small>A night starts at the tally. Share uses campaigns long enough to reach that night.
      Left counts unfinished games last seen at that milestone over two hours ago.</small>`
}

const outcomes = [
  ['vacation', 'Vacation'],
  ['freedom', 'Defeated Santa'],
  ['defeat', 'Defeat'],
  ['won', 'Practice win'],
  ['lost', 'Practice loss'],
  ['restart', 'Restarted'],
  ['inactive', 'Likely left'],
  ['open', 'In progress'],
] as const

function endings(games: Games[]) {
  const total = sum(games, 'games')
  if (!total) return empty('No games in this selection.')
  const count = sum(games.filter(finished), 'games')
  const items = outcomes
    .map(([key, label]) => {
      const n = sum(
        games.filter((g) => g.outcome === key),
        'games',
      )
      if (!n) return ''
      const color = ['defeat', 'lost'].includes(key)
        ? 'red'
        : ['inactive', 'restart', 'open'].includes(key)
          ? 'sand'
          : ''
      return `<div class="item"><span>${label}</span><b>${number(n)}</b>
      <span>${percent(n, total)}</span>${bar(n, total, color)}</div>`
    })
    .join('')
  return `<div class="result"><strong>${percent(count, total)}</strong>
    <span>finished<br>${number(count)} of ${number(total)}</span></div>${items}
    <small>Wins and defeats count as finished. An open game with a milestone in the past two hours is considered in progress.</small>`
}

function comparison(players: Players[], practice: boolean) {
  const back = players.filter((p) => p.cohort === 'returned')
  const gone = players.filter((p) => p.cohort === 'absent')
  const pending = sum(
    players.filter((p) => p.cohort === 'pending'),
    'players',
  )
  const n = sum(back, 'players'),
    m = sum(gone, 'players')
  const intro = `<p>${n + m ? '<b>' + percent(n, n + m) + '</b> played again on a later UTC day within a week. ' : ''}${number(pending)} players still in their first week.</p>`
  if (!n && !m)
    return intro + empty('Comparisons appear seven days after each player’s first game.')
  function row(label: string, key: keyof Players, base: keyof Players = 'players') {
    const a = sum(back, key),
      b = sum(gone, key),
      x = sum(back, base),
      y = sum(gone, base)
    return `<tr><th scope="row">${label}</th>
      <td>${bar(a, x)}<b>${percent(a, x)}</b></td>
      <td>${bar(b, y, 'sand')}<b>${percent(b, y)}</b></td></tr>`
  }
  return (
    intro +
    `<table class="compare">
    <thead><tr><th>First experience</th><th>Returned · ${number(n)}</th><th>No return · ${number(m)}</th></tr></thead>
    <tbody>${row('Co-op', 'coop')}
      ${row('4+ players', 'large')}
      ${
        practice
          ? ''
          : row('Quick Game', 'quick', 'campaigns') +
            row('First gift', 'gift', 'campaigns') +
            row('First night', 'night', 'campaigns')
      }
      ${row('Finished', 'finished')}${row('Won', 'won')}
      ${practice ? '' : row('Pressed Play again', 'again', 'campaigns')}
      ${row('Hit an error', 'trouble')}
    </tbody></table>
    <small>Each column describes the group’s first game. Team size is the peak observed during play. ${practice ? '' : 'Gifts, nights, Quick Game and Play again use campaign players only.'}</small>`
  )
}

function breakdown(games: Games[]) {
  const rows = []
  for (const days of [5, 12, 0]) {
    for (const level of ['easy', 'medium', 'hard', 'practice']) {
      const group = games.filter((g) => g.days === days && g.level === level)
      const total = sum(group, 'games')
      if (!total) continue
      const label = days ? (days === 5 ? 'Quick Game' : '12 Days') + ' · ' + level : 'Practice'
      const complete = sum(group.filter(finished), 'games')
      rows.push(`<tr><th scope="row">${label}</th><td>${number(total)}</td>
        <td>${percent(sum(group, 'coop'), total)}</td>
        <td>${
          days
            ? percent(
                sum(
                  group.filter((g) => g.night),
                  'games',
                ),
                total,
              )
            : '–'
        }</td>
        <td>${percent(complete, total)}</td><td>${percent(sum(group.filter(wins), 'games'), total)}</td>
        <td>${days ? percent(sum(group, 'again'), complete) : '–'}</td></tr>`)
    }
  }
  if (!rows.length) return empty('No games in this selection.')
  return `<div class="scroll"><table><thead><tr><th>Mode and difficulty</th><th>Games</th>
    <th>Co-op</th><th>Night 1</th><th>Finished</th><th>Won</th><th>Play again</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table></div>
    <small>Percentages use all starts in the row, except Play again. That shows the share of completed campaigns with at least one replay vote.</small>`
}

function regions(players: Players[]) {
  const regions = new Map<string, { count: number; repeaters: number }>()
  for (const p of players) {
    const item = regions.get(p.country) ?? { count: 0, repeaters: 0 }
    item.count += p.players
    item.repeaters += p.repeaters
    regions.set(p.country, item)
  }
  const top = [...regions].sort((a, b) => b[1].count - a[1].count).slice(0, 8)
  if (!top.length) return empty('No players in this selection.')
  const labels = new Intl.DisplayNames('en', { type: 'region' })
  return `<table><thead><tr><th>Country</th><th>Players</th><th>Returning</th></tr></thead>
    <tbody>${top
      .map(([code, item]) => {
        const label = /^[A-Z]{2}$/.test(code) && code !== 'XX' ? labels.of(code) : 'Unknown'
        return `<tr><th scope="row">${label}</th><td>${number(item.count)}</td>
        <td>${percent(item.repeaters, item.count)}</td></tr>`
      })
      .join(
        '',
      )}</tbody></table><small>Top countries by player count, based on the first observed game.</small>`
}

function health({ issues, visits: v }: Report) {
  const stats = [
    ['Page loads', v.loads],
    ['Joined a room', v.joined],
    ['Entered play', v.played],
    ['With errors', v.errors],
  ] as const
  const rows = issues
    .map(
      (i) => `<tr><th scope="row">${problems[i.code]}</th>
    <td>${i.stage}</td><td><code>${i.build}</code></td><td>${number(i.visits)}</td></tr>`,
    )
    .join('')
  return `<p>All desktop game loads in the date range, across all modes.</p>
    <div class="health">${stats
      .map(
        ([label, value]) =>
          `<div><small>${label}</small><b>${number(value)}</b>${bar(value, v.loads, label === 'With errors' ? 'red' : '')}</div>`,
      )
      .join('')}</div>
    ${
      !rows
        ? empty('No errors recorded.')
        : `<div class="scroll"><table><thead>
      <tr><th>Issue</th><th>Stage</th><th>Build</th><th>Loads</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <small>Top 12 issues by build and stage. Each category counts once per page load.</small>`
    }`
}

export function dashboard(data: Report, range: Filters) {
  const { players, games } = data
  const practice = range.mode === 'practice'
  const updated = new Date(range.now * 1000).toISOString().slice(0, 16).replace('T', ' ')
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Player analytics · Santa Survivor</title>
  <style>${styles}</style>
</head>
<body>
  <header><div class="wrap">
    <div class="title"><svg aria-hidden="true" width="48" height="56" viewBox="0 0 48 56" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
      <path d="M24 6 11 23h7L6 36h9L4 48h40L33 36h9L30 23h7L24 6ZM24 48v7M4 6v8M0 10h8M42 2v12M36 8h12" />
      <path d="m18 33 6-6 6 6m-12 9 6-6 6 6" /></svg>
      <div><div class="brand">Santa Survivor</div><h1>Player analytics</h1></div>
    </div>
    <div class="stamp"><b>Private dashboard</b><br>${updated} UTC</div>
  </div></header>
  <main class="wrap">
    ${controls(range)}
    ${overview(data, range)}
    <div class="grid">
      <section><h2>First game and return</h2>${comparison(players, practice)}</section>
      <section><h2>Game endings</h2>${endings(games)}</section>
      <section class="${practice ? 'wide' : ''}"><h2>Team sizes</h2>${teams(games)}</section>
      ${practice ? '' : `<section><h2>Campaign progress</h2>${progress(games)}</section>`}
      <section class="wide"><h2>Game types</h2>${breakdown(games)}</section>
      <section><h2>Site health</h2>${health(data)}</section>
      <section><h2>Players by country</h2>${regions(players)}</section>
    </div>
    <footer><b>How to read these numbers</b>
      <p>One browser ID is one player. Each shared game counts once, even after a reload.
        A player is counted when they first enter a game. A game is counted when its first participant enters.
        Dates are UTC. Returning players entered a different game on a later day than their debut.
        3+ counts players whose third game of the selected type within a rolling 168 hours falls in the date range.</p>
      <p>The comparison uses first-ever games matching the filters, then checks for a return in any mode.
        A Play again vote records intent, even if the crew never starts another game.
        Opt-outs and blocked requests can leave gaps.</p>
    </footer>
  </main>
</body></html>`
}
