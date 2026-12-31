import test from 'node:test'
import assert from 'node:assert/strict'
import { branches, destination, fenLead, guidance, places } from '../src/client/guide.ts'
import { atlasView, mapView, valleyArt, valleyIllustration } from '../src/client/valley-map.ts'
import { duskDuration } from '../src/game/campaign.ts'
import { stockYard, trailMetres } from '../src/game/planner.ts'
import { newElf } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { creek, elevation, pond, valley } from '../src/game/terrain.ts'
import { newWorld } from '../src/game/world.ts'
import { flags, laterSpawn, patches, selectValley } from '../src/game/yard.ts'
import { lampLight, trailLamps } from '../src/lamp-light.ts'

test('workshop lighting survives texture disposal and changing maps', (t) => {
  t.after(() => selectValley(0))
  const first = lampLight()
  const pixels = first.image.data
  first.dispose()
  selectValley(7)
  const next = lampLight()
  assert.notEqual(next, first)
  assert.equal(next.image.data, pixels)
  next.dispose()
})

test('a new valley moves the drawing, guides and lamps together, then restores the original', (t) => {
  t.after(() => selectValley(0))
  const original = valleyIllustration()
  const before = places
  const sheets = new Map<number, string>()
  for (const seed of [0, 1, 2, 4, 8, 17, 26, 52, 153, 231, 533, 1519, 2767, 0xffff_ffff, 0]) {
    selectValley(seed)
    const s = newWorld(),
      p = newElf(0)
    s.players[p.id] = p
    s.mapSeed = seed
    s.phase = 'working'
    stockYard(s, 2)
    const v = valley
    const drawing = valleyIllustration()
    assert.equal(drawing === original, seed === 0)
    assert(!/NaN|undefined|Infinity/.test(drawing))
    assert(drawing.includes('viewBox="0 0 160 133"'))
    assert(!valleyArt().includes('data-pin'))
    assert(atlasView().includes('data-visit="bridge"'))
    assert(!drawing.includes('data-visit'))
    assert.equal(drawing.includes('data-pin="meadow"'), !!v.south)
    assert.equal(destination('meadow', s, p)?.x, v.nodes.meadow?.x)
    assert.equal(destination('meadow', s, p)?.z, v.nodes.meadow?.z)
    if (sheets.has(seed)) assert(drawing === sheets.get(seed))
    else assert(!Array.from(sheets.values()).includes(drawing))
    sheets.set(seed, drawing)

    for (const id of ['fen', 'holly', 'timber', 'split', 'redwoods'] as const) {
      const n = v.nodes[id === 'redwoods' ? 'grove' : id]
      assert.equal(places[id].x, n.x)
      assert.equal(places[id].z, n.z)
      assert(drawing.includes('data-pin="' + id + '"'))
      assert(destination(id, s, p))
    }
    assert.equal(trailLamps.length, flags.length)
    flags.forEach(([x, z, yaw], i) => {
      assert.equal(trailLamps[i].x, x + 1.2 * Math.cos(yaw))
      assert.equal(trailLamps[i].y, elevation(x, z) + 2.3)
      assert.equal(trailLamps[i].z, z)
    })

    // Generated pin sizes use map percentages. Verify the whole hit area,
    // including the four independently disappearing pinecone buttons.
    const full = mapView(s, p)
    const pins = [
      ...full.matchAll(
        /data-pin="(\w+)"[^>]*style="left:([\d.]+)%;top:([\d.]+)%;width:([\d.]+)%;height:([\d.]+)%"/g,
      ),
    ].map((m) => ({ id: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] }))
    assert.equal(pins.length, (v.south ? 9 : 8) + Object.keys(branches).length)
    assert(pins.some((pin) => pin.id === 'cabin'))
    assert(pins.some((pin) => pin.id === 'kitchen'))
    for (const a of pins) {
      assert(a.x >= a.w / 2 && a.x + a.w / 2 <= 100)
      assert(a.y >= a.h / 2 && a.y + a.h / 2 <= 100)
      // Neither an on-trail fork nor a gate flag may disappear under a label.
      for (const [x, z] of [
        ...flags.map(([x, z]) => [x, z - 3]),
        [v.river.bridge.x, v.river.bridge.z],
        [v.nodes.fork.x, v.nodes.fork.z],
      ]) {
        const u = ((x - v.frame.x + 80) * 100) / 160
        const w = ((z - v.frame.z + 65) * 100) / 139
        assert(Math.abs(u - a.x) > a.w / 2 || Math.abs(w - a.y) > a.h / 2)
      }
      const source = places[a.id as keyof typeof places] ?? patches.find((k) => k.id === a.id)
      assert(source)
      const x = ((source.x - v.frame.x + 80) * 100) / 160
      const y = ((source.z - v.frame.z + 65) * 100) / 139
      for (const b of pins)
        if (a !== b) {
          assert(
            Math.abs(x - b.x) > b.w / 2 || Math.abs(y - b.y) > b.h / 2,
            'Map ' + seed + ' hides ' + a.id + ' behind ' + b.id,
          )
          assert(
            Math.abs(a.x - b.x) > (a.w + b.w) / 2 || Math.abs(a.y - b.y) > (a.h + b.h) / 2,
            'Map ' + seed + ' overlaps ' + a.id + ' and ' + b.id,
          )
        }
    }
    for (const k of patches) if (Object.hasOwn(branches, k.id)) s.patches[k.id] = 0
    assert(!mapView(s, p).includes('class="map-pin bough"'))
    assert(drawing === valleyIllustration())
  }
  selectValley(0)
  assert.deepEqual(places, before)
  assert(original === valleyIllustration())
})

test('waypoints point through an open gate before switching to the final landmark', (t) => {
  t.after(() => selectValley(0))
  const s = newWorld()
  s.phase = 'working'
  s.day = 2
  for (const [seed, id, gate, x, z] of [
    [2, 'fen', 'South', 0, 28.3],
    [35, 'split', 'North', -6.5, -15.75],
  ] as const) {
    selectValley(seed)
    const p = Object.assign(newElf(0), laterSpawn[0])
    const way = guidance(s, p, [], id)!
    assert.equal(way.label, gate + ' gate')
    assert.equal(way.onward, places[id].label)
    assert.equal(way.x, x)
    assert.equal(way.z, z)
    Object.assign(p, { x, z })
    assert.deepEqual(guidance(s, p, [], id), places[id])
  }
})

test('rescue guidance follows the ice sheet when the river and fen trade sides', (t) => {
  t.after(() => selectValley(0))
  const s = newWorld(),
    p = newElf(0),
    friend = newElf(1)
  friend.hp = 0
  for (const seed of [1, 2, 3, 4, 0]) {
    selectValley(seed)
    for (const sheet of ['fen', 'hollowNorth', 'hollowSouth'] as const) {
      const { x, z } = sheet === 'fen' ? pond : creek
      friend.x = x
      friend.z = z
      s.iceHoles = { [sheet]: { x, z, at: 0, openedAt: 0, victim: friend.id } }
      const help = guidance(s, p, [friend])
      const label = sheet === 'fen' ? 'Wisp Fen' : 'River crossing'
      assert(help?.label.endsWith(label))
    }
  }
})

test('long Fen trails advance the dusk reminder with snow cover and walking speed', (t) => {
  t.after(() => selectValley(0))
  const s = newWorld(0, 'easy', 12)
  s.phase = 'working'
  s.day = 8 // Bank a wisp for the next morning's first console.
  s.deadline = tune.duration
  function lead() {
    for (let seconds = 120; seconds > 0; seconds--) {
      s.now = s.deadline - duskDuration(s.days, s) - seconds * 1000
      if (fenLead(s)) return seconds
    }
    return 0
  }
  const initial = lead()
  // This route takes a detour out to the river.
  selectValley(231)
  const running = trailMetres(places.fen) / tune.speed
  const dry = lead()
  assert(running > 32 && dry > running)
  s.owned.push('walk')
  assert(lead() < dry)
  s.lastStormDay = 7
  assert(lead() > dry)
  selectValley(0)
  s.owned = []
  s.lastStormDay = undefined
  assert.equal(lead(), initial)
})
