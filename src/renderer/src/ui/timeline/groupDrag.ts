import type { Beat, Id, Keyframe } from '@core/model/types'
import { projectStore } from '../../store/projectStore'
import { uiStore } from '../../store/uiStore'

/** What moves when one block or curve point of the selection is dragged. */
export interface DragGroup {
  ids: Id[]
  /** `shift`, shortened so that nothing goes before the start of the song. */
  limit(shift: Beat): Beat
}

/** The selected blocks and points, or null when `lead` is dragged alone. */
export function dragGroup(lead: Id): DragGroup | null {
  const chosen = new Set(
    uiStore
      .getState()
      .selection.filter((s) => s.kind === 'clip' || s.kind === 'keyframe')
      .map((s) => s.id)
  )
  if (chosen.size < 2 || !chosen.has(lead)) return null
  const ids: Id[] = []
  let first = Infinity
  for (const track of projectStore.getState().project.program.tracks)
    for (const { clips, keyframes } of track.lanes)
      for (const { id, at } of [
        ...clips.map((c) => ({ id: c.id, at: c.start })),
        ...keyframes.map((k) => ({ id: k.id, at: k.beat }))
      ]) {
        if (!chosen.has(id)) continue
        ids.push(id)
        first = Math.min(first, at)
      }
  return ids.length < 2 ? null : { ids, limit: (shift) => Math.max(-first, shift) }
}

/**
 * Values of the numeric points when they all go up by `delta`: less when one of them would leave
 * the range, so that the curve keeps its shape.
 */
export function raisedValues(
  points: Keyframe[],
  delta: number,
  range: { min: number; max: number }
): Record<Id, number> {
  const numeric = points.flatMap(({ id, value }) =>
    typeof value === 'number' ? [{ id, value }] : []
  )
  if (delta === 0 || numeric.length === 0) return {}
  const values = numeric.map((p) => p.value)
  const up = Math.max(0, range.max - Math.max(...values))
  const down = Math.min(0, range.min - Math.min(...values))
  const d = Math.min(up, Math.max(down, delta))
  return Object.fromEntries(numeric.map((p) => [p.id, p.value + d]))
}
