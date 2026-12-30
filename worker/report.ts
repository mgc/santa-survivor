import type { D1Database } from '@cloudflare/workers-types'
import type { Problem, Result } from '../src/analytics.ts'

export const day = 86400
export const date = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10)

const modes = {
  all: 'All games',
  campaign: 'Campaigns',
  quick: 'Quick Game',
  long: '12 Days',
  practice: 'Practice',
} as const
export const options = Object.entries(modes)
const clauses = {
  all: '1',
  campaign: 'days > 0',
  quick: 'days = 5',
  long: 'days = 12',
  practice: 'days = 0',
}

function parseDate(value: string | null) {
  if (!value || !/^20\d\d-\d\d-\d\d$/.test(value)) return
  const seconds = Date.parse(value) / 1000
  if (Number.isFinite(seconds) && date(seconds) === value) return seconds
}

export function filters(params: URLSearchParams, now: number) {
  const mode = params.get('mode') as keyof typeof modes
  const from = parseDate(params.get('from')) ?? 0
  const until = parseDate(params.get('to'))
  const to = until === undefined ? Math.floor(now / day) * day : until
  return {
    mode: Object.hasOwn(modes, mode) ? mode : 'all',
    from: Math.min(from, to),
    to: Math.max(from, to),
    now,
  }
}

export type Filters = ReturnType<typeof filters>
export type Games = {
  days: number
  level: string
  night: number
  start_crew: number
  peak: number
  outcome: Result | 'inactive'
  games: number
  coop: number
  gift: number
  siege: number
  again: number
}
export type Players = {
  country: string
  cohort: 'returned' | 'absent' | 'pending' | 'prior'
  players: number
  repeaters: number
  frequent: number
  campaigns: number
  quick: number
  coop: number
  large: number
  gift: number
  night: number
  finished: number
  won: number
  again: number
  trouble: number
}
export type Issue = { code: Problem; stage: string; build: string; visits: number }
export type Visits = { loads: number; joined: number; played: number; errors: number }
export type Report = { games: Games[]; players: Players[]; issues: Issue[]; visits: Visits }

export async function report(db: D1Database, filter: Filters): Promise<Report> {
  const { mode, from, to, now } = filter
  const through = to + day
  // These are fixed SQL predicates. No URL parameter is interpolated.
  const match = clauses[mode]
  const [games, players, issues, visits] = await db.batch([
    // A ten-player game is one game. A departing player cannot leave the
    // crew marked unfinished when another browser reports the ending.
    db
      .prepare(
        `WITH runs AS (
        SELECT game, min(started) AS began, max(updated) AS last_seen,
          max(days) AS days, max(level) AS level, max(start_crew) AS start_crew, max(crew) AS peak,
          max(night) AS night, max(gift) AS gift, max(siege) AS siege, max(again) AS again,
          coalesce(max(nullif(result, 'open')), 'open') AS ending
        FROM plays GROUP BY game
      )
      SELECT days, level, night, start_crew, peak,
        CASE WHEN ending = 'open' AND last_seen < ? THEN 'inactive' ELSE ending END AS outcome,
        count(*) AS games, sum(peak > 1) AS coop, sum(gift) AS gift, sum(siege) AS siege, sum(again) AS again
      FROM runs WHERE began >= ? AND began < ? AND ${match}
      GROUP BY days, level, night, start_crew, peak, outcome`,
      )
      .bind(now - 7200, from, through),

    // Use the player_history index to find a third game in a rolling
    // week, the first-ever game and a return outside the filtered dates.
    db
      .prepare(
        `WITH people AS (
        SELECT p.player, max(p.started) AS latest,
          max(EXISTS (
            SELECT 1 FROM plays WHERE player = p.player AND ${match}
              AND started > p.started - 604800 AND started <= p.started
            ORDER BY started DESC LIMIT 1 OFFSET 2
          )) AS frequent
        FROM plays p WHERE ${match} AND started >= ? AND started < ?
        GROUP BY p.player
      )
      SELECT country,
        CASE WHEN NOT (${match} AND first.started >= ? AND first.started < ?) THEN 'prior'
             WHEN first.started > ? THEN 'pending'
             WHEN EXISTS (
               SELECT 1 FROM plays WHERE player = first.player
                 AND started >= (first.started / 86400 + 1) * 86400
                 AND started < first.started + 604800
             ) THEN 'returned' ELSE 'absent' END AS cohort,
        count(*) AS players, sum(latest / 86400 > first.started / 86400) AS repeaters,
        sum(frequent) AS frequent, sum(days > 0) AS campaigns, sum(days = 5) AS quick,
        sum(crew > 1) AS coop, sum(crew >= 4) AS large,
        sum(gift) AS gift, sum(night > 0) AS night,
        sum(result IN ('vacation','freedom','defeat','won','lost')) AS finished,
        sum(result IN ('vacation','freedom','won')) AS won,
        sum(again) AS again, sum(trouble) AS trouble
      FROM people JOIN plays first ON first.player = people.player AND first.game = (
        SELECT game FROM plays WHERE player = people.player ORDER BY started, game LIMIT 1
      )
      GROUP BY country, cohort`,
      )
      .bind(from, through, from, through, now - 7 * day),

    // All site visits, including people who failed before a mode was known.
    db
      .prepare(
        `SELECT code, stage, build, count(*) AS visits FROM issues
      WHERE occurred >= ? AND occurred < ?
      GROUP BY code, stage, build ORDER BY visits DESC, code, stage, build LIMIT 12`,
      )
      .bind(from, through),
    db
      .prepare(
        `SELECT count(*) AS loads, count(*) FILTER (WHERE stage >= 1) AS joined,
      count(*) FILTER (WHERE stage = 2) AS played,
      (SELECT count(DISTINCT visit) FROM issues WHERE occurred >= ? AND occurred < ?) AS errors
      FROM visits WHERE started >= ? AND started < ?`,
      )
      .bind(from, through, from, through),
  ])
  return {
    games: games.results as Games[],
    players: players.results as Players[],
    issues: issues.results as Issue[],
    visits: visits.results[0] as Visits,
  }
}
