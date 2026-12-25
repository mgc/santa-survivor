import * as T from 'three'
import { bearing, clamp, diff, dist } from '../game/geometry.ts'
import { target } from '../game/interaction.ts'
import { ingredients, ingredientIds, products, type Ingredient } from '../game/items.ts'
import { shortage } from '../game/machine.ts'
import type { Elf } from '../game/player.ts'
import { tune } from '../game/rules.ts'
import { canSlap } from '../game/slap.ts'
import type { World } from '../game/world.ts'
import { mill, stations } from '../game/yard.ts'

export const el = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s)!

function quantity(item: Ingredient, n: number) {
  const labels = ingredients[item]
  return n + ' ' + (n === 1 ? labels.singular : labels.plural)
}

export function createHud(camera: T.Camera) {
  let started = 0,
    notice = 0
  const { recipe } = stations.mill
  const inputs = ingredientIds.filter((item) => recipe.inputs[item])
  const order = el('#order')
  order.prepend(products[recipe.output].order)
  const icon = document.createElement('img')
  icon.src = '/' + recipe.output + '.svg'
  icon.alt = ''
  order.prepend(icon)
  el('#recipe').innerHTML =
    'Recipe ' +
    inputs
      .map(
        (item) =>
          '<b>' + recipe.inputs[item] + '</b><img src="/' + item + '.svg" alt="' + item + '" />',
      )
      .join('+ ')
  const slots = Array.from({ length: tune.capacity }, () => document.createElement('i'))
  el('#slots').append(...slots)

  function reset(time: number) {
    started = time
    notice = 0
    el('#outcome').hidden = true
  }
  function toast(msg: string) {
    el('#note').textContent = msg
    notice = performance.now() + 1650
  }

  const proj = new T.Vector3()
  function anchor(element: HTMLElement, pos: { x: number; z: number }, y: number, offset: number) {
    proj.set(pos.x, y, pos.z).project(camera)
    element.style.left = clamp(((1 + proj.x) * innerWidth) / 2, 100, innerWidth - 100) + 'px'
    // When the target lines up with the elf, slide the cue below the boots.
    const clearance =
      offset > 0
        ? innerHeight * 0.835 * (1 - T.MathUtils.smoothstep(Math.abs(proj.x), 0.147, 0.246))
        : 0
    element.style.top =
      clamp(
        Math.max(((1 - proj.y) * innerHeight) / 2 + offset, clearance),
        64,
        innerHeight * 0.868,
      ) + 'px'
  }
  function clock(ms: number) {
    const n = Math.ceil(Math.max(0, ms) / 1000)
    return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
  }
  let bag = ''
  function update(s: World, p: Elf, remote: Elf | undefined, now: number, time: number) {
    const waiting = s.phase === 'waiting',
      playing = s.phase === 'working'
    const remain = waiting ? tune.duration : s.deadline - (s.ended || now)
    el('#time').textContent = clock(remain)
    el('#clock').classList.toggle('urgent', remain < 20000)
    el('#count').textContent = s.parked.length + ' / ' + tune.quota
    el('#status').textContent = waiting
      ? s.round
        ? 'Your partner left · Waiting for an elf'
        : 'Waiting for an elf'
      : ''
    const items = p.toy ? [p.toy.kind] : p.bag
    if (bag !== items.join()) {
      bag = items.join()
      el('#slots').classList.toggle('loaded', !!p.toy)
      slots.forEach(
        (i, n) =>
          (i.innerHTML = items[n]
            ? '<img src="/' + items[n] + '.svg" alt="' + items[n] + '">'
            : ''),
      )
    }
    const q = target(p, s),
      prompt = el('#prompt')
    prompt.hidden = !q || !!q.blocked
    if (playing && prompt.hidden && remote && canSlap(p, remote, now)) {
      prompt.hidden = false
      el('#prompt kbd').textContent = 'F'
      el('#prompt span').textContent = 'Slap'
      anchor(prompt, remote, 2.15, -32)
    }
    if (q && !q.blocked) {
      el('#prompt kbd').textContent = 'E'
      el('#prompt span').textContent = q.label
      anchor(prompt, q.pos, 0.14, 18)
    }
    const bin = el('#mill')
    bin.hidden = !playing || dist(p, mill) > 7.8 || Math.abs(diff(bearing(p, mill), p.yaw)) > 1.7
    if (!bin.hidden) {
      const machine = s.machines.mill
      const demand = inputs
        .flatMap((item) => {
          const missing = shortage(machine, recipe, item)
          return missing ? [quantity(item, missing)] : []
        })
        .join(' + ')
      const line = machine.output
        ? 'Car ready'
        : machine.finish
          ? 'Making · ' + Math.max(1, Math.ceil((machine.finish - now) / 1000)) + 's'
          : 'Needs ' + demand
      const stock = inputs.map((item) => quantity(item, machine.stock[item])).join(' · ')
      const content = '<strong>' + line + '</strong><span>Bin · ' + stock + '</span>'
      if (bin.innerHTML !== content) bin.innerHTML = content
      anchor(bin, { x: mill.x, z: mill.z - 1.1 }, 3.6, 0)
    }
    el('#note').hidden = time > notice
    const won = s.phase === 'won',
      ended = won || s.phase === 'lost'
    el('#dot').hidden = ended
    el('#belt').hidden = ended
    if (ended && el('#outcome').hidden && now - s.ended > (won ? 990 : 1930)) {
      if (document.pointerLockElement) document.exitPointerLock()
      const missing = tune.quota - s.parked.length
      el('#outcome').hidden = false
      el('#outcome small').textContent = won ? 'Santa’s order · complete' : 'Time’s up'
      el('#outcome h1').textContent = won
        ? 'Six cars before dark'
        : missing + ' car' + (missing === 1 ? '' : 's') + ' short'
    }
    el('#controls').style.opacity = waiting || (playing && time - started < 8000) ? '1' : '0'
    el('#controls').textContent = document.pointerLockElement
      ? 'WASD move  ·  Esc release  ·  E use  ·  F slap'
      : 'WASD move  ·  Click to look  ·  E use  ·  F slap'
  }

  return { reset, toast, update }
}
