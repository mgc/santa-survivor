// Appearance is independent of the seat used for input, inventory and physics.
export const names = [
  'Red',
  'Blue',
  'Green',
  'Gold',
  'Violet',
  'Teal',
  'Pink',
  'Lime',
  'Sky',
  'Onyx',
] as const

// The first ten entries match the original cast. Keep the indices stable
// across saves. New dyes and skin tones go at the end.
export const styles = {
  hair: ['Short', 'Braids', 'Curls', 'Pigtails', 'Cropped'],
  dye: [
    'Chestnut',
    'Honey',
    'Walnut',
    'Auburn',
    'Espresso',
    'Wheat',
    'Black',
    'Copper',
    'Cocoa',
    'Midnight',
    'Silver',
    'Snow',
    'Rose',
    'Lavender',
    'Ocean',
  ],
  glasses: ['None', 'Brass', 'Ink', 'Berry', 'Pine'],
  detail: ['None', 'Freckles', 'Blush', 'Moustache', 'Beard'],
  color: names,
  skin: [
    'Peach',
    'Ivory',
    'Caramel',
    'Chestnut',
    'Apricot',
    'Honey',
    'Umber',
    'Sand',
    'Amber',
    'Sienna',
    'Cocoa',
    'Espresso',
    'Mint',
    'Moss',
  ],
  face: ['Classic', 'Round', 'Narrow', 'Bright eyes', 'Bushy brows'],
  ears: ['Classic', 'Petite', 'Long', 'Upswept'],
} as const
export type Trait = keyof typeof styles
export type Look = Record<Trait, number> & { base: number }
export type Profile = Look & { name: string }
export const traits = Object.keys(styles) as Trait[]
const faceTraits = traits.filter((k) => k !== 'color')
export const defaults: Profile[] = names.map((name, i) => ({
  name,
  base: i,
  color: i,
  hair: i % 2,
  dye: i,
  glasses: i % 3 === 2 ? (i === 2 ? 1 : 2) : 0,
  detail: 0,
  skin: i,
  face: 0,
  ears: 0,
}))

export const nameLimit = 14
// Names appear in plain text, generated menus and quoted vote titles.
// Apply the same rules to a local draft, a saved elf and a remote message.
export function displayName(value: unknown) {
  if (typeof value !== 'string' || value.length > 64) return
  const name = value.normalize('NFC').trim().replace(/ +/g, ' ')
  if (name.length <= nameLimit && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'’-]*$/u.test(name)) return name
}

function index(value: unknown, count: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < count
}

export function readProfile(raw: unknown): Profile | undefined {
  if (!raw || typeof raw !== 'object') return
  const row = raw as Partial<Profile>
  const name = displayName(row.name)
  if (!name || !index(row.base, names.length)) return
  const profile = { ...defaults[row.base], name }
  for (const k of traits) {
    const value = row[k]
    if (!index(value, styles[k].length)) return
    profile[k] = value
  }
  return profile
}

// The worker replaces snapshot objects every tick. Only rebuild the face
// when its shape or paint changes, never on a rename or a coat change.
export function sameFace(a: Look, b: Look) {
  return a === b || (a.base === b.base && faceTraits.every((k) => a[k] === b[k]))
}
