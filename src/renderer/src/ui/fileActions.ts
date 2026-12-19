import { parseShow, serializeShow } from '@core/project/fileFormat'
import { projectStore } from '../store/projectStore'
import { askUnsaved } from './dialogs/UnsavedPrompt'

export type OpenResult =
  | { status: 'loaded' }
  | { status: 'cancelled' }
  | { status: 'error'; message: string }

/**
 * Saves the current project; resolves false if cancelled or failed
 * (failures are reported through `report`).
 */
export function saveProject(report: (message: string) => void = () => {}): Promise<boolean> {
  return save(projectStore.getState().filePath, report)
}

/** « Enregistrer sous… »: always asks for a file name. Same results as `saveProject`. */
export function saveProjectAs(report: (message: string) => void = () => {}): Promise<boolean> {
  return save(null, report)
}

async function save(path: string | null, report: (message: string) => void): Promise<boolean> {
  const { project, audio } = projectStore.getState()
  if (!project.song) return false
  try {
    const bytes = serializeShow(project, audio)
    const saved = await window.api.saveShow(bytes, path, project.song.title || 'Sans titre')
    if (saved === null) return false
    projectStore.getState().markSaved(saved)
    return true
  } catch {
    report("Échec de l'enregistrement")
    return false
  }
}

/** Asks about unsaved changes (when dirty); true when the caller may continue. */
export function confirmDiscardChanges(report?: (message: string) => void): Promise<boolean> {
  return askUnsaved(
    projectStore.getState().dirty,
    () => window.api.askSaveChanges(),
    () => saveProject(report)
  )
}

/** Opens a .show file. The current project is only replaced on 'loaded'. */
export async function openProject(report?: (message: string) => void): Promise<OpenResult> {
  if (!(await confirmDiscardChanges(report))) return { status: 'cancelled' }
  try {
    const file = await window.api.openShow()
    if (!file) return { status: 'cancelled' }
    const { project, audio } = parseShow(file.bytes)
    projectStore.getState().loadFrom(project, audio, file.path)
    return { status: 'loaded' }
  } catch {
    return { status: 'error', message: 'Fichier .show invalide' }
  }
}
