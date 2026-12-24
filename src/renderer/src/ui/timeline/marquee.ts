import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Beat, Clip, Keyframe } from '@core/model/types'
import { projectStore } from '../../store/projectStore'
import { uiStore, type SelectionItem } from '../../store/uiStore'
import { startDrag } from './context'
import { beatToX, xToBeat, type TimelineView } from './geometry'

/** Blocks are drawn this far (px) inside their row. */
const ROW_INSET = 2
/** Past an edge of the tracks, the timeline scrolls: every so many ms, by so many px. */
const SCROLL_EVERY_MS = 30
const SCROLL_PX = 14
const HEADS = '.tl-head, button'
/** What a drag moves; the blocks of a folded track do not move by themselves. */
const ITEMS = '.tl-clip, .tl-kf-point'
const UNSELECTED_BLOCK = '.tl-clip[data-selected="false"]'

/** A row of the tracks; `top` and `bottom` in px from the top of the first one. */
export interface Row {
  top: number
  bottom: number
  clips: Clip[]
  keyframes: Keyframe[]
}

/** A corner of the rectangle: it stays on its beat and row when the timeline scrolls. */
interface Corner {
  beat: Beat
  y: number
}

/** The blocks the rectangle touches and the curve points on the rows it touches. */
export function itemsWithin(rows: Row[], a: Corner, b: Corner): SelectionItem[] {
  const [start, end] = a.beat < b.beat ? [a.beat, b.beat] : [b.beat, a.beat]
  const [top, bottom] = a.y < b.y ? [a.y, b.y] : [b.y, a.y]
  return rows
    .filter((r) => r.top + ROW_INSET < bottom && r.bottom - ROW_INSET > top)
    .flatMap((r): SelectionItem[] => [
      ...r.clips
        .filter((c) => c.start < end && c.start + c.length > start)
        .map((c) => ({ kind: 'clip' as const, id: c.id })),
      ...r.keyframes
        .filter((k) => k.beat >= start && k.beat <= end)
        .map((k) => ({ kind: 'keyframe' as const, id: k.id }))
    ])
}

/** The rows on screen: the lanes of the unfolded tracks, one row for a folded one. */
function readRows(tracks: HTMLElement): Row[] {
  const origin = tracks.getBoundingClientRect().top - tracks.scrollTop
  const span = (el: Element): { top: number; bottom: number } => {
    const r = el.getBoundingClientRect()
    return { top: r.top - origin, bottom: r.bottom - origin }
  }
  const drawn = [...tracks.querySelectorAll<HTMLElement>('[data-track-id]')]
  return projectStore.getState().project.program.tracks.flatMap((track): Row[] => {
    const el = drawn.find((node) => node.dataset.trackId === track.id)
    if (!el) return []
    if (!track.expanded) {
      const row = el.querySelector('.tl-track-row')
      const clips = track.lanes.flatMap((l) => l.clips)
      return row ? [{ ...span(row), clips, keyframes: [] }] : []
    }
    return [...el.querySelectorAll<HTMLElement>('[data-lane]')].flatMap((node) => {
      const lane = track.lanes.find((l) => l.param === node.dataset.param)
      return lane ? [{ ...span(node), clips: lane.clips, keyframes: lane.keyframes }] : []
    })
  })
}

export interface MarqueeBox {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Selection rectangle of the tracks: drawn from an empty spot, a folded track or the audio row;
 * from a block too with the « Sélection » tool, unless it is selected (the drag moves it), and from
 * anywhere with Maj, which adds to the selection. `head`: width (px) of the names on the left.
 */
export function useMarquee(
  tracksRef: React.RefObject<HTMLDivElement | null>,
  head: number,
  view: TimelineView,
  setScroll: (next: (prev: Beat) => Beat) => void
): { box: MarqueeBox | null; onPointerDown(e: React.PointerEvent): void } {
  const [corners, setCorners] = useState<[Corner, Corner] | null>(null)
  const latest = useRef(view)
  useLayoutEffect(() => {
    latest.current = view
  })
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  useEffect(() => () => clearInterval(timer.current), [])

  const onPointerDown = useCallback(
    (e: React.PointerEvent): void => {
      const el = tracksRef.current
      const target = e.target as Element
      if (!el || e.button !== 0 || e.altKey || target.closest(HEADS)) return
      const item = e.shiftKey ? null : target.closest(ITEMS)
      if (item && !(uiStore.getState().selectTool && item.matches(UNSELECTED_BLOCK))) return
      // The scrollbar is part of the element.
      const bounds = el.getBoundingClientRect()
      if (e.clientX < bounds.left + head) return
      if (el.clientWidth > 0 && e.clientX >= bounds.left + el.clientWidth) return

      const additive = e.shiftKey || e.ctrlKey || e.metaKey
      const base = additive ? uiStore.getState().selection : []
      const cornerAt = (clientX: number, clientY: number): Corner => {
        const r = el.getBoundingClientRect()
        const x = Math.min(el.clientWidth - head, Math.max(0, clientX - r.left - head))
        const y = Math.min(el.clientHeight, Math.max(0, clientY - r.top)) + el.scrollTop
        return { beat: xToBeat(x, latest.current), y }
      }
      const from = cornerAt(e.clientX, e.clientY)
      let pointer = { x: e.clientX, y: e.clientY }
      let shown = ''
      const update = (): void => {
        const to = cornerAt(pointer.x, pointer.y)
        setCorners([from, to])
        const hits = itemsWithin(readRows(el), from, to).filter(
          (h) => !base.some((b) => b.kind === h.kind && b.id === h.id)
        )
        const key = hits.map((h) => h.id).join()
        if (key === shown) return
        shown = key
        uiStore.getState().select([...base, ...hits])
      }
      const scrollPastEdges = (): void => {
        const r = el.getBoundingClientRect()
        const past = (v: number, min: number, max: number): number =>
          v < min ? -SCROLL_PX : v > max ? SCROLL_PX : 0
        const dx = past(pointer.x, r.left + head, r.left + el.clientWidth)
        const dy = past(pointer.y, r.top, r.top + el.clientHeight)
        if (dx === 0 && dy === 0) return
        el.scrollTop += dy
        if (dx !== 0) setScroll((prev) => prev + dx / latest.current.zoom)
        update()
      }
      const stop = (): void => {
        clearInterval(timer.current)
        timer.current = undefined
        setCorners(null)
      }
      // No capture: a double-click must still reach the lane.
      startDrag(
        e,
        {
          move: (_dx, _dy, ev) => {
            pointer = { x: ev.clientX, y: ev.clientY }
            timer.current ??= setInterval(scrollPastEdges, SCROLL_EVERY_MS)
            update()
          },
          end: stop,
          cancel: () => {
            stop()
            uiStore.getState().select(base)
          }
        },
        { capture: false }
      )
    },
    [tracksRef, head, setScroll]
  )

  if (!corners) return { box: null, onPointerDown }
  const [a, b] = corners
  const x = [a, b].map((c) => Math.max(0, beatToX(c.beat, view))).sort((p, q) => p - q)
  const y = [a.y, b.y].sort((p, q) => p - q)
  const box = { left: head + x[0], top: y[0], width: x[1] - x[0], height: y[1] - y[0] }
  return { box, onPointerDown }
}
