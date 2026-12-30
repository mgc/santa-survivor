// Workers static assets ignore Range. Safari probes the first two bytes before playing.
export async function trailerResponse(request: Request, asset: Response) {
  if (asset.status !== 200) return asset
  const headers = new Headers(asset.headers)
  headers.set('Accept-Ranges', 'bytes')
  const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get('Range') ?? '')
  const validator = request.headers.get('If-Range')
  if (
    request.method !== 'GET' ||
    !range ||
    (!range[1] && !range[2]) ||
    (validator && validator !== headers.get('ETag'))
  )
    return new Response(asset.body, { headers })

  // Keep the common bytes=0- request streaming straight from the asset binding.
  const length = Number(headers.get('Content-Length'))
  if (range[1] === '0' && !range[2] && length) {
    headers.set('Content-Range', `bytes 0-${length - 1}/${length}`)
    return new Response(asset.body, { status: 206, headers })
  }

  const file = await asset.blob()
  const start = range[1] ? Number(range[1]) : Math.max(0, file.size - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(Number(range[2]) + 1, file.size) : file.size
  if (start >= end) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${file.size}`, 'Accept-Ranges': 'bytes' },
    })
  }
  headers.set('Content-Range', `bytes ${start}-${end - 1}/${file.size}`)
  headers.set('Content-Length', String(end - start))
  return new Response(file.slice(start, end), { status: 206, headers })
}
