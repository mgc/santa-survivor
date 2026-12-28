// Compare the actual compositor output of both builds. No canvas filters.
const scenes = {
  yard: [
    'Workshop yard',
    'First light',
    'Look for the embroidered stars on the capes and the warm light between the floorboards. Each elf casts a long shadow across the powder.',
  ],
  mill: [
    'Workshop',
    'Aurora engine',
    'Look at the brass gear teeth, the curved glass and the fire behind the grate. The floorboards catch the lantern light along their grain.',
  ],
  hearth: [
    'Sleeping cabin',
    'The last lamp',
    'The cabin window casts a diamond pattern on the snow. Watch how the flakes in the storm streak past the porch lights.',
  ],
  forest: [
    'Timber Run',
    'Under the firs',
    'The lantern lights the stitched banner and copper fittings. Look for the knots in the pine trunk and the needles peeking out under the snow.',
  ],
  fen: [
    'Wisp Fen',
    'Rune pool',
    'Look for each inscription in the broken reflections below the stones. Refracted sunlight gathers on the shingle in the shallows.',
  ],
  bridge: [
    'Holly Hollow',
    'Stone crossing',
    'The arch and its snow cap reflect in the stream. Watch the gap beneath the bridge and the ripples along the near bank.',
  ],
  cabin: [
    'Sleeping cabin',
    'Morning shift',
    'The porch sits in cool shade under the eaves. Look for the band of warm light around the door and the raised stitching on the cape.',
  ],
  arch: [
    'Wisp Fen',
    'The old arch',
    'The shapes of the snow clumps break up the edges of the firs. The same sky and low sun light the arch and the distant valley.',
  ],
  quarry: [
    'Quarry',
    'Powder run',
    'Check the foreground barrel. Riveted hoops follow the curve of the red staves. A raised warning plate stands out in the cold shade.',
  ],
  summit: [
    'Timber Run',
    'The high trail',
    'Layers of branches frame the trail. Baked sky visibility darkens sheltered needles, keeping the overhanging snow distinct at dusk.',
  ],
  dusk: [
    'Workshop yard',
    'Afterglow',
    'Look across the fine ice glints toward the eaves. As the sun sets, the furnace and the workshop lamps light the porch.',
  ],
  night: [
    'Workshop yard',
    'Night shift',
    'The last parcel has arrived. Look for the light from the finished garland on the snow-laden branches, and the sparks rising from both chimneys.',
  ],
  star: [
    'Workshop yard',
    'Last delivery',
    'Look under the lowest string of lights, where individual bulbs color the tips of the branches. Watch the pattern against the darker firs.',
  ],
  watch: [
    'Workshop yard',
    'The siege',
    'The light in the mask reaches the cheekbones and the underside of the brows. Look for the hammered brass bells and the stars on the wind-up guards.',
  ],
}
const labels = {
  lane: 'Forest lane',
  ridge: 'Ridge',
  ascent: 'Ascent',
  descent: 'Sled descent',
}
// Extra poses have draw counts but no walks or benchmark samples.
const walks = Object.keys(scenes)
const data = window.metrics
if (data?.closeups) {
  Object.assign(scenes, data.closeups)
  scenes.mill[2] =
    'Look at the brass gear teeth, the curved glass and the blue light inside the engine.'
  scenes.dusk[2] =
    'Look across the ice glints toward the eaves. The workshop lamps light the porch as the sun sets.'
  scenes.forest[2] = 'Look at the copper fittings and the light on the snow beside the trail sign.'
  scenes.fen[2] =
    'Follow the reflected runes across the water. The field gun waits on the far bank to the left.'
  scenes.night[2] =
    'Look across the yard to the lights on the tree and their reflection in the ice.'
}
const keys = Object.keys(scenes)
const $ = (selector) => document.querySelector(selector)
const stage = $('#stage'),
  slide = $('#slide'),
  wipe = $('#wipe'),
  report = $('#report')
const revisions = data?.revisions?.join(' → ')
const gpu = data?.driver.match(/NVIDIA [^)]+|AMD [^)]+|Intel[^)]+/)?.[0] || data?.driver
$('#device').textContent = gpu ? gpu + '  ·  Chromium' : 'Open with metrics.js for benchmarks'
if (revisions) $('#device').textContent += '  ·  ' + revisions
$('#benchmarks').hidden = $('#stats').hidden = !data
$('#controls').onclick = () => $('#help').showModal()
let selected
const id = (num) => String(num).padStart(2, '0')
const src = (key, side) => 'frames/' + key + '-' + side + '.webp'

function setDivider(value) {
  wipe.value = value
  const p = Number(wipe.value)
  slide.style.setProperty('--cut', p / 10 + '%')
  wipe.setAttribute('aria-valuetext', Math.round(p / 10) + '% original')
  $('#a').hidden = p < 220
  $('#b').hidden = p > 740
  $('#seam').hidden = !p || p === 1000
  for (const button of document.querySelectorAll('[data-pos]')) {
    const active = Number(button.dataset.pos) === (p > 0 && p < 1000 ? 500 : p)
    button.setAttribute('aria-pressed', String(active))
  }
}
wipe.addEventListener('input', () => setDivider(wipe.value))
for (const b of document.querySelectorAll('[data-pos]')) b.onclick = () => setDivider(b.dataset.pos)

function addRow(body, label, values) {
  const row = body.insertRow()
  const head = document.createElement('th')
  head.scope = 'row'
  head.textContent = label
  row.append(head)
  for (const v of values) row.insertCell().textContent = v
}
// Zoom both original files about the same point, leaving the comparison
// boundary in the viewport. Double-click to inspect any other part.
const details = {
  yard: [0.49, 0.34],
  mill: [0.555, 0.47],
  hearth: [0.45, 0.5],
  forest: [0.23, 0.47],
  fen: [0.5, 0.51],
  bridge: [0.36, 0.64],
  cabin: [0.49, 0.49],
  arch: [0.58, 0.47],
  quarry: [0.34, 0.62],
  summit: [0.72, 0.41],
  dusk: [0.49, 0.36],
  night: [0.82, 0.24],
  star: [0.5, 0.29],
  watch: [0.5, 0.32],
  skate: [0.54, 0.69],
  lantern: [0.49, 0.51],
  cannon: [0.59, 0.5],
  frost: [0.55, 0.71],
}
function inspect(active, [x, y] = [0.5, 0.35]) {
  const origin = (t) => Math.max(0, Math.min(100, 200 * t - 50)) + '%'
  slide.style.setProperty('--detail', origin(x) + ' ' + origin(y))
  slide.classList.toggle('detail', active)
  $('#zoom').setAttribute('aria-pressed', String(active))
  $('#zoom').title = active ? 'See full frame (Z)' : 'Inspect at 2× (Z)'
}
const zoom = () => inspect(!slide.classList.contains('detail'), details[keys[selected]])
$('#zoom').onclick = zoom
wipe.ondblclick = (e) => {
  const box = slide.getBoundingClientRect()
  inspect(!slide.classList.contains('detail'), [
    (e.clientX - box.left) / box.width,
    (e.clientY - box.top) / box.height,
  ])
}
function pick(key) {
  if (!keys.includes(key)) key = keys[0]
  selected = keys.indexOf(key)
  inspect(slide.classList.contains('detail'), details[key])
  const [where, title, note] = scenes[key]
  document.title = title + ' · Santa Survivor'
  $('#location').textContent = where
  $('#title').textContent = title
  $('#notes').textContent = note
  $('#count').textContent = id(selected + 1) + ' / ' + keys.length
  for (const side of ['before', 'after']) {
    const image = $('#' + side)
    image.alt = title + (side === 'before' ? ', original build' : ', graphics lab')
    image.src = src(key, side)
    $(side === 'before' ? '#base-link' : '#lab-link').href = image.src
  }
  if (data) {
    const table = $('#stats tbody')
    table.replaceChildren()
    const { before, after } = data[key]
    const timed = walks.includes(key)
    $('#stats thead th').textContent = timed ? '1080p uncapped' : '1080p still'
    const timings = [
      ['Frame rate', (s) => s.FPS.toFixed(1) + ' fps'],
      ['Frame p95', (s) => s.frameP95.toFixed(2) + ' ms'],
      ['Median CPU', (s) => s.CPUp50.toFixed(2) + ' ms'],
      ['Median GPU', (s) => s.GPUp50.toFixed(2) + ' ms'],
    ]
    for (const [name, format] of [
      ...(timed ? timings : []),
      ['Draw calls', (s) => s.calls],
      ['Triangles', (s) => (s.triangles / 1e6).toFixed(2) + ' M'],
    ])
      addRow(table, name, [format(before), format(after)])
  }
  for (const [i, thumb] of Array.from($('.reel').children).entries()) {
    if (i === selected) {
      thumb.setAttribute('aria-current', 'true')
      const strip = $('.reel')
      if (
        thumb.offsetLeft < strip.scrollLeft ||
        thumb.offsetLeft + thumb.offsetWidth > strip.scrollLeft + strip.clientWidth
      )
        strip.scrollLeft = thumb.offsetLeft - strip.clientWidth / 2 + thumb.offsetWidth / 2
    } else thumb.removeAttribute('aria-current')
  }
}
for (const [key, [where, title]] of Object.entries(scenes)) {
  const a = document.createElement('a')
  a.title = title + ' · ' + where
  a.href = '#' + key
  const img = new Image()
  img.src = src(key, 'thumb')
  img.alt = title
  a.append(img)
  $('.reel').append(a)
}
const step = (n) => {
  // Two arrow presses can arrive before the first hashchange callback.
  const current = keys.indexOf(location.hash.slice(1))
  location.hash = keys[(Math.max(0, current) + n + keys.length) % keys.length]
}
$('.prev').onclick = () => step(-1)
$('.next').onclick = () => step(1)
window.addEventListener('hashchange', () => pick(location.hash.slice(1)))

function focusMode() {
  const active = stage.classList.toggle('large')
  document.body.classList.toggle('large', active)
  for (const el of document.querySelectorAll('header,aside,.reel,footer')) el.inert = active
  const title = active ? 'Exit expanded view (Esc)' : 'Expand comparison (F)'
  $('#focus use').setAttribute('href', active ? '#close' : '#expand')
  $('#focus').title = title
  $('#focus').setAttribute('aria-label', title)
  if (active) $('#focus').focus()
}
$('#focus').onclick = focusMode
document.addEventListener('keydown', (event) => {
  if (
    report.open ||
    $('#help').open ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.target instanceof HTMLSelectElement
  )
    return
  const key = event.key.toLowerCase()
  if (key === 'f' || (key === 'escape' && stage.classList.contains('large'))) focusMode()
  if (key === 'z') zoom()
  if (key === 's') setDivider(500)
  if (key === 'a') setDivider(0)
  if (key === 'b') setDivider(1000)
  if (key === 'arrowleft' || key === 'arrowright') {
    const dir = key === 'arrowright' ? 1 : -1
    event.preventDefault()
    if (event.target === wipe && !event.shiftKey) setDivider(Number(wipe.value) + 25 * dir)
    else step(dir)
  }
})
const small = matchMedia('(max-width: 975px)')
const metric = $('#metric')
function renderTimes() {
  if (!data) return
  $('#intro').textContent =
    gpu +
    (revisions ? ' · ' + revisions : '') +
    ' · 1920 × 1080 · Uncapped · ' +
    data.combined.after.frames.toLocaleString('en-US') +
    ' frames per build across 18 routes. Each run starts with 60 warm-up frames and measures the following 300.' +
    (data.closeups
      ? ` The ${Object.keys(data.closeups).length} close-ups are separate stills.`
      : '')
  const times = (field, places) =>
    ['before', 'after'].map((side) => data.combined[side][field].toFixed(places)).join(' → ')
  $('#latency').textContent = times('frameP99', 2) + ' ms'
  $('#missed').textContent = times('slow', 0)
  $('#stall').textContent = times('frameWorst', 2) + ' ms'
  const header = $('#times thead tr')
  const body = $('#times tbody')
  const fields = ['FPS', 'frameP95', 'CPUp50', 'GPUp50', 'GPUp95', 'frameWorst']
  const columns = small.matches
    ? ['Original', 'Lab']
    : ['FPS', 'Frame p95', 'CPU p50', 'GPU p50', 'GPU p95', 'Worst']
  header.replaceChildren()
  body.replaceChildren()
  for (const name of ['Route', ...columns]) {
    const th = document.createElement('th')
    th.scope = 'col'
    th.textContent = name
    header.append(th)
  }
  for (const key of ['combined', ...walks, ...Object.keys(labels)]) {
    const { before, after } = data[key]
    const values = (m) => [before[m].toFixed(2), after[m].toFixed(2)]
    const row = small.matches ? values(metric.value) : fields.map((f) => values(f).join(' → '))
    addRow(body, scenes[key]?.[1] || labels[key] || 'All routes', row)
  }
  inspectSeries()
}

// Open only on demand. Use a same-directory script so the explorer works
// from a local file with no server, fetch calls or cross-origin permissions.
const traces = $('#frames')
const route = $('#route'),
  pass = $('#pass'),
  quantity = $('#quantity')
const sample = $('#sample'),
  graphs = $('#graphs')
const chart = ['before', 'after'].map((side, i) => ({
  line: graphs.children[i].querySelector('.line'),
  fill: graphs.children[i].querySelector('.fill'),
  cursor: graphs.children[i].querySelector('span'),
  value: $('#value-' + side),
  peak: $('#peak-' + side),
  side,
}))
for (const key of [...walks, ...Object.keys(labels)]) {
  route.add(new Option(scenes[key]?.[1] || labels[key], key))
}
function inspectSeries() {
  if (!traces.open || !window.frameSeries) return
  const series = window.frameSeries[route.value]
  if (pass.length !== series.length) {
    const index = Math.max(0, Math.min(series.length - 1, pass.selectedIndex))
    pass.replaceChildren(...series.map((_, i) => new Option('Pair ' + (i + 1), String(i))))
    pass.selectedIndex = index
  }
  const field = quantity.value
  const divisor = field === 'gpu' ? 1000 : 100
  const pair = series[pass.selectedIndex]
  const positions = chart.map((row) => pair[row.side][field])
  const peaks = positions.map((points) => Math.max(...points))
  const high = Math.max(...peaks) / divisor
  const tick = high > 40 ? 10 : high > 8 ? 2 : high > 2 ? 1 : 0.25
  const ceiling = Math.max(tick, Math.ceil(high / tick) * tick)
  $('#scale').textContent = 'Both scales  0 – ' + ceiling + ' ms'
  $('#explain').textContent =
    'Drag or use the arrow keys to inspect 300 frames. ' +
    (pass.selectedIndex % 2 ? 'The lab ran first. ' : 'The original ran first. ') +
    (field === 'intervals'
      ? 'Each interval ends at the start of the selected frame.'
      : field === 'gpu'
        ? 'GPU time covers the submitted work in that frame.'
        : 'CPU time covers the game callback, including driver waits.')
  function read() {
    const i = Number(sample.value) - 1
    const label = 'Frame ' + sample.value + ' / 300'
    $('#frame-label').textContent = label
    graphs.style.setProperty('--x', (100 * i) / 299 + '%')
    for (const [index, row] of chart.entries()) {
      const ms = positions[index][i] / divisor
      row.cursor.style.setProperty('--y', 100 - (100 * ms) / ceiling + '%')
      row.value.textContent = ms.toFixed(field === 'gpu' ? 3 : 2) + ' ms'
    }
    sample.setAttribute(
      'aria-valuetext',
      label + ', original ' + chart[0].value.textContent + ', lab ' + chart[1].value.textContent,
    )
  }
  for (const [index, row] of chart.entries()) {
    const values = positions[index]
    const path =
      'M' +
      values.map((v, i) => i + ',' + (100 - (100 * v) / (ceiling * divisor)).toFixed(3)).join(' L')
    row.line.setAttribute('d', path)
    row.fill.setAttribute('d', path + ' L299,100 H0Z')
    const n = values.indexOf(peaks[index]) + 1
    row.peak.onclick = () => {
      sample.value = n
      sample.focus({ preventScroll: true })
      read()
    }
    if (peaks[index] === Math.max(...peaks)) sample.value = n
  }
  sample.oninput = read
  read()
  $('#trace-status').hidden = true
  $('#plot').hidden = false
}
for (const input of [route, pass, quantity]) input.onchange = inspectSeries
traces.ontoggle = () => {
  if (!traces.open) return
  if (window.frameSeries) return inspectSeries()
  if ($('#series-file')) return
  const file = document.createElement('script')
  file.id = 'series-file'
  file.src = 'timings.js'
  file.onload = inspectSeries
  file.onerror = () => {
    $('#trace-status').textContent = 'Could not open timings.js. Keep it beside this page.'
    file.remove()
  }
  document.head.append(file)
}

metric.onchange = renderTimes
small.addEventListener('change', renderTimes)
renderTimes()
$('#benchmarks').onclick = () => {
  if (walks.includes(keys[selected])) route.value = keys[selected]
  inspectSeries()
  report.showModal()
  report.scrollTop = 0
}
setDivider(wipe.value)
pick(location.hash.slice(1))
