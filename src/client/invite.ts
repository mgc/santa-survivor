import { Client, ErrorCode, MatchMakeError, type Room } from '@colyseus/sdk'
import { el } from './signs.ts'

// Only the public room ID belongs in a link. Keep separate, tab-local
// reconnect credentials in case a player follows an invite and comes back.
const seatKey = (id: string) => 'workshop-seat:' + id
type Seat = { session: string; token: string }
function savedSeat(id: string): Seat | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(seatKey(id)) ?? 'null')
    if (typeof saved?.session === 'string' && saved.token?.startsWith(id + ':')) return saved
  } catch {
    // Storage may be disabled.
  }
}
export function saveSeat(room: Room) {
  try {
    const seat: Seat = { session: room.sessionId, token: room.reconnectionToken }
    sessionStorage.setItem(seatKey(room.roomId), JSON.stringify(seat))
  } catch {
    // Automatic socket recovery still works without tab storage.
  }
}

// A duplicated tab can inherit a copy of sessionStorage. Calling reconnect
// with those credentials would evict the original live elf. Hold a Web Lock
// named for the public session ID until navigation, including through drops.
let claimed: string | undefined
async function claim(session: string) {
  // A manual retry after a network error is still in this same document.
  if (claimed === session) return true
  const fallback = !window.opener || history.state?.session === session
  if (!navigator.locks) return fallback
  return new Promise<boolean>((resolve) => {
    navigator.locks
      .request(seatKey(session), { ifAvailable: true }, (lock) => {
        resolve(!!lock)
        if (lock) {
          claimed = session
          return new Promise<void>((done) =>
            addEventListener('pagehide', () => done(), { once: true }),
          )
        }
      })
      .catch(() => resolve(fallback))
  })
}

export async function enterRoom(id: string): Promise<Room> {
  const client = new Client(location.origin.replace(/^http/, 'ws'))
  const saved = id && savedSeat(id)
  if (saved) {
    if (await claim(saved.session)) {
      try {
        return await client.reconnect(saved.token)
      } catch (error) {
        // A released seat permits a fresh join. Preserve the reservation
        // on network failures instead of silently taking a second seat.
        if (!(error instanceof MatchMakeError && error.code === ErrorCode.MATCHMAKE_EXPIRED))
          throw error
      }
    }
    sessionStorage.removeItem(seatKey(id))
  }
  const room = id ? await client.joinById(id) : await client.create('workshop')
  void claim(room.sessionId)
  return room
}

export function inviteError(error: unknown) {
  if (error instanceof MatchMakeError && error.code === ErrorCode.MATCHMAKE_INVALID_ROOM_ID) {
    // Colyseus uses the same error code for a full room and a missing one.
    if (/is locked$/i.test(error.message))
      return {
        title: 'Room full · Six elf seats taken',
        hint: 'Disconnected elves keep their seats for 60 seconds. Retry this invite when a seat opens.',
        retry: 'Retry invite',
      }
    return {
      title: 'This invite has expired',
      hint: 'Ask a friend in the workshop to copy a fresh invite.',
    }
  }
  return {
    title: 'Unable to reach the workshop',
    hint: 'Check your connection and try again in this tab.',
    retry: 'Retry',
  }
}

export async function copyInvite(room: Room, full: boolean, toast: (message: string) => void) {
  // The diagnostics build at /check/ also shares the regular game.
  const link = location.origin + '/#' + room.roomId
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  try {
    await navigator.clipboard.writeText(link)
    toast(
      'Invite copied' + (loopback ? ' · Same computer only' : '') + (full ? ' · Room full' : ''),
    )
  } catch {
    // Permission prompts can stay open through a connection or context loss.
    if (!el('#error').hidden || el('main').inert) return
    const input = el<HTMLInputElement>('#link')
    input.value = link
    const hint = loopback
      ? 'Copy this link to play on the same computer.'
      : 'Copy this link to invite a friend to your room.'
    el('dialog small').textContent = hint + (full ? ' All six seats are taken for now.' : '')
    el<HTMLDialogElement>('dialog').showModal()
    input.focus()
    input.select()
  }
}
