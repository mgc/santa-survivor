// Hold individual view downloads across their transitions. The lobby and
// outdoor game must not need them. The room clock and menus must stay live.
import sharp from 'sharp'
import { entry, indoors, doorstep } from '../src/game/interior.ts'
import { browserGame } from './browser-game.mjs'
import { assert, driver, folder, phase, sleep, until } from './driver.mjs'

// Exercise both entry points to the shared pack on a slow connection,
// then check successful background transfers without early decoding.
for (const first of ['porch', 'dream', 'prefetched', 'retry']) {
  const retry = first === 'retry'
  const porch = first === 'porch'
  const game = await browserGame({ staged: true, seed: 20 })
  const room = game.room
  const gates = new Map(['cabin', 'shore'].map((name) => [name, Promise.withResolvers()]))
  const loaded = []
  const sounds = new Set()
  const d = await driver(game, {
    prepareContext: async (context) => {
      await context.addInitScript((interrupt) => {
        const fetch = window.fetch
        window.prefetches = []
        window.openedPacks = []
        window.cabinRequests = []
        window.fetch = async (...args) => {
          const [url, options] = args
          if (typeof url !== 'string' || !url.includes('/models/')) return fetch(...args)
          const pack = url.split('/').pop().split('.')[0]
          const progress = document.querySelector('#load-progress').value
          window.prefetches.push([pack, options?.priority, progress])
          if (pack === 'cabin') window.cabinRequests.push(performance.now())
          const response = await fetch(...args)
          const read = response.blob.bind(response)
          response.blob = async () => {
            const blob = await read()
            // Interrupt the prefetch and the first demand. The next
            // demand must retry once, with a delay, while voting stays live.
            if (interrupt && pack === 'cabin' && window.cabinRequests.length < 3)
              throw Error('Interrupted transfer')
            const bytes = blob.arrayBuffer.bind(blob)
            blob.arrayBuffer = () => {
              window.openedPacks.push(pack)
              return bytes()
            }
            return blob
          }
          return response
        }
      }, retry)
      context.on('request', (request) => {
        const path = new URL(request.url()).pathname
        if (path.includes('/sound/')) sounds.add(path.split('/').pop())
      })
      await context.route('**/models/*.glb*', async (route) => {
        const name = new URL(route.request().url()).pathname.split('/').pop().split('.')[0]
        loaded.push(name)
        await gates.get(name)?.promise
        await route.continue()
      })
    },
  })
  try {
    const seat = await d.open(game.url, 0)
    const { page } = seat
    const seen = (name) => loaded.filter((n) => n === name).length
    const opened = () => page.evaluate(() => window.openedPacks)
    assert(!seen('heads'))
    assert.equal(seen('snacks'), 1)
    await until(() => seen('cabin'))
    assert.equal(seen('shore'), 0)
    if (first === 'prefetched' || retry) {
      // Download the two packs completely. Neither should be read yet.
      gates.get('cabin').resolve()
      await until(() => seen('shore'))
      const response = page.waitForResponse('**/models/shore.glb*')
      gates.get('shore').resolve()
      await (await response).finished()
      assert.deepEqual(await page.evaluate(() => window.prefetches), [
        ['cabin', 'low', 100],
        ['shore', 'low', 100],
      ])
    }
    assert.deepEqual(await opened(), [])
    async function reveal(name) {
      await page.waitForFunction(() => {
        const yard = document.querySelector('#yard')
        return (
          yard.classList.contains('loading-view') &&
          getComputedStyle(yard).filter === 'brightness(0)'
        )
      })
      assert.equal(seen(name), 1, name)
      const now = seat.s.now
      await until(() => seat.s.now > now, 3000, 'room clock stopped')
      async function visible(label) {
        await page.waitForFunction(
          () => getComputedStyle(document.querySelector('#yard')).filter === 'none',
        )
        await sleep(150)
        const png = await page.screenshot({
          path: folder + label + '.png',
          style: 'main, #room { visibility: hidden !important }',
        })
        const stats = await sharp(png).stats()
        assert(stats.channels[0].stdev > 8, label + ' stayed blank')
        return stats
      }
      // A permanently missing room must not trap a player behind the fade.
      const bare = porch && name === 'cabin' && (await visible('floor'))
      const response = page.waitForResponse('**/models/' + name + '.glb*')
      gates.get(name).resolve()
      await (await response).finished()
      const full = await visible(first + '-' + name)
      if (bare) assert(Math.abs(bare.channels[0].mean - full.channels[0].mean) > 5)
      console.log(name, 'rendered after the delayed download')
    }
    await until(() => sounds.has('step.wav'))
    const gameplay = ['ice-break.wav', 'mill.wav', 'recorder-squeak.mp3', 'cabin-bell.mp3']
    for (const name of gameplay) assert(!sounds.has(name), name)
    assert(!sounds.has('surf.wav'))
    await page.click('#ready')
    await page.click('#solo-continue')
    await phase([seat], 'working')
    await until(() => gameplay.every((name) => sounds.has(name)))
    assert(!sounds.has('flake.wav'))
    if (first === 'prefetched') {
      room.change((s) => {
        s.weather = 'snow'
      })
      await until(() => sounds.has('flake.wav'))
    }
    if (porch) {
      room.pose(0, doorstep.x, doorstep.z)
      await until(() => !indoors(seat.p))
      room.pose(0, entry.x, entry.z)
      await until(() => indoors(seat.p))
      await reveal('cabin')
      await until(() => seen('shore'))
      assert.deepEqual(await opened(), ['cabin'])
      room.pose(0, doorstep.x, doorstep.z)
      await until(() => !indoors(seat.p))
      await sleep(1200)
    } else assert.deepEqual(await opened(), [])
    const bell = () => room.advance(room.s.deadline - room.s.now + 10)
    bell()
    await phase([seat], 'tally')
    assert(!sounds.has('surf.wav'))
    // Skip the whole tally. On a cold decode the dream menu stays live.
    bell()
    await phase([seat], 'snowflake')
    await page.waitForSelector('#night-go:visible')
    if (first === 'dream') {
      await reveal('cabin')
      await until(() => seen('shore'))
      gates.get('shore').resolve()
    }
    await page.waitForFunction(() => window.openedPacks.includes('cabin'))
    await page.waitForFunction(
      () => !document.querySelector('#yard').classList.contains('loading-view'),
    )
    assert.deepEqual(await opened(), ['cabin'])
    assert.equal(seen('cabin'), retry ? 3 : 1)
    if (retry) {
      const [, demand, recovered] = await page.evaluate(() => window.cabinRequests)
      assert(recovered - demand >= 4999, 'view retries should back off')
      assert(await page.isVisible('#night-go'))
    }
    await page.click('[data-ready]')
    await phase([seat], 'working', 7000)
    room.change((s) => {
      s.day = s.days
      s.orders = [{ day: s.days, kind: 'train', qty: 7, done: 7 }]
    })
    bell()
    await phase([seat], 'tally')
    await until(() => seen('shore') && sounds.has('surf.wav'))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    bell()
    await phase([seat], 'vacation')
    await page.waitForSelector('#ending-caption:visible')
    if (porch) {
      room.advance(1200)
      await reveal('shore')
      room.advance(1000)
      await sleep(100)
      assert(await page.isHidden('#again'), 'the dark frame consumed the vacation hold')
    }
    await page.waitForSelector('#again:visible')
    assert.deepEqual(await opened(), ['cabin', 'shore'])
    assert.equal(seen('cabin'), retry ? 3 : 1)
    assert.equal(seen('shore'), 1)
    console.log(first, 'one successful download and decode per view pack')
    assert.deepEqual(d.errors, [])
  } finally {
    for (const gate of gates.values()) gate.resolve()
    await d.browser.close()
    await game.close()
  }
}
