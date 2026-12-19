import type { TabId } from '@core/model/types'
import type { ProjectStore } from './projectStore'
import type { UiStore } from './uiStore'

/** Tabs available in phase 1 (Live and Rendu come later). */
export const OPEN_TABS: readonly TabId[] = ['scene', 'studio', 'programmation']

export function isOpenTab(tab: TabId): boolean {
  return OPEN_TABS.includes(tab)
}

/**
 * Keeps the open tab and the project in step: the active tab is recorded in
 * `project.ui.lastTab` (not an edit: no history, not dirty), and each loaded project opens
 * on its own last tab with an empty selection. Returns the unsubscribe function.
 */
export function bindTabToProject(project: ProjectStore, ui: UiStore): () => void {
  const lastTab = (): TabId => {
    const tab = project.getState().project.ui.lastTab
    return isOpenTab(tab) ? tab : 'scene'
  }
  ui.getState().setTab(lastTab())
  const offProject = project.subscribe((s, prev) => {
    if (s.loadGeneration === prev.loadGeneration) return
    ui.getState().clearSelection()
    ui.getState().setTab(lastTab())
  })
  const offUi = ui.subscribe((s, prev) => {
    if (s.activeTab !== prev.activeTab) project.getState().setLastTab(s.activeTab)
  })
  return () => {
    offProject()
    offUi()
  }
}
