import type { Elf } from '../game/player.ts'
import { productIds, products } from '../game/items.ts'
import { demand } from '../game/orders.ts'
import { online, type Tally, type World } from '../game/world.ts'
import { el, html, txt, votes, type Send } from './signs.ts'
import { icon, type Icon } from './icons.ts'

const delay = (ms: number) => 'style="--cue:' + ms + 'ms"'
function countdown(day: number) {
  return day === 5
    ? 'Christmas Eve · 0 days remaining'
    : 5 - day + ' ' + (day === 4 ? 'day' : 'days') + ' until Christmas Eve'
}
function opinion(t: Tally) {
  if (t.today < t.target) return '“A short shipment! I expect the missing toys tomorrow.”'
  if (t.missing.length) return '“A full shipment. Remember what you still owe me.”'
  if (t.extra) return '“Even more than I ordered. Splendid work.”'
  return '“Every single present. Well done, little elves.”'
}
const total = (t: Tally, locked: boolean) =>
  '<div class="scoreline"><span>Earned this shift<b>+' +
  t.earned +
  '</b></span>' +
  (locked ? '' : '<span>Banked to spend<b>' + t.bank + '</b></span>') +
  '<span>Run score<b>' +
  t.score +
  '</b></span></div>'

function boxes(t: Tally) {
  const row = (id: Icon, label: string, num: number, at: number) =>
    '<div class="shipment" ' +
    delay(at) +
    '><div class="surprise"><div class="lid"></div><div class="box"></div><span>' +
    icon(id) +
    '</span></div>' +
    '<p>' +
    label +
    '</p><b data-count="' +
    num +
    '" data-at="' +
    at +
    '">+0</b></div>'
  return (
    '<div class="groups">' +
    (t.award ? row('sun', 'First day · Team point', t.award, 2500) : '') +
    row('mill', 'Toys made', t.made, 4100) +
    row('parcel', 'Extras delivered', t.extra, 5800) +
    row('ribbon', 'Fancy delivered', t.fancy, 7500) +
    '</div>'
  )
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
function reveal(t: Tally) {
  const complete =
    '<header><div class="eyebrow etching">' +
    countdown(t.day) +
    '</div><h1>Day ' +
    t.day +
    ' complete</h1></header>'
  if (t.day === 5) {
    const missed = t.missing.length > 0
    return (
      complete +
      '<div class="last-letter reveal" ' +
      delay(2300) +
      '>' +
      (missed
        ? '<h2>Santa is coming.</h2>' +
          outstanding(t) +
          '<small>Defend the workshop. Strike Santa until he retreats.</small>' +
          total(t, true)
        : '<h2>All five orders filled</h2><p>“Well done, elves. You’ve earned your holiday.”</p>' +
          total(t, true)) +
      '</div>'
    )
  }
  return (
    complete +
    boxes(t) +
    '<div class="postal reveal" ' +
    delay(8750) +
    '><span>Today <b>' +
    t.today +
    ' / ' +
    t.target +
    '</b></span><span>Make up <b>' +
    t.makeup +
    '</b></span><span>Extra <b>' +
    t.extra +
    '</b></span></div>' +
    '<div class="reveal" ' +
    delay(9800) +
    '>' +
    total(t, false) +
    '</div>' +
    '<div class="review reveal" ' +
    delay(10850) +
    '><p>' +
    opinion(t) +
    '</p><b>— Santa</b>' +
    outstanding(t) +
    '</div>'
  )
}
const letters = {
  vacation: ['Vacation', '“Every order is filled. You’ve earned a holiday.”'],
  freedom: ['Freedom', 'Santa fled up Timber Run. The workshop is yours.'],
  defeat: ['Defeat', 'The last light went out. Santa claimed the workshop.'],
}
function final(t: Tally, ending: keyof typeof letters) {
  const [name, story] = letters[ending]
  return (
    '<div class="eyebrow etching">Christmas Eve · Final tally</div><h1>' +
    name +
    '</h1><p>' +
    story +
    '</p>' +
    '<div class="last-score"><span>Day five · Today ' +
    t.today +
    '/' +
    t.target +
    ' · Make up ' +
    t.makeup +
    '</span>' +
    '<span>Made +' +
    t.made +
    ' · Extras +' +
    t.extra +
    ' · Fancy +' +
    t.fancy +
    '</span></div>' +
    total(t, true)
  )
}

export function tally(send: Send) {
  const night = el('#tally'),
    finish = el('#outcome')
  const again = el('#again')
  let round = -1,
    rolling: HTMLElement[] = []
  again.onclick = () => send({ key: 'ready' })
  function update(s: World, p: Elf, now: number) {
    const age = now - s.started,
      t = s.tally
    if (!t) return
    if (s.phase === 'tally') {
      if (round !== s.round) {
        round = s.round
        night.className = t.day === 5 && t.missing.length ? 'scarlet' : ''
        night.style.setProperty('--age', -Math.max(0, age) + 'ms')
        night.innerHTML =
          '<div class="plaque panel">' + reveal(t) + '<div id="next-night"></div></div>'
        rolling = Array.from(night.querySelectorAll<HTMLElement>('[data-count]'))
      }
      for (const token of rolling) {
        const frame = Math.min(1, Math.max(0, (age - Number(token.dataset.at) - 330) / 750))
        txt(token, '+' + Math.round(frame * Number(token.dataset.count)))
      }
      const next = el('#next-night')
      const nextName =
        t.day === 5 ? (t.missing.length ? 'Siege' : 'Vacation') : t.bank ? 'Frost on Glass' : 'Dawn'
      txt(
        next,
        age >= (t.day === 5 ? 4000 : 12000)
          ? nextName + ' · ' + Math.max(0, Math.ceil((s.deadline - now) / 1000)) + 's'
          : '',
      )
    } else if (s.phase === 'vacation' || s.phase === 'freedom' || s.phase === 'defeat') {
      const delay = s.phase === 'defeat' ? 6000 : 4000
      finish.hidden = age < delay
      if (finish.hidden) return
      if (round !== s.round) {
        round = s.round
        finish.className = s.phase
        html(el('#closing-score'), final(t, s.phase))
      }
      txt(again, p.ready ? 'Ready · Cancel' : 'Play again')
      again.className = p.ready ? 'chosen' : 'gold'
      html(el('#votes'), online(s).length < 2 ? 'Invite another elf to replay' : votes(s))
    }
  }
  return update
}
