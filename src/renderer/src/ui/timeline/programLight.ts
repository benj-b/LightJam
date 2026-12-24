import type { Id, Project, Track } from '@core/model/types'
import { hasAutoLine, isTogether } from '@core/project/soloTracks'
import { projectStore } from '../../store/projectStore'
import { uiStore, type SelectionItem } from '../../store/uiStore'
import { nextGroupName } from '../panels/placement'
import type { MenuEntry } from './context'

/** Whether the track may follow other groups: its light, or lights, are in one (or left in solo). */
export function hasMode(project: Project, { target, solo }: Track): boolean {
  if (solo) return true
  if (target.kind === 'group') return isTogether(project.groups, target.id)
  return project.groups.some((g) => g.fixtureIds.includes(target.id))
}

/** Shows the line of a light or a group in the timeline, unfolded; added when it has none. */
function showLine(target: Track['target']): void {
  const st = projectStore.getState()
  const id = st.addTrackFor(target)
  const track = projectStore.getState().project.program.tracks.find((t) => t.id === id)
  if (track && !track.expanded) st.toggleTrackExpanded(id)
  uiStore.getState().select([{ kind: target.kind, id: target.id }])
  // Once drawn.
  requestAnimationFrame(() =>
    document.querySelector(`[data-track-id="${id}"]`)?.scrollIntoView?.({ block: 'nearest' })
  )
}

/** « Programmer » a single light. */
export function programLight(fixtureId: Id): void {
  showLine({ kind: 'fixture', id: fixtureId })
}

/**
 * « Programmer ces lumières ensemble »: the line of the group that holds just these lights, made
 * when there is none. From the audience's left to its right, the way the chases go.
 */
export function programTogether(fixtureIds: Id[]): void {
  const st = projectStore.getState()
  const { groups, fixtures } = st.project
  const lights = fixtures
    .filter((f) => fixtureIds.includes(f.id))
    .sort((a, b) => a.position.x - b.position.x)
    .map((f) => f.id)
  if (lights.length < 2) return
  const same = groups.find(
    (g) => g.fixtureIds.length === lights.length && lights.every((id) => g.fixtureIds.includes(id))
  )
  st.batch(() =>
    showLine({ kind: 'group', id: same?.id ?? st.createGroup(nextGroupName(groups), lights) })
  )
}

/** The lights of the stage that are selected. */
export function selectedLights({ fixtures }: Project, selection: SelectionItem[]): Id[] {
  return selection
    .filter((s) => s.kind === 'fixture' && fixtures.some((f) => f.id === s.id))
    .map((s) => s.id)
}

/** Selects a light that is right-clicked; one of several that are selected keeps the others. */
export function selectForMenu(fixtureId: Id): void {
  const ui = uiStore.getState()
  if (!ui.selection.some((s) => s.kind === 'fixture' && s.id === fixtureId))
    ui.select([{ kind: 'fixture', id: fixtureId }])
}

const again = ({ target }: Track): MenuEntry => ({
  label: 'Régénérer cette ligne',
  onSelect: () => projectStore.getState().regenerateLine(target)
})

/** Right-click on the head of a line. */
export function trackEntries(project: Project, track: Track): MenuEntry[] {
  const { kind, id } = track.target
  if (kind === 'fixture' || hasMode(project, track)) return ownTrackEntries(project, track)
  return hasAutoLine(project.groups, id) ? [again(track)] : []
}

/** Menu of the line of a light, or of lights together: what it follows, and removing it. */
function ownTrackEntries(project: Project, track: Track): MenuEntry[] {
  const st = projectStore.getState()
  const mode: MenuEntry[] = hasMode(project, track)
    ? [
        {
          label: track.target.kind === 'group' ? 'Suivre leurs groupes' : 'Suivre le groupe',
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

/** Right-click on a light of the stage, with the others that are selected. */
export function lightEntries(fixtureId: Id): MenuEntry[] {
  const { project } = projectStore.getState()
  if (!project.song)
    return [
      { label: "Programmer (importe d'abord un morceau)", disabled: true, onSelect: () => {} }
    ]
  const lights = selectedLights(project, uiStore.getState().selection)
  if (lights.length > 1 && lights.includes(fixtureId))
    return [
      {
        label: `Programmer ces ${lights.length} lumières ensemble`,
        onSelect: () => programTogether(lights)
      },
      { label: 'Programmer seulement celle-ci', onSelect: () => programLight(fixtureId) }
    ]
  const track = project.program.tracks.find(
    (t) => t.target.kind === 'fixture' && t.target.id === fixtureId
  )
  return [
    { label: 'Programmer', onSelect: () => programLight(fixtureId) },
    ...(track ? (['separator', ...ownTrackEntries(project, track)] as MenuEntry[]) : [])
  ]
}
