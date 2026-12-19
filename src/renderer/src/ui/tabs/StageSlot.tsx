import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { StageView } from '../../three/StageView'

interface StageProps {
  compact: boolean
  showCameraButtons: boolean
}

/** Props of the single 3D view, set by the slot that currently shows it. */
const stageProps = createStore<StageProps>()(() => ({ compact: false, showCameraButtons: true }))

let container: HTMLDivElement | null = null

/** Element the 3D view is rendered into; it moves from slot to slot without remounting. */
function stageContainer(): HTMLDivElement {
  if (!container) {
    container = document.createElement('div')
    container.className = 'stage-container'
  }
  return container
}

/**
 * The 3D view of the whole app, rendered once: one WebGL context, no shader recompile or
 * context loss when switching tabs. Its element is moved into the mounted `StageSlot`.
 */
export function StageHost(): React.JSX.Element {
  const props = useStore(stageProps)
  return createPortal(
    <StageView compact={props.compact} showCameraButtons={props.showCameraButtons} />,
    stageContainer()
  )
}

interface SlotProps {
  compact?: boolean
  showCameraButtons?: boolean
  className?: string
  children?: React.ReactNode
}

/** Place of the 3D view in a tab layout (one slot mounted at a time). */
export function StageSlot({
  compact = false,
  showCameraButtons = true,
  className,
  children
}: SlotProps): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const slot = ref.current
    if (!slot) return
    const el = stageContainer()
    slot.appendChild(el)
    return () => {
      if (el.parentNode === slot) slot.removeChild(el)
    }
  }, [])

  useLayoutEffect(() => {
    stageProps.setState({ compact, showCameraButtons })
  }, [compact, showCameraButtons])

  return (
    <div className={`stage-slot${className ? ` ${className}` : ''}`}>
      {/* Holds only the moved 3D element: React never renders children into it. */}
      <div ref={ref} className="stage-mount" />
      {children}
    </div>
  )
}
