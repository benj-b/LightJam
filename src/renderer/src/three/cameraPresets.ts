import type { Stage, Vec3 } from '@core/model/types'
import { createEmptyProject } from '@core/model/defaults'
import { CROWD_FRONT_Z } from '@core/anim/dance'

/** Tallest crowd member, plus a clearance, that the « Face » view must see over. */
const CROWD_MAX_HEIGHT = 1.8
const SIGHTLINE_CLEARANCE = 0.1

export type CameraPresetId = 'face' | 'cote' | 'plongee'
export type CameraView = CameraPresetId | 'libre'
export interface CameraPreset {
  position: Vec3
  target: Vec3
}

/** Viewpoints framing a stage of the given dimensions. */
export function cameraPresets(stage: Stage): Record<CameraPresetId, CameraPreset> {
  const { width, depth, trussHeight } = stage
  // Distance at which the whole rig fits in a ~45° vertical field of view.
  const size = Math.max(width, depth * 1.4, trussHeight * 1.6)
  const midZ = -depth / 2
  const faceZ = size * 1.05 + 1
  // High enough for the sightline to the centre of the deck to clear the front row's heads
  // (the line rises toward the camera, so the front row is the binding one).
  const sightlineY =
    ((CROWD_MAX_HEIGHT + SIGHTLINE_CLEARANCE) * (faceZ - midZ)) / (CROWD_FRONT_Z - midZ)
  return {
    face: {
      position: { x: 0, y: Math.max(1.7 + trussHeight * 0.25, sightlineY), z: faceZ },
      target: { x: 0, y: trussHeight * 0.4, z: midZ }
    },
    cote: {
      position: { x: width / 2 + size * 0.95, y: trussHeight * 0.55, z: midZ + depth * 0.35 },
      target: { x: 0, y: trussHeight * 0.35, z: midZ }
    },
    plongee: {
      position: { x: 0, y: trussHeight + size * 0.9, z: size * 0.55 },
      target: { x: 0, y: 0, z: midZ }
    }
  }
}

/** Presets of the default stage. */
export const CAMERA_PRESETS = cameraPresets(createEmptyProject('Sans titre').stage)
