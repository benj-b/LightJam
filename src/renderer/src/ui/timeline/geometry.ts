import type { Beat, BeatGrid, Clip } from '@core/model/types'
import { barAt, barStartBeat } from '@core/time/beatGrid'

/** Horizontal view of the timeline: `zoom` = pixels per beat, `scrollBeat` = beat at x = 0. */
export interface TimelineView {
  zoom: number
  scrollBeat: number
}

/** Shortest clip a resize can produce, in beats (25 px at the maximum zoom of 400 px per beat). */
export const MIN_CLIP_LENGTH = 1 / 16

export function beatToX(beat: Beat, view: TimelineView): number {
  return (beat - view.scrollBeat) * view.zoom
}

export function xToBeat(x: number, view: TimelineView): Beat {
  return x / view.zoom + view.scrollBeat
}

/** Last beat of the grid (the song end in beats). */
export function gridEndBeat(grid: BeatGrid): Beat {
  return grid.beatTimes.length - 1
}

/**
 * Bars visible in a window `widthPx` wide, including the bar that contains the left edge.
 * Bars start at 0 (the ruler shows bar + 1) and stop at the end of the grid.
 */
export function visibleBars(
  grid: BeatGrid,
  view: TimelineView,
  widthPx: number
): { bar: number; beat: Beat; x: number }[] {
  const from = Math.max(0, view.scrollBeat)
  const to = Math.min(xToBeat(widthPx, view), gridEndBeat(grid))
  const out: { bar: number; beat: Beat; x: number }[] = []
  if (to < from) return out
  for (let bar = barAt(grid, from).bar; ; bar++) {
    const beat = barStartBeat(grid, bar)
    if (beat > to) break
    out.push({ bar, beat, x: beatToX(beat, view) })
  }
  return out
}

export function clipRect(
  clip: Pick<Clip, 'start' | 'length'>,
  view: TimelineView
): { x: number; w: number } {
  return { x: beatToX(clip.start, view), w: clip.length * view.zoom }
}

export type ClipDragMode = 'move' | 'start' | 'end'

/**
 * Clip position after dragging by `delta` beats: the snap applies to the start when moving,
 * to the moved edge when resizing. Starts never go below 0, lengths below MIN_CLIP_LENGTH.
 */
export function dragClip(
  clip: { start: Beat; length: Beat },
  mode: ClipDragMode,
  delta: Beat,
  snap: (b: Beat) => Beat
): { start: Beat; length: Beat } {
  const end = clip.start + clip.length
  switch (mode) {
    case 'move':
      return { start: Math.max(0, snap(clip.start + delta)), length: clip.length }
    case 'start': {
      const start = Math.min(Math.max(0, snap(clip.start + delta)), end - MIN_CLIP_LENGTH)
      return { start, length: end - start }
    }
    case 'end': {
      const newEnd = Math.max(snap(end + delta), clip.start + MIN_CLIP_LENGTH)
      return { start: clip.start, length: newEnd - clip.start }
    }
  }
}
