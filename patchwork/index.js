const id = 'santa-survivor'

export const plugins = [
  {
    type: 'patchwork:datatype',
    id,
    name: 'Santa Survivor',
    icon: 'Gift',
    // The game creates its own rooms, seated with their first elf.
    unlisted: true,
    async load() {
      return {
        init() {
          throw new Error('Open the Santa Survivor tool to start a room')
        },
        getTitle: () => 'Santa Survivor',
      }
    },
  },
  {
    type: 'patchwork:tool',
    id,
    tags: ['frame-tool'],
    name: 'Santa Survivor',
    icon: 'Gift',
    // Opened on a room, it joins. As a frame on an account, it starts a room.
    supportedDatatypes: [id, 'account'],
    async load() {
      return mount
    },
  },
]

// The automerge url this package is served from, without heads so that an
// invite always loads the latest build.
function packageUrl() {
  const url = decodeURIComponent(new URL(import.meta.url).pathname.split('/')[1]).split('#')[0]
  return url.startsWith('automerge:') ? url : ''
}

// The game expects to own its page, so it runs in an iframe. A room is an
// Automerge document: Patchwork's address names it, and the game's own address
// carries the same document ID. src/client/host.ts is the game's side of this.
function mount(handle, element) {
  const isRoom = handle.doc()?.['@patchwork']?.type === id
  const src = new URL('./game/index.html', import.meta.url)
  if (isRoom) src.hash = handle.url.replace('automerge:', '').split('#')[0]

  const frame = document.createElement('iframe')
  frame.title = 'Santa Survivor'
  frame.allow = 'autoplay; fullscreen; clipboard-write'
  frame.style.cssText = 'display:block;width:100%;height:100%;border:0;background:#102831'
  frame.dataset.packageUrl = packageUrl()
  frame.addEventListener('load', () => frame.focus())
  frame.addEventListener('santa-survivor:room', ({ detail: room }) => {
    const hash = '#doc=automerge:' + room + '&frame=' + id
    frame.dataset.inviteLink = location.origin + location.pathname + hash
    // Only a frame owns the address bar. replaceState doesn't fire hashchange,
    // so Patchwork won't remount the room that is already on screen.
    const framed = new URLSearchParams(location.hash.slice(1)).get('frame') === id
    if (framed || !isRoom) history.replaceState(history.state, '', hash)
  })
  frame.src = src.href
  element.append(frame)
  return () => frame.remove()
}
