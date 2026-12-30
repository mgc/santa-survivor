import type { D1Database } from '@cloudflare/workers-types'
import { problems, uuid, type Milestone, type Packet, type Play } from '../src/analytics.ts'

const integer = (n: number, low: number, high: number) =>
  Number.isInteger(n) && n >= low && n <= high
const id = (value: string) => typeof value === 'string' && uuid.test(value)

function validPlay(p: Play) {
  if (
    !id(p.game) ||
    !id(p.player) ||
    !integer(p.startCrew, 1, 10) ||
    !integer(p.crew, p.startCrew, 10) ||
    ![p.gift, p.siege, p.again, p.trouble].every((value) => typeof value === 'boolean')
  )
    return false
  if (p.days === 0)
    return (
      p.level === 'practice' &&
      p.day === 0 &&
      p.night === 0 &&
      !p.gift &&
      !p.siege &&
      !p.again &&
      ['open', 'won', 'lost', 'restart'].includes(p.result)
    )
  return (
    (p.days === 5 || p.days === 12) &&
    ['easy', 'medium', 'hard'].includes(p.level) &&
    integer(p.day, 1, p.days) &&
    integer(p.night, p.day - 1, p.day) &&
    ['open', 'vacation', 'freedom', 'defeat', 'restart'].includes(p.result) &&
    (!p.again || ['vacation', 'freedom', 'defeat'].includes(p.result)) &&
    (!p.siege || p.night === p.days) &&
    (p.result !== 'vacation' || p.night === p.days) &&
    (p.result !== 'freedom' || p.siege)
  )
}

function valid(e: Milestone) {
  if (!e || typeof e !== 'object') return false
  switch (e.type) {
    case 'visit':
      return integer(e.stage, 0, 2)
    case 'error':
      return (
        typeof e.code === 'string' &&
        Object.hasOwn(problems, e.code) &&
        ['loading', 'lobby', 'game', 'result'].includes(e.stage)
      )
    case 'play':
      return validPlay(e)
    default:
      return false
  }
}

export function isPacket(input: unknown): input is Packet {
  const p = input as Packet
  return (
    p?.v === 1 &&
    id(p.visit) &&
    typeof p.build === 'string' &&
    /^[\w-]{1,16}$/.test(p.build) &&
    Array.isArray(p.events) &&
    p.events.length > 0 &&
    p.events.length <= 8 &&
    p.events.every(valid)
  )
}

export async function collect(db: D1Database, packet: Packet, country: string, now: number) {
  const { visit, build } = packet
  // Keep cumulative fields monotone across retries, reordered batches and tab reloads.
  const statements = packet.events.map((e) => {
    if (e.type === 'visit')
      return db
        .prepare(
          `INSERT INTO visits (visit, started, stage) VALUES (?, ?, ?)
        ON CONFLICT (visit) DO UPDATE SET stage = max(stage, excluded.stage)
        WHERE excluded.stage > stage`,
        )
        .bind(visit, now, e.stage)
    if (e.type === 'error')
      return db
        .prepare(
          `INSERT OR IGNORE INTO issues (visit, code, stage, build, occurred)
        VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(visit, e.code, e.stage, build, now)
    return db
      .prepare(
        `INSERT INTO plays
        (game, player, started, updated, country, days, level, start_crew, crew, day, night, gift, siege, result, again, trouble)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (game, player) DO UPDATE SET
          updated = max(updated, excluded.updated), crew = max(crew, excluded.crew),
          day = max(day, excluded.day), night = max(night, excluded.night),
          gift = max(gift, excluded.gift), siege = max(siege, excluded.siege),
          result = CASE WHEN result = 'open' THEN excluded.result ELSE result END,
          again = max(again, excluded.again), trouble = max(trouble, excluded.trouble)`,
      )
      .bind(
        e.game,
        e.player,
        now,
        now,
        country,
        e.days,
        e.level,
        e.startCrew,
        e.crew,
        e.day,
        e.night,
        +e.gift,
        +e.siege,
        e.result,
        +e.again,
        +e.trouble,
      )
  })
  await db.batch(statements)
}
