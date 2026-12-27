// Set when the game runs inside its Patchwork tool, which mounts this page in a
// same-origin iframe. The tool puts the room's document in Patchwork's address
// bar and supplies an invite link that opens Patchwork, not this inner page.
const host = window.frameElement as HTMLIFrameElement | null

export const hosted = !!host
export const packageUrl = host?.dataset.packageUrl
export const hostInvite = () => host?.dataset.inviteLink
export function announceRoom(room: string) {
  host?.dispatchEvent(new CustomEvent('santa-survivor:room', { detail: room }))
}
