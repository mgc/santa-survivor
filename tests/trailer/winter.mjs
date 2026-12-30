import { dist, key, keys, sleep, until } from '../driver.mjs'
import { both, grown, places, weapon } from './stage.mjs'
import { snowCover, snowDepth, squall } from '../../src/game/snowpack.ts'
import { split } from '../../src/game/terrain.ts'

// Two consecutive storm days give us both a full squall and settled banks.
export function blizzard(s) {
  grown(s)
  s.lastStormDay = s.day - 1
  s.weather = 'storm'
  s.crows = []
  s.enemies = []
}

const pace = (p) => Math.hypot(p.vx, p.vz)
const depth = (a) => snowDepth(a.p.x, a.p.z, snowCover(a.s))
const skiPair = (s) => ({ id: ++s.serial, kind: 'skis' })

// Track Red in profile. Blue starts outside the crop and overtakes him
// on the far side of the trench, leaving Red's face in the foreground.
async function snowpass(d, t) {
  const [red, blue] = d.crew
  t.change((s, [r, b]) => {
    blizzard(s)
    r.footwear = null
    b.footwear = skiPair(s)
  })
  const yaw = 1.3744
  await places(d, t, [-18.9, -81.83, yaw + Math.PI / 2, 67], [-29, -76.72, yaw])
  return async (mark, log) => {
    await sleep(485)
    mark('wade')
    await keys(red, 'a')
    await sleep(332)
    await keys(blue, 'w')
    await until(() => depth(red) > 1.38, 2700, 'Red reaches the crest')
    mark('drift')
    log.powder = {
      storm: squall(red.s),
      boots: !red.p.footwear,
      depth: depth(red),
      pace: pace(red.p),
      gear: blue.p.footwear?.kind,
    }
    await until(() => blue.p.x > red.p.x, 2300, 'Blue overtakes Red')
    mark('pass')
    Object.assign(log.powder, { gap: dist(red.p, blue.p), glide: pace(blue.p) })
    await until(() => blue.p.x > red.p.x + 5, 1800, 'Blue clears the frame')
    mark('ahead')
    await sleep(470)
    await Promise.all([keys(red), keys(blue)])
    await sleep(450)
  }
}

// Come in from different sides. Both elves keep their pickaxes out and
// stay in boots. Stop each one on its own arrival at the copper vein.
export async function approachVein(d, deposit, mark, log) {
  const [red, blue] = d.crew
  mark('trudge')
  await Promise.all([keys(red, 'w'), keys(blue, 'wd')])
  await until(() => red.p.x > -51 && depth(red) > 1.37, 3800, 'through the bank')
  mark('deep')
  log.hike = {
    drift: depth(red),
    storm: squall(red.s),
    boots: d.crew.every((a) => !a.p.footwear),
    picks: d.crew.every((a) => a.p.hand?.kind === 'pickaxe'),
  }
  async function arrive(a, distance) {
    await until(() => dist(a.p, deposit) < distance, 2200, a.p.name + ' reaches the vein')
    await keys(a)
  }
  await Promise.all([arrive(red, 1.91), arrive(blue, 1.94)])
  await sleep(250)
  mark('vein')
}

// The storm has cleared over Split Crown. Use the meal from the kitchen
// for the jump boost. Blue keeps contact with the snow through the jump.
async function skiturn(d, t) {
  const [red, blue] = d.crew
  t.change((s, [r, b]) => {
    grown(s)
    s.crows = []
    s.enemies = []
    s.lastStormDay = s.day - 3
    weapon(s, r, 'hotdog')
    r.footwear = skiPair(s)
    b.footwear = skiPair(s)
  })
  // Start just below the vein so the camera can stay behind Blue.
  await places(d, t, [split.x + 2.2, split.z + 1.54, 2.19, 40], [-43, -78.4, 2.164, 104])
  await key(red, 'e')
  await both(d, (a) => a.s.players[red.id].jumpUntil > a.s.now, 1800, 'hotdog')
  await sleep(730)
  return async (mark, log) => {
    await sleep(550)
    mark('descent')
    log.ski = {
      boost: red.p.jumpUntil > red.s.now,
      start: dist(red.p, split),
      gear: red.p.footwear?.kind,
    }
    // Give Red room for the jump. Blue catches up on the steeper slope.
    await keys(red, 'w')
    await sleep(223)
    await keys(blue, 'w')
    await until(() => pace(red.p) > 13, 2400, 'Red takes the fall line')
    mark('glide')
    await until(() => red.p.x > -36.22, 1800, 'takeoff')
    const launch = { x: red.p.x, z: red.p.z }
    log.ski.speed = pace(red.p)
    mark('jump')
    await key(red, 'Space')
    await until(() => red.p.y > 0.2, 900, 'above snow')
    let height = 0
    await until(
      () => {
        height = Math.max(height, red.p.y)
        return red.p.vy < 0
      },
      1300,
      'apex',
    )
    mark('apex')
    await until(() => red.p.y === 0, 1400, 'land on skis')
    mark('land')
    Object.assign(log.ski, {
      height,
      travel: dist(red.p, launch),
      land: pace(red.p),
      clean: !red.p.knock && red.p.skiGlide,
    })
    await carve(red, blue, mark, log.ski)
    await sleep(610)
    await Promise.all([keys(red), keys(blue)])
  }
}

// Keep the camera pointed downhill. Let the ski physics turn Blue under
// sustained pressure on the right edge, then have Red follow a little later.
async function carve(red, blue, mark, ski) {
  await sleep(97)
  await keys(blue, 'wd')
  mark('edge')
  const start = blue.s.now
  const path = []
  ski.turnPath = path
  async function follow(ms) {
    const untilTime = blue.s.now + ms
    await until(
      () => {
        const elapsed = blue.s.now - start
        if (elapsed !== path.at(-1)?.[0]) path.push([elapsed, blue.p.face, pace(blue.p)])
        return blue.s.now >= untilTime
      },
      1500,
      'Blue carves through the gap',
    )
  }
  await follow(185)
  await keys(red, 'wd')
  await follow(162)
  mark('runout')
  ski.exit = pace(red.p)
  ski.partner = pace(blue.p)
  await follow(220)
  mark('carve')
  ski.upright = !red.p.knock && !blue.p.knock
}

export const winter = {
  snowpass: { setup: snowpass },
  skiturn: { seat: 1, setup: skiturn },
}
