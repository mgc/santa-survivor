import assert from 'node:assert/strict'
import { test } from 'node:test'
import { trailerResponse } from '../worker/trailer.ts'

const url = 'https://santa.horse/santa-survivor-trailer.mp4'
const data = '0123456789'
const headers = { 'Content-Type': 'video/mp4', 'Content-Length': '10', ETag: '"cut"' }

function serve(range: string, validator = '"cut"') {
  return trailerResponse(
    new Request(url, { headers: { Range: range, 'If-Range': validator } }),
    new Response(data, { headers }),
  )
}

test('the mobile player can probe, stream and seek in the shared MP4', async () => {
  for (const [range, expected, bytes] of [
    ['0-1', '0-1', '01'],
    ['0-', '0-9', data],
    ['3-6', '3-6', '3456'],
    ['7-', '7-9', '789'],
    ['8-50', '8-9', '89'],
    ['-2', '8-9', '89'],
  ]) {
    const response = await serve('bytes=' + range)
    assert.equal(response.status, 206)
    assert.equal(response.headers.get('Accept-Ranges'), 'bytes')
    assert.equal(response.headers.get('Content-Range'), 'bytes ' + expected + '/10')
    assert.equal(response.headers.get('Content-Length'), String(bytes.length))
    assert.equal(response.headers.get('Content-Type'), 'video/mp4')
    assert.equal(await response.text(), bytes)
  }
})

test('invalid offsets return the length and stale validators return the whole trailer', async () => {
  const beyond = await serve('bytes=10-')
  assert.equal(beyond.status, 416)
  assert.equal(beyond.headers.get('Content-Range'), 'bytes */10')
  const stale = await serve('bytes=3-', '"previous"')
  assert.equal(stale.status, 200)
  assert.equal(await stale.text(), data)
})
