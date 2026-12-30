import type { Motion } from './motion.ts'

type Pose = NonNullable<Motion['pose']>
export type WireMotion = Motion & { pose1?: unknown[] }

// A complete pose at the usual tick rate. Only the field names are elided.
// The order is part of pose1. Use a new version to change this layout.
// A rider has no independent position. Conversely, an explicit undefined
// can clear a previous value, so preserve it for every non-optional field.
const layout = {
  roaming: 'omit',
  x: 'omit',
  y: 'omit',
  z: 'omit',
  vx: 'omit',
  vy: 'omit',
  vz: 'omit',
  face: 'omit',
  knockId: 'keep',
  support: 'keep',
  present: 'keep',
  saw: 'keep',
  saddle: 'keep',
  iceAt: 'keep',
  trapUntil: 'keep',
  revive: 'keep',
  slip: 'keep',
  iceSteps: 'keep',
  yaw: 'keep',
  aim: 'keep',
  melee: 'keep',
  guardAt: 'keep',
  guardItem: 'keep',
  dodgeAt: 'keep',
  dodgeYaw: 'keep',
  drawing: 'keep',
  playingRecorder: 'keep',
  angle: 'keep',
  shotPower: 'keep',
  fireAt: 'keep',
  swingAt: 'keep',
  impactAt: 'keep',
  useAt: 'keep',
  useCue: 'keep',
  chopAt: 'keep',
  boostAt: 'keep',
  activity: 'omit',
  driving: 'keep',
} satisfies Record<keyof Pose, 'omit' | 'keep'>
const fields = Object.keys(layout) as (keyof Pose)[]

export function packMotion(m: Motion): WireMotion {
  if (!m.pose) return m
  const { pose, ...rest } = m
  return { ...rest, pose1: fields.map((key) => pose[key]) }
}

export function readMotion(m: WireMotion): Motion | undefined {
  if (m.pose1 === undefined) return m
  const { pose1, ...rest } = m
  if (rest.pose !== undefined || !Array.isArray(pose1) || pose1.length !== fields.length) return
  const pose: Partial<Record<keyof Pose, unknown>> = {}
  for (let i = 0; i < fields.length; i++) {
    const key = fields[i]
    if (pose1[i] !== undefined || layout[key] === 'keep') pose[key] = pose1[i]
  }
  return { ...rest, pose: pose as Pose }
}
