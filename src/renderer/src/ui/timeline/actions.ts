import { barAt, barStartBeat } from '@core/time/beatGrid'
import type { Keyframe } from '@core/model/types'
import type { ProjectStore } from '../../store/projectStore'
import type { UiStore } from '../../store/uiStore'

/**
 * « Boucle » button: clears the loop, or loops the section under the playhead (its bar
 * when no section covers it). No-op without a song.
 */
export function toggleSectionLoop(project: ProjectStore, ui: UiStore): void {
  const st = ui.getState()
  if (st.loop) {
    st.setLoop(null)
    return
  }
  const song = project.getState().project.song
  if (!song) return
  const beat = st.playheadBeat
  const s = song.sections.find((x) => beat >= x.start && beat < x.end)
  if (s) st.setLoop({ start: s.start, end: s.end })
  else {
    const bar = barAt(song.grid, beat).bar
    st.setLoop({ start: barStartBeat(song.grid, bar), end: barStartBeat(song.grid, bar + 1) })
  }
}

/**
 * Deletes the selected clips, keyframes and sections as one undo step.
 * Returns false when the selection holds nothing deletable.
 */
export function deleteSelection(project: ProjectStore, ui: UiStore): boolean {
  const sel = ui.getState().selection
  const clips = new Set(sel.filter((s) => s.kind === 'clip').map((s) => s.id))
  const keyframes = new Set(sel.filter((s) => s.kind === 'keyframe').map((s) => s.id))
  const sections = sel.filter((s) => s.kind === 'section').map((s) => s.id)
  if (clips.size === 0 && keyframes.size === 0 && sections.length === 0) return false

  project.getState().batch(() => deleteFrom(project, clips, keyframes, sections))

  ui.getState().select(
    sel.filter((s) => s.kind !== 'clip' && s.kind !== 'keyframe' && s.kind !== 'section')
  )
  return true
}

function deleteFrom(
  project: ProjectStore,
  clips: Set<string>,
  keyframes: Set<string>,
  sections: string[]
): void {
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
}

/** Menu entry of the curve points. */
export const SELECT_CURVE = 'Sélectionner toute la courbe'

export function selectKeyframes(ui: UiStore, keyframes: Keyframe[], additive = false): void {
  const items = keyframes.map((k) => ({ kind: 'keyframe' as const, id: k.id }))
  ui.getState().select(items, additive)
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
