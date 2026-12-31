import type { Session } from '../coop/session.ts'
import { reservationSeconds } from '../coop/reopen.ts'
import { hostInvite } from './host.ts'
import { el } from './signs.ts'

// The installed app, directory URL and index.html share a workshop. Two
// deployments on one origin (e.g. /demo/ and /games/santa/) stay separate.
const lastRoom = 'santa-survivor:last-room:' + new URL('.', location.href).pathname
export function destination() {
  const url = new URL(location.href)
  const invite = url.hash.slice(1)
  if (invite || ['practice', 'new', 'random', 'seed'].some((key) => url.searchParams.has(key)))
    return invite
  try {
    return localStorage.getItem(lastRoom) ?? ''
  } catch {
    return ''
  }
}

// An invite carries a hint so the next tab can prepare the correct scenery
// while it joins. The room's saved seed always wins over a stale link.
export function rememberMap(seed?: number) {
  const url = new URL(location.href)
  if (seed === undefined && !url.searchParams.has('seed') && !url.searchParams.has('random')) return
  url.searchParams.delete('random')
  if (seed === undefined) url.searchParams.delete('seed')
  else url.searchParams.set('seed', String(seed))
  if (url.href !== location.href) history.replaceState(history.state, '', url)
}

export function rememberRoom(room: Session) {
  const url = new URL(location.href)
  if (url.searchParams.has('new')) {
    url.pathname = new URL('.', url).pathname
    url.searchParams.delete('new')
  }
  url.hash = room.roomId
  history.replaceState({ session: room.sessionId }, '', url)
  if (room.practice) return
  try {
    localStorage.setItem(lastRoom, room.roomId)
  } catch {
    // A full invite remains usable with storage disabled.
  }
}

const seatKey = (id: string) => 'coop-seat:' + id
export function saveSeat(room: Session) {
  try {
    sessionStorage.setItem(seatKey(room.roomId), room.sessionId)
  } catch {
    /* Tab-local identity is optional. */
  }
}

// A duplicated tab can inherit a copy of sessionStorage. Calling reconnect
// with those credentials would evict the original live elf. Hold a Web Lock
// named for the public session ID until navigation, including through drops.
async function claim(session: string) {
  const fallback = !window.opener || history.state?.session === session
  if (!navigator.locks) return fallback
  return new Promise<boolean>((resolve) => {
    navigator.locks
      .request(seatKey(session), { ifAvailable: true }, (lock) => {
        resolve(!!lock)
        if (lock) {
          return new Promise<void>((done) =>
            addEventListener('pagehide', () => done(), { once: true }),
          )
        }
      })
      .catch(() => resolve(fallback))
  })
}

// Retry with the same identity even before a successful join saves it. Keep
// this tab's claim in memory so blocked storage and copied tabs also work.
let claimed: { room: string; seat: string } | undefined
export async function enterRoom(id: string, session: Session) {
  if (claimed?.room === id) return session.open(id, claimed.seat)
  let seat: string | null = null
  try {
    if (id) seat = sessionStorage.getItem(seatKey(id))
  } catch {
    /* Start a fresh seat. */
  }
  if (!seat || !(await claim(seat))) {
    seat = crypto.randomUUID()
    await claim(seat)
  }
  claimed = { room: id, seat }
  return session.open(id, seat)
}

export function inviteError(error: unknown) {
  if (error instanceof Error) {
    if (/Room full/.test(error.message))
      return {
        problem: 'full' as const,
        title: 'Room full · Ten elf seats taken',
        hint: `Disconnected elves keep their seats for ${reservationSeconds} seconds. Retry this invite when a seat opens.`,
        retry: 'Retry invite',
      }
    if (/Invalid invite/i.test(error.message))
      return {
        problem: 'invite' as const,
        title: 'This invite is invalid',
        hint: 'Ask your friend to send the full invite link.',
      }
    if (/Join timed out|unavailable/i.test(error.message))
      return {
        problem: 'join' as const,
        title: 'This room is unavailable',
        hint: 'Try again or open the invite from your crew.',
        retry: 'Retry',
      }
  }
  return {
    problem: 'join' as const,
    title: 'Unable to reach the workshop',
    hint: 'Check your connection and try again in this tab.',
    retry: 'Retry',
  }
}

export async function copyInvite(roomId: string, full: boolean, toast: (message: string) => void) {
  const link = hostInvite() ?? new URL('#' + roomId, location.href).href
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  try {
    await navigator.clipboard.writeText(link)
    toast(
      'Invite copied' + (loopback ? ' · Same computer only' : '') + (full ? ' · Room full' : ''),
    )
  } catch {
    // Permission prompts can stay open through a connection or context loss.
    if (!el('#error').hidden || el('main').inert || document.querySelector('dialog[open]')) return
    const input = el<HTMLInputElement>('#link')
    input.value = link
    const hint = loopback
      ? 'Copy this link to play on the same computer.'
      : 'Copy this link to invite a friend to your room.'
    el('#invite-dialog small').textContent =
      hint + (full ? ' All ten seats are taken for now.' : '')
    el<HTMLDialogElement>('#invite-dialog').showModal()
    input.focus()
    input.select()
  }
}
