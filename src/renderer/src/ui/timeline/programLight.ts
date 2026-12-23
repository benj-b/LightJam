import type { Id, Project, Track } from '@core/model/types'
import { projectStore } from '../../store/projectStore'
import { uiStore } from '../../store/uiStore'
import type { MenuEntry } from './context'

/** Whether the track may follow a group: a single light, in a group (or left in solo). */
export function hasMode(project: Project, { target, solo }: Track): boolean {
  if (target.kind !== 'fixture') return false
  return solo === true || project.groups.some((g) => g.fixtureIds.includes(target.id))
}

/** « Programmer »: shows the line of a single light in the timeline, added when it has none. */
export function programLight(fixtureId: Id): void {
  const st = projectStore.getState()
  const id = st.addTrackFor({ kind: 'fixture', id: fixtureId })
  const track = projectStore.getState().project.program.tracks.find((t) => t.id === id)
  if (track && !track.expanded) st.toggleTrackExpanded(id)
  uiStore.getState().select([{ kind: 'fixture', id: fixtureId }])
  // Once drawn.
  requestAnimationFrame(() =>
    document.querySelector(`[data-track-id="${id}"]`)?.scrollIntoView?.({ block: 'nearest' })
  )
}

const again = ({ target }: Track): MenuEntry => ({
  label: 'Régénérer cette ligne',
  onSelect: () => projectStore.getState().regenerateLine(target)
})

/** Right-click on the head of a line. */
export function trackEntries(project: Project, track: Track): MenuEntry[] {
  return track.target.kind === 'group' ? [again(track)] : lightTrackEntries(project, track)
}

/** Menu of the line of a single light: what it follows, and removing it. */
export function lightTrackEntries(project: Project, track: Track): MenuEntry[] {
  const st = projectStore.getState()
  const mode: MenuEntry[] = hasMode(project, track)
    ? [
        {
          label: 'Suivre le groupe',
          checked: !track.solo,
          onSelect: () => st.setTrackSolo(track.id, false)
        },
        {
          label: 'Solo',
          checked: track.solo === true,
          onSelect: () => st.setTrackSolo(track.id, true)
        },
        'separator'
      ]
    : // Out of any group: the automatic lighting has a line for it.
      [again(track)]
  return [...mode, { label: 'Retirer la ligne', onSelect: () => st.removeTrack(track.id) }]
}

/** Right-click on a light of the stage. */
export function lightEntries(fixtureId: Id): MenuEntry[] {
  const { project } = projectStore.getState()
  if (!project.song)
    return [
      { label: "Programmer (importe d'abord un morceau)", disabled: true, onSelect: () => {} }
    ]
  const track = project.program.tracks.find(
    (t) => t.target.kind === 'fixture' && t.target.id === fixtureId
  )
  return [
    { label: 'Programmer', onSelect: () => programLight(fixtureId) },
    ...(track ? (['separator', ...lightTrackEntries(project, track)] as MenuEntry[]) : [])
  ]
}
