import { createContext, useContext } from 'react'
import type { Beat, BeatGrid, Id, RGB, SectionKind } from '@core/model/types'
import type { TimelineView } from './geometry'

export interface MenuItem {
  label: string
  onSelect(): void
  /** Defined for checkable items (rendered as menuitemcheckbox). */
  checked?: boolean
  disabled?: boolean
}
/** A row of colours. */
export interface MenuSwatches {
  label: string
  swatches: RGB[]
  current: RGB
  onPick(color: RGB): void
}
export type MenuEntry = MenuItem | MenuSwatches | 'separator'

/** What the « Nouvelle section » dialog asks for, before the section is placed. */
export interface NewSectionSpec {
  kind: SectionKind
  bpm: number
  bars: number
}

export type DialogState =
  | { kind: 'meter'; atBeat: number }
  /** `markerId` set: edits that marker; otherwise adds a tempo change at `atBeat` (a whole beat). */
  | { kind: 'marker'; atBeat: Beat; markerId?: Id }
  | { kind: 'tempo' }
  | { kind: 'shift' }
  | { kind: 'message'; title: string; text: string }
  /** `onPlace` receives the validated choices: the section is then placed on the timeline. */
  | { kind: 'newSection'; onPlace(spec: NewSectionSpec): void }

export interface TimelineContextValue {
  view: TimelineView
  /** Width of the lane area in pixels. */
  width: number
  grid: BeatGrid
  laneHeight: number
  snap(beat: Beat): Beat
  /** Beat under a client x coordinate (lanes all start at the same x). */
  beatAt(clientX: number): Beat
  openMenu(at: { clientX: number; clientY: number }, entries: MenuEntry[]): void
  openDialog(d: DialogState): void
}

export const TimelineContext = createContext<TimelineContextValue | null>(null)

export function useTimeline(): TimelineContextValue {
  const ctx = useContext(TimelineContext)
  if (!ctx) throw new Error('useTimeline outside <Timeline>')
  return ctx
}

/** Pixels a pointer must travel before a press becomes a drag. */
const DRAG_THRESHOLD = 3

export interface DragHandlers {
  move(dx: number, dy: number, e: PointerEvent): void
  /** `moved` is false for a simple click. */
  end(dx: number, dy: number, moved: boolean, e: PointerEvent): void
  /** The platform cancelled the gesture: drop the preview. */
  cancel(): void
}

/**
 * Follows the pointer until release. Listeners sit on window so the drag survives leaving
 * the element; the pointer is also captured when the platform supports it (`capture`: the
 * clicks that follow then go to the element, whatever is under the pointer).
 */
export function startDrag(
  e: React.PointerEvent,
  handlers: DragHandlers,
  { capture = true }: { capture?: boolean } = {}
): void {
  const x0 = e.clientX
  const y0 = e.clientY
  const target = e.currentTarget as Element
  if (capture && typeof target.setPointerCapture === 'function') {
    try {
      target.setPointerCapture(e.pointerId)
    } catch {
      /* pointer already released */
    }
  }
  let moved = false
  const onMove = (ev: PointerEvent): void => {
    const dx = ev.clientX - x0
    const dy = ev.clientY - y0
    if (!moved && Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return
    moved = true
    handlers.move(dx, dy, ev)
  }
  const onUp = (ev: PointerEvent): void => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    if (ev.type === 'pointercancel') {
      handlers.cancel()
      return
    }
    const dx = ev.clientX - x0
    const dy = ev.clientY - y0
    if (!moved && (Math.abs(dx) >= DRAG_THRESHOLD || Math.abs(dy) >= DRAG_THRESHOLD)) moved = true
    handlers.end(dx, dy, moved, ev)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}
