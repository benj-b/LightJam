import { serializeShow } from '@core/project/fileFormat'
import type { ProjectStore } from './projectStore'
import type { UiStore } from './uiStore'

/** How long after an edit its copy is written: edits that follow each other make one copy. */
export const COPY_AFTER_MS = 2000
/** While edits keep coming, a copy is written at least this often. */
export const COPY_EVERY_MS = 10_000

type CopyApi = Pick<LightJamApi, 'keepCopy' | 'dropCopy'>

/**
 * Keeps a copy of the open project on disk while it has unsaved changes, so that it can be taken
 * back after a crash. The copy goes once the project is saved, or replaced on purpose.
 * Returns the unsubscribe function.
 */
export function bindWorkingCopy(project: ProjectStore, ui: UiStore, api: CopyApi): () => void {
  let wasDirty = project.getState().dirty
  /** The project of the last copy asked. */
  let copied: unknown = null
  /** The sound main has; undefined when it may have none. */
  let sound: Uint8Array | null | undefined
  let timer: ReturnType<typeof setTimeout> | null = null
  /** Since when an edit waits for its copy. */
  let waiting: number | null = null
  let writing = false
  /** Counts the drops: a copy asked before one is gone, its sound with it. */
  let drops = 0

  /** The setlist and the export of a concert put their songs in the place of the project. */
  const lent = (): boolean => ui.getState().setlist || ui.getState().exporting

  const cancel = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
    waiting = null
  }

  const write = async (): Promise<void> => {
    cancel()
    // `follow` comes back to it.
    if (writing || lent()) return
    const { project: p, audio, filePath, dirty } = project.getState()
    if (!dirty || p === copied) return
    const bytes = audio?.bytes ?? null
    const asked = drops
    writing = true
    try {
      const same = bytes !== null && bytes === sound
      copied = p
      await api.keepCopy({
        show: serializeShow(p, audio && { ...audio, bytes: new Uint8Array(0) }),
        sound: same ? 'same' : bytes,
        name: p.song?.title || p.name,
        path: filePath
      })
      if (drops === asked) sound = bytes
    } catch (e) {
      // Tried again, in full, at the next edit.
      sound = undefined
      console.error('LightJam: no copy of the unsaved work', e)
    } finally {
      writing = false
      follow()
    }
  }

  const follow = (): void => {
    if (lent()) return
    const { project: p, dirty } = project.getState()
    if (!dirty) {
      cancel()
      copied = null
      if (wasDirty) {
        drops++
        sound = undefined
        api.dropCopy()
      }
    } else if (p !== copied && !writing) {
      const now = Date.now()
      waiting ??= now
      if (timer) clearTimeout(timer)
      const left = waiting + COPY_EVERY_MS - now
      timer = setTimeout(() => void write(), Math.max(0, Math.min(COPY_AFTER_MS, left)))
    }
    wasDirty = dirty
  }

  follow()
  const offProject = project.subscribe((s, prev) => {
    if (s.project !== prev.project || s.dirty !== prev.dirty) follow()
  })
  const offUi = ui.subscribe((s, prev) => {
    if (s.setlist !== prev.setlist || s.exporting !== prev.exporting) follow()
  })
  return () => {
    cancel()
    offProject()
    offUi()
  }
}
