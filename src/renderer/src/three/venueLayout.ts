import type { Stage } from '@core/model/types'

/** Gap between the back of the stage and the back wall. */
export const BACK_WALL_GAP = 0.6
/** Height of a truss centre above the pivot of the fixtures hung on it. */
export const TRUSS_CENTER_OFFSET = 0.55
/** Side of the square truss section. */
export const TRUSS_SECTION = 0.3
/** Bottom of a truss above the pivot of its fixtures. */
export const TRUSS_BOTTOM_OFFSET = TRUSS_CENTER_OFFSET - TRUSS_SECTION / 2

export function backWallZ(stage: Stage): number {
  return -stage.depth - BACK_WALL_GAP
}

/** Width of the room (or of the outdoor ground) around a stage. */
export function venueWidth(stage: Stage): number {
  return Math.max(stage.width + 8, stage.width * 1.8)
}
