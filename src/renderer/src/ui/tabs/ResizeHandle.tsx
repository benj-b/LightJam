import { useRef } from 'react'

interface Props {
  label: string
  className?: string
  /** Current height of the panel below the handle, in pixels. */
  getSize(): number
  /** Largest allowed height, read when a drag starts. */
  getMax(): number
  min: number
  setSize(px: number): void
}

const KEY_STEP = 16

/** Horizontal bar resizing the panel under it: drag up to enlarge, or ↑ / ↓ when focused. */
export function ResizeHandle({
  label,
  className,
  getSize,
  getMax,
  min,
  setSize
}: Props): React.JSX.Element {
  const drag = useRef<{ y: number; size: number; max: number } | null>(null)
  const clamp = (px: number, max: number): number =>
    Math.round(Math.min(Math.max(px, min), Math.max(min, max)))

  return (
    <div
      className={`resize-handle${className ? ` ${className}` : ''}`}
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      title={label}
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture?.(e.pointerId)
        drag.current = { y: e.clientY, size: getSize(), max: getMax() }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (d) setSize(clamp(d.size + d.y - e.clientY, d.max))
      }}
      onPointerUp={() => {
        drag.current = null
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
      onKeyDown={(e) => {
        const dir = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0
        if (!dir) return
        e.preventDefault()
        setSize(clamp(getSize() + dir * KEY_STEP, getMax()))
      }}
    />
  )
}
