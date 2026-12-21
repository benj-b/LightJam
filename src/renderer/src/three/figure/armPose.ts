import { useRef, type RefObject } from 'react'
import type * as THREE from 'three'
import type { V3 } from '@core/anim/playing'
import { aimLimb } from './limbAim'

/** Segment lengths, shoulder → elbow and elbow → hand centre, metres. */
export const UPPER_ARM = 0.3
export const FOREARM = 0.3

/** Meshes of one arm (`Arm`), re-aimed every frame by `poseArm`. */
export interface ArmRefs {
  upper: RefObject<THREE.Mesh | null>
  fore: RefObject<THREE.Mesh | null>
  hand: RefObject<THREE.Mesh | null>
}

export function useArmRefs(): ArmRefs {
  const upper = useRef<THREE.Mesh>(null)
  const fore = useRef<THREE.Mesh>(null)
  const hand = useRef<THREE.Mesh>(null)
  return { upper, fore, hand }
}

/** Places an arm's meshes on shoulder → elbow → hand (parent frame). Allocates nothing. */
export function poseArm(arm: ArmRefs, shoulder: V3, elbow: V3, hand: V3): void {
  if (arm.upper.current) aimLimb(arm.upper.current, shoulder, elbow, UPPER_ARM)
  if (arm.fore.current) aimLimb(arm.fore.current, elbow, hand, FOREARM)
  if (arm.hand.current) arm.hand.current.position.set(hand[0], hand[1], hand[2])
}
