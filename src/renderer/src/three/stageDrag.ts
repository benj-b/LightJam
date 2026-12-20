import type { Id, Stage, Vec3 } from '@core/model/types'
import {
  dragPlane,
  placeOnStage,
  rotateBySteps,
  type DragPlane,
  type Placeable
} from '@core/stage/placement'

/** Pointer travel (client px) beyond which a press becomes a drag; below it, a click. */
const DRAG_THRESHOLD_PX = 4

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
  move(clientX: number, clientY: number): void
  /** Only while dragging a member; wheel up (deltaY < 0) = +1 step of 15°. */
  wheel(deltaY: number): void
  release(): void
  /** Escape. */
  cancel(): void
  readonly phase: 'idle' | 'pressed' | 'dragging'
  /** True once, right after a release that ended a drag (for the Canvas pointer-missed guard). */
  consumeJustDragged(): boolean
}

interface Gesture {
  target: DragTarget
  plane: DragPlane
  pressX: number
  pressY: number
  shift: boolean
  /** Plane point under the pointer when the drag was anchored (the item keeps this offset). */
  anchor: Vec3 | null
  position: Vec3
  steps: number
}

/** Name of the scene object of a member or fixture (read by the debug hook). */
export const stageObjectName = (kind: 'member' | 'fixture', id: Id): string => `${kind}:${id}`

const sameVec = (a: Vec3, b: Vec3): boolean => a.x === b.x && a.y === b.y && a.z === b.z

/**
 * Press / drag / release of one member or fixture in the 3D view, free of WebGL: the view
 * feeds it pointer positions and renders the previews; the project is written once, on release.
 */
export function createDragController(deps: DragDeps): DragController {
  let phase: DragController['phase'] = 'idle'
  let g: Gesture | null = null
  let justDragged = false

  const rotation = (s: Gesture): number =>
    s.steps === 0 ? s.target.startRotation : rotateBySteps(s.target.startRotation, s.steps)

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
        target,
        plane,
        pressX: clientX,
        pressY: clientY,
        shift,
        anchor: deps.hit(clientX, clientY, plane),
        position: { ...target.start },
        steps: 0
      }
      phase = 'pressed'
      deps.lockCamera(true)
    },

    move(clientX, clientY) {
      const s = g
      if (!s) return
      if (phase === 'pressed') {
        if (Math.hypot(clientX - s.pressX, clientY - s.pressY) <= DRAG_THRESHOLD_PX) return
        phase = 'dragging'
        deps.select(s.target, s.shift, 'drag')
      }
      follow(s, clientX, clientY)
    },

    wheel(deltaY) {
      const s = g
      if (!s || phase !== 'dragging' || s.target.kind !== 'member' || deltaY === 0) return
      s.steps += deltaY < 0 ? 1 : -1
      showPreview(s)
    },

    release() {
      const s = g
      if (!s) return
      if (phase === 'pressed') {
        end()
        deps.select(s.target, s.shift, 'click')
        deps.lockCamera(false)
        return
      }
      end()
      justDragged = true
      const rotationY = rotation(s)
      if (!sameVec(s.position, s.target.start) || rotationY !== s.target.startRotation) {
        deps.commit(s.target, s.position, rotationY)
      }
      deps.preview(null)
      deps.lockCamera(false)
    },

    cancel() {
      if (!g) return
      const dragging = phase === 'dragging'
      end()
      if (dragging) deps.preview(null)
      deps.lockCamera(false)
    },

    consumeJustDragged() {
      const was = justDragged
      justDragged = false
      return was
    }
  }
}
