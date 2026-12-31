import type { Elf } from '../game/player.ts'
import { defaults, type Profile } from '../game/profile.ts'
import type { Stats } from '../game/stats.ts'
import { online, victory, type World } from '../game/world.ts'
import { icon, type Icon } from './icons.ts'
import { colors, el, html, txt, votes, type Send } from './signs.ts'

const rows: [Exclude<keyof Stats, 'i'>, string, Icon, string][] = [
  [
    'presents',
    'Presents delivered',
    'parcel',
    'Toys delivered to the tree, including every toy in a big present for both carriers',
  ],
  ['wood', 'Wood cut', 'axe', 'Wood pieces cut with an axe or a two-person saw'],
  [
    'resources',
    'Resources gathered',
    'chest',
    'Fresh materials picked by hand or gathered from the ground',
  ],
  ['damage', 'Damage inflicted', 'sword', 'Health taken from enemies'],
  ['slaps', 'Most slaps', 'mittens', 'Slaps landed on teammates, enemies or unlit barrels'],
  ['ride', 'Longest sled ride', 'sled', 'Distance in a single ride as a seated passenger'],
  ['horseRides', 'Horse rides', 'horseshoe', 'Times the elf mounted the horse in either seat'],
  ['nearDeaths', 'Near deaths', 'threat', 'Times downed, including falls through the ice'],
  ['rescues', 'Rescues', 'heart', 'Teammates revived, pulled from the ice or freed from traps'],
]

const endings = {
  vacation: ['Vacation', '“Every order is filled. You’ve earned a holiday.”'],
  freedom: ['Freedom', 'Santa fled up Timber Run. The workshop is yours.'],
  defeat: ['Defeat', 'Santa’s reign of terror continues.'],
}

function summary(s: World, caption: HTMLElement) {
  const t = s.tally
  const [name, story] = endings[s.phase as keyof typeof endings]
  // A wipe during a shift never settles the order. Show what was made
  // without inventing a nightly award or adding to the run score.
  const message = t
    ? story
    : s.started >= s.deadline
      ? 'The crew fell defending the square.'
      : 'The whole crew fell before the bell.'
  caption.innerHTML = `<strong class="etching">${name}</strong><p>${message}</p>`
  const detail = t
    ? `Day ${t.day === 5 ? 'five' : 'twelve'} · ${t.target ? 'Today ' + t.today + '/' + t.target : 'Catch-up day'} · Make up ${t.makeup} · Earned this shift +${t.earned}`
    : `This shift · Made ${s.made} · Delivered ${s.parked.length}`
  const bonuses = t
    ? [
        'Made +' + t.made,
        'Extras +' + t.extra,
        'Fancy +' + t.fancy,
        t.giftBonus && 'Robots &amp; electronics +' + t.giftBonus,
        t.bigPresentBonus && 'Big Present +' + t.bigPresentBonus,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  return `<div class="scoreline"><span>Run score<b>${s.score}</b></span></div>
    <div class="result-title">
      <div id="record" role="status"><span class="eyebrow etching">${t ? 'Christmas Eve · Final tally' : 'Day ' + s.day + ' · Final score'}</span></div>
      <h1 id="result-heading">${name}</h1>
      <p class="story">${message}</p><p class="record-credit"></p>
    </div>
    <div class="personal">${victory(s) ? 'Your best<strong>–</strong>' : 'Days complete<strong>' + (t ? t.day : s.day - 1) + '</strong>'}</div>
    <div class="last-score">${detail}${bonuses && '<br>' + bonuses}</div>`
}

function celebrate() {
  let stars = ''
  for (let i = 0; i < 24; i++) {
    const angle = (i * Math.PI) / 12
    const x = (Math.cos(angle) * (8 + (i % 4))).toFixed(2)
    const y = (Math.sin(angle) * (2 + (i % 3))).toFixed(2)
    stars += `<i style="--x:${x}rem;--y:${y}rem;--lag:${(i * 83) % 340}ms"></i>`
  }
  return `<span class="record-burst" aria-hidden="true">${stars}</span>
    <strong>New High Score!</strong>`
}

type Column = { id: string; profile: Profile; stats: Stats }
function table(crew: Column[], me: string) {
  const headings = crew.map(
    ({ id, profile }) =>
      `<th scope="col" style="--elf:${colors[profile.color]}" ${id === me ? 'aria-current="true"' : ''}>
      <canvas aria-hidden="true"></canvas><span title="${profile.name}">${profile.name}</span>
    </th>`,
  )
  let award = 0
  const body = rows.map(([key, label, stamp, hint]) => {
    const best = Math.max(...crew.map(({ stats }) => stats[key]))
    const cells = crew.map(({ stats }) => {
      const value = stats[key]
      const lead = best > 0 && value === best
      const text = value + (key === 'ride' ? ' m' : '')
      return lead
        ? `<td class="leader" aria-label="${text}, highest"><span>${icon('star')}${text}</span></td>`
        : `<td>${text}</td>`
    })
    const step = best > 0 ? ` style="--award:${award++}"` : ''
    return `<tr data-stat="${key}"${step}><th scope="row" title="${hint}">${icon(stamp)}${label}</th>${cells.join('')}</tr>`
  })
  return `<table aria-label="Campaign stats by elf">
    <thead><tr><th scope="col">Crew stats</th>${headings.join('')}</tr></thead>
    <tbody>${body.join('')}</tbody>
  </table>`
}

export function results(send: Send, portrait: (look: Profile) => Promise<ImageBitmap>) {
  const finish = el('#outcome'),
    scores = el('#crew-scores'),
    caption = el('#ending-caption'),
    again = el('#again')
  const looks = new Map<string, Profile>()
  const records = new Map<string, number>()
  const portraits = new Map<string, Promise<ImageBitmap | null>>()
  const pending: { canvas: HTMLCanvasElement; look: Profile }[] = []
  let failed = false
  function picture(look: Profile) {
    const key = JSON.stringify(look)
    let image = portraits.get(key)
    if (!image) {
      // Context loss can interrupt a read. Don't retry it every snapshot
      // or prevent the rest of the portraits and replay vote from working.
      image = portrait(look).catch(() => {
        failed = true
        return null
      })
      portraits.set(key, image)
    }
    return image
  }
  function paint(canvas: HTMLCanvasElement, look: Profile) {
    void picture(look).then((image) => {
      if (!image || !canvas.isConnected) return
      canvas.width = image.width
      canvas.height = image.height
      canvas.getContext('2d')?.drawImage(image, 0, 0)
    })
  }
  let firstFrame: number | undefined
  let round = -1,
    shown = '',
    celebrating = false
  let previous: World | undefined
  let recordRound = -1
  again.onclick = () => send({ key: 'ready' })

  return {
    // Appearance and previous records come from live presence. Remember a
    // departing teammate locally without saving their profile in the room.
    remember(s: World) {
      if (s.phase === 'waiting') {
        looks.clear()
        // Reuse the same crew on replay, but don't accumulate old outfits.
        if (failed || portraits.size > defaults.length) {
          for (const image of portraits.values()) void image.then((bitmap) => bitmap?.close())
          portraits.clear()
          failed = false
        }
        pending.length = 0
        previous = undefined
        return
      }
      if (recordRound !== s.round) {
        records.clear()
        recordRound = s.round
      }
      for (const p of Object.values(s.players)) {
        if (p.profile) looks.set(p.id, p.profile)
        if (victory(s) && s.stats[p.id] && p.previousBest !== undefined)
          records.set(p.id, p.previousBest)
      }
      // Leave the first frame of the nightly tally to its own layout.
      if (s.phase === 'tally' && s.day === s.days && s.now - s.started > 200) {
        for (const [id, row] of Object.entries(s.stats)) {
          const profile = looks.get(id) ?? defaults[row.i]
          if (!portraits.has(JSON.stringify(profile))) {
            picture(profile)
            break
          }
        }
      }
    },
    update(s: World, p: Elf, now: number, waitingForView: boolean) {
      const endingMs = victory(s) ? 5000 : 2000
      if (round !== s.round) {
        // Start timing after the first frame of the ending has rendered.
        // Compiling a new scene can otherwise take up most of the hold.
        // Joining an already finished game goes straight to the results.
        firstFrame = now - s.started >= endingMs ? s.started : undefined
        round = s.round
        pending.length = 0
        shown = ''
        celebrating = false
        finish.className = s.phase
        el('#closing-score').innerHTML = summary(s, caption)
      } else if (!waitingForView || now - s.started >= endingMs) {
        // A late shore download can span several frames. Give it at most
        // one extra caption interval so a missing file never blocks replay.
        firstFrame ??= now
      }
      const age = now - (firstFrame ?? now)
      const holding = age < endingMs
      const faded = age >= endingMs + 450
      if (finish.hidden !== holding) finish.hidden = holding
      if (caption.hidden !== faded) caption.hidden = faded
      caption.classList.toggle('leaving', !holding)
      // A wipeout has no preceding tally. Never draw the entire crew in a
      // single frame, even when a late join skips the ending altogether.
      const next = pending.shift()
      if (next) paint(next.canvas, next.look)
      if (age < 160 || previous === s) return
      previous = s
      const crew = Object.entries(s.stats)
        .map(([id, stats]) => ({ id, stats, profile: looks.get(id) ?? defaults[stats.i] }))
        .sort((a, b) => a.stats.i - b.stats.i || a.id.localeCompare(b.id))
      // Late actions can still merge at the bell. A vote alone must never
      // rebuild the portraits, lose the scroll position or replay the burst.
      const signature = JSON.stringify(crew)
      if (signature !== shown) {
        // Late corrections should go straight to gold once the board is up.
        scores.classList.toggle('awarding', !shown || finish.hidden)
        shown = signature
        finish.style.setProperty('--elves', String(crew.length))
        finish.classList.toggle('crowded', crew.length >= 7)
        scores.innerHTML = table(crew, p.id)
        pending.length = 0
        scores.querySelectorAll('canvas').forEach((canvas, i) => {
          const look = crew[i].profile
          if (portraits.has(JSON.stringify(look))) paint(canvas, look)
          else pending.push({ canvas, look })
        })
      }
      if (victory(s)) {
        const best = records.get(p.id)
        if (best !== undefined)
          txt(el('#closing-score .personal strong'), String(Math.max(s.score, best)))
        const winners = crew.filter(({ id }) => s.score > (records.get(id) ?? Infinity))
        if (winners.length) {
          const first = winners[0]
          const prior = records.get(first.id)!
          const message =
            winners.length === 1
              ? first.profile.name +
                (prior ? ' beat their best of ' + prior + '!' : ' set their first record!')
              : winners.length + ' elves set new personal bests!'
          txt(el('#closing-score .record-credit'), message)
          if (!celebrating) {
            celebrating = true
            el('#record').innerHTML = celebrate()
            finish.classList.add('record')
          }
        }
      }
      txt(again, p.ready ? 'Ready · Cancel' : 'Play again')
      const style = p.ready ? 'chosen' : 'gold'
      if (again.className !== style) again.className = style
      html(el('#votes'), online(s).length > 1 ? votes(s) : '')
    },
  }
}
