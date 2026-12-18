import { parseShow, serializeShow } from '@core/project/fileFormat'
import { projectStore } from '../store/projectStore'
import { askUnsaved } from './dialogs/UnsavedPrompt'

/** Saves the current project; resolves false if the user cancelled the dialog. */
export async function saveProject(): Promise<boolean> {
  const { project, audio, filePath } = projectStore.getState()
  if (!project.song) return false
  const bytes = serializeShow(project, audio)
  const saved = await window.api.saveShow(bytes, filePath, project.song.title || 'Sans titre')
  if (saved === null) return false
  projectStore.getState().markSaved(saved)
  return true
}

/** Asks about unsaved changes (when dirty); true when the caller may continue. */
export function confirmDiscardChanges(): Promise<boolean> {
  return askUnsaved(projectStore.getState().dirty, () => window.api.askSaveChanges(), saveProject)
}

/** Opens a .show file. Returns an error message to display, or null. */
export async function openProject(): Promise<string | null> {
  if (!(await confirmDiscardChanges())) return null
  const file = await window.api.openShow()
  if (!file) return null
  try {
    const { project, audio } = parseShow(file.bytes)
    projectStore.getState().loadFrom(project, audio, file.path)
    return null
  } catch {
    return 'Fichier .show invalide'
  }
}
