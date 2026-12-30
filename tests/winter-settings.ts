// The preview pins the forecast so both terrain and travel comparisons are reproducible.
export type Gear = { shoes: boolean; skis: boolean; sled: boolean; horse: boolean }
export type Forecast = { day: number; storms: number[] }
export const views = {
  storm: ['Storm', 'Snow builds to a blizzard over 35 seconds.'],
  timber: ['Timber Run', 'Follow the trail under the arch.'],
  workbench: [
    'Workbench',
    'Craft a pair, then pick it up to wear it. Swapping drops the old pair.',
  ],
  skis: ['Skis', 'Release forward to glide. Jump past the arch. A crash knocks your skis off.'],
  sled: ['Sled', 'Release forward to glide. Blue and a tree are ahead. The barrel is on the left.'],
  horse: ['Horse', 'Hold forward to gallop. Blue and a tree are straight ahead.'],
  drifts: ['Drifts', 'Walk up the ridge into face-high snow.'],
  trail: ['Trail', 'Watch the green elf cut a path. Wait until they step aside.'],
  forest: ['Forest', 'Look up into the branches as the gusts pass.'],
  fen: ['Fen', 'Walk through the reeds at Wisp Fen.'],
  wolf: ['Wolf', 'Open with a block, then parry as the wolf lunges.'],
}
export type Preset = keyof typeof views
export const names = Object.keys(views) as Preset[]

export const downhill = (scene: Preset) => scene === 'skis' || scene === 'sled' || scene === 'horse'

// Keep the snowshoe and blizzard links on the original comparison ridge.
export function startView(hash: string) {
  const gear = { shoes: hash === 'snowshoes', skis: false, sled: false, horse: false }
  const calendar = { day: 3, storms: hash === 'blizzard' ? [2, 3] : [2] }
  const scene: Preset = Object.hasOwn(views, hash)
    ? (hash as Preset)
    : gear.shoes || hash === 'blizzard'
      ? 'drifts'
      : 'storm'
  return { scene, gear, calendar }
}

export function forecast({ day, storms }: Forecast) {
  const last = storms.findLast((d) => d < day)
  const storm = storms.includes(day)
  const daysAfter = last ? day - last : 0
  const label = storm
    ? daysAfter === 1
      ? 'Second blizzard'
      : 'Blizzard'
    : (['Clear', 'Fresh snow', 'Deep snow', 'Settling', 'Shallow drifts'][daysAfter] ?? 'Base snow')
  return { last, storm, label }
}
