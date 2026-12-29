import { readProfile, type Profile } from '../game/profile.ts'

const key = 'santa-survivor:elf'
let session: Profile | undefined

export function savedElf() {
  if (session) return session
  try {
    return readProfile(JSON.parse(localStorage.getItem(key) ?? 'null'))
  } catch {
    return undefined
  }
}

export function saveElf(profile: Profile) {
  session = profile
  try {
    localStorage.setItem(key, JSON.stringify(profile))
    return true
  } catch {
    // A blocked storage area should never prevent playing with this elf.
    return false
  }
}
