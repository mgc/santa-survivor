import { recipeFor, rulesFor, santaHit } from '../game/tuning.ts'
import { enemyDamage } from '../game/difficulty.ts'
import { december, shiftDuration } from '../game/campaign.ts'
import { graphicsButtons, type GraphicsControl } from '../graphics.ts'
import { keyHint, keyName, layout, layouts, setLayout } from './keys.ts'
import { controller } from './gamepad.ts'
import { designs } from '../game/designs.ts'
import { facingBows, stationAt, type Station } from '../game/interaction.ts'
import {
  benchMaterials,
  canStow,
  foods,
  gearNames,
  hasBow,
  ingredientIds,
  ingredientName,
  quantity as ingredientQuantity,
  supplyQuantity,
  ingredients,
  isToy,
  itemName,
  papers,
  productIds,
  products,
  stockText,
  type Finish,
  type Stock,
} from '../game/items.ts'
import {
  cycle,
  emerging,
  foldTime,
  hopper,
  shortage,
  stationSupplies,
  benchSupplies,
  benchShortage,
  kitchenSupplies,
  mealShortage,
  workTime,
} from '../game/machine.ts'
import { match, unmade, wispNeed } from '../game/orders.ts'
import type { Elf } from '../game/player.ts'
import { freezing } from '../game/ice.ts'
import { recipes, benchIds, benchCost, benchDesign, crafts, meals } from '../game/recipes.ts'
import { tune } from '../game/rules.ts'
import { canRestart, live, maxHealth, type World } from '../game/world.ts'
import { clamp } from '../game/geometry.ts'
import { hrtfEnabled, musicMuted, muted, toggleHrtf, toggleMusic, toggleSound } from '../audio.ts'
import { analytics, toggleAnalytics } from './analytics.ts'
import type { Destination } from './guide.ts'
import { icon, itemIcon, type Icon } from './icons.ts'
import {
  clock,
  closeKey,
  count,
  duskTime,
  toySchedule,
  wispHint,
  el,
  html,
  preview,
  foodEffect,
  wearBonus,
  swatch,
  threat,
  txt,
  type Send,
} from './signs.ts'
import { mapView, movePins } from './valley-map.ts'

const titles = {
  help: 'How to play',
  orders: 'Santa’s orders',
  mill: 'Magic Mill',
  bench: 'Workbench',
  kitchen: 'Snack bar',
  wrap: 'Wrapping table',
  chest: 'Shared chest',
}
const symbols: Record<Menu, Icon> = {
  help: 'flake',
  orders: 'map',
  mill: 'mill',
  bench: 'hammer',
  kitchen: 'iceCream',
  wrap: 'basic',
  chest: 'chest',
}
type Menu = Station | 'help' | 'orders'

function supplies(stock: Stock) {
  return (
    '<div class="supplies">' +
    ingredientIds
      .map(
        (k) =>
          '<button data-pin="' +
          k +
          '" title="' +
          (k === 'cone'
            ? `Find pinecones · Lift with ${keyName('Q')} or jump with a crow hat or hotdog · Pick with ${keyName('E')}`
            : 'Find ' + ingredients[k].singular) +
          '">' +
          icon(k) +
          '<span>' +
          ingredientName(k) +
          '</span><b>' +
          stock[k] +
          '</b></button>',
      )
      .join('') +
    '</div>'
  )
}
function orderBook(s: World, p: Elf) {
  if (s.phase === 'clearing')
    return `<div class="order-book"><h3>Clear the square</h3>
      <p class="small">Defeat the enemies inside the fences or draw them out through the gates. The crew loses if everyone falls.</p>
      <h3>Help each other</h3><p class="small">Hold ${keyName('E')} beside a fallen elf to revive them. Make weapons and defenses at the Workbench.</p>
      <h3>Deliveries closed</h3><p class="small">The mill and wrapping table are paused. Once the square is safe, the crew earns points for the shipment at the bell.</p></div>`
  const due = s.orders.filter((o) => o.day < s.day && o.done < o.qty)
  const n = unmade(s)
  const today = s.orders.filter((o) => o.day === s.day)
  const extra = s.parked.filter((t) => !t.forDay).length
  const makeups = s.parked.filter((t) => t.forDay && t.forDay < s.day).length
  const lines = (list: typeof due) =>
    list
      .map(
        (o) =>
          '<div class="line">' +
          icon(o.kind) +
          '<span>' +
          products[o.kind].name +
          (o.day < s.day ? ' · Dec ' + december(s, o.day) : '') +
          '<small>' +
          stockText(recipeFor(s, o.kind).inputs) +
          (o.done < o.qty && n[o.kind] && !s.owned.includes(recipes[o.kind].requires)
            ? (s.day === s.days ? ' · Missing ' : ' · Unlock ') +
              designs[recipes[o.kind].requires].name
            : '') +
          '</small></span>' +
          '<b class="' +
          (o.done === o.qty ? 'positive' : '') +
          '">' +
          o.done +
          ' / ' +
          o.qty +
          '</b></div>',
      )
      .join('')
  const jobs = productIds.flatMap((k) => (n[k] ? [n[k] + ' × ' + products[k].name] : []))
  return (
    '<div class="order-book"><h3>Today <small>Dec ' +
    december(s) +
    '</small></h3>' +
    (lines(today) || '<p class="small">Finish the outstanding orders.</p>') +
    (s.days === 12 ? `<p class="small">${toySchedule}</p>` : '') +
    '<h3>Make up <small>' +
    makeups +
    ' repaid today</small></h3>' +
    (due.length ? lines(due) : '<p class="small">No outstanding work.</p>') +
    '<h3>Extra <small>' +
    count(extra, 'delivery', 'deliveries') +
    '</small></h3><p class="small">Delivery bonuses stack. Extras, Fancy Paper and bows each add +1. ' +
    'Robots add +' +
    products.robot.deliveryBonus +
    ' and electronic toys +' +
    products.console.deliveryBonus +
    '.</p>' +
    (isToy(p.hand)
      ? '<div class="tag-preview">' + icon(itemIcon(p.hand)) + preview(s, p.hand) + '</div>'
      : '') +
    '<h3>Still to make</h3><p class="small">' +
    (jobs.join(' · ') || 'Every requested toy has been started.') +
    '</p>' +
    '<p class="small wisps">' +
    icon('wisp') +
    ' Wisps · ' +
    wispNeed(s) +
    ' needed · ' +
    s.stock.wisp +
    ' in stock<br>' +
    (s.days === 12 && s.day < s.days
      ? 'Save wisps at dusk for future electronic toys.'
      : 'Gather wisps at Wisp Fen at dusk.') +
    '</p></div>'
  )
}
function siegeBook(s: World) {
  const rules = rulesFor(s)
  const damage = enemyDamage(s.difficulty, santaHit(rules, s.dayCrew), rules)
  const warning =
    damage < tune.maxHealth
      ? `Each clean hit from Santa costs ${damage} HP.`
      : 'One clean hit from Santa downs you.'
  return (
    '<div class="order-book"><h3>Hold the workshop</h3>' +
    '<p class="small">Santa retreats at ' +
    s.retreat +
    ` HP. Slap with ${keyName('F')}. ${layout === 'Controller' ? 'Press' : 'Click or press'} ${keyName('C')} to swing an axe or use a weapon.</p>` +
    `<h3>Read his attacks</h3><p class="small">${warning} Back away from his swing. Jump with ${keyName('Space')} at the stomp. Run clear of the coal.</p>` +
    `<h3>Fight together</h3><p class="small">Hold ${keyName('E')} for ${tune.reviveHold / 1000} seconds near a fallen elf to restore half their health. If everyone falls, Santa wins.</p>` +
    '<h3>Stay supplied</h3><p class="small">The mill is closed. Make gear at the Workbench and cook at the Snack bar. Pick up extra gear from the ground.</p>' +
    '<h3>Watch your aim</h3><p class="small">Shots and blasts hurt friends. Keep clear of the blast ring when a fuse starts burning.</p></div>'
  )
}

function mill(s: World, stock: Stock, n: number, p: Elf) {
  const m = s.mill
  const arriving = emerging(s)
  const need = unmade(s)
  const total = m.queue.reduce((a, b) => a + b.qty, 0)
  const list = productIds
    .filter((k) => need[k] || s.owned.includes(recipes[k].requires))
    .sort((a, b) => Number(!!need[b]) - Number(!!need[a]))
    .map((k) => {
      const r = recipeFor(s, k)
      if (!s.owned.includes(r.requires)) {
        const hint =
          s.day === s.days
            ? 'No upgrades left. Prepare to fight Santa.'
            : `Unlock ${designs[r.requires].name} during Slumber.`
        return `<article class="entry">${icon(k)}<div><h4>${products[k].name} <small>Locked</small></h4>
          <p>${hint}</p></div></article>`
      }
      const queued = m.queue.reduce((sum, j) => sum + (j.kind === k ? j.qty : 0), 0)
      const remaining = Math.max(0, need[k] - queued)
      const next = remaining ? remaining + ' to queue' : match(s, k) ? 'Covered' : 'Extra'
      const short = shortage(stock, r.inputs, n)
      return (
        '<article class="entry">' +
        icon(k) +
        '<div><h4>' +
        products[k].name +
        ' <small>' +
        next +
        '</small></h4><p>' +
        stockText(r.inputs) +
        ' each · ' +
        Math.ceil(workTime(cycle(s, k), s.now, p.quickUntil) / 100) / 10 +
        's' +
        (products[k].deliveryBonus ? ' · +' + products[k].deliveryBonus + ' on delivery' : '') +
        '</p>' +
        '<p class="hasten">' +
        icon(r.tool) +
        ' ' +
        (r.tool === 'saw' ? `${gearNames.saw} or ${gearNames.wand}` : gearNames.wand) +
        ' speeds this up.</p>' +
        (k === 'walkieTalkie'
          ? '<p class="positive">Join voice with Y. Hold T to broadcast from your hand or belt.</p>'
          : '') +
        (r.inputs.wisp
          ? '<p class="positive">' + icon('wisp') + ' ' + wispHint(r.inputs.wisp) + '</p>'
          : k === 'bird'
            ? '<p class="positive">' +
              icon('cone') +
              ` Pick pinecones with ${keyName('E')}. For higher branches, lift with ${keyName('Q')} or chop the pine.</p>`
            : '') +
        (short ? '<p class="negative">Batch needs ' + short + '</p>' : '') +
        '</div><button data-queue="' +
        k +
        '" class="' +
        (remaining ? 'gold' : '') +
        '"' +
        (total + n > tune.queue ? ' disabled' : '') +
        '>Queue ×' +
        n +
        '</button></article>'
      )
    })
    .join('')
  const waiting = m.queue
    .map((j) => {
      const short = shortage(stock, recipeFor(s, j.kind).inputs)
      return (
        '<div class="line">' +
        icon(j.kind) +
        '<span>' +
        products[j.kind].name +
        ' ×' +
        j.qty +
        '<small class="' +
        (short ? 'negative' : 'positive') +
        '">' +
        (short ? 'Need ' + short : 'Materials ready') +
        '</small></span><button data-cancel="' +
        j.id +
        '">Cancel</button></div>'
      )
    })
    .join('')
  return (
    '<section><div class="menu-heading"><h3>Toys</h3>' +
    quantity(n) +
    '</div>' +
    list +
    '</section>' +
    '<section class="sidebar"><h3>At the chute <small>' +
    m.output.length +
    ' / ' +
    hopper(s) +
    '</small></h3>' +
    (m.output.length
      ? '<p class="small">' +
        m.output.map((t) => icon(t.kind) + ' ' + products[t.kind].name).join('<br>') +
        `</p><p class="positive">Close and press ${keyName('E')} to take one.</p>`
      : arriving
        ? '<p class="positive">' +
          products[arriving.kind].name +
          ` coming out! Close and press ${keyName('E')} to take it.</p>`
        : '<p class="small">A finished toy is worth 1 point. Wrap it before delivery.</p>') +
    '<h3>Running</h3><p class="small">' +
    (m.running
      ? icon(m.running.kind) + ' ' + products[m.running.kind].name + ' · Paid'
      : m.output.length >= hopper(s)
        ? 'Collect a toy to restart.'
        : 'Mill idle') +
    '</p>' +
    '<h3>Queue <small>' +
    total +
    ' / ' +
    tune.queue +
    '</small></h3>' +
    waiting +
    '<p class="small">Each toy uses chest stock and bundles held at the mill when work starts. Stay close or unload at the chest. Ready jobs can pass waiting ones.</p></section>'
  )
}
function quantity(n: number) {
  return (
    '<div class="stepper"><span>Quantity</span><button data-quantity="-1" aria-label="Decrease quantity"' +
    (n === 1 ? ' disabled' : '') +
    '>−</button><b id="quantity">' +
    n +
    '</b><button data-quantity="1" aria-label="Increase quantity"' +
    (n === tune.queue ? ' disabled' : '') +
    '>+</button></div>'
  )
}

function kitchen(pool: ReturnType<typeof kitchenSupplies>, n: number) {
  const rows = foods
    .map((k) => {
      const { cost, extra } = meals[k]
      const inputs = ingredientIds
        .filter((i) => cost[i])
        .map(
          (i) =>
            `<button data-pin="${i}">${icon(i)}${ingredientQuantity(i, n * cost[i]!)}</button>`,
        )
      if (extra) inputs.push(`<span>${icon(extra)}${supplyQuantity(extra, n)}</span>`)
      const need = mealShortage(pool, k, n)
      return `<article class="entry">${icon(k)}
      <div><div class="recipe-name"><h4>${gearNames[k]}</h4>
      ${need ? '<p class="negative">Need ' + need + '</p>' : ''}</div>
      <div class="ingredients">${inputs.join('<i>+</i>')}</div>
      <p class="positive">${foodEffect[k]}</p></div>
      <button data-craft="${k}" aria-label="Craft ${n} ${gearNames[k]}" class="gold" ${need ? 'disabled' : ''}>Craft ×${n}</button>
      </article>`
    })
    .join('')
  return `<section><div class="menu-heading"><h3>Recipes</h3>${quantity(n)}</div>${rows}</section>
    <section class="sidebar">
      <h3>Snack bar supplies</h3>
      <div class="line">${icon('snowball')} Snowballs <b>${pool.extras.snowball.length}</b></div>
      <div class="line">${icon('meat')} ${gearNames.meat} <b>${pool.extras.meat.length}</b></div>
      <div class="line">${icon('bearMeat')} ${gearNames.bearMeat} <b>${pool.extras.bearMeat.length}</b></div>
      <p class="small">Look west of the cabin for snowballs. Chop a fallen wolf or bear with an axe or sword for one block of meat and a bone.</p>
      <p class="small">Wear a crow hat or eat a hotdog to reach pinecones on middle branches. Jump with ${keyName('Space')} and pick with ${keyName('E')}.</p>
      <p class="small">Cook from your hand or belt, nearby elves’ hands and the chest. Extras land at your feet.</p>
      <h3>Take one for the road</h3>
      <p class="small">Eat with ${keyName('E')}, stow with ${keyName('1–3')} or drop with ${keyName('X')}. Eat the same food again to reset its timer.</p>
      <p class="small">When strength runs out, any materials over your carrying limit land beside you.</p></section>`
}

const benchPlans = {
  ...designs,
  wood: {
    name: ingredientName('wood'),
    family: 'Materials',
    effect: 'Make one piece of wood for toys or gear.',
  },
  wolfHat: {
    family: 'Millinery',
    name: gearNames.wolfHat,
    effect: wearBonus.wolfHat + ' while worn.',
  },
  crowHat: {
    family: 'Millinery',
    name: gearNames.crowHat,
    effect: 'Jump with Space and press E at the top to pick pinecones on middle branches.',
  },
}
function bench(s: World, pool: ReturnType<typeof benchSupplies>, n: number, family: string) {
  const owned = benchIds.filter((k) => {
    const design = benchDesign(k)
    return (!design || s.owned.includes(design)) && (k !== 'bigPresent' || s.phase === 'working')
  })
  const families = ['All', ...new Set(owned.map((k) => benchPlans[k].family))]
  const tabs =
    owned.length > 4
      ? '<nav>' +
        families
          .map(
            (f) =>
              '<button data-family="' +
              f +
              '" class="' +
              (f === family ? 'chosen' : '') +
              '">' +
              f +
              '</button>',
          )
          .join('') +
        '</nav>'
      : ''
  return (
    '<section><div class="menu-heading"><h3>Team designs</h3>' +
    quantity(n) +
    tabs +
    '</div>' +
    owned
      .filter((k) => family === 'All' || benchPlans[k].family === family)
      .map((k) => {
        const d = benchPlans[k]
        const extra = crafts[k].extra
        const need = benchShortage(pool, k, n)
        const shortageText = need ? 'Need ' + need : ''
        return (
          '<article class="entry">' +
          icon(k) +
          '<div><h4>' +
          d.name +
          ' <small>' +
          d.family +
          '</small></h4><p>' +
          (extra ? icon(extra) + ' ' : '') +
          benchCost(k) +
          ' each</p><p>' +
          keyHint(d.effect) +
          '</p>' +
          (shortageText ? '<p class="negative">' + shortageText + '</p>' : '') +
          '</div><button data-craft="' +
          k +
          '" class="gold"' +
          (shortageText ? ' disabled' : '') +
          '>Craft ×' +
          n +
          '</button></article>'
        )
      })
      .join('') +
    '</section><section class="sidebar">' +
    '<h3>Crafting</h3><p class="small">Your bundle → nearby elves’ bundles → chest</p>' +
    benchMaterials
      .map(
        (k) => `<div class="line">${icon(k)} ${gearNames[k]} <b>${pool.extras[k].length}</b></div>`,
      )
      .join('') +
    '<p class="small">Chop fallen wolves or bears with an axe or sword. Pick up fallen crows.</p>' +
    '<h3>Gear</h3>' +
    `<p class="small">Use ${keyName('1–3')} to stow or swap gear. Pick up extras with ${keyName('E')}.</p>` +
    (s.owned.includes('millinery') ||
    owned.includes('armor') ||
    owned.includes('shoes') ||
    owned.includes('skis')
      ? `<p class="small">Pick up hats, footwear or armor with ${keyName('E')} to wear them. The old item drops beside you.</p>`
      : '') +
    (owned.includes('barricade') || owned.includes('sled')
      ? `<h3>Defenses & sleds</h3><p class="small">Aim on open snow and press ${keyName('E')} to place.</p>`
      : '') +
    (owned.includes('bigPresent')
      ? `<h3>${designs.bigPresent.name}</h3><p class="small">Pack with ${keyName('E')}, unpack with ${keyName('R')}. Lift together from opposite sides.</p>`
      : '') +
    (owned.includes('saw')
      ? `<h3>${gearNames.saw}</h3><p class="small">Redwoods yield 4× the wood.</p>`
      : '') +
    '</section>'
  )
}
function chest(s: World, p: Elf) {
  const hand = p.hand
  const gear = canStow(hand)
  return (
    '<section><h3>Chest shelf <small>' +
    s.shelf.length +
    ' / ' +
    tune.shelf +
    '</small></h3>' +
    (s.shelf
      .map(
        (item) =>
          '<article class="entry">' +
          icon(itemIcon(item)) +
          '<div><h4>' +
          itemName(item) +
          '</h4>' +
          (isToy(item) ? '<p>' + preview(s, item) + '</p>' : '') +
          '</div><button data-take="' +
          item.id +
          '"' +
          (hand && !gear ? ' disabled' : '') +
          '>Take</button></article>',
      )
      .join('') ||
      '<p class="small">Nothing stored. Bring a toy, parcel, tool, kit or food to save it for later.</p>') +
    '</section>' +
    '<section class="sidebar"><h3>In hand</h3><p>' +
    (hand?.kind === 'barrel'
      ? icon('barrel') + ' Set the barrel down on open snow.</p>'
      : hand
        ? icon(itemIcon(hand)) +
          ' ' +
          itemName(hand) +
          '</p><button class="gold" data-store>' +
          (hand.kind === 'bundle' ? 'Unload all' : 'Store item') +
          '</button>'
        : 'Empty</p>') +
    (gear
      ? p.pack.includes(null)
        ? '<p class="small">Taking an item stows your gear in your belt.</p>'
        : '<p class="negative">Belt full · Taking an item drops your held gear.</p>'
      : '') +
    (s.phase !== 'working'
      ? '<h3>Last stand</h3><p class="small">Collection has closed. Store spare gifts to free your hands. The Workbench can still make weapons and defenses from stock.</p>'
      : `<h3>Shared supplies</h3><p class="small">The mill, Workbench and Snack bar can use chest stock and nearby bundles.</p><h3>Chute → Wrap → Tree</h3><p class="small">Use ${keyName('E')} at each stop. Only parcels delivered to the fir before the bell count.</p>`) +
    '</section>'
  )
}
function wrapping(s: World, p: Elf, paper: Finish) {
  const toy = isToy(p.hand) && !p.hand.wrap ? p.hand : undefined
  const bows = s.owned.includes('ribbon')
  const use = keyName('E')
  const now = toy && !s.fold && !facingBows(p, s)
  const bowStatus = s.tying
    ? hasBow(s.tying.toy)
      ? 'Ready'
      : 'Tying…'
    : Math.ceil(workTime(tune.tieBow, s.now, p.quickUntil) / 10) / 100 + 's'
  const finishes = Object.keys(papers) as Finish[]
  return (
    '<section><h3>' +
    (now ? 'Wrap this toy' : 'Choose your paper') +
    '</h3>' +
    finishes
      .map((k) => {
        const owned = s.owned.includes(k),
          selected = paper === k
        const action = now ? 'Wrap' : selected ? 'Selected' : 'Select'
        return (
          '<article class="entry' +
          (selected ? ' preferred' : '') +
          '">' +
          icon(k) +
          '<div><h4>' +
          papers[k] +
          (selected ? ' ' + icon('tick') : '') +
          ' <small>' +
          Math.ceil(workTime(foldTime(k), s.now, p.quickUntil) / 10) / 100 +
          's</small></h4><p>' +
          designs[k].effect +
          '</p></div><button data-wrap="' +
          k +
          '" aria-pressed="' +
          selected +
          '" aria-label="' +
          (now ? 'Wrap with ' : 'Use ') +
          papers[k] +
          '"' +
          (now ? ' data-toy="' + toy.id + '"' : '') +
          (!owned ? ' disabled' : selected ? ' class="chosen"' : now ? ' class="gold"' : '') +
          '>' +
          (owned ? action : 'Locked') +
          '</button></article>'
        )
      })
      .join('') +
    (bows
      ? `<article class="entry">${icon('ribbon')}<div><h4>Bow station <small>${bowStatus}</small></h4><p>Pick up a wrapped gift with <kbd>${use}</kbd>. Turn right and press <kbd>${use}</kbd> to add a bow for +1. Press <kbd>${use}</kbd> again to collect it.</p></div></article>`
      : '') +
    '</section><section class="sidebar"><h3>At the table</h3><p>' +
    (s.fold
      ? itemName(s.fold.toy) + ' · ' + (s.fold.toy.wrap ? 'Parcel ready' : 'Folding')
      : isToy(p.hand)
        ? icon(itemIcon(p.hand)) + ' ' + itemName(p.hand)
        : s.tying
          ? itemName(s.tying.toy) + ' · ' + bowStatus
          : 'Bring a loose toy from the mill.') +
    '</p>' +
    '<h3>Your choice <span>' +
    icon(paper) +
    ' ' +
    papers[paper] +
    '</span></h3>' +
    `<p class="small">New paper is selected automatically. Press <kbd>${keyName('E')}</kbd> to wrap. Use <kbd>${keyName('Tab')}</kbd> to change your choice until the next paper upgrade.</p>` +
    (s.owned.includes('bigPresent')
      ? `<h3>${designs.bigPresent.name} · 3×</h3><p class="small">Craft a box at the Workbench for 8 sticks. Pack 4 loose toys with ${keyName('E')} and carry it to the fir with a friend.</p>`
      : '') +
    `<h3>Faster folds</h3><p class="small">Carry scissors in your belt. Aim at the paper, then ${layout === 'Controller' ? 'press' : 'click or press'} ${keyName('C')} for each snip. ${bows ? 'Press ' + use + ' to take the parcel.' : 'Stay close to collect the parcel.'}</p><h3>Finish the trip</h3><p class="small">Carry your parcel to the fir. Press ${use} to deliver it before the bell.</p></section>`
  )
}

function shiftLength(s: World) {
  const duration = s.phase === 'working' ? s.deadline - s.started : shiftDuration(s.days, rulesFor(s))
  return duration % 60000 ? clock(duration) : duration / 60000 + ' minutes'
}

function controls(s: World) {
  const numpad = layout === 'Numpad'
  const row = (keys: string, label: string) =>
    '<div class="binding"><b>' +
    keys
      .split('/')
      .map((k) => '<kbd>' + keyName(k) + '</kbd>')
      .join(' ') +
    '</b><span>' +
    keyHint(label) +
    '</span></div>'
  const interact = row(
    'E',
    'Interact. Hold to revive or free a friend. When downed, tap for one snow angel or hold to keep sweeping.',
  )
  const settings =
    '<button data-sound>' +
    icon(muted() ? 'muted' : 'audio') +
    (muted() ? ' Turn sound on' : ' Mute sound') +
    '</button> <button data-music>' +
    (musicMuted() ? 'Enable music' : 'Mute music') +
    '</button> <button data-hrtf role="switch" aria-label="3D audio (HRTF)"' +
    ` aria-checked="${hrtfEnabled()}" title="Use headphones for directional voices and sound effects">` +
    (hrtfEnabled() ? '3D audio (HRTF) · On' : '3D audio (HRTF) · Off') +
    '</button> <button data-fullscreen aria-keyshortcuts="L"' +
    (document.fullscreenEnabled ? '' : ' disabled title="Fullscreen unavailable here"') +
    '>' +
    (document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen') +
    ' <kbd>L</kbd></button> <button data-fps aria-keyshortcuts="P">' +
    (el('#fps').hidden ? 'Show FPS' : 'Hide FPS') +
    ' <kbd>P</kbd></button>' +
    (!toggleAnalytics
      ? ''
      : ` <button data-analytics role="switch" aria-label="Share game statistics"
          aria-checked="${!!analytics}" title="Share milestones, errors, country and a random browser ID">
          Share game statistics · ${analytics ? 'On' : 'Off'}</button>`)
  if (layout === 'Controller')
    return (
      '<section><h3>In the yard</h3>' +
      row('WASD', 'Move relative to your view. Tilt gently to walk slowly.') +
      row('Right stick', 'Look around, aim and steer') +
      row('Space', 'Jump with your load') +
      interact +
      row('Tab', 'Open a station or choose wrapping paper') +
      row('X', 'Drop your load or close a menu') +
      row('1–3', 'D-pad left, up or right to stow or equip gear') +
      row('M', 'Map, orders and stock. Reset in practice.') +
      row('J', 'Toggle the guide or clear a waypoint') +
      row('H', 'Open or close these controls') +
      '<h3>Controller</h3><p role="status" class="pad-status">' +
      controller.status +
      '</p>' +
      '<p class="small">Button names follow the Xbox layout. The keyboard and mouse still work.</p>' +
      settings +
      '</section><section><h3>Combat & teamwork</h3>' +
      row(
        'C',
        'Attack or help. Hold to keep chopping or mining. Hold and release to shoot a bow.',
      ) +
      row('RMB', 'Block, parry or cancel a bow shot. Hold for free look with a sled or trap.') +
      row('Shift', 'Roll to dodge. From rest, you roll back.') +
      row('F', 'Slap together to interrupt an enemy') +
      row('Q', 'Press the left stick to lift, lower or climb down') +
      row('R', 'Press the right stick to snatch or unpack a big present') +
      row('B', 'Remove skis or snowshoes') +
      row('G', 'Push or release a sled') +
      row('V', 'Ride or dismount. Centre the left stick to glide downhill. Pull back to brake.') +
      row('I', 'Copy the invite link') +
      '<h3>Menus</h3><p class="small">Use the D-pad or left stick to move, <kbd>A</kbd> to select and <kbd>B</kbd> to go back. Use <kbd>LB</kbd> and <kbd>RB</kbd> to step through every button.</p>' +
      '<p class="small">For a combination like <kbd>↓ + X</kbd>, hold D-pad down and press the face button.</p></section>'
    )
  return (
    '<section><h3>In the yard</h3>' +
    (numpad
      ? '<div class="binding"><b class="move-pad"><kbd>5</kbd><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd></b><span>5 forward · 1 left · 2 back · 3 right<br>Works with Num Lock on or off.</span></div>' +
        row('Drag', 'Look around. Double-click to capture, Esc to release.')
      : row('WASD', 'Run at ' + tune.speed + ' m/s relative to your view') +
        row('Drag', 'Look around with a free mouse') +
        row('Click/Esc', 'Double-click to capture. Esc releases the mouse.')) +
    row('Space', 'Jump with your load') +
    row('Shift', 'Roll to dodge. From rest, you roll back.') +
    interact +
    row('Tab', 'Open a station or change your wrapping paper') +
    row('X', 'Close a menu or drop what you’re holding') +
    row('M', 'Map, orders and stock') +
    row('J', 'Toggle the next-step guide') +
    row('N/K', 'Mute all sound with N or just music with K') +
    settings +
    '<h3>Day one</h3><p class="small">Make an axe at the Workbench with 2 sticks and 1 stone. Chop oaks for logs or small trees for sticks. Trade 4 sticks for 1 wood. ' +
    `Cook at the Snack bar in the workshop. In the cabin, press ${keyName('E')} at your bed to get in or out. The day ends when everyone is in bed.</p></section>` +
    '<section><h3>Together</h3>' +
    row('I', 'Copy the invite link at any time') +
    row(
      'Y/T',
      'Y opens voice. Hold T to talk or tap to mute.' +
        (s.owned.includes('electronic')
          ? ` With a ${products.walkieTalkie.name}, hold T to broadcast.`
          : ''),
    ) +
    row(numpad ? '1–3' : '1/2/3', 'Stow or equip. A full belt drops your gear on pickup.') +
    row('F', 'Slap in pairs to interrupt wolves and guards') +
    row(
      'RMB',
      'Face a foe to block. Tap before impact to parry. With a sled or trap, hold RMB or Z for free look.',
    ) +
    row('R', 'Snatch from a carrier or unpack a big present') +
    row('Q', 'Lift a friend, lower them or climb down') +
    row('B', 'Remove skis or snowshoes') +
    (numpad
      ? row('G', 'Push or release a sled') +
        row(
          'V',
          'Ride or dismount. Steer with the mouse. Release Num 5 downhill to glide. Num 2 brakes.',
        )
      : row(
          'G/V',
          'Push or ride a sled. Repeat to leave. Mouse steers. Release W downhill to glide. S brakes.',
        )) +
    row(
      'Click/C',
      numpad
        ? 'Attack or speed up work. Hold to chop or mine. C also works. Watch for friendly fire.'
        : 'Click or press C to attack or help. Hold to chop or mine. With a bow, hold to draw and release to fire. Right-click cancels. Watch for friendly fire.',
    ) +
    '<h3>After dusk</h3><p class="small">Shifts last ' +
    shiftLength(s) +
    '. With ' +
    duskTime(s) +
    ' left, wisps appear at Wisp Fen. Thin ice can break on each step (20% running, 5% walking slowly). Craft footwear at the Workbench and pick it up to wear it. Skis and snowshoes halve both risks. Follow tracks to cross drifts. Skis glide downhill. Pull back to brake. Sleds gain speed in fresh snow. Clear the square at the bell. If everyone falls, the game ends.</p></section>'
  )
}

type Navigate = (where: Destination | 'guide' | undefined) => void
export function menus(
  send: Send,
  changed: () => void,
  navigate: Navigate,
  selectPaper: (choice: string, toy?: string) => void,
  toggleFullscreen: () => void,
  toggleFps: () => void,
  graphics: GraphicsControl,
) {
  const host = el('#modal')
  let page: Menu | undefined,
    qty = 1,
    last = -Infinity,
    family = 'All'
  function close() {
    if (!page) return
    host.hidden = true
    page = undefined
    host.replaceChildren()
    changed()
  }
  function open(next: Menu) {
    const first = !page
    page = next
    if (first) changed()
    qty = 1
    family = 'All'
    last = -Infinity
    host.hidden = false
    host.innerHTML =
      '<article class="plaque panel"><header><h2>' +
      icon(symbols[next]) +
      '<span>' +
      titles[next] +
      '</span></h2>' +
      (next === 'help'
        ? `<label class="control-layout">Input <select name="controls">${layouts.map((name) => `<option>${name}</option>`).join('')}</select></label>${graphicsButtons(graphics.low)}`
        : next === 'bench'
          ? '<div class="bench-actions"><button type="button" data-character>Character</button><button type="button" data-tune hidden>Difficulty</button></div>'
          : '') +
      '<div id="menu-health" hidden></div><div id="station-time"></div><button data-close aria-label="Close">Close <kbd></kbd></button></header><div class="stock"></div><div class="menu-body"></div><footer></footer></article>'
    closeKey(el('#modal [data-close]'))
    const selector = host.querySelector('select')
    if (selector) {
      selector.value = layout
      selector.onchange = () => {
        setLayout(layouts[selector.selectedIndex])
        closeKey(el('#modal [data-close]'))
        changed()
        last = -Infinity
      }
    }
  }
  host.onclick = (e) => {
    if (e.target === host) {
      close()
      return
    }
    const btn = (e.target as Element).closest('button')
    if (!btn || btn.disabled) return
    const d = btn.dataset
    // Keep the menu open beneath its native dialogs.
    if ('character' in d || 'tune' in d || 'restart' in d) return
    if (d.graphics) {
      graphics.choose(d.graphics === 'low')
      return
    }
    if ('fps' in d) {
      toggleFps()
      return
    }
    if ('analytics' in d) {
      toggleAnalytics?.()
      last = -Infinity
      return
    }
    if ('fullscreen' in d) {
      toggleFullscreen()
      return
    }
    if ('invite' in d) {
      el('#invite').click()
      return
    }
    if ('voiceMenu' in d) {
      el('#voice').click()
      return
    }
    if ('newRoom' in d) {
      el('#new-room').click()
      return
    }
    if ('quantity' in d) {
      qty = clamp(qty + Number(d.quantity), 1, tune.queue)
      last = -Infinity
      return
    }
    if (d.family) {
      family = d.family
      last = -Infinity
      el('#modal .menu-body').scrollTop = 0
      return
    }
    if ('sound' in d || 'music' in d || 'hrtf' in d) {
      if ('sound' in d) toggleSound()
      else if ('hrtf' in d) toggleHrtf()
      else toggleMusic()
      last = -Infinity
      return
    }
    if ('cancel' in d) {
      send({ key: 'cancel', id: Number(d.cancel) })
      return
    }
    if ('queue' in d) send({ key: 'queue', choice: d.queue, qty })
    if ('craft' in d) send({ key: 'craft', choice: d.craft, qty })
    if ('take' in d) send({ key: 'take', id: Number(d.take) })
    if ('store' in d) send({ key: 'store' })
    if (d.wrap) selectPaper(d.wrap, d.toy)
    if ('pin' in d) navigate(d.pin as Destination)
    if ('clear' in d) navigate(undefined)
    if ('guide' in d) navigate('guide')
    if ('open' in d) {
      open(d.open as Menu)
      return
    }
    close()
  }
  function update(s: World, p: Elf, now: number, paper: Finish, where?: Destination) {
    if (!page) return
    const book = page === 'orders' || page === 'help'
    const closed = s.phase !== 'working' && (page === 'mill' || page === 'wrap')
    if (closed || (!book && (!live(s) || stationAt(p, s) !== page))) {
      close()
      return
    }
    if (now - last < 160) return
    last = now
    if (page === 'bench') el('#modal [data-tune]').hidden = !!s.trial
    const health = el('#menu-health')
    health.hidden = !live(s) || (s.phase !== 'siege' && !s.dusk && p.hp === maxHealth(s, p))
    if (!health.hidden) {
      const alert = p.hp
        ? threat(s, p)
        : freezing(s, p.id)
          ? 'Freezing · Waiting for rescue'
          : keyHint('Downed · X to crawl')
      health.classList.toggle('danger', !!alert || p.hp <= 0.35 * maxHealth(s, p))
      html(health, icon('heart') + Math.ceil(p.hp) + (alert ? ' · ' + alert : ''))
    }
    txt(
      el('#station-time'),
      s.phase === 'working'
        ? 'Dec ' + december(s) + ' · ' + clock(s.deadline - now)
        : s.phase === 'clearing'
          ? 'Clear the square'
          : s.phase === 'siege'
            ? 'Christmas Eve'
            : '',
    )
    const pantry = page === 'kitchen' ? kitchenSupplies(s, p) : undefined
    const benchPool = page === 'bench' ? benchSupplies(s, p) : undefined
    const pooled = pantry ?? benchPool ?? (page === 'mill' ? stationSupplies(s, page) : undefined)
    const stock = pooled?.stock ?? s.stock
    html(
      el('#modal .stock'),
      page === 'help'
        ? ''
        : '<div class="stock-label">' +
            (pooled ? 'Chest + hands' : 'Chest stock') +
            (layout === 'Controller'
              ? '<small>A to locate</small></div>'
              : '<small>Click to locate</small></div>') +
            supplies(stock),
    )
    const body = el('#modal .menu-body')
    const siege = s.phase === 'siege'
    if (page === 'orders')
      txt(
        el('#modal h2 span'),
        siege ? 'Defend the workshop' : s.phase === 'clearing' ? 'Map & stock' : titles.orders,
      )
    const copy =
      page === 'help'
        ? controls(s)
        : page === 'orders'
          ? (siege ? siegeBook(s) : orderBook(s, p)) +
            '<section class="map-page">' +
            mapView(s, p, where) +
            '</section>'
          : page === 'mill'
            ? mill(s, stock, qty, p)
            : pantry
              ? kitchen(pantry, qty)
              : page === 'bench'
                ? bench(s, benchPool!, qty, family)
                : page === 'chest'
                  ? chest(s, p)
                  : wrapping(s, p, paper)
    html(body, copy)
    if (page === 'orders') movePins(body, s, p, where)
    if (!body.classList.contains(page)) body.className = 'menu-body ' + page
    const team = Object.values(s.players)
      .sort((a, b) => a.i - b.i)
      .map(
        (q) =>
          '<span class="person">' +
          swatch(q) +
          q.name +
          (q.id === p.id ? ' · You' : '') +
          (!q.connected
            ? ' · Away'
            : !q.hp
              ? '<b class="negative">' + (freezing(s, q.id) ? 'Freezing' : 'Down') + '</b>'
              : '') +
          '</span>',
      )
      .join('')
    html(
      el('#modal footer'),
      '<div>' +
        team +
        '</div><div>' +
        (page === 'help' && canRestart(s)
          ? '<button data-restart aria-haspopup="dialog" aria-controls="restart-game">Restart Game</button>'
          : '') +
        (page === 'help' && !s.drill
          ? '<button data-new-room title="Start a separate room with a new invite">New Room</button>'
          : '') +
        (el('#voice').hidden
          ? ''
          : '<button data-voice-menu aria-keyshortcuts="Y"><span>Voice</span><span>Mic on</span> <kbd>Y</kbd></button>') +
        '<button data-invite>Invite <kbd>I</kbd></button>' +
        (page !== 'orders' && !s.drill && live(s)
          ? '<button data-open="orders">Map & ' +
            (s.phase === 'working' ? 'orders' : 'stock') +
            ` <kbd>${keyName('M')}</kbd></button>`
          : '') +
        (page !== 'help'
          ? `<button data-open="help">Help <kbd>${keyName('H')}</kbd></button>`
          : '') +
        '</div>',
    )
  }
  return {
    get active() {
      return page
    },
    close,
    open,
    update,
  }
}
