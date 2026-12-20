import type { Id, Stage, Vec3 } from '@core/model/types'
import {
  angleChanged,
  dragPlane,
  facingAngle,
  placeOnStage,
  rotateBySteps,
  type DragPlane,
  type Placeable
} from '@core/stage/placement'

/** Pointer travel (client px) beyond which a press becomes a drag; below it, a click. */
const DRAG_THRESHOLD_PX = 4
/** Rotation step of the ring handle, degrees (Maj: free). */
const ROTATE_STEP_DEG = 15
/** Accumulated wheel delta (px) per 15° step; a line (deltaMode 1) counts as one full step. */
const WHEEL_STEP_PX = 100

export interface DragTarget {
  kind: 'member' | 'fixture'
  id: Id
  item: Placeable
  start: Vec3
  startRotation: number
}

export interface DragPreview {
  kind: 'member' | 'fixture'
  id: Id
  position: Vec3
  rotationY: number
}

export interface DragDeps {
  /** Pointer (client px) → point on the given plane, or null. */
  hit(clientX: number, clientY: number, plane: DragPlane): Vec3 | null
  stage(): Pick<Stage, 'width' | 'depth'>
  select(target: DragTarget, additive: boolean, how: 'click' | 'drag'): void
  preview(p: DragPreview | null): void
  commit(target: DragTarget, position: Vec3, rotationY: number): void
  lockCamera(locked: boolean): void
}

export interface DragController {
  /**
   * `grab`: point of the item under the pointer (world). The drag plane goes through it, so the
   * grabbed point stays under the cursor; the item keeps its own y (and z when hung).
   * Defaults to `target.start`.
   */
  press(target: DragTarget, clientX: number, clientY: number, shift: boolean, grab?: Vec3): void
  /**
   * Press on the ring handle's knob of a member (already selected): the member turns to face
   * the pointer, on the floor plane at its height, once the pointer has moved more than 4 px
   * (a plain click changes nothing). Its position never changes.
   */
  pressRotate(target: DragTarget, clientX: number, clientY: number): void
  /** `shift`: free rotation on the ring handle (otherwise 15° steps); ignored when moving. */
  move(clientX: number, clientY: number, shift?: boolean): void
  /**
   * Only while moving a member (not on the ring); wheel up (deltaY < 0) = +1 step of 15°.
   * Deltas accumulate: one step per 100 px (`deltaMode` 0) or per line (`deltaMode` 1).
   */
  wheel(deltaY: number, deltaMode?: number): void
  release(): void
  /** Escape. */
  cancel(): void
  readonly phase: 'idle' | 'pressed' | 'dragging'
  /** True once, right after a release that ended a drag (for the Canvas pointer-missed guard). */
  consumeJustDragged(): boolean
}

interface Gesture {
  /** `rotate`: ring handle (turns in place); `move`: the item follows the pointer. */
  mode: 'move' | 'rotate'
  target: DragTarget
  plane: DragPlane
  pressX: number
  pressY: number
  shift: boolean
  /** Plane point under the pointer when the drag was anchored (the item keeps this offset). */
  anchor: Vec3 | null
  position: Vec3
  steps: number
  /** Wheel delta (px) not yet converted into a step. */
  wheelAcc: number
  /** Ring handle: angle facing the last valid pointer hit (null before the first one). */
  facing: number | null
}

/** Name of the scene object of a member or fixture (read by the debug hook). */
export const stageObjectName = (kind: 'member' | 'fixture', id: Id): string => `${kind}:${id}`
/**
 * Inner group of a member's figure that carries the playing offset (roam, move to the second
 * instrument); the `stageObjectName` group stays at the member's base position.
 */
export const memberBodyName = (id: Id): string => `memberBody:${id}`

const KNOB_PREFIX = 'rotation-knob:'
/** Name of the knob of a member's ring handle (read by the debug hook). */
export const rotationKnobName = (memberId: Id): string => `${KNOB_PREFIX}${memberId}`
/** True for the knob of a ring handle (it wins over the member when a press hits both). */
export const isRotationKnob = (name: string): boolean => name.startsWith(KNOB_PREFIX)

const sameVec = (a: Vec3, b: Vec3): boolean => a.x === b.x && a.y === b.y && a.z === b.z

/**
 * Press / drag / release of one member or fixture in the 3D view, free of WebGL: the view
 * feeds it pointer positions and renders the previews; the project is written once, on release.
 */
export function createDragController(deps: DragDeps): DragController {
  let phase: DragController['phase'] = 'idle'
  let g: Gesture | null = null
  let justDragged = false

  const rotation = (s: Gesture): number => {
    if (s.mode === 'rotate') return s.facing ?? s.target.startRotation
    return s.steps === 0 ? s.target.startRotation : rotateBySteps(s.target.startRotation, s.steps)
  }

  const showPreview = (s: Gesture): void => {
    deps.preview({
      kind: s.target.kind,
      id: s.target.id,
      position: s.position,
      rotationY: rotation(s)
    })
  }

  /** Follows the pointer; a missed hit keeps the last valid position. */
  const follow = (s: Gesture, clientX: number, clientY: number): void => {
    const h = deps.hit(clientX, clientY, s.plane)
    if (h) {
      if (!s.anchor) {
        s.anchor = h
      } else {
        const { start } = s.target
        s.position = placeOnStage(
          s.target.item,
          start,
          { x: start.x + h.x - s.anchor.x, z: start.z + h.z - s.anchor.z },
          deps.stage()
        )
      }
    }
    showPreview(s)
  }

  /** Turns to face the pointer; a missed hit keeps the last valid angle. */
  const face = (s: Gesture, clientX: number, clientY: number, shift: boolean): void => {
    const h = deps.hit(clientX, clientY, s.plane)
    if (h) s.facing = facingAngle(s.target.start, h, shift ? null : ROTATE_STEP_DEG)
    showPreview(s)
  }

  const end = (): void => {
    phase = 'idle'
    g = null
  }

  return {
    get phase() {
      return phase
    },

    press(target, clientX, clientY, shift, grab) {
      if (phase !== 'idle') return
      justDragged = false
      const plane = dragPlane(target.item, grab ?? target.start)
      g = {
        mode: 'move',
        target,
        plane,
        pressX: clientX,
        pressY: clientY,
        shift,
        anchor: deps.hit(clientX, clientY, plane),
        position: { ...target.start },
        steps: 0,
        wheelAcc: 0,
        facing: null
      }
      phase = 'pressed'
      deps.lockCamera(true)
    },

    pressRotate(target, clientX, clientY) {
      if (phase !== 'idle') return
      justDragged = false
      g = {
        mode: 'rotate',
        target,
        plane: dragPlane({ kind: 'member' }, target.start),
        pressX: clientX,
        pressY: clientY,
        shift: false,
        anchor: null,
        position: { ...target.start },
        steps: 0,
        wheelAcc: 0,
        facing: null
      }
      // Same 4 px threshold as an item; a click on the knob selects nothing.
      phase = 'pressed'
      deps.lockCamera(true)
    },

    move(clientX, clientY, shift = false) {
      const s = g
      if (!s) return
      if (phase === 'pressed') {
        if (Math.hypot(clientX - s.pressX, clientY - s.pressY) <= DRAG_THRESHOLD_PX) return
        phase = 'dragging'
        if (s.mode === 'move') deps.select(s.target, s.shift, 'drag')
      }
      if (s.mode === 'rotate') {
        face(s, clientX, clientY, shift)
        return
      }
      follow(s, clientX, clientY)
    },

    wheel(deltaY, deltaMode = 0) {
      const s = g
      if (!s || phase !== 'dragging' || s.mode !== 'move' || s.target.kind !== 'member') return
      if (deltaY === 0) return
      s.wheelAcc += deltaMode === 0 ? deltaY : deltaY * WHEEL_STEP_PX
      const whole = Math.trunc(s.wheelAcc / WHEEL_STEP_PX)
      if (whole === 0) return
      s.wheelAcc -= whole * WHEEL_STEP_PX
      s.steps -= whole
      showPreview(s)
    },

    release() {
      const s = g
      if (!s) return
      if (phase === 'pressed') {
        end()
        if (s.mode === 'move') deps.select(s.target, s.shift, 'click')
        else deps.preview(null) // lets the view drop its « turning » state
        deps.lockCamera(false)
        return
      }
      end()
      justDragged = true
      const rotationY = rotation(s)
      if (!sameVec(s.position, s.target.start) || angleChanged(rotationY, s.target.startRotation)) {
        deps.commit(s.target, s.position, rotationY)
      }
      deps.preview(null)
      deps.lockCamera(false)
    },

    cancel() {
      if (!g) return
      const wasRotate = g.mode === 'rotate'
      const dragging = phase === 'dragging'
      end()
      if (dragging || wasRotate) deps.preview(null)
      deps.lockCamera(false)
    },

    consumeJustDragged() {
      const was = justDragged
      justDragged = false
      return was
    }
  }
}
