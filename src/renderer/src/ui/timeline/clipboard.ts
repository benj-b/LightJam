import type { Beat, Clip, Id, ParamId } from '@core/model/types'
import { newId } from '@core/model/ids'
import { AUTO_SALVO } from '@core/autoprog/pyro'
import type { ProjectStore } from '../../store/projectStore'
import type { ClipboardClip, UiStore } from '../../store/uiStore'

/** The selected clips, cloned, with the lane each one sits on (program order). */
function selectedClips(project: ProjectStore, ui: UiStore): ClipboardClip[] {
  const ids = new Set(
    ui
      .getState()
      .selection.filter((s) => s.kind === 'clip')
      .map((s) => s.id)
  )
  if (ids.size === 0) return []
  const out: ClipboardClip[] = []
  for (const track of project.getState().project.program.tracks) {
    for (const lane of track.lanes) {
      for (const clip of lane.clips) {
        if (ids.has(clip.id))
          out.push({ trackId: track.id, param: lane.param, clip: structuredClone(clip) })
      }
    }
  }
  return out
}

/** The params of a copy: a copied generated salvo is hand-placed, so it loses the autoprog marker. */
function copiedParams(clip: Clip): Clip['params'] {
  if (!(AUTO_SALVO in clip.params)) return clip.params
  const params = { ...clip.params }
  delete params[AUTO_SALVO]
  return params
}

/**
 * Adds a copy of each clip, `shift` beats later, with a new id, as one undo step; the copies
 * become the selection. Clips whose track no longer exists are skipped. Returns false, with
 * no undo entry, when nothing was added. Every path (paste, « Coller ici », duplicate,
 * Alt+drag) comes here, so no copy keeps the generated-salvo marker.
 */
function addCopies(
  project: ProjectStore,
  ui: UiStore,
  clips: ClipboardClip[],
  shift: Beat
): boolean {
  const tracks = new Set(project.getState().project.program.tracks.map((t) => t.id))
  const placed = clips.filter((c) => tracks.has(c.trackId))
  if (placed.length === 0) return false
  const ids: Id[] = []
  project.getState().batch(() => {
    for (const { trackId, param, clip } of placed) {
      const id = newId()
      ids.push(id)
      const copy = { ...clip, id, start: clip.start + shift, params: copiedParams(clip) }
      project.getState().addClip(trackId, param, copy)
    }
  })
  ui.getState().select(ids.map((id) => ({ kind: 'clip' as const, id })))
  return true
}

/** Copies the selected clips to the clip clipboard. False, clipboard unchanged, without any. */
export function copySelectedClips(project: ProjectStore, ui: UiStore): boolean {
  const clips = selectedClips(project, ui)
  if (clips.length === 0) return false
  ui.getState().setClipClipboard(clips)
  return true
}

/**
 * Pastes the clipboard so that its earliest start lands on `at` (0 at least: the whole group
 * moves right, keeping its offsets). Without `target`, each clip goes back to its own lane,
 * skipping those whose track is gone; with `target`, all go on that lane, which every copied
 * clip's param must match. One undo step; the pasted clips become the selection. Returns
 * false, changing nothing, when nothing was pasted.
 */
export function pasteClips(
  project: ProjectStore,
  ui: UiStore,
  at: Beat,
  target?: { trackId: Id; param: ParamId }
): boolean {
  const clipboard = ui.getState().clipClipboard
  if (clipboard.length === 0) return false
  if (target && clipboard.some((c) => c.param !== target.param)) return false
  const clips = target
    ? clipboard.map((c) => ({ ...c, trackId: target.trackId, param: target.param }))
    : clipboard
  const earliest = Math.min(...clipboard.map((c) => c.clip.start))
  return addCopies(project, ui, clips, Math.max(0, at) - earliest)
}

/**
 * Copies the selected clips onto their own lanes, right after the selection (shifted by its
 * span: max end minus min start); the copies become the selection. The clipboard is untouched.
 */
export function duplicateSelectedClips(project: ProjectStore, ui: UiStore): boolean {
  const clips = selectedClips(project, ui)
  if (clips.length === 0) return false
  const start = Math.min(...clips.map((c) => c.clip.start))
  const end = Math.max(...clips.map((c) => c.clip.start + c.clip.length))
  return addCopies(project, ui, clips, end - start)
}

/** Alt+drag: one copy of the clip at `start`, same length and lane, then selected. */
export function duplicateClipAt(project: ProjectStore, ui: UiStore, clipId: Id, start: Beat): void {
  for (const track of project.getState().project.program.tracks) {
    for (const lane of track.lanes) {
      const clip = lane.clips.find((c) => c.id === clipId)
      if (clip) {
        const copy = { trackId: track.id, param: lane.param, clip: { ...clip, start } }
        addCopies(project, ui, [copy], 0)
        return
      }
    }
  }
}
