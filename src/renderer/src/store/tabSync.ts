import type { TabId } from '@core/model/types'
import type { ProjectStore } from './projectStore'
import type { AppTab, UiStore } from './uiStore'

/** Tabs available with any project. */
export const OPEN_TABS: readonly TabId[] = ['scene', 'studio', 'programmation', 'live']

/** Whether `tab` can be shown: the Rendu tab needs a song. */
export function isOpenTab(tab: AppTab, hasSong = false): boolean {
  return tab === 'setlist' || OPEN_TABS.includes(tab) || (tab === 'rendu' && hasSong)
}

/**
 * Keeps the open tab and the project in step: the active tab is recorded in
 * `project.ui.lastTab` (not an edit: no history, not dirty), and each loaded project opens
 * on its own last tab with an empty selection and no notice, its video filmed with the user's
 * shots when it has some. The Rendu tab closes when the song goes away.
 * Returns the unsubscribe function.
 */
export function bindTabToProject(project: ProjectStore, ui: UiStore): () => void {
  const lastTab = (): TabId => {
    const p = project.getState().project
    return isOpenTab(p.ui.lastTab, p.song !== null) ? p.ui.lastTab : 'scene'
  }
  /** « Mes plans » for a project that has shots, so that an export does not leave them out. */
  const followShots = (): void => {
    const own = project.getState().project.song?.sections.some((s) => s.shot) ?? false
    const { camera } = ui.getState().exportSettings
    if (own) ui.getState().setExportSettings({ camera: 'plans' })
    else if (camera === 'plans') ui.getState().setExportSettings({ camera: 'realisateur' })
  }
  followShots()
  ui.getState().setTab(lastTab())
  const offProject = project.subscribe((s, prev) => {
    if (s.loadGeneration === prev.loadGeneration) {
      // The song went away (undo of its import): the Rendu tab closes.
      const tab = ui.getState().activeTab
      if (s.project.song === null && !isOpenTab(tab, false)) ui.getState().setTab('scene')
      return
    }
    ui.getState().clearSelection()
    ui.getState().setNotice(null)
    followShots()
    ui.getState().setTab(lastTab())
  })
  const offUi = ui.subscribe((s, prev) => {
    if (s.activeTab !== prev.activeTab && s.activeTab !== 'setlist')
      project.getState().setLastTab(s.activeTab)
  })
  return () => {
    offProject()
    offUi()
  }
}
