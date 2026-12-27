// Rooms need the live relay. Keep game code and state out of the worker's cache.
const base = new URL(self.registration.scope)
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.mode !== 'navigate' || request.method !== 'GET') return
  const url = new URL(request.url)
  if (
    url.origin !== base.origin ||
    ![base.pathname, base.pathname + 'index.html'].includes(url.pathname)
  )
    return

  // Keep the invite fragment and practice query intact for the retry.
  event.respondWith(
    fetch(request).catch(
      () =>
        new Response(offline, {
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        }),
    ),
  )
})

const offline = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#102831">
<link rel="icon" href="data:,">
<title>Santa Survivor · Offline</title>
<style>
  body { display:grid; place-items:center; min-height:100dvh; margin:0; text-align:center;
    background:radial-gradient(ellipse at top,#25454d,#0a2030); color:#fff4d6; font:1rem/1.5 system-ui }
  main { padding:1.5rem }
  h1 { font:bold 2rem Georgia,serif; color:#f2cd85 }
  button { border:1px solid #f2cd85; border-radius:.3em; padding:.5em 1.4em;
    background:#21444f; color:inherit; font:inherit; cursor:pointer }
</style>
<main>
  <h1>Santa Survivor</h1>
  <p>You're offline. Reconnect to enter the workshop.</p>
  <button onclick="location.reload()">Try again</button>
</main>
</html>`
