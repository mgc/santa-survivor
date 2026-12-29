import { browserGame } from './browser-game.mjs'
import { agree, assert, dist, driver, fit, ready, shot, sleep } from './driver.mjs'
import { bedside } from '../src/game/interior.ts'
import { bench, fen, holly, pond, split, timber } from '../src/game/yard.ts'

// Observe the real game, Automerge workers and RTCPeerConnections. Only the
// microphone hardware is fake. Never request the developer's actual input.
const options = {
  fakeMicrophone: true,
  async prepareContext(ctx) {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write', 'microphone'])
    await ctx.addInitScript((full) => {
      const request = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      window.mics = []
      window.calls = []
      window.heard = new Set()
      window.statsQueries = 0
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(config) {
          if (window.failNextCall) {
            window.failNextCall = false
            throw new DOMException('WebRTC temporarily unavailable', 'NotSupportedError')
          }
          super(config)
          window.calls.push(this)
        }
        getStats(...args) {
          window.statsQueries++
          return super.getStats(...args)
        }
      }
      navigator.mediaDevices.getUserMedia = async (opts) => {
        const stream = await request(opts)
        window.mics.push(stream.getAudioTracks()[0])
        return stream
      }
      // Meter the incoming voice alone, including its reflected sound.
      const connect = AudioNode.prototype.connect
      const next = new WeakMap()
      AudioNode.prototype.connect = function (other, ...args) {
        if (!next.has(this)) next.set(this, [])
        next.get(this).push(other)
        return connect.call(this, other, ...args)
      }
      const source = AudioContext.prototype.createMediaStreamSource
      AudioContext.prototype.createMediaStreamSource = function (stream) {
        const node = source.call(this, stream)
        if (!window.mics.includes(stream.getAudioTracks()[0])) {
          const peak = (input) => {
            const meter = this.createAnalyser()
            meter.fftSize = 8192
            const data = new Float32Array(meter.fftSize)
            connect.call(input, meter)
            return () => {
              meter.getFloatTimeDomainData(data)
              return Math.max(...data)
            }
          }
          if (full) {
            const track = stream.getAudioTracks()[0]
            const signal = peak(node)
            const watch = setInterval(() => {
              if (signal() > 0.001) window.heard.add(track.id)
              if (window.heard.has(track.id) || track.readyState === 'ended') clearInterval(watch)
            }, 80)
          }
          queueMicrotask(() => {
            const gain = next.get(node).find((n) => n instanceof GainNode)
            const filter = next.get(gain).find((n) => n instanceof BiquadFilterNode)
            const pan = next.get(filter).find((n) => n instanceof StereoPannerNode)
            const send = next.get(filter).find((n) => n instanceof GainNode)
            const mix = peak(next.get(pan)[0])
            const wet = peak(next.get(next.get(send)[0])[0])
            window.sampleVoice = () => ({
              gain: gain.gain.value,
              cutoff: filter.frequency.value,
              pan: pan.pan.value,
              send: send.gain.value,
              peak: mix(),
              reflected: wet(),
            })
          })
        }
        return node
      }
    }, process.env.VOICE_FULL === '1')
  },
}
const game = await browserGame()
const d = await driver(game, options)
const connected = (page) =>
  page.waitForFunction(() => window.calls.at(-1)?.connectionState === 'connected', null, {
    timeout: 18000,
  })
const sound = (page) => page.waitForFunction(() => window.sampleVoice?.().peak > 0.002)
const quiet = async (page, settle = 550) => {
  await sleep(settle)
  for (let i = 0; i < 15; i++) {
    assert((await page.evaluate(() => window.sampleVoice().peak)) < 0.001)
    await sleep(75)
  }
}
try {
  const [red, blue] = await d.pair()
  const a = red.page,
    b = blue.page
  assert.deepEqual(await a.evaluate(() => [window.mics.length, window.calls.length]), [0, 0])
  await shot(red, 'lobby')
  await a.click('#voice')
  assert.equal(await a.getAttribute('#voice-elf', 'aria-checked'), 'true')
  await shot(red, 'default')
  // Changing the effect alone must never request mic access.
  await a.click('#voice-elf')
  assert.equal(await a.getAttribute('#voice-elf', 'aria-checked'), 'false')
  assert.equal(await a.evaluate(() => window.mics.length), 0)
  await shot(red, 'off')
  await a.evaluate(() => {
    const media = navigator.mediaDevices
    const allow = media.getUserMedia
    media.getUserMedia = async () => {
      media.getUserMedia = allow
      throw new DOMException('Blocked', 'NotAllowedError')
    }
  })
  await a.click('[data-voice=open]')
  await a.locator('#voice-status').filter({ hasText: 'Microphone blocked' }).waitFor()
  assert.equal(await a.isVisible('#voice-settings'), false)
  await a.click('[data-voice=listen]')
  await a.waitForSelector('#voice-settings')
  assert.equal(await a.isVisible('#voice-input'), false)
  assert.deepEqual(await a.evaluate(() => [window.mics.length, window.calls.length]), [0, 0])
  const caller = red.id < blue.id ? a : b
  await caller.evaluate(() => {
    window.failNextCall = true
  })
  await b.keyboard.press('y')
  // Blue's first call uses the default effect without touching the switch.
  await b.waitForSelector('#voice-elf[aria-checked=true]')
  assert.equal(await b.evaluate(() => window.mics.length), 0)
  await b.click('[data-voice=push]')
  await caller.locator('#voice-crew small').filter({ hasText: 'Retrying' }).waitFor()
  await Promise.all([connected(a), connected(b)])
  assert.equal(await b.evaluate(() => window.mics[0].enabled), false)
  assert.equal(await a.evaluate(() => window.mics.length), 0)
  assert.deepEqual(
    await b.evaluate(() => window.calls[0].getConfiguration().iceServers.flatMap((s) => s.urls)),
    ['stun:stun.cloudflare.com:3478'],
  )
  await a.locator('#voice-crew small').filter({ hasText: 'Connected' }).waitFor()
  assert.equal(await b.innerText('#voice-db'), 'Muted')
  assert.equal(
    await b.textContent('#voice-device option:checked'),
    await b.evaluate(() => window.mics[0].label),
  )
  await b.locator('.voice-link').filter({ hasText: 'Send muted' }).waitFor()
  assert(
    await b.evaluate(() => {
      window.elfTrack = window.calls[0].getSenders()[0].track
      return window.elfTrack !== window.mics[0] && !window.elfTrack.enabled
    }),
  )
  await b.keyboard.down('t')
  assert(await b.evaluate(() => window.elfTrack.enabled))
  await b.waitForFunction(() => Number(document.querySelector('#voice-level').ariaValueNow) > -40)
  await b
    .locator('.voice-link')
    .filter({ hasText: /Send [1-9]\d* pkt\/s/ })
    .waitFor()
  await a
    .locator('.voice-link')
    .filter({ hasText: /Receive [1-9]\d* pkt\/s/ })
    .waitFor()
  await b.waitForFunction(() => Number(document.querySelector('#voice-level').ariaValueNow) > -40)
  await shot(blue, 'mic')
  await b.keyboard.up('t')
  assert.equal(await b.innerText('#voice-db'), 'Muted')
  assert.equal(await b.evaluate(() => window.elfTrack.enabled), false)
  await quiet(a)
  const saved = await game.room.repo.find(new URL(a.url()).hash.slice(1))
  assert.doesNotMatch(
    JSON.stringify(saved.doc()),
    /"voice"|candidate:|a=fingerprint:|Fake Default Audio/,
  )
  await shot(red, 'listen')
  await b.keyboard.press('x')
  const polls = await b.evaluate(() => window.statsQueries)
  await b.keyboard.down('t')
  await sound(a)
  assert.equal(await a.evaluate(() => window.sampleVoice().reflected), 0)
  await a.waitForSelector('#voice-crew .positive')
  await shot(red, 'talk')
  await b.keyboard.up('t')
  await quiet(a)
  assert.equal(await b.evaluate(() => window.statsQueries), polls)
  await b.keyboard.down('t')
  await sound(a)
  await b.evaluate(() => dispatchEvent(new Event('blur')))
  assert.equal(await b.evaluate(() => window.mics[0].enabled), false)
  await b.keyboard.up('t')
  console.log('Listen only requires no mic. Holding T sends audio. Key release and blur mute it.')
  await b.keyboard.press('y')
  await b.click('[data-voice=open]')
  await sound(a)
  // Return to the original microphone in place and release the processed track.
  await b.click('#voice-elf')
  await b.waitForFunction(() => window.calls[0].getSenders()[0].track === window.mics[0])
  assert.equal(await b.evaluate(() => window.elfTrack.readyState), 'ended')
  await sound(a)
  await a.click('#voice-crew button')
  await quiet(a)
  await a.locator('#voice-crew small').filter({ hasText: 'Audio in · Muted' }).waitFor()
  await shot(red, 'muted')
  await a.click('#voice-crew button')
  await sound(a)
  await a.locator('#voice-volume').press('Home')
  await quiet(a)
  assert.match(await a.innerText('#voice-status'), /volume is zero/)
  await a.locator('#voice-volume').press('End')
  await sound(a)
  await a.keyboard.press('y')
  await a.keyboard.press('n')
  await a.keyboard.press('y')
  await a.locator('#voice-status').filter({ hasText: 'Sound is off' }).waitFor()
  await a.locator('#voice-crew small').filter({ hasText: 'Audio in · Muted' }).waitFor()
  await a.keyboard.press('y')
  await a.keyboard.press('n')
  await a.keyboard.press('y')
  await b.keyboard.press('t')
  await quiet(a)
  await b.click('#voice-mute')
  await sound(a)
  await a.setViewportSize({ width: 320, height: 640 })
  await fit(red, ['#voice-dialog', '#voice-crew', '#voice-leave'])
  await shot(red, 'narrow')
  await a.setViewportSize({ width: 1280, height: 720 })
  await a.keyboard.press('Escape')
  await b.keyboard.press('y')
  await ready(d.crew)
  await sound(a)
  await a.waitForFunction(() => Math.abs(window.sampleVoice().pan) > 0.1)
  await shot(red, 'yard')
  console.log('Open mic, individual mute, two-way connection and shift transition OK.')
  await a.keyboard.press('y')
  await a.click('[data-voice=open]')
  await sound(b)
  // The same WebRTC connection can work in just one direction. Remove
  // Red's sender while keeping its local input and Blue's sender live.
  await a.evaluate(() => window.calls.at(-1).getSenders()[0].replaceTrack(null))
  await a.locator('.voice-link').filter({ hasText: 'No mic track' }).waitFor()
  // This part of the test is outdoors. Allow the 0.6 s impulse and the
  // analyser window to drain, then check a full fake-mic pulse interval.
  await quiet(b, 1750)
  await sound(a)
  await a.evaluate(() => window.calls.at(-1).getSenders()[0].replaceTrack(window.mics[0]))
  await sound(b)
  // Chromium's fake capture device exposes multiple working inputs. Changing
  // devices must not unmute a muted player or renegotiate the connection.
  await a.keyboard.press('t')
  await a.click('#voice-elf')
  await a.waitForSelector('#voice-elf[aria-checked=true]')
  await a.waitForFunction(() => window.calls[0].getSenders()[0].track !== window.mics[0])
  assert(
    await a.evaluate(() => {
      window.elfTrack = window.calls[0].getSenders()[0].track
      return !window.elfTrack.enabled && !window.mics[0].enabled
    }),
  )
  const device = a.locator('#voice-device')
  await a.waitForFunction(() => !document.querySelector('#voice-device').disabled)
  await a.evaluate(() => {
    const media = navigator.mediaDevices
    const allow = media.getUserMedia
    media.getUserMedia = async () => {
      media.getUserMedia = allow
      throw new DOMException('Gone', 'NotFoundError')
    }
  })
  await device.selectOption({ index: 1 })
  await a.locator('#voice-status').filter({ hasText: 'previous microphone' }).waitFor()
  assert.equal(await a.evaluate(() => window.mics[0].readyState), 'live')
  assert.equal(await a.evaluate(() => window.elfTrack.readyState), 'live')
  assert.equal(
    await device.inputValue(),
    await a.evaluate(() => window.mics[0].getSettings().deviceId),
  )
  const [selected] = await device.selectOption({ index: 1 })
  await a.waitForFunction(() => window.mics[0].readyState === 'ended')
  assert.equal(await device.inputValue(), selected)
  assert.equal(await a.evaluate(() => window.mics[1].enabled), false)
  await a.waitForFunction(() => {
    const next = window.calls[0].getSenders()[0].track
    return (
      window.elfTrack.readyState === 'ended' &&
      next?.readyState === 'live' &&
      next !== window.mics[1] &&
      !next.enabled
    )
  })
  await quiet(b, 1750)
  await a.keyboard.press('t')
  await sound(b)
  await a.setViewportSize({ width: 320, height: 640 })
  await fit(red, ['#voice-elf', '#voice-device', '#voice-level', '.voice-link', '#voice-leave'])
  await shot(red, 'mic-narrow')
  await a.setViewportSize({ width: 1280, height: 720 })
  await a.click('[data-voice=listen]')
  assert(await a.evaluate(() => window.mics.every((m) => m.readyState === 'ended')))
  assert.equal(await a.locator('#voice-device option').count(), 0)
  await a.waitForFunction(() => !window.calls.at(-1).getSenders()[0].track)
  await quiet(b, 1750)
  assert.equal(await b.evaluate(() => window.calls.length), 1)
  await a.click('#voice-leave')
  assert.equal(await a.getAttribute('#voice-elf', 'aria-checked'), 'true')
  await b.waitForFunction(() => window.calls.every((c) => c.connectionState === 'closed'))
  await a.click('[data-voice=push]')
  await a.waitForSelector('#voice-input')
  assert.equal(await device.inputValue(), selected)
  assert.equal(await a.evaluate(() => window.mics.at(-1).enabled), false)
  await sound(a)
  await a.click('[data-voice=listen]')
  assert(await a.evaluate(() => window.mics.every((m) => m.readyState === 'ended')))
  await b.waitForFunction(() => window.calls.length === 2)
  await Promise.all([connected(a), connected(b)])
  await sound(a)
  // The network adapter reconnects a dropped seat. Voice must tear down
  // the previous call and join again without another microphone prompt.
  game.room.sockets[1].terminate()
  await b.waitForFunction(() => window.calls[1].connectionState === 'closed')
  await b.waitForFunction(() => window.calls.length >= 3, null, { timeout: 18000 })
  await Promise.all([connected(a), connected(b)])
  await sound(a)
  assert.equal(await b.evaluate(() => window.mics.length), 1)
  await b.keyboard.press('h')
  await b.locator('[data-voice-menu]').getByText('Mic on').waitFor()
  await b.click('[data-voice-menu]')
  await b.click('#voice-leave')
  assert.equal(await b.evaluate(() => window.mics[0].readyState), 'ended')
  assert.equal(await b.getAttribute('#voice-elf', 'aria-checked'), 'false')
  // Closing the dialog must invalidate a still-pending permission prompt.
  await b.evaluate(() => {
    const media = navigator.mediaDevices
    const allow = media.getUserMedia
    media.getUserMedia = (opts) =>
      new Promise((resolve) => {
        window.grantLate = () => resolve(allow(opts))
      })
  })
  await b.click('[data-voice=open]')
  await b.waitForFunction(() => !!window.grantLate)
  await b.keyboard.press('Escape')
  await b.evaluate(() => window.grantLate())
  await b.waitForFunction(() => window.mics[1]?.readyState === 'ended')
  // Both switch positions persist, but a reload never joins voice.
  for (const value of ['false', 'true']) {
    if (value === 'true') await b.click('#voice-elf')
    assert.equal(await b.evaluate(() => localStorage.getItem('santa-survivor:elf-voice')), value)
    await b.reload()
    await b.waitForSelector('#play:visible', { timeout: 27000 })
    await b.keyboard.press('y')
    await b.waitForSelector('#voice-dialog[open]')
    assert.equal(await b.getAttribute('#voice-elf', 'aria-checked'), value)
    assert.deepEqual(await b.evaluate(() => [window.mics.length, window.calls.length]), [0, 0])
  }
  assert.deepEqual(d.errors, [])
  console.log('Mic replacement, reconnect, permission cancellation and saved Elf voice choices OK.')
} catch (e) {
  for (const a of d.crew) {
    console.log(
      await a.page
        .evaluate(() => ({
          hidden: document.hidden,
          mics: window.mics.map((m) => [m.enabled, m.readyState]),
          status: document.querySelector('#voice-status')?.textContent,
          calls: window.calls.map((c) => [
            c.signalingState,
            c.connectionState,
            c.iceConnectionState,
          ]),
          audio: window.sampleVoice?.(),
        }))
        .catch(() => {}),
    )
    await shot(a, 'failed-' + a.i).catch(() => {})
  }
  throw e
} finally {
  await d.browser.close()
  await game.close()
}

// Position the two real peers on either side of range and room boundaries.
const staged = await browserGame({ staged: true })
const scene = await driver(staged, { ...options, audio: true })
try {
  const [red, blue] = await scene.pair()
  const a = red.page,
    b = blue.page
  await ready(scene.crew)
  for (const page of [a, b]) {
    await page.keyboard.press('y')
    await page.click(page === a ? '[data-voice=listen]' : '[data-voice=open]')
    await page.waitForSelector('#voice-settings')
    await page.keyboard.press('y')
  }
  await Promise.all([connected(a), connected(b)])
  const sending = (active) =>
    b.waitForFunction((active) => !!window.calls[0]?.getSenders()[0]?.track === active, active)
  await sending(true)
  await sound(a)
  await a.waitForFunction(() => window.sampleVoice().send > 0.03)
  const clearing = await a.evaluate(() => window.sampleVoice())
  assert(clearing.gain > 0.98 && clearing.send < 0.07)
  await a.waitForFunction(() => window.mixer('forest')?.at(-2) === 1)
  staged.room.pose(0, -6.5, -28)
  staged.room.pose(1, -6.5, -38)
  await a.waitForFunction(() => {
    const { gain, send, reflected, cutoff } = window.sampleVoice()
    return (
      gain > 0.7 &&
      gain < 0.78 &&
      send > 0.32 &&
      send < 0.42 &&
      reflected > 0.0002 &&
      cutoff > 18000
    )
  })
  await shot(red, 'forest')
  // Stand directly in front of the workbench and call from the map pins.
  staged.room.pose(0, bench.x, bench.z + 1.6)
  const move = async (mark) => {
    staged.room.pose(1, mark.x, mark.z)
    await agree(scene.crew, (p) => dist(p.s.players[blue.id], mark) < 1.5)
  }
  for (const mark of [holly, fen, pond]) {
    await move(mark)
    await a.waitForFunction((x) => {
      const { gain, peak, pan, cutoff } = window.sampleVoice()
      return (
        gain > 0.1 && gain < 0.2 && peak > 0.001 && pan * x > 0 && cutoff > 2500 && cutoff < 6000
      )
    }, mark.x)
    await sending(true)
    if (mark === fen) {
      // Only the listener should hear the background ease back. Even an
      // active remote microphone must stop affecting it when muted here.
      await a.waitForFunction(() => window.mixer('forest').at(-2) < 0.95)
      assert((await a.evaluate(() => window.mixer('forest').at(-2))) >= 0.84)
      assert.equal(await b.evaluate(() => window.mixer('forest').at(-2)), 1)
      await a.keyboard.press('y')
      await a.click('#voice-crew button')
      await a.waitForFunction(() => window.mixer('forest').at(-2) > 0.99)
      await a.click('#voice-crew button')
      await a.waitForFunction(() => window.mixer('forest').at(-2) < 0.95)
      await a.keyboard.press('y')
    }
  }
  for (const peak of [timber, split]) {
    await move(peak)
    await sending(false)
    await quiet(a)
    assert((await a.evaluate(() => window.mixer('forest').at(-2))) > 0.98)
  }
  await a.keyboard.press('y')
  await a.locator('#voice-crew small').filter({ hasText: 'Out of range' }).waitFor()
  assert.match(await a.innerText('.voice-link'), /m away · Audio paused/)
  await a.keyboard.press('y')
  staged.room.pose(1, bench.x + 2, bench.z + 1.6)
  await sending(true)
  await sound(a)
  staged.room.pose(0, bedside.x, bedside.z)
  await sending(false)
  await quiet(a)
  await a.keyboard.press('y')
  await a.locator('.voice-link').filter({ hasText: 'Cabin door' }).waitFor()
  await a.keyboard.press('y')
  staged.room.pose(1, bedside.x + 2, bedside.z)
  await sending(true)
  await sound(a)
  await a.waitForFunction(
    () =>
      window.sampleVoice().send < 0.001 &&
      window.sampleVoice().reflected < 0.00001 &&
      window.sampleVoice().cutoff > 18000,
  )
  assert.equal(await b.evaluate(() => window.calls.length), 1)
  assert.deepEqual(scene.errors, [])
  console.log(
    'Clear yard, forest reflections, range cutoff, cabin separation and return to range OK.',
  )
} finally {
  await scene.browser.close()
  await staged.close()
}

// Optional stress check. Ten rendered clients can exceed the memory budget
// of smaller test machines. Check each decoded track before the mixed bus.
if (process.env.VOICE_FULL === '1') {
  const room = await browserGame()
  const full = await driver(room, options)
  try {
    const host = await full.open(room.url, 0, 820, 580)
    const link = await full.invite(host)
    for (let seat = 1; seat < 10; seat += 3) {
      await Promise.all([0, 1, 2].map((i) => full.open(link, seat + i, 560, 420)))
    }
    await agree(
      full.crew,
      (a) => Object.values(a.s.players).filter((p) => p.connected).length === 10,
      15000,
    )
    await Promise.all(
      full.crew.map(async ({ page }) => {
        await page.keyboard.press('y')
        await page.click('[data-voice=open]', { timeout: 18000 })
        await page.waitForFunction(
          () => {
            const active = window.calls.filter((c) => c.connectionState === 'connected')
            return (
              active.length === 9 &&
              active.every((c) => window.heard.has(c.getReceivers()[0].track.id))
            )
          },
          null,
          { timeout: 45000 },
        )
      }),
    )
    await host.page.waitForFunction(
      () => {
        const rows = [...document.querySelectorAll('.voice-link')]
        return (
          rows.length === 9 &&
          rows.every((row) => /Send \d+ pkt\/s · Receive \d+ pkt\/s/.test(row.textContent))
        )
      },
      null,
      { timeout: 12000 },
    )
    await shot(host, 'full-crew')
    await fit(host, ['#voice-dialog', '#voice-input', '#voice-crew', '#voice-leave'])
    assert(
      await host.page
        .locator('#voice-dialog')
        .evaluate((d) => d.scrollHeight <= d.clientHeight + 1),
    )
    assert.deepEqual(full.errors, [])
    console.log('All 10 seats received audio from all 9 other players.')
  } finally {
    await full.browser.close()
    await room.close()
  }
}
