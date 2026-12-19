import type { ProjectStore } from '../../store/projectStore'
import type { UiStore } from '../../store/uiStore'

/**
 * Deletes the selected clips and keyframes (one undo step) and the selected sections.
 * Returns false when the selection holds nothing deletable.
 */
export function deleteSelection(project: ProjectStore, ui: UiStore): boolean {
  const sel = ui.getState().selection
  const clips = new Set(sel.filter((s) => s.kind === 'clip').map((s) => s.id))
  const keyframes = new Set(sel.filter((s) => s.kind === 'keyframe').map((s) => s.id))
  const sections = sel.filter((s) => s.kind === 'section').map((s) => s.id)
  if (clips.size === 0 && keyframes.size === 0 && sections.length === 0) return false

  if (clips.size > 0 || keyframes.size > 0) {
    const program = structuredClone(project.getState().project.program)
    let changed = false
    for (const track of program.tracks) {
      for (const lane of track.lanes) {
        const c = lane.clips.filter((x) => !clips.has(x.id))
        const k = lane.keyframes.filter((x) => !keyframes.has(x.id))
        if (c.length !== lane.clips.length || k.length !== lane.keyframes.length) changed = true
        lane.clips = c
        lane.keyframes = k
      }
    }
    if (changed) project.getState().setProgram(program)
  }
  for (const id of sections) project.getState().removeSection(id)

  ui.getState().select(
    sel.filter((s) => s.kind !== 'clip' && s.kind !== 'keyframe' && s.kind !== 'section')
  )
  return true
}

/** Shown when the song audio cannot be decoded for playback. */
export const AUDIO_ERROR = 'Lecture impossible : audio illisible'

/** True while an application modal (`role="dialog"` + `aria-modal="true"`) is open. */
export function isModalOpen(doc: Document = document): boolean {
  return doc.querySelector('[role="dialog"][aria-modal="true"]') !== null
}

/** True when keyboard shortcuts must not fire (typing in a field). */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest('input, textarea, select')) return true
  return target.closest('[contenteditable=""], [contenteditable="true"]') !== null
}
