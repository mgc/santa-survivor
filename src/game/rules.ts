// Milliseconds, metres, health points. Every timer uses the room clock.
export const tune = {
  hz: 30,
  speed: 5.6,
  popsicleMs: 30_000,
  iceCreamMs: 30_000,
  hotdogMs: 60_000,
  maxHealth: 100,
  handJamHeal: 0.5,
  strongCapacity: 8,
  popsicleGain: 0.6,
  walkGain: 0.2,
  snowGain: 0.3,
  acceleration: 43,
  brake: 53,
  radius: 0.34,
  duration: 300_000,
  duskStart: 60_000, // time left when wisps and wildlife arrive
  bedtimeMs: 1_040,
  tally: 8_000,
  lastTally: 6_500,
  capacity: 4,
  sledCapacity: 16,
  sledTrim: 0.5, // lateral input relative to forward when steering with A/D
  ramSpeed: 2,
  queue: 20,
  shelf: 42,
  // Two events per active turret, plus a simultaneous volley from the crew.
  maxFlashes: 80,
  // Enough for an entire night, including over 25 minutes of continuous
  // reinforcements at the six-player spawn rate in an extended siege.
  maxCorpses: 192,
  maxSpills: 128, // recent impacts retained for a fresh snapshot
  barrelFuse: 2_200,
  defenseHP: { barricade: 180, trap: 85, turret: 85 },
  trapReset: 12_000,
  trapHold: 7_000,
  trapDamage: 40,
  reviveHold: 700,
  turretDelay: 1_200,
  hopper: 3,
  pickDelay: 110,
  chopDelay: 680,
  toolArc: Math.acos(0.65),
  knockTime: 460,
  inputTimeout: 430,
  slap: true as boolean,
  slapRange: 1.85,
  windup: 167,
  cooldown: 1200,
  flight: 430,
  jump: 5.7,
  liftHeight: 1.76,
  gravity: 16,
  clickDelay: 220,
  clickGain: 320,
  fold: 3_200,
  reach: {
    patch: 2.4,
    chest: 2.6,
    bench: 2.6,
    kitchen: 2.65,
    wrap: 2.6,
    mill: 2.6,
    tree: 3.65,
    drop: 2.15,
    elf: 2.05,
    sled: 2.5,
  },
} as const

// One step is the distance between opposite boot contacts. Use the
// same stride for ice balance, foot placement and snow prints.
export const stepLength = (speed: number) => 0.536 + 0.089 * Math.min(7.3, speed)
