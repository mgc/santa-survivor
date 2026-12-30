import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'

// CDP's page Profiler does not sample the simulation worker. Attach a
// separate session to that target before spawning the other clients.
export async function sessions(browser, page) {
  const main = await page.context().newCDPSession(page)
  const root = await browser.newBrowserCDPSession()
  const { targetInfo } = await main.send('Target.getTargetInfo')
  const { targetInfos } = await root.send('Target.getTargets')
  const workers = targetInfos.filter(
    (t) =>
      t.type === 'worker' &&
      t.browserContextId === targetInfo.browserContextId &&
      t.url.includes('/assets/worker-'),
  )
  assert.equal(workers.length, 1)
  const { sessionId } = await root.send('Target.attachToTarget', { targetId: workers[0].targetId })
  const replies = new Map()
  let seq = 0
  root.on('Target.receivedMessageFromTarget', (e) => {
    if (e.sessionId !== sessionId) return
    const { id, result, error } = JSON.parse(e.message)
    const reply = replies.get(id)
    if (!reply) return
    replies.delete(id)
    if (error) reply.reject(Error(error.message))
    else reply.resolve(result)
  })
  function worker(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++seq
      replies.set(id, { resolve, reject })
      root
        .send('Target.sendMessageToTarget', {
          sessionId,
          message: JSON.stringify({ id, method, params }),
        })
        .catch(reject)
    })
  }
  return [main.send.bind(main), worker]
}
export async function profilers(browser, page, folder) {
  const clients = await sessions(browser, page)
  await Promise.all(
    clients.map(async (send) => {
      await send('Profiler.enable')
      await send('Profiler.setSamplingInterval', { interval: 500 })
    }),
  )
  return {
    start: () => Promise.all(clients.map((send) => send('Profiler.start'))),
    stop: (name) =>
      Promise.all(
        clients.map(async (send, i) => {
          const { profile } = await send('Profiler.stop')
          await writeFile(
            folder + name + (i ? '-worker' : '-page') + '.cpuprofile',
            JSON.stringify(profile),
          )
        }),
      ),
  }
}
