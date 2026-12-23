import type { Id, Project, Vec3 } from '@core/model/types'
import { moveTogether, type Movable } from '@core/stage/arrange'
import type { SelectionItem } from './uiStore'

export interface Move {
  kind: 'member' | 'fixture'
  id: Id
  position: Vec3
}

/**
 * Where the items of the stage go when `lead` is dragged by (`dx`, `dz`): alone, or with the rest
 * of the selection when it is part of it. `hungKeepDepth`: see `moveTogether`.
 */
export function moveSelection(
  project: Project,
  selection: SelectionItem[],
  lead: { kind: 'member' | 'fixture'; id: Id },
  dx: number,
  dz: number,
  hungKeepDepth = false
): Move[] {
  const items = [
    ...project.members.map((m): Movable => ({ kind: 'member', id: m.id, position: m.position })),
    ...project.fixtures.map((f): Movable => ({
      kind: 'fixture',
      id: f.id,
      position: f.position,
      mount: f.mount
    }))
  ]
  const isLead = (i: { kind: string; id: Id }): boolean => i.kind === lead.kind && i.id === lead.id
  const moving = selection.some(isLead)
    ? items.filter((i) => selection.some((s) => s.kind === i.kind && s.id === i.id))
    : items.filter(isLead)
  if (moving.length === 0) return []
  const at = moveTogether(moving, dx, dz, project.stage, hungKeepDepth)
  return moving.map(({ kind, id }, i) => ({ kind, id, position: at[i] }))
}
