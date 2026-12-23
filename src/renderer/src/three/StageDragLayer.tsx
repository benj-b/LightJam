import { useEffect, useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import type { Vec3 } from '@core/model/types'
import { angleChanged, rayPlaneHit } from '@core/stage/placement'
import { moveSelection } from '../store/moveSelection'
import { projectStore } from '../store/projectStore'
import { uiStore } from '../store/uiStore'
import { micPlacement } from './figure/memberProps'
import { secondInstrumentPlacement } from '@core/stage/memberSpots'
import {
  createDragController,
  memberBodyName,
  rotationKnobName,
  stageObjectName,
  type DragPreview,
  type DragTarget
} from './stageDrag'

/** What the 3D view needs from the drag layer. */
export interface StageDragApi {
  /** `grab`: world point of the item under the pointer (R3F `e.point`). */
  press(target: DragTarget, clientX: number, clientY: number, shift: boolean, grab: Vec3): void
  /** Knob of a member's ring handle pressed: the member turns to face the pointer. */
  pressRotate(target: DragTarget, clientX: number, clientY: number): void
  /** Abandons the gesture in progress, if any (nothing written). */
  cancel(): void
  consumeJustDragged(): boolean
}

/** Height of a member's chest above its feet (standing or seated), for the debug hook. */
const MEMBER_GRAB_HEIGHT = 1

interface Props {
  apiRef: React.RefObject<StageDragApi | null>
  onPreview(p: DragPreview | null): void
}

/**
 * Glue between the pure drag controller and React Three Fiber (inside the Canvas): pointer
 * rays, window listeners while an item is pressed, camera lock, cursor and project writes.
 * Also registers the read-only `window.__lightjamStage` debug hook.
 */
export function StageDragLayer({ apiRef, onPreview }: Props): null {
  const get = useThree((s) => s.get)
  const onPreviewRef = useRef(onPreview)
  useLayoutEffect(() => {
    onPreviewRef.current = onPreview
  })

  useLayoutEffect(() => {
    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()

    const controller = createDragController({
      hit(clientX, clientY, plane) {
        const { camera, gl } = get()
        const rect = gl.domElement.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) return null
        ndc.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        )
        raycaster.setFromCamera(ndc, camera)
        return rayPlaneHit(raycaster.ray.origin, raycaster.ray.direction, plane)
      },
      stage: () => projectStore.getState().project.stage,
      select(target, additive, how) {
        const ui = uiStore.getState()
        if (
          how === 'drag' &&
          ui.selection.some((s) => s.kind === target.kind && s.id === target.id)
        ) {
          return
        }
        const item = { kind: target.kind, id: target.id }
        if (additive) ui.toggleSelected(item)
        else ui.select([item])
      },
      preview: (p) => onPreviewRef.current(p),
      commit(target, position, rotationY) {
        const st = projectStore.getState()
        const { start } = target
        // An item of the selection takes the others along, as shown while dragging.
        const moves = moveSelection(
          st.project,
          uiStore.getState().selection,
          target,
          position.x - start.x,
          position.z - start.z,
          true
        )
        st.batch(() => {
          st.moveItems(moves)
          if (target.kind === 'member' && angleChanged(rotationY, target.startRotation))
            st.updateMember(target.id, { rotationY })
        })
      },
      lockCamera(locked) {
        const controls = get().controls as { enabled: boolean } | null
        if (controls) controls.enabled = !locked
      }
    })

    const onMove = (e: PointerEvent): void => {
      // Button released outside the window (no pointerup reached us): end the gesture here.
      if ((e.buttons & 1) === 0) {
        finish()
        return
      }
      controller.move(e.clientX, e.clientY, e.shiftKey)
      if (controller.phase === 'dragging') document.body.style.cursor = 'grabbing'
    }
    const onUp = (e: PointerEvent): void => {
      if (e.button === 0) finish()
    }
    const finish = (): void => {
      const dragged = controller.phase === 'dragging'
      detach()
      controller.release()
      if (dragged) {
        document.body.style.cursor = ''
        // The Canvas click that follows this release reads the flag; drop it afterwards so
        // that a later click in empty space still clears the selection.
        setTimeout(() => controller.consumeJustDragged(), 0)
      }
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      const dragged = controller.phase === 'dragging'
      detach()
      controller.cancel()
      if (dragged) document.body.style.cursor = ''
    }
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      controller.wheel(e.deltaY, e.deltaMode)
    }
    const onAbort = (): void => {
      const pressed = controller.phase !== 'idle'
      detach()
      controller.cancel()
      if (pressed) document.body.style.cursor = ''
    }

    let attached = false
    function attach(): void {
      if (attached) return
      attached = true
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('keydown', onKey, true)
      window.addEventListener('wheel', onWheel, { passive: false })
      window.addEventListener('pointercancel', onAbort)
      window.addEventListener('blur', onAbort)
    }
    function detach(): void {
      if (!attached) return
      attached = false
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('pointercancel', onAbort)
      window.removeEventListener('blur', onAbort)
    }

    apiRef.current = {
      press(target, clientX, clientY, shift, grab) {
        if (controller.phase !== 'idle') return
        controller.press(target, clientX, clientY, shift, grab)
        attach()
      },
      pressRotate(target, clientX, clientY) {
        if (controller.phase !== 'idle') return
        controller.pressRotate(target, clientX, clientY)
        attach()
      },
      cancel: onAbort,
      consumeJustDragged: () => controller.consumeJustDragged()
    }

    return () => {
      apiRef.current = null
      if (controller.phase !== 'idle') controller.cancel()
      detach()
    }
  }, [get, apiRef])

  // Read-only debug hook (end-to-end tests): ids, and screen position in client px, of items.
  useEffect(() => {
    const point = new THREE.Vector3()
    /** Client px of `point` (world), or null behind the camera. */
    const toClient = (): { x: number; y: number } | null => {
      const { camera, gl } = get()
      point.project(camera)
      if (point.z > 1) return null
      const rect = gl.domElement.getBoundingClientRect()
      return {
        x: rect.left + ((point.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - point.y) / 2) * rect.height
      }
    }
    const hook: NonNullable<Window['__lightjamStage']> = {
      ids(kind) {
        const p = projectStore.getState().project
        return (kind === 'member' ? p.members : p.fixtures).map((x) => x.id)
      },
      screenPosition(kind, id) {
        const obj = get().scene.getObjectByName(stageObjectName(kind, id))
        if (!obj) return null
        // Matrices of the last rendered frame: nothing is updated here.
        point.setFromMatrixPosition(obj.matrixWorld)
        if (kind === 'member') point.y += MEMBER_GRAB_HEIGHT
        return toClient()
      },
      memberAnimatedPosition(memberId) {
        // The moving body (roam, second instrument), at the same height as `screenPosition`.
        const body = get().scene.getObjectByName(memberBodyName(memberId))
        if (!body) return null
        point.setFromMatrixPosition(body.matrixWorld)
        point.y += MEMBER_GRAB_HEIGHT
        return toClient()
      },
      handlePosition(memberId) {
        const knob = get().scene.getObjectByName(rotationKnobName(memberId))
        if (!knob) return null
        point.setFromMatrixPosition(knob.matrixWorld)
        return toClient()
      },
      secondInstrumentPosition(memberId) {
        const m = projectStore.getState().project.members.find((x) => x.id === memberId)
        const obj = get().scene.getObjectByName(stageObjectName('member', memberId))
        if (!m?.second || !obj) return null
        const p = secondInstrumentPlacement(m.second.side, m.instrument)
        // Keyboard top / middle of a guitar on its stand, in the member's frame.
        point.set(p.x, m.second.instrument === 'clavier' ? 0.94 : 0.6, p.z)
        obj.localToWorld(point)
        return toClient()
      },
      micPosition(memberId) {
        const m = projectStore.getState().project.members.find((x) => x.id === memberId)
        const obj = get().scene.getObjectByName(stageObjectName('member', memberId))
        if (!m || !m.sings || m.instrument === 'chant' || !obj) return null
        const { base } = micPlacement(m.instrument, m.instrument === 'batterie', m.second?.side)
        // Top of the stand's foot disc, wide enough to hit.
        point.set(base[0], 0.024, base[2])
        obj.localToWorld(point)
        return toClient()
      }
    }
    window.__lightjamStage = hook
    return () => {
      if (window.__lightjamStage === hook) delete window.__lightjamStage
    }
  }, [get])

  return null
}
