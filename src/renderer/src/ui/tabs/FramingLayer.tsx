import { useEffect, useLayoutEffect, useRef } from 'react'
import type { CameraPose } from '@core/model/types'
import { orbitPose, panPose, zoomPose } from '@core/camera/pose'

/** A press that moves less than this (pixels) is a click: it frames nothing. */
const DRAG_THRESHOLD = 3
/** The wheel turns closer to each other than this (ms) are one gesture. */
const WHEEL_IDLE_MS = 400
/** Pixels of a wheel « line » (mice that count in lines). */
const LINE = 33

interface Props {
  /** What is being framed, for screen readers and the caption (« Solo, début »). */
  label: string
  /** The saved framing, where a gesture starts from. */
  pose: CameraPose
  /** Height of the preview, in pixels. */
  height: number
  /** The framing during a gesture, null when it ends. */
  onPreview: (pose: CameraPose | null) => void
  /** The framing chosen by a gesture. */
  onCommit: (pose: CameraPose) => void
}

/**
 * Covers the preview while a part is framed: a drag turns around the target, a right-button (or
 * Shift) drag shifts the image, the wheel zooms. Each gesture commits once, when it ends.
 */
export function FramingLayer(props: Props): React.JSX.Element {
  const { label, height } = props
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })
  const drag = useRef<{
    x: number
    y: number
    /** The framing it starts from: the saved one, or that of the wheel turned just before. */
    from: CameraPose
    pan: boolean
    moved: boolean
    /** What the wheel had framed, kept when the drag is cancelled. */
    zoomed: CameraPose | null
  } | null>(null)
  /** The framing of the gesture in progress; null when nothing moved yet. */
  const live = useRef<CameraPose | null>(null)
  const layer = useRef<HTMLDivElement>(null)
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const show = (pose: CameraPose): void => {
    live.current = pose
    latest.current.onPreview(pose)
  }
  const finish = (keep: boolean): void => {
    if (wheelTimer.current !== null) clearTimeout(wheelTimer.current)
    wheelTimer.current = null
    drag.current = null
    const pose = live.current
    live.current = null
    if (pose && keep) latest.current.onCommit(pose)
    latest.current.onPreview(null)
  }
  const finishRef = useRef(finish)
  // Whatever else is done during a gesture, or just after a wheel turn, comes after it: what was
  // framed is kept first. Except an undo, which cancels it.
  useEffect(() => {
    const onPress = (e: Event): void => {
      const inside = e.target instanceof Node && layer.current?.contains(e.target)
      if (!inside && live.current) finishRef.current(true)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (!live.current) return
      const undo = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z'
      // Shift, Ctrl alone: the key itself follows.
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return
      finishRef.current(!undo)
      if (!undo) return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPress, true)
    const end = finishRef.current
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPress, true)
      end(true)
    }
  }, [])

  return (
    <div
      ref={layer}
      className="render-framing"
      role="img"
      aria-label={`Cadrage de ${label}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (drag.current || (e.button !== 0 && e.button !== 2)) return
        e.preventDefault()
        if (wheelTimer.current !== null) clearTimeout(wheelTimer.current)
        wheelTimer.current = null
        e.currentTarget.setPointerCapture?.(e.pointerId)
        drag.current = {
          x: e.clientX,
          y: e.clientY,
          from: live.current ?? latest.current.pose,
          pan: e.button === 2 || e.shiftKey,
          moved: false,
          zoomed: live.current
        }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const dx = e.clientX - d.x
        const dy = e.clientY - d.y
        if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
        d.moved = true
        show((d.pan ? panPose : orbitPose)(d.from, dx, dy, height))
      }}
      onPointerUp={() => {
        if (drag.current) finish(true)
      }}
      onPointerCancel={() => {
        if (!drag.current) return
        live.current = drag.current.zoomed
        finish(true)
      }}
      onLostPointerCapture={() => {
        if (drag.current) finish(true)
      }}
      onWheel={(e) => {
        if (drag.current || e.deltaY === 0) return
        const delta = e.deltaMode === 1 ? e.deltaY * LINE : e.deltaY
        show(zoomPose(live.current ?? latest.current.pose, delta))
        if (wheelTimer.current !== null) clearTimeout(wheelTimer.current)
        wheelTimer.current = setTimeout(() => finish(true), WHEEL_IDLE_MS)
      }}
    >
      <span className="render-framing-label">{label}</span>
    </div>
  )
}
