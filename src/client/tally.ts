import type { Elf } from '../game/player.ts'
import { productIds, products } from '../game/items.ts'
import { demand } from '../game/orders.ts'
import { online, type Tally, type World } from '../game/world.ts'
import { el, html, txt, votes, type Send } from './signs.ts'
import { icon } from './icons.ts'
import { gift, letter, spell, sprig } from './tally-art.ts'
import { tallyCues as cue } from './tally-timing.ts'

const delay = (ms: number) => 'style="--cue:' + ms + 'ms"'
const roll = 250
function countdown(left: number) {
  return left === 0
    ? 'Christmas Eve · 0 days remaining'
    : left + ' ' + (left === 1 ? 'day' : 'days') + ' until Christmas Eve'
}
function opinion(t: Tally) {
  if (t.today < t.target) return '“A short shipment! Bring me the rest tomorrow.”'
  if (t.missing.length) return '“Good work today. Now finish what you owe me.”'
  if (t.extra) return '“Even more than I ordered. Splendid work.”'
  if (t.makeup) return '“All caught up! Fine work, little elves.”'
  return '“Every single present. Well done, little elves.”'
}

// Expose the settled figure to assistive technology through the entire roll.
const number = (n: number, at: number) =>
  `<b role="img" aria-label="+${n}" data-count="${n}" data-at="${at}">+${n}</b>`
function total(t: Tally, stage: 'night' | 'eve' | 'final') {
  const earned = stage === 'final' ? '<b>+' + t.earned + '</b>' : number(t.earned, cue.total - roll)
  const bank = stage === 'night' ? '<span>Banked to spend<b>' + t.bank + '</b></span>' : ''
  // On Christmas Eve the single parcel already shows the shift total.
  const shift = stage !== 'eve' ? '<span class="earned">Earned this shift' + earned + '</span>' : ''
  return `<div class="scoreline" ${delay(cue.total - roll)}>
    ${bank}${shift}<span>Run score<b>${t.score}</b></span>
  </div>`
}
type Parcel = { label: string; points: number; at: number; paper: string }
function boxes(t: Tally, last: boolean) {
  // The last shipment reveals the outcome. A siege defers the detailed
  // breakdown to the final score, without awarding its points a second time.
  const rows: Parcel[] = []
  if (last) {
    const missed = t.missing.length > 0
    rows.push({
      label: 'Earned this shift',
      points: t.earned,
      at: cue.fancy,
      paper: missed ? 'ruby' : 'mint',
    })
  } else {
    if (t.award)
      rows.push({
        label: 'First day · Team point',
        points: t.award,
        at: cue.award,
        paper: 'fir',
      })
    if (t.giftBonus)
      rows.push({
        label: 'Robots &amp; consoles',
        points: t.giftBonus,
        at: cue.award,
        paper: 'fir',
      })
    rows.push(
      { label: 'Toys made', points: t.made, at: cue.made, paper: 'blue' },
      { label: 'Extras delivered', points: t.extra, at: cue.extra, paper: 'ruby' },
      { label: 'Fancy delivered', points: t.fancy, at: cue.fancy, paper: 'mint' },
    )
    if (t.bigPresentBonus)
      rows.push({
        label: 'Big present · 3×',
        points: t.bigPresentBonus,
        at: cue.fancy,
        paper: 'fir',
      })
  }
  return rows
}
function outstanding(t: Tally) {
  if (!t.missing.length) return '<small>Nothing outstanding</small>'
  // Combine debt across dates, never across designs. The order book keeps
  // the dated lines, and the same five icons carry into the next workday.
  const totals = demand(t.missing)
  const lines = productIds
    .filter((k) => totals[k])
    .map(
      (k) =>
        '<span data-missing="' +
        k +
        '">' +
        icon(k) +
        totals[k] +
        ' ' +
        (totals[k] === 1 ? k : products[k].order.toLowerCase()) +
        '</span>',
    )
  return '<div class="missing"><small>Still owed</small>' + lines.join('') + '</div>'
}
function reveal(t: Tally, rows: Parcel[], left: number) {
  const last = left === 0
  const groups = rows
    .map(
      ({ label, paper, points, at }) =>
        `<div class="shipment" ${delay(at)}>
      <div class="surprise${points >= 100 ? ' wide' : ''}">
        ${gift(paper)}
        ${number(points, at + 110)}
      </div>
      <p>${label}</p>
    </div>`,
    )
    .join('')
  const post = last
    ? ''
    : `<div class="postal reveal" ${delay(130)}>
      ${t.target ? '<span>Today <b>' + t.today + ' / ' + t.target + '</b></span>' : '<span>Catch-up day</span>'}
      <span>Make up <b>${t.makeup}</b></span>
      <span>Extra <b>${t.extra}</b></span>
    </div>`
  const message = last
    ? t.missing.length
      ? '<h2>Santa is coming.</h2>' +
        outstanding(t) +
        '<small>Defend the workshop. Strike Santa until he retreats.</small>'
      : '<h2>' +
        (t.day === 5 ? 'All five orders filled!' : 'Every order filled!') +
        '</h2><p>“Well done, elves. You’ve earned your holiday.” <cite>— Santa</cite></p>'
    : '<p>' + opinion(t) + ' <cite>— Santa</cite></p>' + outstanding(t)
  return `<div class="plaque panel">
    ${sprig}${sprig}
    <header><div class="eyebrow etching">${countdown(left)}</div>
      <h1 id="tally-heading">Day ${t.day} complete</h1>
    </header>
    ${post}
    <div class="prizes">
      <canvas class="spell" aria-hidden="true"></canvas>
      <div class="groups">${groups}</div>
      ${total(t, last ? 'eve' : 'night')}
    </div>
    ${letter}
    <div class="review reveal" ${delay(cue.santa)}>${message}</div>
    <div id="next-night" class="etching reveal" ${delay(cue.santa + 100)}></div>
  </div>`
}
const letters = {
  vacation: ['Vacation', '“Every order is filled. You’ve earned a holiday.”'],
  freedom: ['Freedom', 'Santa fled up Timber Run. The workshop is yours.'],
  defeat: ['Defeat', 'Santa’s reign of terror continues.'],
}
// Wiping out during a shift never settles its order. Keep the actual run
// score and show what the crew delivered without inventing a nightly award.
function fallen(s: World) {
  return `<div class="eyebrow etching">Day ${s.day} · Final score</div>
    <h1>Defeat</h1><p>${s.started >= s.deadline ? 'The crew fell defending the square.' : 'The whole crew fell before the bell.'}</p>
    <div class="last-score">This shift · Made ${s.made} · Delivered ${s.parked.length}</div>
    <div class="scoreline"><span>Days complete<b>${s.day - 1}</b></span>
      <span>Run score<b>${s.score}</b></span></div>`
}
function final(t: Tally, ending: keyof typeof letters) {
  const [name, story] = letters[ending]
  return (
    '<div class="eyebrow etching">Christmas Eve · Final tally</div><h1>' +
    name +
    '</h1><p>' +
    story +
    '</p>' +
    '<div class="last-score"><span>Day ' +
    (t.day === 5 ? 'five' : 'twelve') +
    (t.target ? ' · Today ' + t.today + '/' + t.target : ' · Catch-up day') +
    ' · Make up ' +
    t.makeup +
    '</span>' +
    '<span>Made +' +
    t.made +
    ' · Extras +' +
    t.extra +
    ' · Fancy +' +
    t.fancy +
    (t.giftBonus ? ' · Robots &amp; consoles +' + t.giftBonus : '') +
    (t.bigPresentBonus ? ' · Big present +' + t.bigPresentBonus : '') +
    '</span></div>' +
    total(t, 'final')
  )
}

export function tally(send: Send) {
  const night = el('#tally'),
    finish = el('#outcome')
  const again = el('#again')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let round = -1,
    rolling: { token: HTMLElement; at: number; value: number }[] = [],
    cast: ReturnType<typeof spell>,
    next: HTMLElement
  again.onclick = () => send({ key: 'ready' })
  function update(s: World, p: Elf, now: number) {
    const age = Math.max(0, now - s.started),
      t = s.tally
    if (s.phase === 'tally' && t) {
      const left = s.days - t.day
      if (round !== s.round) {
        round = s.round
        night.className = !left ? (t.missing.length ? 'eve scarlet' : 'eve') : ''
        night.style.setProperty('--age', -age + 'ms')
        night.style.setProperty('--santa', cue.santa + 'ms')
        night.style.setProperty('--roll', roll + 'ms')
        const rows = boxes(t, !left)
        night.innerHTML = reveal(t, rows, left)
        next = el('#next-night')
        rolling = Array.from(night.querySelectorAll<HTMLElement>('[data-count]'), (token) => ({
          token,
          at: Number(token.dataset.at),
          value: Number(token.dataset.count),
        }))
        if (!reduced.matches && age < 3400)
          cast = spell(el<HTMLCanvasElement>('#tally .spell'), rows)
      }
      if (cast && (age >= 3400 || reduced.matches)) {
        el('#tally .spell').remove()
        cast = undefined
      }
      cast?.(age)
      for (const { token, at, value } of rolling) {
        const frame = reduced.matches ? 1 : Math.min(1, Math.max(0, (age - at) / roll))
        txt(token, '+' + Math.ceil(frame * value))
      }
      if (age >= cue.total || reduced.matches) rolling.length = 0
      const nextName =
        !left ? (t.missing.length ? 'Siege' : 'Vacation') : t.bank ? 'Dream Upgrades' : 'Dawn'
      txt(next, nextName + ' · ' + Math.max(0, Math.ceil((s.deadline - now) / 1000)) + 's')
    } else if (s.phase === 'vacation' || s.phase === 'freedom' || s.phase === 'defeat') {
      const delay = !t ? 2600 : s.phase === 'defeat' ? 6000 : 4000
      finish.hidden = age < delay
      if (finish.hidden) return
      if (round !== s.round) {
        round = s.round
        finish.className = s.phase
        html(el('#closing-score'), t ? final(t, s.phase) : fallen(s))
      }
      txt(again, p.ready ? 'Ready · Cancel' : 'Play again')
      again.className = p.ready ? 'chosen' : 'gold'
      html(el('#votes'), online(s).length > 1 ? votes(s) : '')
    }
  }
  return update
}
