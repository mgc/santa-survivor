import { clamp, diff } from '../src/game/geometry.ts'
import { elevation } from '../src/game/terrain.ts'
import { Battle } from '../src/game/combat.ts'
import { tune } from '../src/game/rules.ts'

export function setupDuel(world) {
  world.round = 217
  world.enemies = world.enemies.filter((e) => e.kind === 'santa')
  Object.assign(world.enemies[0], { x: 2.5, z: 4.3 })
  Object.assign(world.players.me, { x: 2.5, z: 13.3 })
}

// One opponent on the real battle clock. Damage protection lets the
// viewer stay close to the claw or walk around the recovery pose.
export function encounter(world, me) {
  const boss = world.enemies[0]
  const battle = new Battle()
  const step = 1000 / tune.hz
  let tick = world.now
  let facing = boss.yaw,
    arc = -0.22,
    lift = 3.37
  world.drill = 'live'
  world.started = tick
  boss.readyAt = tick + 970
  return {
    boss,
    close: false,
    orbit(dx, dy) {
      arc += dx * 0.004
      lift = clamp(lift + 0.019 * dy, 0.64, 9.97)
    },
    portrait(camera) {
      const y = elevation(boss.x, boss.z)
      const a = facing + arc,
        dx = Math.sin(a),
        dz = -Math.cos(a)
      const radius = 6.39
      camera.position.set(boss.x + dx * radius, y + lift, boss.z + dz * radius)
      camera.lookAt(
        boss.x + 1.87 * Math.sin(facing),
        y + 4.982,
        boss.z - 1.87 * Math.cos(facing),
      )
      camera.cutaway(boss, dx, dz, radius, 2, true)
      camera.updateMatrixWorld()
    },
    jump() {
      if (!me.y && !me.vy) me.vy = tune.jump
    },
    update() {
      const now = world.now
      while (tick + step <= now) {
        tick += step
        world.now = tick
        // Reuse the game's protection during revival. Keep its timer
        // internal to the simulation so there is no revive overlay.
        me.healAt = tick
        battle.update(world)
        facing += clamp(diff(boss.yaw, facing) * 0.4, -0.269, 0.269)
        me.healAt = 0
        while (world.flashes.length && tick - world.flashes[0].at > 1400) world.flashes.shift()
      }
      world.now = now
    },
  }
}
