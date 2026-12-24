import type { Id } from '@core/model/types'
import { parseSetlist, serializeSetlist, SetlistFileError } from '@core/setlist/setlist'
import { setlistStore } from '../store/setlistStore'
import { askUnsaved } from '../ui/dialogs/UnsavedPrompt'
import { publishSong, readSong } from './readSong'

type Report = (message: string) => void

/** Reads the songs' files (all of them by default), one at a time: they can be large. */
export async function checkSongs(ids?: readonly Id[]): Promise<void> {
  for (const id of ids ?? setlistStore.getState().songs.map((s) => s.id)) {
    const song = setlistStore.getState().songs.find((s) => s.id === id)
    if (song) publishSong(setlistStore, song, await readSong(song.path))
  }
}

export async function addSongs(paths: string[]): Promise<void> {
  await checkSongs(setlistStore.getState().add(paths))
}

export async function pickAndAddSongs(): Promise<void> {
  await addSongs(await window.api.pickShows(true))
}

/** The user shows where a song is now; the other missing ones are looked for in that folder. */
export async function locateSong(id: Id): Promise<void> {
  const [path] = await window.api.pickShows(false)
  if (!path) return
  setlistStore.getState().relocate(id, path)
  await checkSongs([id])
  const missing = (): Id[] => {
    const { songs, infos } = setlistStore.getState()
    return songs.filter((s) => infos[s.id]?.status === 'absent').map((s) => s.id)
  }
  // Where they were first: picking a file may have opened a network share.
  await checkSongs(missing())
  const folder = path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1)
  for (const other of missing()) {
    const song = setlistStore.getState().songs.find((s) => s.id === other)
    const beside = folder + song?.path.split(/[\\/]/).pop()
    if (!song || (await readSong(beside)).status === 'absent') continue
    setlistStore.getState().relocate(other, beside)
    await checkSongs([other])
  }
}

/** False when cancelled or failed (failures go to `report`). */
export async function saveSetlist(as = false, report: Report = () => {}): Promise<boolean> {
  const { songs, entrance, exit, filePath, dirty, edits } = setlistStore.getState()
  if (songs.length === 0 && !dirty) return true
  try {
    const saved = await window.api.saveSetlist(
      serializeSetlist({ songs, entrance, exit }),
      as ? null : filePath
    )
    if (saved === null) return false
    setlistStore.getState().markSaved(saved, edits)
    return true
  } catch {
    report("Échec de l'enregistrement de la setlist")
    return false
  }
}

/** Asks about unsaved changes of the setlist; true when the caller may go on. */
export function confirmDiscardSetlist(report?: Report): Promise<boolean> {
  return askUnsaved(
    setlistStore.getState().dirty,
    () => window.api.askSaveChanges('setlist'),
    () => saveSetlist(false, report)
  )
}

export async function newSetlist(report?: Report): Promise<void> {
  if (await confirmDiscardSetlist(report)) setlistStore.getState().reset()
}

export async function openSetlist(report: Report = () => {}): Promise<void> {
  if (!(await confirmDiscardSetlist(report))) return
  try {
    const file = await window.api.openSetlist()
    if (!file) return
    setlistStore.getState().load(parseSetlist(file.text), file.path)
  } catch (e) {
    report(e instanceof SetlistFileError ? e.message : 'Impossible de lire la setlist')
    return
  }
  await checkSongs()
}
