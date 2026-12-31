import { readSnapshot } from '../src/coop/snapshot.ts'
import { preview } from 'vite'
import { fixtures } from './fixture.ts'
import { selectValley } from '../src/game/yard.ts'

// A private relay and static preview per suite. Live suites use the unmodified
// browser worker. For staged scenes, run the same peer in Node so only the test
// process can place actors or skip time. No fixture commands ship in the game.
export async function browserGame({
  staged = false,
  seed,
  practice = false,
  audience,
  mapSeed = staged ? 1 : undefined,
} = {}) {
  const site = await preview({
    build: { outDir: process.env.BROWSER_BUILD ?? 'dist-game' },
    preview: { host: '127.0.0.1', port: 0 },
  })
  const room = await fixtures(seed, audience, mapSeed)
  if (mapSeed !== undefined) selectValley(mapSeed)
  return {
    url: site.resolvedUrls.local[0] + (practice ? '?practice' : ''),
    room,
    async attach(page, observe = () => {}, relay = room.url) {
      // Run the same gameplay and HUD suites in Low on hardware browsers, too.
      if (process.env.GRAPHICS_LOW === '1')
        await page.addInitScript(() => localStorage.setItem('santa-survivor:low-graphics', 'yes'))
      // Reproducible scenarios control the host's first draw. Guests still
      // get their only map selection from the room document.
      if (mapSeed !== undefined)
        await page.addInitScript((seed) => {
          const random = crypto.getRandomValues.bind(crypto)
          crypto.getRandomValues = (out) => {
            if (!(out instanceof Uint32Array) || out.length !== 1) return random(out)
            delete crypto.getRandomValues
            out[0] = seed
            return out
          }
        }, mapSeed)
      if (!staged) {
        // A one-way binding avoids an evaluation on every snapshot. Chromium
        // can treat those evaluations as user gestures during the autoplay test.
        const session = await page.context().newCDPSession(page)
        await session.send('Runtime.enable')
        await session.send('Runtime.addBinding', { name: 'observePeer' })
        let previous
        session.on('Runtime.bindingCalled', ({ name, payload }) => {
          if (name !== 'observePeer') return
          const message = JSON.parse(payload)
          if (message.type === 'snap') {
            previous = message.data = readSnapshot(message.data, previous)
            selectValley(previous.mapSeed)
          }
          observe(message)
        })
        await page.context().addInitScript((url) => {
          window.Worker = class extends Worker {
            constructor(...args) {
              super(...args)
              this.addEventListener('message', ({ data }) =>
                window.observePeer?.(JSON.stringify(data)),
              )
            }
            postMessage(message, ...args) {
              if (message?.url && 'practice' in message) message = { ...message, url }
              else window.observePeer?.(JSON.stringify(message))
              super.postMessage(message, ...args)
            }
          }
        }, relay)
        return
      }
      let seat, prepared
      const close = async () => {
        const id = seat
        seat = undefined
        if (id) await room.disconnect(id)
      }
      page.on('close', close)
      await page.exposeFunction('sendToPeer', async (message) => {
        if (message.type === 'close') return close()
        if (message.type === 'prepared') {
          prepared = true
          return
        }
        if (!message.url) {
          observe(message)
          return room.command(seat, message)
        }
        await close()
        const id = (seat = message.id)
        const deliver = (type, data) => {
          if (seat !== id || page.isClosed()) return
          const json = JSON.stringify({ type, data })
          observe(JSON.parse(json))
          page
            .evaluate((json) => window.receiveFromPeer?.(json), json)
            .catch((error) => {
              if (
                !page.isClosed() &&
                seat === id &&
                !error.message.includes('context was destroyed')
              )
                console.error(error)
            })
        }
        try {
          prepared = !message.preparing
          await room.join(id, message.room, deliver, () => prepared, message.profile)
        } catch (error) {
          deliver('error', String(error))
        }
      })
      await page.addInitScript(() => {
        const BrowserWorker = window.Worker
        window.Worker = class {
          constructor(url, options) {
            if (options?.name === 'difficulty-forecast') return new BrowserWorker(url, options)
            window.receiveFromPeer = (json) => this.onmessage?.({ data: JSON.parse(json) })
            queueMicrotask(() => this.onmessage?.({ data: { type: 'ready' } }))
          }
          postMessage(message) {
            window.sendToPeer(message)
          }
          terminate() {
            this.postMessage({ type: 'close' })
          }
        }
      })
    },
    async close() {
      await room.close()
      await site.close()
    },
  }
}
