import { open } from 'node:fs/promises'

// Keep trace transfer out of each measured interval and use only the
// phase boundaries. A long full-game GPU trace can easily fill the disk.
export async function tracing(page, folder) {
  const session = await page.context().newCDPSession(page)
  return {
    async start(name) {
      await session.send('Tracing.start', {
        categories:
          'devtools.timeline,blink.user_timing,gpu,cc,viz,disabled-by-default-devtools.timeline',
        transferMode: 'ReturnAsStream',
        streamCompression: 'gzip',
      })
      await page.evaluate((name) => performance.mark(name), name)
    },
    async stop(name) {
      const done = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve))
      await session.send('Tracing.end')
      const { stream, dataLossOccurred } = await done
      if (dataLossOccurred) throw Error('Incomplete trace')
      const file = await open(folder + name + '.json.gz', 'w')
      try {
        while (true) {
          const { data, base64Encoded, eof } = await session.send('IO.read', { handle: stream })
          await file.writeFile(Buffer.from(data, base64Encoded ? 'base64' : 'utf8'))
          if (eof) break
        }
      } finally {
        await file.close()
        await session.send('IO.close', { handle: stream })
      }
    },
  }
}
