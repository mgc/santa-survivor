import { duskDuration, december } from '../game/campaign.ts'
import { actorRise, weatherNow } from '../game/snowpack.ts'
import {
  bedDirection,
  beds,
  cabinElfScale,
  indoors,
  loftScale,
  loftX,
  porchDoor,
  porchReach,
  runnerEnd,
} from '../game/interior.ts'
import { launch, draw, flight, arrowSpeed, trace, maxFlight, releasedArrow } from '../game/bow.ts'
import { beltNumber, freeLookTarget, keyHint, keyName, layout } from './keys.ts'
import { carriedRadio } from './radio.ts'
import { recovery, melee, combatNear, guarding } from '../game/duel.ts'
import { benchCrow } from '../game/crow-flight.ts'
import { squareThreats } from '../game/combat.ts'
import { recipeFor } from '../game/tuning.ts'
import { canUnstrap } from '../game/wearables.ts'
import { flightTime } from '../game/drops.ts'
import {
  carried,
  isSaw,
  liftWindow,
  presentCapacity,
  type Load,
  type Saw,
} from '../game/cannon-body.ts'
import { sawWork } from '../game/saw.ts'
import { isRedwood, redwoodStrokes } from '../game/timber.ts'
import { MathUtils, Vector3 } from 'three'
import type { ChaseCamera } from '../camera.ts'
import { crownFlight } from '../crown.ts'
import { exposed } from './aim.ts'
import { isToolWeapon, shotTargets, weaponStats, type AttackItem } from '../game/damage.ts'
import { bearing, clamp, diff, dist, type Vec } from '../game/geometry.ts'
import { above, closestElf, nearestSled, cargoSize, driver } from '../game/hauling.ts'
import { fullGallop, horseName } from '../game/horse.ts'
import { horseSlots, riderSlot } from '../game/mounts.ts'
import { hitchedSled } from '../game/tow.ts'
import {
  target,
  toolSite,
  harvestLabel,
  refillSeconds,
  remaining,
  stationAt,
  facingBows,
  assist,
  type Target,
} from '../game/interaction.ts'
import {
  priorityDrops,
  canStow,
  gearNames,
  hasBow,
  isPriorityDrop,
  isBenchMaterial,
  isHat,
  isWearable,
  isToy,
  itemName,
  papers,
  isFood,
  type Food,
  type Item,
  products,
  tools,
  weapons,
  type Finish,
} from '../game/items.ts'
import { contributing, emerging, hopper, millStock, shortage } from '../game/machine.ts'
import { wispNeed } from '../game/orders.ts'
import { capacity, hasHighJump, spawnYaw, trapped, type Elf } from '../game/player.ts'
import { recipes } from '../game/recipes.ts'
import { tune } from '../game/rules.ts'
import { slapTarget } from '../game/slap.ts'
import { elevation, openFlank } from '../game/terrain.ts'
import { freezing, ice, intactIce, onIce } from '../game/ice.ts'
import { slipPose } from '../stride.ts'
import { canMakeSnowAngel } from '../game/snow-angel.ts'
import { maxHealth, online, wornHat, type Sled, type World } from '../game/world.ts'
import { bowMat, chest, mill, paperMat, snackbar, spawn, tree, wrap } from '../game/yard.ts'
import { departure, fenLead, places, soloConeTip, type Guide } from './guide.ts'
import { labelLayout } from './label-layout.ts'
import { guardView } from './guard.ts'
import { icon, itemIcon } from './icons.ts'
import {
  clock,
  colors,
  duskTime,
  cocktailBonus,
  popsicleBonus,
  foodEffect,
  wearBonus,
  huntingTip,
  el,
  hostile,
  html,
  names,
  preview,
  swatch,
  threat,
  txt,
} from './signs.ts'

const weather = { sun: 'Clear', snow: 'Snow', storm: 'Storm', fog: 'Fog' }
const frames = (n: number) => Math.min(100, Math.max(0, Math.round(n * 100))) + '%'
const bar = (pct: number) => '<span class="meter"><i style="width:' + frames(pct) + '"></i></span>'
const key = (code: string, verb: string) => '<kbd>' + keyName(code) + '</kbd> ' + verb
type Opponent = ReturnType<typeof slapTarget>
const strikeLabel = (opponent: NonNullable<Opponent>) =>
  'name' in opponent
    ? 'Slap ' + opponent.name
    : 'kind' in opponent
      ? 'Strike ' + hostile[opponent.kind]
      : 'Strike'
const line = (...parts: string[]) => {
  const content = parts.filter(Boolean).join('<i>·</i>')
  return content ? '<div>' + content + '</div>' : ''
}

function ledger(s: World, p: Elf) {
  const today = s.orders.filter((o) => o.day === s.day)
  const debt = s.orders.filter((o) => o.day < s.day && o.done < o.qty)
  const extras = s.parked.filter((o) => !o.forDay).length
  const here = dist(p, chest) < 8.8 || dist(p, mill) < 9.9 || dist(p, tree) < 7.5
  const lines = today
    .map(
      (o, i) =>
        icon(o.kind) +
        '<span>' +
        products[o.kind].order +
        '</span><b' +
        (i ? '' : ' id="count"') +
        (o.done === o.qty ? ' class="positive"' : '') +
        '>' +
        o.done +
        ' / ' +
        o.qty +
        '</b>',
    )
    .join('')
  const makeup = s.parked.filter((g) => g.forDay && g.forDay < s.day).length
  const some = here || debt.length || extras || makeup
  const short = names(debt).replace(/(\d) /g, '$1&nbsp;')
  const wisp = wispNeed(s)
  const lead = p.hp && fenLead(s)
  const gate = lead && departure('fen', p)
  const fen = gate
    ? gate.label + ' → Wisp Fen'
    : lead && dist(p, places.fen) < 15
      ? 'Wisp Fen'
      : 'Head to Wisp Fen'
  const supplies =
    lead && wisp <= s.stock.wisp
      ? 'Save wisps for tomorrow'
      : `<em>Wisps</em> ${wisp} needed · ${s.stock.wisp} in stock`
  return (
    '<div class="plaque' +
    (today.length > 1 ? ' condensed' : '') +
    '">' +
    (some ? '<span class="caption">Today</span>' : '') +
    (lines || '<span>Catch up on orders</span>') +
    '</div>' +
    (some
      ? '<div class="extra"><em>Make up</em> ' +
        (short || (makeup ? makeup + ' filled' : '—')) +
        ' &nbsp; <em>Extra</em> ' +
        extras +
        '</div>'
      : '') +
    (lead ||
    wisp ||
    s.stock.wisp ||
    (s.now - s.started < 15000 &&
      s.orders.some((o) => o.done < o.qty && recipeFor(s, o.kind).inputs.wisp))
      ? '<div class="extra">' +
        icon('wisp') +
        supplies +
        (lead
          ? '<br><em>' + fen + ' · Dusk in ' + lead + 's</em>'
          : wisp > s.stock.wisp
            ? '<br>Wisp Fen at dusk' + (s.dusk ? '' : ' · ' + duskTime(s) + ' left')
            : '') +
        '</div>'
      : '')
  )
}
function inventory(s: World, p: Elf, now: number) {
  function effect(k: Food, end: number, label: string) {
    return end > now
      ? `<div class="plaque swift ${k}" title="${foodEffect[k]}">${icon(k)} ${label} · ${Math.ceil((end - now) / 1000)}s</div>`
      : ''
  }
  const hat = wornHat(s, p)
  const feet = p.footwear?.kind
  const footwear = feet
    ? `<button class="plaque swift ${feet}" data-unstrap title="${wearBonus[feet]}" ` +
      `aria-label="Remove ${feet === 'shoes' ? 'snowshoes' : 'skis'}" aria-keyshortcuts="B"` +
      (canUnstrap(s, p) ? '>' : ' disabled>') +
      icon(feet) +
      (feet === 'shoes' ? gearNames.shoes : p.skiGlide ? 'Gliding' : 'Skis') +
      key('B', 'Remove') +
      '</button>'
    : ''
  const h = p.hand
  const hand = h
    ? '<div id="held" class="plaque hand">' +
      icon(itemIcon(h)) +
      '<span class="label">' +
      itemName(h) +
      (h.kind === 'bundle' ? ' · ' + h.items.length + '/' + capacity(p, s, now) : '') +
      '</span>' +
      (p.slip || p.sleepRound ? '' : key('X', 'Drop')) +
      '</div>'
    : ''
  const pack = p.pack
    .map(
      (k, i) =>
        '<span title="' +
        (k ? itemName(k) : 'Empty') +
        '">' +
        (k ? icon(k.kind) : '') +
        '<b>' +
        beltNumber(i) +
        '</b></span>',
    )
    .join('')
  return (
    '<div class="plaque hp' +
    (p.hp <= 0.35 * maxHealth(s, p) ? ' hurt' : '') +
    '">' +
    icon('heart') +
    Math.ceil(p.hp) +
    '</div>' +
    (hat
      ? `<div class="plaque swift ${hat}" title="${gearNames[hat]}">${icon(hat)} ${wearBonus[hat]}</div>`
      : '') +
    (p.armor
      ? `<div class="plaque swift armor" title="${gearNames.armor}">${icon('armor')} ${wearBonus.armor}</div>`
      : '') +
    footwear +
    effect('popsicle', p.swiftUntil, popsicleBonus) +
    effect('hotdog', p.jumpUntil, 'High jump') +
    effect('bearrito', p.strongUntil, 'Carry ' + capacity(p, s, now)) +
    effect('cocktail', p.cocktailUntil, cocktailBonus + ' damage') +
    effect('iceCream', p.quickUntil, 'Toys & wrap 2×') +
    hand +
    '<div id="slots" class="plaque pack">' +
    pack +
    '</div>'
  )
}
function sledControls(s: World, p: Elf, sled: Sled, freeLook = false) {
  if (p.sled) {
    return [
      p.pushing ? key('G', 'Release') : key('V', 'Dismount'),
      driver(sled) === p.id
        ? key(
            'WASD',
            freeLook
              ? 'Move · Release free look to steer'
              : layout === 'Controller'
                ? 'Steer with right stick · Pull back to brake'
                : 'Steer with mouse · ' + keyName('S') + ' brakes',
          )
        : '',
    ].filter(Boolean)
  }
  if (p.y || p.on || above(s, p)) return []
  return [
    !p.hand && !sled.pusher && !sled.hitched ? key('G', 'Push') : '',
    sled.riders.length < 2 ? key('V', 'Ride') : '',
  ].filter(Boolean)
}
const sledCount = (v: Sled) =>
  (v.hitched ? 'Hitched sled · ' : 'Sled · ') +
  cargoSize(v) +
  ' / ' +
  tune.sledCapacity +
  (v.gliding ? ' · Gliding' : '')

// The team starts within reach of each other. Keep the movement lesson
// until the player takes a step or turns to face a companion.
function inLine(s: World, p: Elf) {
  const at = spawn[p.i]
  return (
    s.day === 1 &&
    !s.made &&
    !p.hand &&
    dist(p, at) < 0.1 &&
    Math.abs(diff(p.yaw, spawnYaw(at))) < 0.4
  )
}

function directions(
  s: World,
  p: Elf,
  time: number,
  muted: boolean,
  guiding: boolean,
  opponent: Opponent,
  weapon?: AttackItem,
  q?: Target,
  swinging = false,
) {
  if (p.horse || p.slip || trapped(p, s.now) || freezing(s, p.id) || carried(s, p.id))
    return line(key('M', 'Map'), key('H', 'Help'), muted ? icon('muted') : '')
  const station = stationAt(p, s)
  const radio = carriedRadio(p) ? line('Hold ' + key('T', 'to broadcast'), key('Y', 'Voice')) : ''
  const play =
    p.hand?.kind === 'recorder'
      ? key(
          layout === 'Controller' ? 'Click' : 'Left mouse',
          p.playingRecorder ? 'Release to stop' : 'Hold to lure enemies',
        )
      : ''
  if (p.sleepRound) return radio + line(key('M', 'Map'))
  if (indoors(p)) {
    const direction = s.phase === 'working' && s.day < s.days && bedDirection(p)
    return (
      radio +
      line(
        play,
        direction ? key(direction, 'Your bed') : '',
        direction === 'S' ? '' : key('S', 'Exit'),
        canStow(p.hand) || p.pack.some(Boolean) ? key('1–3', 'Belt') : '',
        key('M', 'Map'),
      )
    )
  }
  const sled = q?.sled ? undefined : nearestSled(s, p)
  const h = p.hand
  const stacked = above(s, p)
  const standing = !p.y && !p.on && !stacked && !p.sled
  const vehicle = sled ? line(sledCount(sled), ...sledControls(s, p, sled)) : ''
  const gear = canStow(h)
  const site = !swinging && toolSite(p, q) ? (q?.cut ?? q?.patch) : undefined
  const use =
    weapon === 'bow'
      ? p.drawing
        ? keyHint('Release to shoot · RMB cancel')
        : 'Hold to draw'
      : site
        ? harvestLabel(site, s)
        : q?.kind === 'carcass' && !q.blocked && !swinging
          ? q.label
          : isToolWeapon(weapon)
            ? 'Swing ' + gearNames[weapon]
            : weapon === 'snowball'
              ? 'Throw ' + gearNames.snowball
              : 'Attack'
  const hand = gear
    ? line(
        play,
        weapon
          ? layout === 'Controller'
            ? key('C', use)
            : key('Click', 'or ' + key('C', use))
          : '',
        key('1–3', 'Stow or swap'),
      )
    : !h && !p.pushing && !stacked && p.pack.some(Boolean)
      ? line(key('1–3', 'Equip'))
      : ''
  const heldUp = p.on ? key('Q', 'Climb down') : stacked ? key('Q', 'Lower') : ''
  const lift =
    standing &&
    !inLine(s, p) &&
    !h &&
    closestElf(
      s,
      p,
      (friend) =>
        !friend.sled &&
        friend.hp > 0 &&
        !friend.on &&
        !friend.slip &&
        !friend.y &&
        !trapped(friend, s.now),
    )
  const carrier =
    (!h || gear) &&
    !p.pushing &&
    !stacked &&
    closestElf(s, p, (friend) => !!friend.hand && Math.abs(friend.y - p.y) < 1.9)
  const friends = heldUp
    ? line(heldUp)
    : q?.kind !== 'revive'
      ? line(
          q && opponent && 'name' in opponent ? key('F', strikeLabel(opponent)) : '',
          lift ? key('Q', 'Lift ' + lift.name) : '',
          carrier ? key('R', 'Snatch from ' + carrier.name) : '',
        )
      : ''
  // A station, pickup or revive owns the main prompt. Keep a valid strike
  // in view there too, including with gear carried over from Christmas Eve.
  const siege = s.phase === 'siege'
  const opening = siege && time < 10_000
  const combat = line(
    standing && combatNear(s, p)
      ? key('Shift', 'Dodge') + (melee(weapon) ? ' · ' + key('RMB', 'Guard') : '')
      : '',
    opponent && q && !('name' in opponent)
      ? key('F', strikeLabel(opponent))
      : opening && !opponent && (!p.swingAt || s.now - p.swingAt >= tune.cooldown)
        ? key('F', 'Strike')
        : '',
    opening && !q && !p.on ? 'Hold ' + key('E', 'to revive a fallen elf') : '',
  )
  const basic =
    station && !q?.menu && !(s.phase !== 'working' && (station === 'mill' || station === 'wrap'))
      ? key(
          'Tab',
          station === 'wrap'
            ? 'Choose paper'
            : station === 'mill'
              ? 'Mill orders'
              : station === 'bench'
                ? 'Workbench'
                : station === 'kitchen'
                  ? 'Snack bar'
                  : 'Chest',
        )
      : ''
  return (
    (p.hp ? vehicle + friends + hand + radio + combat : '') +
    (s.phase === 'working' &&
    (time < 10_000 || (s.day === 1 && !s.made && dist(p, spawn[p.i]) < 1.2)) &&
    p.hp &&
    !h &&
    !friends &&
    !q &&
    !opponent
      ? line(
          keyName('WASD') + ' move',
          layout === 'Controller'
            ? 'Right stick look'
            : document.pointerLockElement
              ? 'Esc release'
              : 'Click to look',
          key('E', 'Use'),
          key('Space', 'Jump'),
        )
      : '') +
    line(
      basic,
      key('M', s.phase === 'working' ? 'Map & orders' : 'Map & stock'),
      key('H', 'Help'),
      p.hp ? key('J', guiding ? 'Hide guide' : siege ? 'Find Santa' : 'Guide') : '',
      muted ? icon('muted') : '',
    )
  )
}

function sawCue(s: World, saw: Saw, now: number) {
  const age = saw.stroke ? now - saw.stroke.at : Infinity
  const trunk = saw.stroke && s.timber[saw.stroke.site]
  if (trunk?.fall && (trunk.strokes ? !trunk.fall.settled : age < 1800))
    return [
      trunk.strokes ? 'Timber! · ' + trunk.strokes + '/' + redwoodStrokes : 'Timber!',
      key('WASD', 'Move clear'),
    ]
  const work = sawWork(s, saw)
  if (!work && trunk?.strokes && trunk.fall?.settled && age < 14500 && s.patches[trunk.fall.site])
    return [
      'Redwood · ' + s.patches[trunk.fall.site] + ' wood · Saw or axe',
      key('WASD', 'Carry to the log'),
    ]
  if (!work)
    return [
      saw.motion.blocked ? 'Blocked · Turn together' : 'Carrying saw',
      key('WASD', 'Carry to a tree'),
    ]
  let cue: string
  if (work.kind === 'mill') cue = 'Help the mill'
  else if (work.kind === 'trim') cue = 'Cut sticks'
  else if (work.kind === 'log')
    cue = isRedwood(work.patch) ? 'Redwood log · ' + s.patches[work.patch.id] + ' wood' : 'Cut log'
  else if (work.patch.tool === 'saw') cue = 'Redwood'
  else cue = s.timber[work.site] ? 'Fell tree · 1/2' : 'Notch tree · 0/2'
  if (work.kind === 'tree' && work.patch.tool === 'saw')
    cue += ' · ' + (s.timber[work.site]?.strokes ?? 0) + '/' + redwoodStrokes
  return [cue, 'Move left and right together']
}

function carryPrompt(s: World, p: Elf, q: Target, now: number) {
  const box = q.present?.box
  const c = box ?? q.saw ?? s.cannon!,
    m = c.motion
  const hands = Object.keys(c.grips)
    .filter((id) => s.players[id])
    .sort((a, b) => s.players[a].i - s.players[b].i)
  const mine = c.grips[p.id]
  const reload =
    'readyAt' in c && c.readyAt > now
      ? 'Reloading · ' + Math.ceil((c.readyAt - now) / 1000) + 's'
      : ''
  const card = (heading: string, ...options: string[]) =>
    '<div class="sled-controls gun-controls"><strong>' +
    heading +
    '</strong>' +
    options
      .filter(Boolean)
      .map((option) => '<span>' + option + '</span>')
      .join('') +
    '</div>'
  if (box && !mine) {
    const count = box.toys.length
    const content = 'Big Present · ' + count + '/' + presentCapacity
    if (q.blocked)
      return card(content, q.blocked, !p.hand && !hands.length && count ? key('R', 'Unpack') : '')
    if (p.hand) return card(content, key('E', q.label), '4 toys earn 3×')
    if (hands.length)
      return card(
        'Lift now!' + bar(1 - (now - Object.values(c.grips)[0].at) / liftWindow),
        key('E', 'Join'),
      )
    return card(content, key('E', 'Lift together'), count ? key('R', 'Unpack') : 'Bring loose toys')
  }
  if (q.blocked) return card(q.blocked)
  if (mine && c.liftedAt === null)
    return card(
      'Waiting for a second elf' + bar(1 - (now - mine.at) / liftWindow),
      key('E', 'Let go'),
    )
  if (mine) {
    const strain = m.tension > 0.035
    const risk = Math.max(...hands.map((id) => m.pulls[id]?.iceSteps ?? 0)) / ice.steps
    const thin = hands.some((id) => m.pulls[id]?.iceSteps && intactIce(s, s.players[id]))
    if (isSaw(c) && !strain && !risk) {
      const [cue, ...actions] = sawCue(s, c, now)
      return card(cue, ...actions, key('X', 'Set down'))
    }
    let cue = 'Carrying'
    if (box)
      cue =
        box.toys.length === presentCapacity
          ? 'Big Present · 4 toys · 3×'
          : 'Set down to pack 4 toys'
    if (risk > 0) cue = thin ? 'Thin ice!' : 'Slipping!'
    if (m.blocked) cue = 'Blocked'
    if (strain) cue = box || q.saw ? 'Pull together!' : 'Ropes straining!'
    const arrows = !strain
      ? ''
      : hands
          .map((id) => {
            const pull = m.pulls[id]
            const v = pull && Math.hypot(pull.x, pull.z) > 0.05 ? pull : null
            const turn = v ? Math.round((diff(Math.atan2(v.x, -v.z), p.yaw) * 180) / Math.PI) : 0
            const elf = s.players[id]
            return (
              '<b class="pull' +
              (p.id === id ? ' self' : '') +
              '" style="--elf:' +
              colors[elf.profile?.color ?? elf.i] +
              ';--turn:' +
              turn +
              'deg" title="' +
              elf.name +
              '">' +
              (v ? '↑' : '•') +
              '</b>'
            )
          })
          .join('')
    return card(
      (strain ? '<span class="tugs">' + arrows + '</span>' : '') +
        cue +
        (box ? '' : ' · ' + hands.length + (q.saw ? '/2' : '/6')) +
        (strain ? bar(m.tension) : risk > 0 && !thin ? bar(risk) : ''),
      box ? key('WASD', 'Move together') : key('E', 'Let go'),
      key('X', 'Set down'),
    )
  }
  if (isSaw(c))
    return card(
      icon('saw') + ' ' + gearNames.saw,
      key('E', hands.length ? 'Lift now!' : 'Lift together'),
      'One elf per handle',
    )
  const lift =
    q.cannon!.slot >= 0
      ? key('E', hands.length ? 'Grab rope' : 'Lift together')
      : hands.length === 6
        ? 'All ropes taken'
        : 'Move to a side rope'
  if (hands.length)
    return card(c.liftedAt === null ? 'Lift now!' : 'Carrying · ' + hands.length + '/6', lift)
  if (q.cannon?.fire) return card('Cannon', reload || key('E', 'Fire'), 'Carry to turn')
  return card('Cannon', lift, reload || 'Fire from behind')
}

function escapeText(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function hitchHint(s: World, sled: Sled) {
  let nearest = 9
  let name = ''
  for (const slot of horseSlots) {
    const h = s[slot]
    if (!h || h.tamedAt === null || hitchedSled(s, slot)) continue
    const d = dist(h.motion, sled)
    if (d < nearest) {
      nearest = d
      name = horseName(h)
    }
  }
  return name ? ' · Line up behind ' + escapeText(name) + ' to hitch' : ''
}

function prompt(s: World, p: Elf, q: Target, paper: Finish, now: number, freeLook: boolean) {
  const t = p.hand
  if (q.kind === 'horse' && !q.sled) {
    const slot = q.horseSlot ?? (p.horse ? riderSlot(s, p.id) : 'horse')
    const h = s[slot]
    if (!h) return ''
    if (q.blocked)
      return (
        '<span>' + icon(h.tamedAt === null ? 'berry' : 'horseshoe') + ' ' + q.blocked + '</span>'
      )
    if (!p.horse)
      return (
        '<kbd>' +
        keyName('E') +
        '</kbd><span>' +
        escapeText(q.label) +
        '<small>' +
        (h.tamedAt === null
          ? icon('berry') + ' 1 berry'
          : h.riders.length
            ? 'Rear seat'
            : 'Front seat · You steer') +
        '</small></span>'
      )
    const sled = hitchedSled(s, slot)
    const speed = Math.hypot(h.motion.vx, h.motion.vz)
    const gait =
      speed >= fullGallop
        ? 'Full gallop'
        : speed > 8
          ? 'Canter'
          : speed > 3
            ? 'Trot'
            : speed > 0.15
              ? 'Walk'
              : 'At rest'
    const controls =
      p.horse === 'front'
        ? [key('W', 'Ride'), key('Space', 'Spur'), key('S', 'Brake')]
        : [(s.players[h.riders[0]]?.name ?? 'Front rider') + ' steers']
    controls.push(key('E', 'Dismount'))
    return (
      '<div class="sled-controls"><strong>' +
      icon('horseshoe') +
      ' ' +
      escapeText(horseName(h)) +
      ' · ' +
      gait +
      (speed > 0.8 && onIce(h.motion.x, h.motion.z) ? ' · Sliding' : '') +
      (sled ? ' · ' + icon('sled') + ' ' + cargoSize(sled) + ' / ' + tune.sledCapacity : '') +
      '</strong>' +
      controls.map((action) => '<span>' + action + '</span>').join('') +
      '</div>'
    )
  }
  if (q.cannon || q.present || q.saw) return carryPrompt(s, p, q, now)
  if (q.kind === 'carcass') {
    const action = q.blocked ? '' : `<kbd>${keyName('Click')}</kbd>`
    const loot = q.carcass?.kind === 'wolf' ? 'Meat, bone & wolf head' : 'Meat & bone'
    const detail =
      q.blocked || (layout === 'Controller' ? '' : `or press ${keyName('C')} · `) + loot
    return action + '<span>' + q.label + '<small>' + detail + '</small></span>'
  }
  const pickupKind = q.kind === 'crow' ? 'crowBody' : q.drop?.item.kind
  if (pickupKind && isWearable(pickupKind)) {
    const old = isHat(pickupKind)
      ? wornHat(s, p)
      : pickupKind === 'armor'
        ? p.armor?.kind
        : p.footwear?.kind
    const swap = old ? ' · Drops ' + gearNames[old] : ''
    return `<kbd>${keyName('E')}</kbd><span>Wear ${gearNames[pickupKind]}<small>${wearBonus[pickupKind]}${swap}</small></span>`
  }
  if (isBenchMaterial(pickupKind) && !canStow(t)) {
    const { tip } = huntingTip(s, pickupKind)
    return `<kbd>${keyName('E')}</kbd><span>${q.label}<small>${tip}</small></span>`
  }
  if (q.kind === 'drink') {
    const key = q.blocked ? '' : `<kbd>${keyName('E')}</kbd>`
    const sip = p.drinkAt && p.drinkAt === q.fountain?.fireAt && now - p.drinkAt < 1500
    const title = sip ? 'CHOCOLATE RAIN' : q.blocked ? gearNames.fountain : q.label
    const detail = q.blocked || `Heal to full · One drink every ${tune.fountainReset / 1000}s`
    return key + '<span>' + title + '<small>' + detail + '</small></span>'
  }
  if (q.kind === 'heal' && q.elf) {
    const cap = maxHealth(s, q.elf)
    const gain = Math.ceil(Math.min(cap - q.elf.hp, cap * tune.handJamHeal))
    return `<kbd>${keyName('E')}</kbd><span>${escapeText(q.label)}<small>${gearNames.handJam} · +${gain} HP</small></span>`
  }
  if (q.kind === 'eat' && q.blocked && t?.kind === 'handJam')
    return `<span>Health full<small>Face an injured elf to share ${gearNames.handJam}</small></span>`
  if (q.kind === 'eat' && !q.blocked && t && isFood(t.kind))
    return `<kbd>${keyName('E')}</kbd><span>${q.label}<small>${foodEffect[t.kind]}</small></span>`
  if (q.kind === 'bed' && q.blocked)
    return '<span>' + q.blocked + '<small>Enemies are inside the gates</small></span>'
  if (q.kind === 'bell')
    return q.blocked
      ? '<span>' + q.blocked + '</span>'
      : `<kbd>${keyName('E')}</kbd><span>${q.label}<small>Everyone in the valley can hear it</small></span>`
  if (q.kind === 'bed') {
    const crew = online(s)
    const count = crew.filter((elf) => elf.sleepRound === s.round).length
    const hint = crew.length > 1 ? `${count} of ${crew.length} in bed` : 'Ends the day early'
    return `<kbd>${keyName('E')}</kbd><span>${q.label}<small>${hint}</small></span>`
  }
  if (q.kind === 'door' && !indoors(p)) {
    const hint =
      s.day < s.days && s.phase === 'working'
        ? '<small>The day ends when everyone is in bed</small>'
        : ''
    return `<kbd>${keyName('E')}</kbd><span>${q.label}${hint}</span>`
  }
  if (q.kind === 'revive') {
    const progress =
      p.revive && p.revive.id === q.elf?.id ? (now - p.revive.at) / tune.reviveHold : 0
    return (
      'Hold <kbd>' +
      keyName('E') +
      '</kbd><span>' +
      q.label +
      '<span class="meter"><i style="width:' +
      frames(progress) +
      '"></i></span></span>'
    )
  }
  if (q.sled) {
    const link = q.kind === 'horse'
    const actions = link && nearestSled(s, p) !== q.sled ? [] : sledControls(s, p, q.sled, freeLook)
    if (!q.blocked) actions.unshift(key('E', escapeText(q.label)))
    // An empty sled's fallback label already lists G/V. On a loaded
    // sled, E and the relevant driving controls belong together too.
    let title = sledCount(q.sled)
    if (link) title = icon('link') + ' ' + (q.blocked || title)
    else if (q.blocked && !p.pushing && (!actions.length || q.label !== 'Sled'))
      title += ' · ' + keyHint(q.blocked)
    else if (p.pushing) title += hitchHint(s, q.sled)
    return (
      '<div class="sled-controls"><strong>' +
      title +
      '</strong>' +
      actions.map((action) => '<span>' + action + '</span>').join('') +
      '</div>'
    )
  }
  if (q.patch?.high && !p.on && q.blocked) {
    const icy = q.patch.item === 'ice'
    if (t?.kind === 'bow' || t?.kind === 'shotgun') {
      const aim = icy ? 'the cluster' : 'the cone'
      return (
        (icy ? '<span>Icicles<small>' : '<span>Pinecone<small>') +
        (t.kind === 'bow' ? 'Aim up at ' + aim + ' and release' : 'Face ' + aim + ' and shoot') +
        '</small></span>'
      )
    }
    if (!icy && t?.kind === 'axe')
      return '<span>Pinecone<small>Chop the trunk to drop the cone</small></span>'
    const n = q.patch.high + 1
    if (!icy && n === 2 && hasHighJump(p, s)) {
      if (p.y < tune.liftHeight)
        return `<kbd>${keyName('Space')}</kbd><span>Jump for pinecones<small>Press ${keyName('E')} at the top of your jump</small></span>`
    } else {
      const enough = Object.values(s.players).filter((q) => q.connected).length >= n
      const hint = enough
        ? n === 2
          ? `${keyName('Q')} · Lift a friend · Rider picks with ${keyName('E')}`
          : `${keyName('Q')} · Stack ${n} elves · Top elf picks with ${keyName('E')}`
        : !icy
          ? soloConeTip(n)
          : n === 2
            ? `Shoot one down · ${keyName('I')} to invite a friend`
            : keyName('I') + ' · Invite more friends'
      const name = icy ? 'Icicle' : 'Pinecone'
      return `<span>${name} · ${n} elves<small>${hint}</small></span>`
    }
  }
  if (q.patch?.tool === 'saw')
    return (
      '<span>' +
      q.label +
      ' · ' +
      remaining(s, q.patch) +
      ' wood<small>' +
      q.blocked +
      '</small></span>'
    )
  if (q.patch?.tool && !q.blocked) {
    if (!toolSite(p, q))
      return q.patch.tool === 'axe'
        ? s.timber[q.patch.id]?.fall
          ? '<span>Face the log to chop</span>'
          : '<span>Face the tree to chop</span>'
        : '<span>Face the vein to mine</span>'
    return (
      `<kbd>${keyName('Click')}</kbd><span>` +
      q.label +
      '<small>' +
      remaining(s, q.patch) +
      ` left · Hold to repeat · ${keyName('E')} to pick up</small></span>`
    )
  }
  if (q.blocked && q.patch?.tool && t?.kind === 'bundle')
    return (
      '<span>Unload at the chest or a sled<small>' +
      remaining(s, q.patch) +
      ' left here</small></span>'
    )
  if (q.blocked && q.patch?.tool && !t) {
    const slot = p.pack.findIndex((item) => item?.kind === q.patch?.tool)
    if (slot >= 0)
      return (
        `<kbd>${keyName(String(slot + 1))}</kbd><span>Equip the ${gearNames[q.patch.tool]}</span>`
      )
  }
  if (q.kind === 'tie' && !s.tying && !q.blocked)
    return `<kbd>${keyName('E')}</kbd><span>Tie a bow · +1<small>Optional · or deliver now</small></span>`
  if (q.kind === 'tie' && s.tying && !q.blocked && !t)
    return `<kbd>${keyName('E')}</kbd><span>${q.label}<small>Take it to the fir</small></span>`
  if (q.kind === 'wrap' && s.phase === 'working' && s.fold?.owner === p.id && !s.fold.toy.wrap)
    return s.owned.includes('ribbon')
      ? '<span>Pick up the parcel when ready</span>'
      : '<span>Stay nearby to collect the parcel</span>'
  if ((q.kind === 'wrap' || q.kind === 'tie') && s.phase === 'working' && isToy(t) && t.wrap) {
    if (s.owned.includes('ribbon') && !hasBow(t))
      return s.tying
        ? '<span>Bow station busy<small>Wait or deliver now</small></span>'
        : '<span>Ready to deliver<small>Or turn right to add a bow · +1</small></span>'
    return '<span>Ready to deliver<small>' + preview(s, t) + '</small></span>'
  }
  if (
    q.kind === 'wrap' &&
    s.fold?.toy.wrap &&
    !q.blocked &&
    !t &&
    !s.tying &&
    s.owned.includes('ribbon')
  )
    return `<kbd>${keyName('E')}</kbd><span>Take parcel<small>Deliver or add a bow on the right</small></span>`
  if (q.kind === 'wrap' && !s.fold && !q.blocked)
    return (
      `<kbd>${keyName('E')}</kbd><span>Wrap<small data-paper="` +
      paper +
      '">' +
      papers[paper] +
      (s.owned.some((k) => k !== 'basic' && Object.hasOwn(papers, k))
        ? ` · ${keyName('Tab')} to change`
        : '') +
      '</small></span>'
    )
  const pickup =
    !q.blocked &&
    !q.menu &&
    canStow(t) &&
    (q.kind === 'gather' ||
      q.kind === 'crow' ||
      q.kind === 'drop' ||
      q.kind === 'snowball' ||
      q.kind === 'defense' ||
      q.kind === 'barrel' ||
      q.kind === 'mill' ||
      q.kind === 'wrap' ||
      q.kind === 'tie')
  if (pickup) {
    const preferred =
      q.kind === 'wrap' && s.fold?.owner === p.id && t.kind === 'scissors' ? s.fold.slot : undefined
    const slot =
      preferred !== undefined && p.pack[preferred] === null ? preferred : p.pack.indexOf(null)
    return (
      `<kbd>${keyName('E')}</kbd><span>` +
      q.label +
      '<small>' +
      (q.cut
        ? s.timber[q.cut.id]
          ? 'Hold ' +
            keyName('C') +
            ' to ' +
            harvestLabel(q.cut, s).toLowerCase() +
            ' · ' +
            remaining(s, q.cut) +
            ' left · '
          : 'Hold ' +
            keyName('C') +
            ' to keep ' +
            (q.cut.tool === 'axe' ? 'chopping' : 'mining') +
            ' · '
        : q.patch
          ? remaining(s, q.patch) + ' left · '
          : '') +
      (slot < 0
        ? 'Belt full · Drops ' + itemName(t)
        : itemName(t) + ' moves to slot ' + beltNumber(slot)) +
      (q.patch?.high && p.on ? ` · ${keyName('Q')} to climb down` : '') +
      '</small></span>'
    )
  }
  if (
    q.kind === 'tree' &&
    s.phase === 'working' &&
    !t &&
    s.orders.every((order) => order.done === order.qty)
  )
    return '<span>All orders filled<small>Each extra parcel earns +1</small></span>'
  const detail =
    q.kind === 'tree' && s.phase === 'working' && isToy(t) && t.wrap
      ? preview(s, t)
      : q.kind === 'mill' && (s.mill.output.length || emerging(s)) && t
        ? 'Free your hands to take a toy'
        : (q.kind === 'mill' || q.kind === 'bench' || q.kind === 'kitchen') &&
            contributing(s, p, q.kind)
          ? q.kind === 'bench'
            ? 'The Workbench can use your bundle'
            : q.kind === 'kitchen'
              ? 'The Snack bar can use your bundle'
              : 'The mill can use your bundle'
          : q.kind === 'gather' && q.patch
            ? remaining(s, q.patch) +
              ' left' +
              (q.patch.high && p.on && !q.blocked ? ` · ${keyName('Q')} to climb down` : '')
            : q.kind === 'place' && !q.blocked
              ? `${freeLook ? 'Aim fixed' : 'Turn to aim'} · ${keyName('X')} drops loose`
              : ''
  return (
    (q.blocked ? '' : `<kbd>${keyName('E')}</kbd>`) +
    '<span>' +
    keyHint(q.blocked || q.label) +
    (detail ? '<small>' + detail + '</small>' : '') +
    '</span>'
  )
}
function machine(s: World, p: Elf, now: number, station: Vec, q?: Target) {
  const m = s.mill
  const r = m.running
  const tying = station === bowMat
  const f = tying ? s.tying : s.fold
  const boost = assist(p, s)
  const owner = s.players[f?.owner ?? '']
  if (station !== mill && f) {
    return (tying ? hasBow(f.toy) : f.toy.wrap)
      ? tying
        ? '<strong>Bow ready · +1</strong>'
        : '<strong>Parcel ready</strong>'
      : (tying ? '<strong>Tying bow · ' : '<strong>Folding · ') +
          Math.ceil(Math.max(0, f.finish - now) / 1000) +
          's</strong>' +
          bar(1 - (f.finish - now) / f.duration) +
          (!tying && boost && p.hand?.kind === 'scissors'
            ? `<small class="punch">${layout === 'Controller' ? '' : 'Click or '}${keyName('C')} · ` +
              boost +
              '</small>'
            : '<small>' +
              (owner?.connected ? owner.name : 'On the table') +
              ' · ' +
              products[f.toy.kind].name +
              '</small>')
  }
  const faster = r && (s.owned.includes('wand') ? 'wand' : recipes[r.kind].tool)
  const waiting = m.queue[0]
  const demand = waiting ? shortage(millStock(s), recipeFor(s, waiting.kind).inputs) : ''
  const title = m.output.length
    ? '<strong>' + m.output.length + ' / ' + hopper(s) + ' in chute</strong>'
    : ''
  if (r)
    return (
      title +
      '<div>' +
      products[r.kind].name +
      ' · ' +
      Math.ceil(Math.max(0, r.finish - now) / 1000) +
      's</div>' +
      bar(1 - (r.finish - now) / r.duration) +
      (emerging(s)
        ? '<small class="punch">Coming out' +
          (q?.kind === 'mill' && !q.menu ? ` · ${keyName('E')} to take` : ' at the chute') +
          '</small>'
        : r.wandUntil && now < r.wandUntil
          ? `<small class="punch">${gearNames.wand} · +30% speed</small>`
          : boost && p.hand?.kind !== 'scissors'
            ? '<small class="punch">' +
              (p.hand?.kind === 'wand'
                ? keyHint(boost)
                : `${layout === 'Controller' ? '' : 'Click or '}${keyName('C')} · ${boost}`) +
              '</small>'
            : faster && s.owned.includes(faster)
              ? '<small>Faster with ' + gearNames[faster] + '</small>'
              : '<small>Runs on its own</small>')
    )
  return title + (demand ? '<small>Need ' + demand + '</small>' : '')
}

const markedGear = new Set<string>([...tools, ...weapons])

const healthFlashMs = 400

function injured(s: World, q: Elf) {
  return q.hp > 0 && q.hp < maxHealth(s, q)
}

function healthBar(s: World, q: Elf) {
  const cap = maxHealth(s, q)
  const fraction = q.hp / cap
  const level = fraction <= 0.35 ? ' critical' : fraction <= 0.6 ? ' wounded' : ''
  return (
    `<span class="health elf-health${level}" role="meter" aria-label="${q.name}" ` +
    `aria-valuenow="${Math.ceil(q.hp)}" aria-valuemax="${cap}">` +
    `<i style="width:${frames(fraction)}"></i></span>`
  )
}

function labelHeight(s: World, q: Elf, stacked: boolean) {
  const seated = q.slip ? slipPose(q, s.now).down : 0
  const height = stacked ? 1.22 : q.hp ? 2.3 - 0.78 * seated : freezing(s, q.id) ? 1.46 : 1.1
  return q.y + (indoors(q) ? height * cabinElfScale : height + actorRise(s, q))
}

export function dayView(
  camera: ChaseCamera,
  paper: { readonly current: Finish },
  speaking: ReadonlySet<string>,
) {
  const order = el('#order'),
    timer = el('#clock'),
    belt = el('#belt'),
    help = el('#context'),
    cursor = el('#dot')
  const banner = el('#lesson'),
    marker = el('#guide'),
    tip = el('#prompt'),
    meter = el('#mill')
  const tags = el('#labels'),
    danger = el('#danger'),
    warning = el('#warning'),
    boss = el('#boss')
  const entries: HTMLElement[] = []
  const v = new Vector3()
  let used = 0
  const { put, reset, reserve } = labelLayout()
  const guard = guardView()
  function project(pos: Vec, lift: number) {
    // The Low far plane clips scenery, but a distant teammate or objective
    // can still be straight ahead. Check the camera side before projection.
    v.set(pos.x, elevation(pos.x, pos.z) + lift, pos.z).applyMatrix4(camera.matrixWorldInverse)
    const behind = v.z >= 0
    v.applyMatrix4(camera.projectionMatrix)
    return {
      x: (v.x + 1) * innerWidth * 0.5,
      y: (1 - v.y) * innerHeight * 0.5,
      behind: behind || v.z < -1,
    }
  }
  function label(title: string, cls: string) {
    if (!entries[used]) {
      const node = document.createElement('div')
      entries.push(node)
      tags.append(node)
    }
    const node = entries[used++]
    if (node.className !== cls) node.className = cls
    html(node, title)
    return node
  }
  function tag(pos: Vec, lift: number, title: string, cls = '', stacked = false) {
    const { x, y, behind } = project(pos, lift)
    if (behind || x < 20 || y < 25 || x > innerWidth - 20 || y > innerHeight * 0.86) return
    // In a lift, the next pair of boots occupies the usual label space.
    // Put each name beside its wearer's shoulder instead.
    let offset = 0
    if (stacked) {
      const left = x > innerWidth * 0.8
      const depth = Math.hypot(pos.x - camera.position.x, pos.z - camera.position.z)
      offset = (left ? -1 : 1) * (10 + (innerHeight * 0.68) / Math.max(4.2, depth))
      cls = (left ? 'stack-left ' : 'stack-right ') + cls
    }
    const node = label(title, cls)
    put(node, x, y, true, offset)
    return node.hidden ? undefined : node
  }
  const flashedAt: number[] = []
  function elfTag(s: World, q: Elf, title: string, cls = '', stacked = false) {
    // A sleeper's walking position is the step beside their bed. Anchor
    // their name and health to the pillow until they get back up.
    let node
    if (q.sleepRound) {
      const { pillowX, pillowZ, side, end } = beds[q.i]
      // Keep the two names by the window over the caps, clear of the stockings.
      const x = pillowX + (end ? side * 0.37 : 0)
      const pillow = { x: loftX + x / loftScale, z: pillowZ / loftScale }
      node = tag(pillow, end ? 3.2 : 3.03, title, cls)
    } else node = tag(q, labelHeight(s, q, stacked), title, cls, stacked)
    // Changing distance or equipment rebuilds the label. Only the first
    // visible meter for a given hit gets the flash.
    if (node && q.hitAt && s.now - q.hitAt < healthFlashMs && flashedAt[q.i] !== q.hitAt) {
      const meter = node.querySelector('.elf-health')
      if (meter) {
        flashedAt[q.i] = q.hitAt
        meter.classList.add('hit')
        setTimeout(() => meter.classList.remove('hit'), healthFlashMs)
      }
    }
    return node
  }
  function teammate(p: Elf, q: Elf, stacked: boolean, cls: string, s: World) {
    if (speaking.has(q.id)) cls += ' speaking'
    const health = injured(s, q) ? healthBar(s, q) : ''
    if (q.sleepRound) {
      elfTag(s, q, icon('moon') + q.name + health, cls)
      return
    }
    const now = s.now
    const d = dist(p, q)
    const cold = freezing(s, q.id)
    const status = cold ? ' · Freezing' : !q.hp ? ' · Down' : trapped(q, now) ? ' · Trapped' : ''
    const name = swatch(q) + q.name + status + (q.hp && guarding(q, now) ? icon('shield') : '')
    const distance = d > 8 ? ' · ' + Math.ceil(d) + ' m' : ''
    const toy = isToy(q.hand) ? icon(itemIcon(q.hand)) : ''
    const title = name + toy + distance + health
    if (elfTag(s, q, title, cls, stacked)) return

    direction(p, q, name + distance, cls, q.y >= p.y)
  }
  function direction(p: Elf, q: Vec, title: string, cls: string, above = false) {
    const same = p.x === q.x && p.z === q.z
    const angle = same ? (above ? 0 : Math.PI) : diff(bearing(p, q), p.yaw + camera.freeLook.yaw)
    if (!same && Math.abs(angle) > Math.PI / 2) return
    const x = Math.sin(angle),
      y = -Math.cos(angle)
    const scale = 1 / Math.max(Math.abs(x), Math.abs(y))
    const node = label(title + icon('arrow'), (x < 0 ? 'bearing left ' : 'bearing ') + cls)
    node.style.setProperty('--turn', angle.toFixed(3) + 'rad')
    put(node, innerWidth * (0.5 + x * scale * 0.46), innerHeight * (0.5 + y * scale * 0.4))
  }
  function droppedGear(s: World, p: Elf, load?: Load, guide?: Guide) {
    // Reuse the same forward half-circle and edge arrows as teammates.
    // Prioritize gear in the middle of the view when the yard is busy.
    const candidates: { pos: Vec; item: Item; range: number; angle: number }[] = []
    function mark(pos: Vec, item: Item) {
      if (indoors(p) !== indoors(pos) || (guide && dist(guide, pos) < 0.1)) return
      const range = dist(p, pos)
      if (range <= (item.kind === 'saw' ? 2.8 : tune.reach.drop)) return
      const angle = Math.abs(diff(bearing(p, pos), p.yaw + camera.freeLook.yaw))
      if (angle <= Math.PI / 2) candidates.push({ pos, item, range, angle })
    }
    for (const drop of s.dropped) {
      if (markedGear.has(drop.item.kind) && s.now >= drop.at + flightTime(drop))
        mark(drop, drop.item)
    }
    // Two-handled saws stay in the world when set down. A partner
    // waiting at one handle gets a separate, time-sensitive cue.
    if (!load && !indoors(p))
      for (const id in s.saws) {
        const saw = s.saws[id]
        if (saw.liftedAt !== null) continue
        if (!Object.keys(saw.grips).length) mark(saw.motion, { kind: 'saw', id: saw.id })
        else {
          const d = dist(saw.motion, p)
          if (d > 2.8 && d < 20) tag(saw.motion, 1.1, icon('saw') + ' Lift now!')
        }
      }
    candidates.sort((a, b) => a.angle - b.angle || a.range - b.range)
    for (const { pos, item, range } of candidates.slice(0, 3)) {
      const name = item.kind === 'cane' ? 'Candy Cane' : itemName(item)
      const title = icon(itemIcon(item)) + name + ' · ' + Math.ceil(range) + ' m'
      if (!tag(pos, 0.96, title, 'gear')) direction(p, pos, title, 'gear')
    }
  }
  function labels(s: World, p: Elf, others: Elf[], risk?: Set<string>, guide?: Guide) {
    used = 0
    // Keep the indoor signs clear of the larger elves' hats.
    if (indoors(p)) {
      for (const elf of [p, ...others]) {
        if (!elf.connected || !indoors(elf) || elf.sleepRound) continue
        const top = project(elf, elf.y + 2 * cabinElfScale)
        const feet = project(elf, elf.y)
        const h = feet.y - top.y
        reserve({ x: top.x, y: top.y + h / 2, w: h * 0.56, h })
      }
      if (s.phase === 'working' && s.day < s.days && !p.sleepRound) {
        const b = beds[p.i]
        // A portrait crop may only show the foot of the last bed. Keep
        // the marker on its own quilt even when the player stands beside it.
        const foot = project(b, 1.95)
        if (!foot.behind && foot.x >= 0 && foot.x <= innerWidth && foot.y <= innerHeight) {
          const x = b.x + b.side * (b.end ? 0.72 : 1.14) / loftScale
          const pt = project({ x, z: b.z }, 1.95)
          put(label(swatch(p) + 'Your bed', 'gear bunk'), pt.x, pt.y, true)
        }
      }
    }
    const load = carried(s, p.id)
    const riding = p.horse && riderSlot(s, p.id)
    if (injured(s, p)) {
      const stacked = !!p.on || !!above(s, p)
      elfTag(s, p, healthBar(s, p), 'own-health', stacked)
    }
    for (const q of others) {
      // Rescue markers already name their targets. Keep shared handles and
      // seats clear unless an injury needs a name and a health bar.
      if (!q.connected || q.id === guide?.playerId) continue
      if (indoors(q) !== indoors(p)) continue
      const sharing = load?.grips[q.id] || (riding && s[riding]?.riders.includes(q.id))
      if (sharing && !injured(s, q)) continue
      teammate(
        p,
        q,
        !!q.on || !!above(s, q),
        freezing(s, q.id) ? 'freezing' : !q.hp ? 'down' : risk?.has(q.id) ? 'exposed' : '',
        s,
      )
    }
    if (s.phase === 'working' && !indoors(p))
      for (const box of Object.values(s.presents)) {
        if (box.unmarked) continue
        const d = dist(box.motion, p)
        const count = box.toys.length
        if (guide?.icon === 'bigPresent' && dist(guide, box.motion) < 0.01) continue
        if (!box.grips[p.id] && d > 2.55 && d < 20)
          tag(
            box.motion,
            count === presentCapacity ? 2.57 : 1.98,
            icon('bigPresent') + ' Big Present · ' + count + '/' + presentCapacity,
          )
      }
    if (s.cannon && !load && !indoors(p)) {
      const d = dist(s.cannon.motion, p)
      if (d > 3.8 && d < 21) tag(s.cannon.motion, 3.02, icon('cannon') + ' Cannon')
    }
    if (!indoors(p))
      for (const slot of horseSlots) {
        const h = s[slot]
        if (!h || h.tamedAt === null || slot === riding) continue
        const d = dist(p, h.motion)
        const title =
          icon('horseshoe') +
          ' ' +
          escapeText(horseName(h)) +
          (d > 8 ? ' · ' + Math.ceil(d) + ' m' : '')
        if (!tag(h.motion, h.riders.length ? 4.05 : 3.43, title, 'horse'))
          direction(p, h.motion, title, 'horse')
      }
    const shown = new Set<string>()
    for (const z of s.enemies) {
      const d = dist(p, z)
      if (z.hp <= 0 || d > 35) continue
      const strike = z.attackAt > s.now
      if (z.kind !== 'santa') {
        // In a pack, mark the specific enemy whose next hit gets a bonus.
        const open = !strike && d < 5 && (z.opening ?? 0) > s.now
        const compact = !strike && !open && shown.has(z.kind)
        const name = open ? 'Exposed' : compact ? '' : hostile[z.kind]
        const hp =
          '<span class="health"><i style="width:' + frames(z.hp / z.maxHp) + '"></i></span>'
        if (
          tag(
            z,
            z.kind === 'bear' ? 2.5 : 1.9,
            name + hp,
            strike ? 'enemy warning' : open ? 'enemy opening' : compact ? 'enemy group' : 'enemy',
          )
        )
          shown.add(z.kind)
      }
    }
    for (const b of s.barrels) {
      if (b.explodeAt && dist(p, b) < 27) {
        const left = Math.max(0, b.explodeAt - s.now)
        tag(
          b,
          2.09,
          icon('threat') + ' Fuse · ' + (Math.ceil(left / 100) / 10).toFixed(1) + ' s',
          'enemy warning fuse',
        )
      }
    }
    // The east gate may be busy. Give friends and threats label priority,
    // then show the closest few defenses while they are doing work.
    const active = s.defenses.filter((b) => {
      // The close-up prompt already has the clock. Leave the spray clear.
      if (b.kind === 'fountain' && b.hp) {
        const distance = dist(p, b)
        if (distance > tune.reach.fountain && distance < 14) return true
      }
      if (b.kind === 'trap') {
        // While the jaws are closed, show just the release countdown.
        // The longer reset timer would sit over the trapped elf's head.
        if (!b.fireAt || s.now - b.fireAt >= tune.trapReset || dist(p, b) >= 11) return false
        const caught = (q: Elf) => q.connected && b.id === q.trap?.id && trapped(q, s.now)
        return !caught(p) && !others.some(caught)
      }
      if (!b.hitAt) return false
      return (b.hp ? s.now - b.hitAt < 4800 : s.now - b.hitAt < 2400) && dist(p, b) < 19
    })
    active.sort((a, b) => dist(p, a) - dist(p, b))
    let placed = 0
    for (const b of active) {
      const name = gearNames[b.kind]
      let caption: string
      if (b.kind === 'fountain' && b.hp && (!b.hitAt || s.now - b.hitAt >= 4800)) {
        const seconds = refillSeconds(b, s.now)
        caption = seconds ? 'Refill · ' + seconds + 's' : 'CHOCOLATE RAIN'
      } else if (b.kind === 'trap') {
        caption = 'Trap resets in ' + Math.ceil((tune.trapReset - s.now + b.fireAt) / 1000) + 's'
      } else if (b.hp) {
        const width = frames(b.hp / tune.defenseHP[b.kind])
        caption = `${name} · ${b.hp} HP<span class="health"><i style="width:${width}"></i></span>`
      } else caption = name + ' broken'
      const height = b.kind === 'trap' || !b.hp ? 0.74 : b.kind === 'fountain' ? 3.1 : 1.54
      if (tag(b, height, icon(b.kind) + caption, 'defense') && ++placed >= 3) break
    }
    if (indoors(p)) {
      if (tip.hidden && p.z >= 2.5) tag(runnerEnd, 1.46, 'Yard ↓', 'defense')
    } else if (!s.drill && dist(p, porchDoor) < 14 && p.z > -2.6 && dist(p, porchDoor) > porchReach)
      tag(porchDoor, 3.55, icon('bed') + 'Cabin', 'defense')
    if (!indoors(p) && !s.drill) {
      const counterDistance = dist(p, snackbar)
      if (counterDistance < 12 && counterDistance > tune.reach.kitchen)
        tag(snackbar, 1.96, icon('iceCream') + 'Snack bar', 'defense')
      for (const kind of priorityDrops) {
        const drop = s.dropped.find(
          (d) => d.item.kind === kind && dist(d, p) < 9 && s.now > d.at + tune.flight,
        )
        if (!drop || dist(drop, p) <= tune.reach.drop) continue
        tag(drop, 0.85, icon(kind) + gearNames[kind], 'defense')
      }
      for (const body of s.corpses) {
        if (body.kind === 'minion') continue
        const d = dist(body, p)
        if (d >= 9) continue
        if (body.kind === 'crow') {
          if (s.now >= body.at + body.duration && d > tune.reach.drop)
            tag(body, 0.85, icon('crowBody') + gearNames.crowBody, 'defense')
        } else if (!body.chop && d > 3 && s.now >= body.at + crownFlight() + 180) {
          const name = body.kind === 'wolf' ? 'Wolf carcass' : 'Bear carcass'
          tag(body, body.kind === 'wolf' ? 1.18 : 1.72, icon('axe') + name, 'defense')
        }
      }
    }
    droppedGear(s, p, load, guide)
    for (let j = used; j < entries.length; j++) entries[j].hidden = true
    const waiting =
      !p.hp &&
      !others.some((q) => q.connected && q.hp) &&
      Object.values(s.players).some((q) => !q.connected && q.hp)
    const rescuer =
      (!p.hp || trapped(p, s.now)) &&
      others.find(
        (q) =>
          q.connected &&
          q.hp &&
          q.revive?.id === p.id &&
          q.revive.hitAt === p.hitAt &&
          s.now - q.revive.at < tune.reviveHold + tune.inputTimeout,
      )
    const cold = freezing(s, p.id)
    let alert
    if (trapped(p, s.now))
      alert = rescuer
        ? rescuer.name + ' is freeing you'
        : 'Trapped · Free in ' + (Math.ceil((p.trap!.until - s.now) / 100) / 10).toFixed(1) + 's'
    else if (p.hp) {
      const recent = (c: Load) => c.landing?.crew.includes(p.id) && s.now - c.landing.at < 2450
      const dropped =
        Object.values(s.saws).find(recent) ?? Object.values(s.presents).find(recent) ?? s.cannon
      const drop = dropped?.landing
      if (dropped && drop && recent(dropped) && drop.cause !== 'set') {
        const name = isSaw(dropped) ? 'Saw' : 'toys' in dropped ? 'Present' : 'Cannon'
        if (drop.cause === 'split') alert = name + ' dropped · Too much tension'
        else if (drop.cause === 'ice') alert = name + ' dropped · Slipped on ice'
        else if (isSaw(dropped)) alert = 'Lift both saw handles together within 1 second'
        else
          alert =
            'toys' in dropped
              ? 'Lift from opposite sides within 1 second'
              : '2 or more elves needed to carry the cannon'
      } else alert = threat(s, p)
    } else if (rescuer) alert = rescuer.name + (cold ? ' is pulling you out' : ' is reviving you')
    else if (waiting)
      alert = (cold ? 'Freezing' : 'Downed') + ' · Waiting for a teammate to reconnect'
    else if (cold) alert = others.length ? 'Freezing · A teammate must pull you out' : 'Freezing'
    else if (canMakeSnowAngel(p, s)) alert = keyHint('Downed · WASD to crawl · Hold E for snow angels')
    else alert = `Downed · Use ${keyName('WASD')} to crawl to a friend`
    if (!alert && s.dusk && s.phase === 'working') {
      const count = s.gateWolves
      const pack = count > 1 ? count + ' wolves' : 'Wolf'
      if (s.deadline - s.now > duskDuration(s.days, s) - 6000)
        alert = count
          ? 'Dusk · ' + pack + ' at the ' + openFlank('east') + ' gate!'
          : 'Dusk · Wisps are out!'
      else if (s.northWolfAt && s.now - s.northWolfAt < 5000) alert = pack + ' at the north gate!'
    }
    warning.hidden = !alert
    if (alert) {
      txt(warning, alert)
      warning.classList.toggle('freezing', cold)
      warning.classList.toggle('jump-now', alert.includes('Jump now'))
      warning.classList.toggle('coal', alert.startsWith('Flaming coal'))
    }
  }
  function objective(p: Elf, g: Guide | undefined, q: Target | undefined, measured?: Vec) {
    // Let the pickup or chop prompt take precedence over a woodworking
    // lesson. Keep the waypoint and any teammate in need of rescue.
    const hunting =
      q?.kind === 'carcass' || q?.kind === 'crow' || (q?.drop && isPriorityDrop(q.drop.item))
    banner.hidden = !g?.tip || (!!hunting && !g.playerId)
    marker.hidden = !g
    if (!g) return
    if (!banner.hidden) html(banner, icon(g.icon) + '<span>' + keyHint(g.tip) + '</span>')
    const d = dist(p, g)
    if ((d < 3.7 && q && dist(g, q.pos) < 0.8) || (measured && dist(g, measured) < 0.8)) {
      marker.hidden = true
      return
    }
    const { x, y, behind } = project(g, g.high ? 1.4 + g.high * tune.liftHeight : 2.2)
    const leftLimit = Math.min(171, innerWidth * 0.158),
      rightLimit = innerWidth - leftLimit
    const off = behind || x < 0 || x > innerWidth || y < 0 || y > innerHeight
    // In view, the enemy health bar already identifies this target.
    if (g.icon === 'threat' && !off && d <= 35 && g.label !== hostile.crow) {
      marker.hidden = true
      return
    }
    const a = diff(bearing(p, g), p.yaw + camera.freeLook.yaw)
    const left = a < 0
    marker.classList.toggle('off', off)
    marker.classList.toggle('left', off && left)
    const label =
      '<div class="plaque">' +
      icon(g.icon) +
      g.label +
      (d > 8 ? ' · ' + Math.ceil(d) + ' m' : '') +
      (g.onward ? ' → ' + g.onward : '') +
      '</div>'
    html(marker, label + '<i class="shaft">' + icon('arrow') + '</i>')
    marker.style.setProperty('--turn', off ? a.toFixed(3) + 'rad' : '180deg')
    if (off) {
      const xx = left ? leftLimit : rightLimit
      const yy = innerHeight * (0.5 - 0.23 * Math.cos(a))
      put(marker, xx, yy)
    } else {
      const length = g.label.length + (g.onward ? 3 + g.onward.length : 0)
      const padding = Math.min(140, 46 + length * 4.5)
      put(
        marker,
        clamp(x, padding, innerWidth - padding),
        clamp(y, innerHeight * 0.21, innerHeight * 0.78),
      )
    }
  }
  function action(
    s: World,
    p: Elf,
    q: Target | undefined,
    now: number,
    opponent: Opponent,
    swing?: ReturnType<typeof shotTargets>[number],
  ) {
    // Working side by side, the nearer meter must not cover another
    // station’s marker or steal the tool user's progress display.
    const atTable =
      !!(s.fold || s.tying) &&
      dist(p, wrap) < 5.6 &&
      (q?.kind === 'wrap' ||
        q?.kind === 'tie' ||
        (q?.kind !== 'mill' && dist(p, wrap) < dist(p, mill)))
    const station = !atTable ? mill : s.tying && (!s.fold || facingBows(p, s)) ? bowMat : paperMat
    const visible =
      s.phase === 'working' &&
      dist(p, station) < 6.8 &&
      Math.abs(diff(bearing(p, station), p.yaw)) < 1.68
    const stats = visible ? machine(s, p, now, station, q) : ''
    meter.hidden = !stats
    if (stats) {
      html(meter, stats)
      // Keep the progress plaque above the toy forming inside the tank.
      const pt = project(station, atTable ? 2.925 : 3.83)
      put(
        meter,
        clamp(pt.x, innerWidth * 0.16, innerWidth * 0.84),
        clamp(pt.y, innerHeight * 0.166, innerHeight * 0.42),
      )
    }
    if (p.slip) {
      // Don't flash a prompt if the elf is already holding a direction.
      tip.hidden = !!p.slip.riseAt || now - p.slip.at < ice.fallTime + 80
      if (!tip.hidden) {
        tip.classList.remove('blocked')
        html(tip, key('WASD', 'Get up'))
        put(tip, innerWidth * 0.5, innerHeight * 0.89)
      }
      return
    }
    // A foe in reach takes priority over chopping or mining.
    if (swing && q?.patch?.tool && !q.blocked) q = undefined
    const at = q?.pos ?? swing ?? opponent
    tip.hidden = !at
    if (!at) return stats ? station : undefined
    const pt = project(at, 0.45)
    const centre = Math.abs(pt.x - innerWidth * 0.5) < innerWidth * 0.11
    const px = clamp(pt.x, innerWidth * 0.21, innerWidth * 0.79)
    // Put the prompt below the object. Leave room to see the ribbon on a
    // dropped gift and the point of contact between a tool and its seam.
    const low =
      q?.kind === 'drop' || q?.kind === 'gather' || q?.kind === 'defense' ||
      q?.kind === 'crow' || q?.kind === 'carcass'
    const py =
      pt.behind || centre
        ? innerHeight * 0.85
        : clamp(
            pt.y + innerHeight * (low ? 0.145 : 0.048),
            innerHeight * 0.35,
            innerHeight * (low ? 0.88 : 0.79),
          )
    if (q) html(tip, prompt(s, p, q, paper.current, now, camera.freeLook.active))
    else if (swing && isToolWeapon(p.hand?.kind)) {
      const hit =
        'Swing ' + gearNames[p.hand.kind] + ('kind' in swing ? ' at ' + hostile[swing.kind] : '')
      html(
        tip,
        `<kbd>${keyName('Click')}</kbd><span>` +
          hit +
          (layout === 'Controller' ? '' : `<small>or press ${keyName('C')}</small>`) +
          '</span>',
      )
    } else if (opponent) {
      html(tip, `<kbd>${keyName('F')}</kbd><span>` + strikeLabel(opponent) + '</span>')
    }
    tip.classList.toggle('blocked', !!q?.blocked && !q.sled)
    // The camera and sled move between worker updates at different rates.
    // Anchor the controls for everyone aboard, including the pusher.
    if (indoors(p)) {
      const atFeet = project(p, 0)
      const above = project(p, p.y + 2.5 * cabinElfScale)
      const bottom = atFeet.y + innerHeight * 0.117
      // At the near end, place the prompt on the rug beside the elf.
      // The camera follows their coat and the next bed is above their hat.
      if (q?.kind === 'bed' && bottom >= innerHeight * 0.88) {
        put(tip, atFeet.x, innerHeight * 0.81, false, -beds[p.i].side * innerHeight * 0.14)
        return
      }
      const y = bottom < innerHeight * 0.88 ? bottom : above.y - 24
      put(tip, clamp(atFeet.x, innerWidth * 0.23, innerWidth * 0.77), y)
    } else if (q?.cannon || q?.present || q?.saw) put(tip, innerWidth * 0.5, innerHeight * 0.85)
    else if (
      (q?.sled && (p.sled || q.kind === 'horse')) ||
      p.horse ||
      (q?.kind === 'place' && camera.freeLook.active)
    )
      put(tip, innerWidth * 0.5, innerHeight * 0.89)
    else put(tip, pt.behind ? innerWidth * 0.5 : px, py)
    return stats ? station : undefined
  }
  return function update(
    s: World,
    p: Elf,
    others: Elf[],
    now: number,
    elapsed: number,
    g: Guide | undefined,
    muted: boolean,
    guiding: boolean,
  ) {
    const working = s.phase === 'working'
    order.hidden = timer.hidden = !working
    boss.hidden = working
    if (working) {
      const remain = s.deadline - now
      html(order, ledger(s, p))
      html(
        timer,
        '<div class="plaque">' +
          icon(s.dusk ? 'moon' : 'sun') +
          '<b id="time">' +
          clock(remain) +
          '</b><small>Dec ' +
          december(s) +
          ' · ' +
          (s.dusk ? 'Dusk' : weather[weatherNow(s, now)]) +
          '</small></div>',
      )
      timer.classList.toggle('urgent', remain < 20000)
    } else if (s.phase === 'clearing') {
      const threats = squareThreats(s)
      const left = threats.length
      const count = left === 1 ? '1 enemy left' : left + ' enemies left'
      const raid = s.crows.some(benchCrow) && threats.every((t) => t.kind === 'crow')
      const hint = raid
        ? 'Shoot the crows or leave the yard together'
        : indoors(p)
          ? 'Return to the yard to help'
          : 'Deliveries closed'
      html(
        boss,
        `<div class="plaque clearing"><header><b>${icon('threat')} Clear the square</b><small>${count}</small></header><p>${hint}</p></div>`,
      )
    } else {
      const santa = s.enemies.find((z) => z.kind === 'santa')
      if (santa) {
        html(
          boss,
          '<div class="plaque"><header><b>Santa · ' +
            Math.ceil(santa.hp) +
            ' / ' +
            santa.maxHp +
            '</b><small>Retreat at ' +
            s.retreat +
            ' HP</small></header><span class="meter"><i style="width:' +
            frames(santa.hp / santa.maxHp) +
            '"></i><u style="left:' +
            frames(s.retreat / santa.maxHp) +
            '"></u></span></div>',
        )
      }
    }
    reset()
    const shield = guard(s, p, now)
    if (shield) put(shield, innerWidth / 2, innerHeight * 0.42)
    let q = target(p, s)
    const caught = p.slip || trapped(p, s.now) || freezing(s, p.id)
    const strike = caught || indoors(p) ? undefined : slapTarget(p, s)
    const opponent = strike && 'name' in strike && inLine(s, p) ? undefined : strike
    const held = caught || indoors(p) ? undefined : p.hand?.kind
    const weapon = isToolWeapon(held) ? held : weapons.find((k) => k === held)
    cursor.hidden =
      camera.freeLook.active || indoors(p) || !!carried(s, p.id) || (!!p.horse && !weapon)
    const released = weapon === 'bow' ? releasedArrow(s, p, now) : undefined
    const flying = released?.impact ? undefined : released
    const arrow = weapon === 'bow' ? (flying ?? launch(s, p, now)) : undefined
    const impact = arrow && trace(s, arrow, 0, maxFlight)
    const hits = arrow
      ? impact?.target
        ? [impact.target]
        : []
      : weapon
        ? shotTargets(s, p, weapon)
        : undefined
    const swing = isToolWeapon(held) && p.hp ? hits?.[0] : undefined
    if (q?.kind === 'carcass' && hits?.length) q = undefined
    const measured = action(s, p, q, now, opponent, swing)
    objective(p, g, q, measured)
    const risk = weapon ? exposed(s, p, weapon, hits) : undefined
    labels(s, p, others, risk, marker.hidden ? undefined : g)
    html(belt, inventory(s, p, now))
    const exposedNames = risk?.size
      ? [...risk].map((id) => (id === p.id ? 'You' : s.players[id].name))
      : []
    const caution = exposedNames.length
      ? '<div class="exposed">' +
        (risk?.has(p.id) ? 'Blast zone' : 'Friendly fire') +
        ' · ' +
        exposedNames.join(', ') +
        '</div>'
      : ''
    const look = camera.freeLook.active
      ? line('Free look · Release to return')
      : freeLookTarget(p) !== undefined
        ? line('Hold ' + key('RMB', 'for free look'))
        : ''
    html(
      help,
      caution + look + directions(s, p, elapsed, muted, guiding, opponent, weapon, q, !!swing),
    )
    cursor.classList.toggle('archery', !!arrow)
    const cluster = hits?.find((q) => 'patch' in q)
    cursor.classList.toggle(
      'tracking',
      !!cluster ||
        !!(impact?.target && 'crow' in impact.target && p.drawing?.crow === impact.target.id),
    )
    if (arrow) {
      const power = flying?.power ?? draw(p, now)
      // Project the real impact to account for the over-shoulder camera.
      // As the bow rises, bring the free sight in to canopy height to
      // reduce parallax when a bird passes just above the archer.
      const speed = arrowSpeed(arrow)
      const sightRange = 8 - 4.3 * MathUtils.smoothstep(arrow.angle, 0.72, 1.16)
      const aim =
        impact && (impact.target || impact.ms * speed < 18000)
          ? impact.point
          : flight(arrow, (1000 * sightRange) / speed)
      v.set(aim.x, aim.y, aim.z).project(camera)
      cursor.style.left = (1 + v.x) * 50 + '%'
      cursor.style.top = (1 - v.y) * 50 + '%'
      cursor.style.setProperty('--diameter', 15 + 32 * (1 - power) + 'px')
      cursor.style.setProperty('--power', frames(power))
      cursor.classList.toggle('full', power === 1)
      const strike = s.flashes.findLast(
        (f) => f.kind === 'arrowHit' && f.victimId === p.id && f.damage && now - f.at < 480,
      )
      // Santa's hit already floats above him for the entire crew.
      cursor.dataset.damage = strike && strike.enemyKind !== 'santa' ? '−' + strike.damage : ''
    } else if (cluster) {
      const pt = project(cluster, cluster.height)
      cursor.style.left = pt.x + 'px'
      cursor.style.top = pt.y + 'px'
      cursor.dataset.damage = ''
    } else {
      cursor.style.left = cursor.style.top = ''
      cursor.dataset.damage = ''
    }
    cursor.classList.toggle('risk', !!risk?.size)
    const ready =
      weapon && p.fireAt
        ? (now - p.fireAt) / (p.melee ? recovery(p.melee) : weaponStats[weapon].cooldown)
        : 1
    cursor.classList.toggle('aim', !!weapon)
    cursor.classList.toggle('cooling', ready < 1)
    if (ready < 1) cursor.style.setProperty('--charge', frames(ready))
    cursor.classList.toggle(
      'hit',
      now - p.boostAt < 145 || (!!p.melee?.hit && now - p.melee.hit < 112),
    )
    danger.classList.toggle('freezing', freezing(s, p.id))
    danger.style.opacity = String(
      Math.max(p.hp < 0.25 * maxHealth(s, p) ? 0.44 : 0, p.hitAt ? clamp(1 - (now - p.hitAt) / 420, 0, 1) : 0),
    )
  }
}
