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
  ['ride', 'Longest sled ride', 'sled', 'Distance in a single ride as a seated passenger'],
  ['nearDeaths', 'Near deaths', 'threat', 'Times downed, including falls through the ice'],
  ['rescues', 'Rescues', 'heart', 'Teammates revived, pulled from the ice or freed from traps'],
]

const endingMs = 2000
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
        t.bigPresentBonus && 'Big present +' + t.bigPresentBonus,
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
      <img alt=""><span title="${profile.name}">${profile.name}</span>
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

export function results(send: Send, portrait: (look: Profile) => string) {
  const finish = el('#outcome'),
    scores = el('#crew-scores'),
    caption = el('#ending-caption'),
    again = el('#again')
  const looks = new Map<string, Profile>()
  const records = new Map<string, number>()
  const portraits = new Map<string, string>()
  function picture(look: Profile) {
    const key = JSON.stringify(look)
    let image = portraits.get(key)
    if (!image) {
      image = portrait(look)
      portraits.set(key, image)
    }
    return image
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
        portraits.clear()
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
      // Prepare one portrait per snapshot behind the Christmas Eve tally.
      // The first WebGL readback can take noticeably longer than the rest.
      if (s.phase === 'tally' && s.day === s.days) {
        for (const [id, row] of Object.entries(s.stats)) {
          const profile = looks.get(id) ?? defaults[row.i]
          if (!portraits.has(JSON.stringify(profile))) {
            picture(profile)
            break
          }
        }
      }
    },
    update(s: World, p: Elf, now: number) {
      if (round !== s.round) {
        // Start timing after the first frame of the ending has rendered.
        // Compiling a new scene can otherwise take up most of the hold.
        // Joining an already finished game goes straight to the results.
        firstFrame = now - s.started >= endingMs ? s.started : undefined
        round = s.round
        shown = ''
        celebrating = false
        finish.className = s.phase
        el('#closing-score').innerHTML = summary(s, caption)
      } else firstFrame ??= now
      const age = now - (firstFrame ?? now)
      finish.hidden = age < endingMs
      caption.hidden = age >= endingMs + 450
      caption.classList.toggle('leaving', !finish.hidden)
      if (age < 500 || previous === s) return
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
        scores.querySelectorAll('img').forEach((image, i) => {
          image.src = picture(crew[i].profile)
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
      again.className = p.ready ? 'chosen' : 'gold'
      html(el('#votes'), online(s).length > 1 ? votes(s) : '')
    },
  }
}
