import * as T from 'three'
import { exitMat, floor } from './game/interior.ts'

// A failed download must not leave a player walking blind. Use world
// coordinates so the live camera, door prompts and other elves agree.
export function temporaryRoom() {
  const roomScene = new T.Scene()
  roomScene.background = new T.Color(0x233856)
  const occupants = new T.Group()
  const key = new T.DirectionalLight(0xffe2bc, 2)
  key.position.set(3, 5, 2)
  roomScene.add(occupants, key, new T.HemisphereLight(0xffebdc, 0xf1b3a2, 1.4))
  function tile(x: number, y: number, z: number, width: number, depth: number, color: number) {
    const plane = new T.Mesh(new T.PlaneGeometry(width, depth), new T.MeshBasicMaterial({ color }))
    plane.rotation.x = -Math.PI / 2
    plane.position.set(x, y, z)
    roomScene.add(plane)
  }
  const { left, right, north, south } = floor
  tile((left + right) / 2, 0, (north + south) / 2, right - left, south - north, 0x735340)
  tile(exitMat.x, 0.01, exitMat.z, 2.2, 1, 0xb84e40)
  return {
    scene: roomScene,
    roomScene,
    occupants,
    enter: (_age: number, camera: T.PerspectiveCamera) => camera,
  }
}
