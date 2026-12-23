import { parseShow, serializeShow, ShowFileError } from '@core/project/fileFormat'
import { projectStore } from '../store/projectStore'
import { duringFileWork } from '../store/uiStore'
import { askUnsaved } from './dialogs/UnsavedPrompt'
import { fileLabel } from './windowTitle'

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

function save(path: string | null, report: (message: string) => void): Promise<boolean> {
  return duringFileWork(() => write(path, report))
}

async function write(path: string | null, report: (message: string) => void): Promise<boolean> {
  // A project without a song (a rig alone) can be saved too.
  const { project, audio } = projectStore.getState()
  try {
    const bytes = serializeShow(project, audio)
    const name = project.song?.title || project.name || 'Sans titre'
    const saved = await window.api.saveShow(bytes, path, name)
    if (saved === null) return false
    // An edit made while writing is not in the file: the project stays dirty.
    projectStore.getState().markSaved(saved, project)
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

/** Takes back the work LightJam stopped with. It stays unsaved: the file is not touched. */
export function resumeWork(id: string): Promise<OpenResult> {
  return duringFileWork(async () => {
    try {
      const copy = await window.api.takeCopy(id)
      if (!copy) return { status: 'error', message: "Cette copie n'existe plus" }
      const { project, audio } = parseShow(copy.show)
      const sound = audio && copy.sound ? { ...audio, bytes: copy.sound } : null
      projectStore.getState().loadFrom(project, sound, copy.path)
      projectStore.setState({ dirty: true })
      return { status: 'loaded' }
    } catch {
      return { status: 'error', message: 'Impossible de lire la copie de ton travail' }
    }
  })
}

type ShowFile = { path: string | null; bytes: Uint8Array }

/** Opens a .show file. The current project is only replaced on 'loaded'. */
export function openProject(report?: (message: string) => void): Promise<OpenResult> {
  return openFrom(() => window.api.openShow(), report)
}

class FileGone extends Error {}

/** Opens a file of the recent ones. */
export function openRecentProject(
  path: string,
  report?: (message: string) => void
): Promise<OpenResult> {
  return openFrom(async () => {
    const file = await window.api.openRecentShow(path)
    if (file === 'introuvable')
      throw new FileGone(
        `« ${fileLabel(path)} » est introuvable : il a été déplacé, renommé ou supprimé`
      )
    return file
  }, report)
}

/** Opens the .show file the user double-clicked, if any. */
export function openAskedProject(report?: (message: string) => void): Promise<OpenResult> {
  return openFrom(() => window.api.takeAskedShow(), report)
}

/**
 * Opens a .show file dropped on the window, after the same unsaved-changes prompt as
 * « Ouvrir… ». Without a known path on disk, the project opens without a file path.
 */
export function openDroppedProject(
  file: File,
  report?: (message: string) => void
): Promise<OpenResult> {
  return openFrom(
    async () =>
      (await window.api.openDroppedShow(file)) ?? {
        path: null,
        bytes: new Uint8Array(await file.arrayBuffer())
      },
    report
  )
}

function openFrom(
  read: () => Promise<ShowFile | null>,
  report?: (message: string) => void
): Promise<OpenResult> {
  return duringFileWork(() => replaceWith(read, report))
}

async function replaceWith(
  read: () => Promise<ShowFile | null>,
  report?: (message: string) => void
): Promise<OpenResult> {
  if (!(await confirmDiscardChanges(report))) return { status: 'cancelled' }
  let file: ShowFile | null
  try {
    file = await read()
  } catch (e) {
    return {
      status: 'error',
      message: e instanceof FileGone ? e.message : 'Impossible de lire le fichier'
    }
  }
  if (!file) return { status: 'cancelled' }
  try {
    const { project, audio } = parseShow(file.bytes)
    projectStore.getState().loadFrom(project, audio, file.path)
    return { status: 'loaded' }
  } catch (e) {
    return {
      status: 'error',
      message: e instanceof ShowFileError ? e.message : 'Fichier .show invalide'
    }
  }
}
