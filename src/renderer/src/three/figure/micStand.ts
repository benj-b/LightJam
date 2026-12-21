import * as THREE from 'three'
import type { Vec } from '@core/stage/memberSpots'

/** Handle length of the microphone, grille centre to the butt. */
export const MIC_LENGTH = 0.13

/** Stand points of a microphone: grille (`head`) and handle end (`tail`), stand top, boom end. */
export interface MicStandPoints {
  head: Vec
  tail: Vec
  top: Vec
  counterweight: Vec
}

/** Microphone on a straight stand or a boom, its grille just in front of the mouth. */
export function micOnStand(kind: 'stand' | 'boom', base: Vec, mouth: Vec): MicStandPoints {
  const head = new THREE.Vector3(mouth[0], mouth[1] - 0.01, mouth[2] + 0.075)
  const top = new THREE.Vector3(
    base[0],
    kind === 'boom' ? mouth[1] + 0.22 : mouth[1] - 0.14,
    base[2]
  )
  const toTop = top.clone().sub(head).normalize()
  const tail = head.clone().addScaledVector(toTop, MIC_LENGTH)
  const counterweight = top.clone().addScaledVector(toTop, 0.16)
  const v = (p: THREE.Vector3): Vec => [p.x, p.y, p.z]
  return { head: v(head), tail: v(tail), top: v(top), counterweight: v(counterweight) }
}

/** Orientation of a microphone on its stand (+y from the handle end to the grille). */
export function micStandQuaternion(points: MicStandPoints): THREE.Quaternion {
  const d = new THREE.Vector3(
    points.head[0] - points.tail[0],
    points.head[1] - points.tail[1],
    points.head[2] - points.tail[2]
  ).normalize()
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)
}
