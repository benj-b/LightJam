import { projectStore } from '../../store/projectStore'
import { uiStore } from '../../store/uiStore'

/** « Dupliquer »: the copies become the selection, ready to be dragged. */
export function duplicateFixtures(ids: string[]): void {
  const copies = projectStore.getState().duplicateFixtures(ids)
  uiStore.getState().select(copies.map((id) => ({ kind: 'fixture', id })))
}

/** Whether the values differ (numbers: beyond rounding noise). */
export function differ(values: unknown[]): boolean {
  const [first, ...rest] = values
  return rest.some((v) =>
    typeof v === 'number' && typeof first === 'number'
      ? Math.abs(v - first) > 1e-6
      : JSON.stringify(v) !== JSON.stringify(first)
  )
}
