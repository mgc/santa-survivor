import * as T from 'three'
import { chin, center, forward } from './geometry.ts'
import { sculpt } from './head.ts'
import { compact } from './light.ts'
import { defaults, sameFace, type Look } from '../game/profile.ts'
import type { Model, Models } from '../models.ts'

export type FaceStyle = 'original' | 'light' | 'portrait'
export type Acting = { pose: number[]; eyes: number[]; pitch: number; yaw: number; roll: number }

// All viewers use the same mesh definitions. Only positions and normals
// in the merged live buffer are per-instance. The source shapes are immutable.
const templates = new Map<number, ReturnType<typeof sculpt>>()
function template(seat: number) {
  let shape = templates.get(seat)
  if (!shape) {
    shape = sculpt(seat, true)
    templates.set(seat, shape)
  }
  return shape
}
// Keep a single fitted cap per color alongside the original comparison
// mesh. Only the brim positions differ. All other buffers stay shared.
const brim = 1.447
export function fittedCap(m: Models, seat: number) {
  const key = 'FittedCap' + seat
  if (!m.meshes.has(key)) {
    const original = m.geometry('Cap' + seat)
    const geometry = new T.BufferGeometry()
    geometry.setIndex(original.index)
    for (const [name, attr] of Object.entries(original.attributes))
      geometry.setAttribute(name, attr)
    const positions = original.getAttribute('position').clone()
    for (let i = 0; i < positions.count; i++) {
      if (positions.getX(i) > -0.38 && positions.getY(i) < brim) positions.setY(i, brim)
    }
    geometry.setAttribute('position', positions)
    m.meshes.set(key, geometry)
  }
  return key
}

export function buildFace(
  parent: T.Group,
  cap: Model,
  material: T.Material,
  seat: number,
  light = true,
) {
  const neck = new T.Group()
  neck.name = 'Neck'
  parent.add(neck)
  neck.position.set(0, chin, 0)
  const face = new T.Group()
  face.position.set(0, -chin, 0)
  neck.add(face)
  face.add(cap)
  cap.scale.set(1.026, 1, 1.023)
  cap.position.set(0, center + 0.083 - brim, -forward * 0.72)
  let look: Look = defaults[seat]
  const parts = light ? template(seat) : sculpt(seat)
  let lite = light ? compact(parts) : null
  function add(name: string, geometry: T.BufferGeometry) {
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.name = name
    face.add(mesh)
    return mesh
  }
  const head = add('Head' + seat, lite?.geometry ?? parts.head)
  const lips = lite ? null : add('moving', parts.moving)
  const eyelids = lite ? null : add('eyes', parts.eyes)
  return {
    neck,
    face,
    head,
    // Keep the rig, cap, animation and stencil attached. Only the
    // per-instance geometry changes when a player edits their elf.
    dress(next: Look, sunglasses = false) {
      if (sameFace(look, next)) return false
      // The editor can keep changing its draft between draws.
      look = { ...next }
      const shapes =
        light && sameFace(look, defaults[look.base])
          ? template(look.base)
          : sculpt(look, light, sunglasses)
      head.geometry.dispose()
      if (light) {
        lite = compact(shapes)
        head.geometry = lite.geometry
      } else {
        head.geometry = shapes.head
        lips!.geometry.dispose()
        eyelids!.geometry.dispose()
        lips!.geometry = shapes.moving
        eyelids!.geometry = shapes.eyes
      }
      return true
    },
    apply({ pose, eyes, pitch, yaw, roll }: Acting) {
      neck.rotation.set(pitch, yaw, roll, 'YXZ')
      if (lite) return lite.apply(pose, eyes)
      for (let i = 0; i < eyes.length; i++) eyelids!.morphTargetInfluences![i] = eyes[i]
      for (let i = 0; i < pose.length; i++) lips!.morphTargetInfluences![i] = pose[i]
    },
  }
}
