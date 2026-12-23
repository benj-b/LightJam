import type { BeatGrid } from '@core/model/types'
import type { GridShift } from '@core/time/shiftGrid'
import { beatToSeconds, secondsToBeat } from '@core/time/beatGrid'
import { projectStore, type ProjectStore } from '../../store/projectStore'
import { uiStore, type UiStore } from '../../store/uiStore'

/**
 * Moves the grid of the song over its sound (one undo step). The playhead stays where it is in
 * the sound, and so does the loop.
 */
export function moveGrid(
  by: GridShift,
  store: ProjectStore = projectStore,
  ui: UiStore = uiStore
): void {
  const grid = (): BeatGrid | undefined => store.getState().project.song?.grid
  const before = grid()
  store.getState().shiftGrid(by)
  const after = grid()
  if (!before || !after || before === after) return
  const { playheadBeat, loop, setPlayhead, setLoop } = ui.getState()
  const kept = (beat: number): number =>
    Math.max(0, secondsToBeat(after, beatToSeconds(before, beat)))
  setPlayhead(kept(playheadBeat))
  if (loop) setLoop({ start: kept(loop.start), end: kept(loop.end) })
}
