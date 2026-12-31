import type { Design } from '../game/designs.ts'
import type { Item } from '../game/items.ts'

// One illustrated SVG plate. The diagrams on the glass inherit a frost palette,
// while recipes, the belt and the ledger use the full-colour enamels.
const gradients: Record<string, string[]> = {
  gold: ['#fff6bd', '#ffd96e', '#cc7227', '#8f4016'],
  bronze: ['#ffc783', '#d68b4a', '#914823', '#613120'],
  cocoa: ['#ffc084', '#ad5732', '#6b2d22', '#35151a'],
  iron: ['#f3faff', '#c3ddef', '#7094b8', '#384668'],
  blue: ['#96f2ff', '#4b91df', '#24478a', '#172843'],
  ruby: ['#ffa454', '#f55031', '#af1e25', '#641224'],
  mint: ['#edffb8', '#92ffe6', '#24c3c0', '#066475'],
  fir: ['#ccf284', '#84b462', '#326955', '#164432'],
}
const color = (k: string) => 'var(--enamel,url(#enamel-' + k + '))'
const gold = color('gold'),
  iron = color('iron'),
  red = color('ruby'),
  wood = color('bronze'),
  blue = color('blue'),
  mint = color('mint'),
  green = color('fir')
const dark = 'var(--ink-line,#182035)',
  ivory = 'var(--detail,#fff4d4)',
  ivoryFill = `var(--enamel,${ivory})`
const path = (d: string, fill: string, stroke = dark, w = 1.5) =>
  '<path d="' + d + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + w + '"/>'
const ink = (d: string, stroke = dark, width = 1.6) => path(d, 'none', stroke, width)
const disc = (x: number, y: number, r: number, c: string, stroke = dark, width = 1.3) =>
  '<circle cx="' +
  x +
  '" cy="' +
  y +
  '" r="' +
  r +
  '" fill="' +
  c +
  '" stroke="' +
  stroke +
  '" stroke-width="' +
  width +
  '"/>'
const handle = path('M4 26L18 6L22 8L8 30Q3 31 4 26Z', wood) + ink('M6 25L18 9', '#ffdda77a', 1.1)
const cog =
  path(
    'M13 2H19L20 6L23 7L27 5L30 11L26 14V18L30 21L27 27L23 25L20 26L19 30H13L12 26L9 25L5 27L2 21L6 18V14L2 11L5 5L9 7L12 6Z',
    gold,
  ) +
  disc(16, 16, 7, blue) +
  disc(16, 16, 3, gold)
const boot =
  path('M6 4H18L17 19Q25 23 27 16Q34 24 26 28Q20 32 9 28L5 29L3 24Q8 16 6 4Z', wood) +
  path('M3 3H20L19 9H4Z', gold) +
  ink('M6 22H18M6 18H17')
const parcel =
  path('M4 14H28V28H4Z', red) +
  path('M3 10H29V16H3Z', red) +
  path('M13 10H19V29H13Z', gold) +
  path('M16 10C-4 10 7 -6 16 7C25 -6 36 10 16 10Z', gold) +
  ink('M10 5L15 9L22 5')
const paper =
  path('M7 26Q0 25 5 17L18 3Q24 0 28 6Q31 9 27 13L14 28Q10 32 7 26Z', red) +
  disc(9, 24, 5, ivory) +
  disc(9, 24, 2, wood) +
  ink('M13 13L19 19M18 8L24 14', ivory, 2)
const robot =
  ink('M12 8L8 4M20 8L24 4', gold, 2) +
  disc(8, 4, 2.5, gold) +
  disc(24, 4, 2.5, gold) +
  path('M2 15H30V23H2Z', iron) +
  path('M5 12Q5 8 9 8H23Q27 8 27 12V24Q27 28 22 28H10Q5 28 5 24Z', iron) +
  path('M8 15Q8 12 12 12H20Q24 12 24 15V20Q24 23 20 23H12Q8 23 8 20Z', blue) +
  disc(12, 17, 2.1, gold) +
  disc(20, 17, 2.1, gold) +
  ink('M14 25H18', dark, 1.5)
const pad =
  path('M4 13Q5 6 12 10L20 10Q28 6 29 15L31 24Q28 30 22 22H11Q5 30 2 24Z', iron) +
  ink('M7 16H13M10 13V19', dark, 2.3) +
  disc(21, 18, 1.9, red) +
  disc(25, 14, 1.9, blue)
const log =
  path('M2 21Q1 16 6 13L21 4C27 1 35 13 27 19L14 28Q7 33 2 21Z', wood) +
  path('M4 15C10 10 19 22 13 27C6 32 -1 20 4 15Z', gold) +
  ink('M9 13L21 6M14 17L24 10M16 23L28 15M6 18Q5 24 11 25Q13 22 10 19', '#6b311e', 1.5)
const car =
  path('M3 24L2 18Q2 14 7 14L11 8Q12 6 16 6H22Q26 6 27 14L30 16V24Z', red) +
  path('M11 14L14 9H23L24 14Z', blue) +
  ink('M18 9V14') +
  disc(9, 24, 4, wood) +
  disc(24, 24, 4, wood) +
  disc(9, 24, 1.8, gold) +
  disc(24, 24, 1.8, gold)
const fir =
  path('M14 22H18V31H14Z', wood) +
  path('M16 1L26 13L22 12L28 19H23L30 27L16 25L2 27L9 19H4L10 12L6 13Z', green) +
  ink('M8 13L16 7L25 12M6 20L13 17M18 15L22 17', ivory)
const star =
  path(
    'M16 0L19 11L28 5L22 14L32 16L22 19L27 28L18 22L16 32L14 22L5 28L11 19L0 16L11 14L5 5L13 11Z',
    gold,
    '#f8bb60',
    0.5,
  ) + path('M16 4L17 15L28 16L17 17L16 28L15 17L3 16L15 15Z', ivory, 'none')
const flake = Array.from(
  { length: 6 },
  (_, i) =>
    '<g transform="rotate(' +
    60 * i +
    ' 16 16)">' +
    ink('M16 16V2M11 6L16 10L21 6M14 3L16 5L18 3', 'currentColor', 1.7) +
    '</g>',
).join('')
const blade = path('M10 20L24 4L30 2L29 8L12 23Z', iron) + ink('M13 19L25 7', ivory, 1.5)
const arch = ink('M4 28L28 4', wood, 3.1)
const scroll = path('M17 26H3L19 10H30Z', ivory) + ink('M11 22H18M16 17H23') + paper
const wolfFace =
  path(
    'M5 14L3 3L12 8Q16 6 20 8L29 3L27 14L30 21L26 20L25 25L19 23L16 28L13 23L7 25L6 20L2 21Z',
    iron,
  ) +
  path('M5 13L13 16L16 21L19 16L27 13L22 21L16 26L10 21Z', ivory) +
  ink('M8 13L12 15M20 15L24 13', dark, 2.5) +
  path('M13 20H19L16 23Z', dark)
const crow =
  path('M2 14L9 9L13 13L5 15Z', gold) +
  path('M8 11Q11 0 19 6L24 15L31 20L23 20Q13 26 8 11Z', '#384668') +
  ink('M15 12L22 17L16 16', '#66adca', 1.5) +
  disc(12.5, 9, 1.9, gold)
const designs: Record<Design, string> = {
  basic: paper,
  bigPresent:
    path('M3 13H29V29H3Z', red) +
    path('M1 9H31V15H1Z', red) +
    path('M16 9Q6 -3 5 5Q4 10 16 9Q28 10 27 5Q26 -3 16 9Z', gold) +
    path('M13 9H19V29H13Z', gold) +
    ink('M6 22H10M8 20V24M22 22H26M24 20V24', ivory, 1.6),
  fancy: scroll,
  ribbon:
    path('M14 16L7 29L6 23L1 24L8 14Z', red) +
    path('M19 16L25 29L26 23L31 24L24 14Z', red) +
    path('M16 11Q2 -5 2 10Q2 22 16 16Q30 22 30 10Q30 -5 16 11Z', gold) +
    ink('M6 11L15 14L26 11') +
    disc(16, 14, 4, red),
  bag:
    path('M11 12L6 4Q16 0 26 4L21 12Q37 30 18 30H11Q-4 27 11 12Z', red) +
    ink('M9 12H23M21 12L27 18', gold, 3) +
    disc(16, 21, 3, gold),
  wooden: car,
  mechanical: robot,
  electronic: pad,
  swiftMill: cog,
  bigChute:
    path('M7 6H28V16L15 28H2V19Z', wood) +
    ink('M12 6L6 20H15L27 6M15 20V28', gold, 2) +
    disc(18, 10, 4, red),
  axe:
    handle +
    path('M12 3L22 5Q30 8 30 20Q19 22 14 15L10 13L15 8Z', iron) +
    path('M28 12Q27 21 18 20L20 23Q31 21 30 17Z', ivory),
  pickaxe: handle + path('M2 4Q16 -3 26 8Q30 13 30 26Q25 15 18 12L15 10L12 10L13 6Z', iron),
  saw:
    '<g transform="rotate(-24 16 16)">' +
    path('M3 11Q16 9 29 11V17L26 21L24 18L21 22L19 19L16 23L13 19L11 22L8 18L6 21L3 17Z', iron) +
    ink('M6 13Q16 12 26 13', ivory, 1.3) +
    [4, 28]
      .map(
        (x) =>
          '<g transform="translate(' +
          x +
          ')">' +
          path('M-2 5H2L1.7 18H-1.7Z', red) +
          disc(0, 6, 2.4, gold) +
          disc(0, 16, 2.1, gold) +
          '</g>',
      )
      .join('') +
    '</g>',
  scissors:
    ink('M12 21L28 2M20 21L4 2', iron, 4) +
    disc(8, 24, 5, gold) +
    disc(24, 24, 5, gold) +
    disc(8, 24, 2.4, blue) +
    disc(24, 24, 2.4, blue) +
    disc(16, 15, 2.8, wood),
  wand:
    disc(24, 7, 7.2, 'var(--ink-line,#69e6ff55)', 'none') +
    path('M3 26L23.5 5.5L26 8L7 30Q2 31 3 26Z', wood) +
    ink('M7 26L23 9', 'var(--enamel,#ffc585)', 1.15) +
    path('M2 26L9 19L13 23L6 30Q2 31 2 26Z', 'var(--enamel,#81462b)') +
    ink('M9 20L12 23M6 23L9 26', `var(--ink-line,${gold})`, 1.5) +
    disc(24, 7, 4.3, ivoryFill, 'var(--enamel,#77ecfd)', 1.8),
  cane:
    path('M3 28L17 6C24 -4 37 6 28 15L23 12Q27 7 22 9L8 31Z', ivory) +
    ink('M7 22L11 25M12 15L16 18M16 8L21 11M23 4L24 7M29 7L26 10', red, 3),
  sword: arch + blade + path('M4 15L8 14L19 24L17 28Z', gold) + disc(4, 28, 3, red),
  bow:
    path('M4 3Q31 4 29 29L26 25Q26 8 8 6Z', wood) +
    ink('M4 3V27H29', ivory, 1.3) +
    ink('M5 27L25 7', gold, 2.4) +
    path('M19 8L29 2L25 12Z', iron),
  shotgun:
    path('M2 23L14 13L19 17L5 30Z', wood) +
    path('M12 13L26 1L31 7L17 19Z', iron) +
    ink('M16 15L28 4') +
    path('M11 14L21 11L19 18L13 20Z', wood),
  grenade:
    ink('M16 12Q14 4 26 3', wood, 3) +
    disc(14, 19, 11, blue) +
    path('M9 5H20V11H9Z', gold) +
    ink('M5 18H24M6 23H23M10 12V25M17 13V27', dark) +
    disc(27, 4, 3.6, red),
  armor:
    path('M3 5L10 2Q16 10 22 2L29 5L27 12L24 13L26 27L16 31L6 27L8 13L5 12Z', wood) +
    ink('M11 7L10 25M16 9V28M21 7L22 25', 'var(--ink-line,#703a22)', 1.3) +
    ink('M6 11L16 13L26 11M7 23L16 25L25 23', dark, 3) +
    disc(16, 17, 6, gold) +
    disc(16, 17, 4, green, dark, 0.7) +
    ink('M16 14V20M13 17H19', ivory, 1.4),
  barricade:
    path('M6 29L3 9L5 2L10 9L13 27ZM19 28L23 8L27 2L29 10L26 29Z', wood) +
    path('M2 11H30V22H2Z', wood) +
    ink('M4 16H28', gold, 1.6) +
    disc(8, 16, 2, iron) +
    disc(24, 16, 2, iron),
  trap:
    disc(16, 24, 5, wood) +
    path(
      'M14 25Q0 19 2 4L9 8L5 10L12 14L8 16L16 21L24 16L20 13L26 11L23 7L30 4Q33 21 18 25Z',
      iron,
    ) +
    disc(16, 23, 2, gold),
  turret:
    path('M12 19H20L27 30H4Z', wood) +
    path('M9 12L27 2L31 10L13 19Z', iron) +
    ink('M25 4L28 11') +
    disc(12, 16, 7, blue) +
    disc(12, 16, 3, gold),
  fountain:
    path('M12 29L14 24H18L20 29Z', red) +
    ink('M9 30H23', gold, 2.4) +
    path('M3 20H29Q28 27 16 27T3 20Z', gold) +
    path(
      'M7 21Q6 16 12 15V12Q8 13 10 10Q11 8 16 7Q24 8 22 12H20V15Q26 16 25 21Q18 23 7 21Z',
      color('cocoa'),
    ) +
    ink('M9 16Q16 18 23 16M11 11Q16 12 21 11', ivory, 1.45) +
    ink('M3 16Q4 7 10 8M29 16Q28 7 22 8', wood, 2.3) +
    path('M16 8L12 4C10 1 14 -1 16 2C19 -1 22 2 20 4Z', red, dark, 1.1),
  barrel:
    path('M7 5Q16 2 25 5Q30 16 25 27Q16 30 7 27Q2 16 7 5Z', red) +
    path('M7 5Q16 0 25 5Q16 10 7 5Z', wood) +
    ink('M6 9Q16 13 26 9M5 16Q16 20 27 16M6 24Q16 28 26 24', iron, 2.6) +
    ink('M16 5Q14 1 21 1', gold, 1.7),
  walk: boot,
  millinery:
    path('M7 6Q15 3 24 6L23 21H9Z', blue) +
    path('M8 16Q16 18 24 16V22H8Z', gold) +
    path('M3 19Q16 24 29 19Q32 26 19 28Q1 29 3 19Z', blue) +
    path('M21 17Q19 6 30 2Q31 9 27 10L29 11Z', red) +
    ink('M19 19L27 7', ivory, 1.3) +
    disc(20, 18, 3, gold),
  boneKnife:
    path('M10 19L18 8Q22 4 30 2L24 14L15 23Z', ivoryFill) +
    ink('M14 19L25 8L20 16', 'var(--ink-line,#c69158)', 1.4) +
    path('M3 26L10 17L16 23L7 30Q2 31 3 26Z', red) +
    ink('M6 23L10 27M8 20L13 25', ivory, 1.3) +
    path('M7 17L10 15L19 23L17 26Z', gold),
  shoes: disc(11, 21, 9, blue) + boot + ink('M5 10L20 20M18 10L6 20', ivory, 2),
  skis: [-1, 1]
    .map(
      (side) =>
        `<g transform="rotate(${side * 33} 16 16)">` +
        path('M13 31V5Q13 1 16 0Q19 1 19 5V31Z', red) +
        ink('M14 7L16 5L18 7M14 26H18', ivory, 1.6) +
        path('M13 13H19V18H13Z', gold) +
        '</g>',
    )
    .join(''),
  sled:
    path('M7 9L27 5L28 15L5 20Z', wood) +
    ink('M9 20V27M24 17V24M3 14L2 20Q2 31 10 28L30 23', gold, 2.4) +
    ink('M7 15L28 10', gold, 1.4),
  recorder:
    '<g transform="rotate(40 16 16)">' +
    path('M14 -1H18L20 5V9L18.7 11V26L20.5 30Q16 33 11.5 30L13.3 26V11L12 9V5Z', ivoryFill) +
    path('M12 7H20V11H12ZM12 25H20V28H12Z', red, dark, 1) +
    ink('M14.5 4H17.5', dark, 2) +
    [13, 16, 19, 22].map((y) => disc(16, y, 1.1, dark, dark, 0)).join('') +
    '</g>',
}
const images = {
  ...designs,
  cocktail:
    ink('M18 13L24 2H29', dark, 4) +
    ink('M18 13L24 2H29', ivory, 2) +
    path('M14 17H18V26L23 28V30H9V28L14 26Z', gold) +
    path('M3 10H29Q25 22 16 22Q7 22 3 10Z', mint) +
    path('M6 12H26Q22 20 16 20Q10 20 6 12Z', '#eb2754', 'none') +
    ink('M10 14Q12 17 14 17', ivory, 1.7) +
    path('M9 6Q10 1 16 2Q15 7 9 6Z', green) +
    disc(7, 7, 4, red) +
    disc(6, 6, 1.1, ivory, 'none'),
  iceCream:
    path('M8 15H24L17 31H15Z', gold) +
    ink('M11 19L18 24M15 26L22 19M14 18L20 22', '#995229', 1.25) +
    path('M7 17Q3 13 9 10Q7 7 13 6L16 1Q23 4 21 8Q27 10 24 13Q30 19 16 18Z', '#ef334d') +
    ink('M8 14Q14 15 23 12M11 9Q16 10 20 7', ivory, 2.25),
  hotdog:
    '<g transform="rotate(-33 16 16)">' +
    path('M2 17Q0 7 10 7H23Q31 7 30 18Q30 25 22 25H9Q2 25 2 17Z', gold) +
    ink('M4 15H28', '#8f252a', 8) +
    ink('M4 14H28', '#e7472c', 6) +
    ink('M5 14Q8 10 11 14T17 14T23 14T27 14', '#ffe349', 2) +
    path('M3 18Q13 21 29 18Q31 25 22 25H9Q3 25 3 18Z', '#ef993c', 'none') +
    '</g>',
  bearrito:
    '<g transform="rotate(33 16 16)">' +
    path('M7 9Q6 4 16 4T25 9L23 26Q23 30 16 30T9 26Z', '#efb464') +
    path('M7 8Q10 2 16 6Q24 2 25 8Q25 13 16 12Q6 13 7 8Z', green) +
    disc(13, 7, 3.4, '#903d22') +
    disc(18, 6, 3.1, red) +
    disc(21, 9, 2.1, gold) +
    path('M7 9Q13 13 25 10L17 22L9 21Z', '#ffe3a2', '#9c5024', 1) +
    ink('M11 14L13 15M15 17L16 17M21 17L22 15', '#b86a32', 1.6) +
    path('M8 20Q14 23 24 19L23 27Q17 33 9 27Z', iron) +
    path('M8 21Q15 24 24 20L23 24Q15 28 9 25Z', red, 'none') +
    '</g>',
  handJam:
    path(
      'M3 15Q3 10 9 9Q11 3 18 4Q23 4 25 11Q31 13 30 19Q30 23 27 23Q25 23 24 20Q22 20 23 25C24 32 16 32 17 26Q18 20 14 22Q10 27 7 22Q1 22 3 15Z',
      '#ad0b40',
    ) +
    path(
      'M4 16Q3 11 10 10Q14 2 20 6Q23 7 24 12Q30 14 29 19Q26 15 23 18Q20 20 20 26Q18 17 12 20Q9 22 4 16Z',
      '#f82254',
      'none',
    ) +
    ink('M12 10Q14 6 18 7M6 15L7 14M26 15L27 17', '#fff4e7', 2.2) +
    disc(20, 27, 1.1, '#ffb8ac', 'none') +
    disc(6, 27, 2.1, '#e81742'),
  bone:
    path('M4 21C0 17 4 12 9 16L17 8C14 2 22 0 24 5C30 3 32 10 27 12C28 16 23 18 20 15L12 23C15 30 7 32 6 27C1 28 0 22 4 21Z', ivory) +
    ink('M8 23L21 10M21 9L20 7M8 23L6 22', '#c69158', 1.6),
  bearCrown:
    path('M4 10L11 16L16 5L21 16L28 10L25 26Q16 29 7 26Z', gold) +
    ink('M7 22Q16 25 25 22', red, 2.5) +
    disc(16, 19, 3, mint) +
    disc(4, 9, 2, gold) +
    disc(16, 5, 2, gold) +
    disc(28, 9, 2, gold),
  wolfHead: wolfFace,
  wolfHat:
    path('M8 12L3 29L10 27L16 18L22 27L29 29L24 12Z', iron) +
    '<g transform="translate(3 0) scale(.81)">' +
    wolfFace +
    '</g>' +
    path('M7 20Q16 24 25 20L24 25Q16 28 8 25Z', red) +
    disc(16, 24, 2.6, gold),
  crowBody: '<g transform="rotate(-28 16 16)">' + crow + '</g>',
  crowHat:
    crow +
    path('M6 20H25L30 25Q16 31 2 25Z', blue) +
    ink('M7 21Q16 24 24 21', red, 2.8) +
    disc(17, 23, 2.5, gold),
  meat:
    path('M3 11L21 4L29 9V21L12 28L3 22Z', '#9d2932') +
    path('M3 11L21 4L29 9L12 17Z', '#f3756b') +
    ink('M4 14L12 20L28 13M16 7L23 12', '#ffd4ad', 2.3) +
    ink('M11 18V26', '#692630', 1),
  bearMeat:
    path('M2 15Q1 6 12 6Q19 6 27 12Q34 19 25 24L13 28Q2 29 2 18Z', '#8f1831') +
    path('M2 14Q3 4 13 5Q20 6 28 12Q34 19 23 21L13 24Q1 24 2 14Z', ivory) +
    path('M4 14Q5 6 13 7Q22 9 27 14Q30 18 22 19L13 22Q4 22 4 14Z', '#d32a40', 'none') +
    disc(22.6, 14.8, 2.5, ivory, '#992332', 1) +
    path('M8 18Q11 11 14 14L16 17Q15 20 12 19Q8 20 8 18Z', '#ffcb9e', 'none') +
    ink('M8 14L8 13M11 12L11 11M14 12L14 11M17 14L17 13', ivory, 1.9),
  bed:
    path('M3 12H14Q15 8 24 10L30 13V23H3Z', blue) +
    path('M4 10Q5 7 10 8Q13 8 13 14H4Z', ivory) +
    ink('M3 6V26M3 21H29M29 12V26', '#e5a55e', 3) +
    ink('M20 11V19M16 13L24 17M16 17L24 13', ivory, 1.3),
  popsicle:
    '<g transform="rotate(26 16 16)">' +
    ink('M16 18V29', '#e5a55e', 4) +
    path('M7 21V11Q7 1 16 1Q25 1 25 11V21Q25 23 22 23H10Q7 23 7 21Z', '#c82b56') +
    path('M8 14L24 11V15L8 18Z', '#ffb6a9', 'none') +
    ink('M11 11Q11 5 16 5', ivory, 2) +
    '</g>',
  snowball:
    disc(16, 17, 13, '#83b8e5') +
    path('M4 16Q5 5 16 5Q26 5 28 16Q24 22 18 22Q9 24 4 16Z', '#d9efff', 'none') +
    ink('M8 15Q10 9 17 9', '#fff', 3) +
    ink('M22 2V12M17 7H27', '#fff', 1.8),

  mittens:
    path('M9 25L3 16C0 11 4 8 8 11L10 13V9C10 -1 27 -1 27 10V16Q27 21 24 25Z', red) +
    ink('M18 8V18M14 11L22 15M14 15L22 11', ivory, 1.5) +
    path('M7 23H26V30H7Z', ivory),
  car,
  robot,
  console: pad,
  walkieTalkie:
    ink('M11 11V3', dark, 3) +
    disc(11, 3, 2, red) +
    path('M18 7H23V12H18ZM4 15H8V21H4Z', red) +
    path('M6 13Q6 10 9 10H22Q25 10 25 13V27Q25 30 22 30H9Q6 30 6 27Z', red) +
    path('M6 13Q6 10 9 10H22Q25 10 25 13V20H6Z', gold) +
    path('M9 13H19V18H9Z', mint, dark, 1.2) +
    disc(22, 15.5, 1.3, red, dark, 0.9) +
    ink('M11 23H20M11 26H20') +
    ink('M25 5Q28 6 28 9M26 1.5Q31 3 31 8', ivory, 1.6),
  train:
    path('M3 21L7 19V11H5V6H13V11H11L18 12V4H30V8H27V20L30 22V24H3Z', blue) +
    path('M18 5H30V9H18Z', red) +
    disc(9, 24, 4, gold) +
    disc(22, 24, 6, red) +
    disc(22, 24, 3, gold) +
    ink('M9 24H22', iron, 2),
  bird:
    path('M2 21Q9 24 13 9Q22 0 27 10L31 13L26 16Q22 33 6 26L1 29Z', gold) +
    path('M6 24L17 14Q26 24 6 24Z', red) +
    disc(21, 11, 1.5, dark),
  wood: log,
  berry:
    disc(12, 13, 7, red) +
    disc(8, 23, 7, red) +
    disc(22, 23, 7, red) +
    path('M14 8Q21 0 28 4Q23 12 14 8Z', green),
  stick: arch + ink('M13 18L12 9M16 14L26 13', wood, 2.5),
  stone:
    path('M3 12L11 5H22L30 17L27 24L15 29L4 26L1 20Z', iron) +
    ink('M4 15L16 19L27 14M16 19L15 27', '#344460'),
  cone:
    path('M11 5L16 1L24 6L28 15L24 24L16 30L8 24L5 15Z', wood) +
    ink('M8 10L16 17L25 10M7 16L16 23L26 16M10 8L16 11L21 6', gold),
  ice: path('M4 3L14 4L10 29ZM14 3H27L21 24Z', mint) + ink('M7 6L9 17M18 6L20 15', ivory),
  ore:
    path('M4 12L10 5L20 4L28 14L30 24L14 29L2 25Z', wood) +
    path('M10 5L20 4L16 18L2 25L4 10Z', gold) +
    ink('M16 18L27 13M17 19L21 26'),
  wisp:
    disc(16, 16, 9, blue) +
    disc(16, 16, 5, '#dcffff', 'none') +
    disc(6, 6, 2.3, '#7bdbff', 'none') +
    disc(27, 9, 1.8, ivory, 'none') +
    disc(24, 26, 2.4, '#7bdbff', 'none') +
    disc(5, 23, 1.5, ivory, 'none'),
  chest:
    path('M3 11Q5 3 15 5Q28 2 29 10V27H3Z', wood) +
    ink('M3 14H29M8 7V26M23 7V26', gold, 2.3) +
    path('M13 13H19V20H13Z', gold) +
    disc(16, 16, 1, dark),
  mill:
    path('M7 9Q16 -2 25 9V22Q26 29 16 29Q6 29 7 22Z', mint) +
    path('M4 8H28V12H4ZM4 23H28V27H4Z', gold) +
    ink('M11 22Q12 15 18 17L21 12', ivory, 2.3) +
    disc(16, 5, 3, gold),
  hammer: path('M7 27L16 10L21 12L12 29Z', wood) + path('M7 11L12 1L29 11L25 18Z', iron),
  tree: fir,
  parcel,
  star,
  flake,
  heart:
    path('M16 29C-4 16 1 2 9 4Q14 4 16 10Q18 4 23 4C33 2 36 16 16 29Z', red) +
    ink('M6 14Q6 9 9 9', ivory),
  lock:
    path('M6 13H26V29H6Z', iron) +
    ink('M10 13V9A6 6 0 0 1 22 9V13', ivory, 3) +
    disc(16, 20, 2, blue) +
    ink('M16 20V24'),
  undo: ink('M12 4L4 12L12 20M5 12H20A8 8 0 0 1 20 28H12', 'currentColor', 3.6),
  tick: ink('M4 17L12 25L28 7', 'currentColor', 4),
  moon: path('M26 24C3 28 6 5 19 2C-6 1 -3 35 21 30Q27 28 30 21Z', gold, '#ffe79b', 1),
  sun:
    disc(16, 17, 8, gold, '#ffcc57') +
    ink('M16 1V5M5 6L8 9M27 6L24 9M1 17H4M28 17H31M4 26H26M10 30H22', gold, 2.3),
  heartLine: ink('M16 30C-4 16 1 2 9 4Q14 4 16 10Q18 4 23 4C33 2 36 16 16 30Z', 'currentColor', 2),
  link: ink(
    'M11 9L16 4A8 8 0 0 1 28 16L23 21M9 11L4 16A8 8 0 0 0 16 28L21 23M10 22L22 10',
    'currentColor',
    2.8,
  ),
  audio:
    path('M2 12H9L16 4V28L9 20H2Z', gold) + ink('M21 11Q27 16 21 21M25 6Q35 16 25 26', gold, 2.6),
  muted: path('M2 12H9L16 4V28L9 20H2Z', gold) + ink('M21 12L29 20M21 20L29 12', red, 3),
  cannon:
    path('M4 20Q-1 10 11 9L26 4L30 15L12 22Z', iron) +
    path('M22 5L27 3L31 14L26 16Z', gold) +
    path('M3 19H26L29 27H2Z', red) +
    ink('M8 21V26M22 21V26M13 23H17M15 21V25', ivory),
  arrow: path('M16 2L29 29L16 22L3 29Z', gold),
  shield:
    path('M16 1Q21 5 29 6V13Q29 24 16 31Q3 24 3 13V6Q11 5 16 1Z', gold) +
    path('M16 5L25 9V13Q25 21 16 26Q7 21 7 13V9Z', blue) +
    ink('M11 14L15 18L22 11', ivory, 2.7),
  pencil:
    path('M4 21L21 4Q24 1 28 5T28 11L11 28L2 30Z', gold) +
    path('M4 21L11 28L2 30Z', ivory) + ink('M18 7L25 14M5 26L7 28', dark, 2),
  horseshoe:
    path(
      'M4 4L11 3C13 7 9 10 9 16C9 25 23 25 23 16C23 10 19 7 21 3L28 4C27 9 31 12 30 18C28 34 4 34 2 18C1 12 5 9 4 4Z',
      gold,
    ) + ink('M7 9L6.5 11M5.5 16L6 18M9 23L11 25M25 9L25.5 11M26.5 16L26 18M23 23L21 25', dark, 2.2),
  map:
    path('M3 7L12 3L21 7L29 3V25L21 29L12 25L3 29Z', wood) +
    ink('M12 4V24M21 8V28', gold) +
    ink('M6 22Q8 14 12 17Q25 23 25 8', ivory, 1.3),
  threat: path('M16 2L31 29H1Z', red) + ink('M16 11V19M16 23V24', ivory, 3.2),
}
export type Icon = keyof typeof images
export function icon(key: Icon) {
  return (
    '<svg class="icon i-' +
    key +
    '" viewBox="0 0 32 32" aria-hidden="true"><use href="#stamp-' +
    key +
    '"/></svg>'
  )
}
export function itemIcon(item: Item): Icon {
  return item.kind === 'bundle' ? item.items[0] : 'wrap' in item && item.wrap ? 'parcel' : item.kind
}
export function installIcons() {
  const defs = Object.entries(gradients)
    .map(
      ([key, stops]) =>
        '<linearGradient id="enamel-' +
        key +
        '" x1=".3" y1="0" x2=".6" y2="1">' +
        stops
          .map((s, i) => '<stop offset="' + i / (stops.length - 1) + '" stop-color="' + s + '"/>')
          .join('') +
        '</linearGradient>',
    )
    .join('')
  document.body.insertAdjacentHTML(
    'beforeend',
    '<svg width="0" height="0" aria-hidden="true" style="position:fixed"><defs>' +
      defs +
      Object.entries(images)
        .map(
          ([k, v]) =>
            '<g id="stamp-' + k + '" stroke-linecap="round" stroke-linejoin="round">' + v + '</g>',
        )
        .join('') +
      '</defs></svg>',
  )
}
