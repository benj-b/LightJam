import type { Beat, Clip, Id, ParamId, Track } from '@core/model/types'
import { newId } from '@core/model/ids'
import { AUTO_SALVO } from '@core/autoprog/pyro'
import { beatsPerBarAt } from '@core/time/beatGrid'
import {
  describeTrack,
  findTargets,
  supportsParam,
  type ClipboardClip,
  type ClipboardKeyframe,
  type TimelineClipboard
} from '@core/project/timelineClipboard'
import type { ProjectStore } from '../../store/projectStore'
import type { SelectionItem, UiStore } from '../../store/uiStore'

const EPS = 1e-6

/** Clips and points, each with its lane. */
type Items = Pick<TimelineClipboard, 'clips' | 'keyframes'>

/** The selected clips and curve points, cloned, with their lanes (program order). */
function selectedItems(project: ProjectStore, ui: UiStore): Items {
  const { selection } = ui.getState()
  const ids = (kind: SelectionItem['kind']): Set<Id> =>
    new Set(selection.filter((s) => s.kind === kind).map((s) => s.id))
  const clipIds = ids('clip')
  const keyframeIds = ids('keyframe')
  const clips: ClipboardClip[] = []
  const keyframes: ClipboardKeyframe[] = []
  for (const { id: trackId, lanes } of project.getState().project.program.tracks) {
    for (const { param, ...lane } of lanes) {
      for (const clip of lane.clips)
        if (clipIds.has(clip.id)) clips.push({ trackId, param, clip: structuredClone(clip) })
      for (const keyframe of lane.keyframes)
        if (keyframeIds.has(keyframe.id))
          keyframes.push({ trackId, param, keyframe: structuredClone(keyframe) })
    }
  }
  return { clips, keyframes }
}

const sizeOf = ({ clips, keyframes }: Items): number => clips.length + keyframes.length

const startOf = ({ clips, keyframes }: Items): Beat =>
  Math.min(...clips.map((c) => c.clip.start), ...keyframes.map((k) => k.keyframe.beat))

/** The params of a copy: a copied generated salvo is hand-placed, so it loses the autoprog marker. */
function copiedParams(clip: Clip): Clip['params'] {
  if (!(AUTO_SALVO in clip.params)) return clip.params
  const params = { ...clip.params }
  delete params[AUTO_SALVO]
  return params
}

/** The lights an item copied from a lane goes to; none: it is left out. */
type Place = (trackId: Id, param: ParamId) => Track['target'][]

/**
 * Adds a copy of each item, `shift` beats later, with a new id, as one undo step; the copies
 * become the selection. Pasted points replace those already there between the first and the
 * last of them, so that the lane gets the copied curve; those of `keep` stay. Missing tracks
 * are made. Returns how many items were placed; 0, with no undo entry, when none was. Every path (paste, « Coller ici », duplicate, Alt+drag) comes
 * here, so no copy keeps the generated-salvo marker.
 */
function addCopies(
  project: ProjectStore,
  ui: UiStore,
  items: Items,
  shift: Beat,
  place: Place,
  keep: ReadonlySet<Id> = new Set()
): number {
  const put = <T extends { trackId: Id; param: ParamId }>(
    list: T[]
  ): (T & { target: Track['target'] })[] =>
    list.flatMap((x) => place(x.trackId, x.param).map((target) => ({ ...x, target })))
  const clips = put(items.clips)
  const keyframes = put(items.keyframes)
  if (clips.length + keyframes.length === 0) return 0

  const added: SelectionItem[] = []
  project.getState().batch(() => {
    const trackIds = new Map<string, Id>()
    for (const { target } of [...clips, ...keyframes]) {
      trackIds.set(`${target.kind}:${target.id}`, project.getState().addTrackFor(target))
    }
    const program = structuredClone(project.getState().project.program)
    const laneOf = (target: Track['target'], param: ParamId): Track['lanes'][number] => {
      const id = trackIds.get(`${target.kind}:${target.id}`)
      const track = program.tracks.find((t) => t.id === id)!
      let lane = track.lanes.find((l) => l.param === param)
      if (!lane) track.lanes.push((lane = { param, clips: [], keyframes: [] }))
      return lane
    }
    for (const { target, param, clip } of clips) {
      const id = newId()
      added.push({ kind: 'clip', id })
      laneOf(target, param).clips.push({
        ...clip,
        id,
        start: clip.start + shift,
        params: copiedParams(clip)
      })
    }
    const byLane = new Map<Track['lanes'][number], typeof keyframes>()
    for (const k of keyframes) {
      const lane = laneOf(k.target, k.param)
      byLane.set(lane, [...(byLane.get(lane) ?? []), k])
    }
    for (const [lane, points] of byLane) {
      const copies = points.map(({ keyframe }) => ({
        ...keyframe,
        id: newId(),
        beat: keyframe.beat + shift
      }))
      const beats = copies.map((k) => k.beat)
      const from = Math.min(...beats) - EPS
      const to = Math.max(...beats) + EPS
      const stays = lane.keyframes.filter((k) => k.beat < from || k.beat > to || keep.has(k.id))
      lane.keyframes = [...stays, ...copies]
      lane.keyframes.sort((a, b) => a.beat - b.beat)
      added.push(...copies.map((k) => ({ kind: 'keyframe' as const, id: k.id })))
    }
    project.getState().setProgram(program)
  })
  ui.getState().select(added)
  const isPlaced = (x: { trackId: Id; param: ParamId }): boolean =>
    place(x.trackId, x.param).length > 0
  return [...items.clips, ...items.keyframes].filter(isPlaced).length
}

/** Back on their own lanes. */
function inPlace(project: ProjectStore): Place {
  const { tracks } = project.getState().project.program
  return (trackId) => tracks.filter((t) => t.id === trackId).map((t) => t.target)
}

/** Copies the selected clips and curve points. False, clipboard unchanged, without any. */
export function copySelection(project: ProjectStore, ui: UiStore): boolean {
  const items = selectedItems(project, ui)
  if (sizeOf(items) === 0) return false
  const { project: p } = project.getState()
  const used = new Set([...items.clips, ...items.keyframes].map((x) => x.trackId))
  const tracks = p.program.tracks.filter((t) => used.has(t.id)).map((t) => describeTrack(p, t))
  ui.getState().setTimelineClipboard({ projectId: p.id, tracks, ...items })
  return true
}

/**
 * Whether what was copied can all go on one lane of `param`: the same setting everywhere, and
 * points of a single curve.
 */
export function fitsLane(clipboard: TimelineClipboard | null, param: ParamId): boolean {
  if (!clipboard) return false
  const { clips, keyframes } = clipboard
  return (
    [...clips, ...keyframes].every((x) => x.param === param) &&
    new Set(keyframes.map((k) => k.trackId)).size <= 1
  )
}

/** « 3 éléments n'ont pas été collés… », or null when everything was pasted. */
function pasteNotice(pasted: number, total: number): string | null {
  const why = "ce projet n'a pas d'appareil qui corresponde."
  const left = total - pasted
  if (left === 0) return null
  if (pasted === 0) return `Rien n'a été collé : ${why}`
  if (left === 1) return `1 élément n'a pas été collé : ${why}`
  return `${left} éléments n'ont pas été collés : ${why}`
}

/**
 * Pastes the clipboard so that its earliest item lands on `at` (0 at least: the whole group
 * moves right, keeping its offsets). Without `lane`, each item goes back to its own lane, or
 * in another project to that of the most similar lights (`findTargets`); those without a
 * place are left out, and the notice says so. With `lane`, all go on that lane, which they
 * must fit. One undo step; the copies become the selection. Returns false, changing nothing,
 * when nothing was pasted.
 */
export function pasteClipboard(
  project: ProjectStore,
  ui: UiStore,
  at: Beat,
  lane?: { trackId: Id; param: ParamId }
): boolean {
  const clipboard = ui.getState().timelineClipboard
  if (!clipboard || (lane && !fitsLane(clipboard, lane.param))) return false
  const { project: p } = project.getState()
  const own = inPlace(project)
  const targets = lane ? null : findTargets(p, clipboard)
  const place: Place = (trackId, param) => {
    if (lane) return own(lane.trackId, param)
    const isOwn = own(trackId, param).length > 0
    return (targets?.get(trackId) ?? []).filter((t) => isOwn || supportsParam(p, t, param))
  }
  const pasted = addCopies(project, ui, clipboard, Math.max(0, at) - startOf(clipboard), place)
  ui.getState().setNotice(pasteNotice(pasted, sizeOf(clipboard)))
  return pasted > 0
}

/**
 * How far to shift a duplicate: right after the clips, or, when a curve point comes last, on
 * the next beat (the next bar once the selection lasts a bar), so that the copy never lands
 * on that point.
 */
function duplicateShift(project: ProjectStore, items: Items): Beat {
  const start = startOf(items)
  const clipEnd = Math.max(start, ...items.clips.map((c) => c.clip.start + c.clip.length))
  const last = Math.max(-Infinity, ...items.keyframes.map((k) => k.keyframe.beat))
  if (items.clips.length > 0 && last < clipEnd + EPS) return clipEnd - start
  const { song } = project.getState().project
  const bar = song ? beatsPerBarAt(song.grid, start) : 4
  const span = last - start
  const step = span >= bar - EPS ? bar : 1
  return step * (Math.floor(span / step + EPS) + 1)
}

/**
 * Copies the selected clips and points onto their own lanes, right after the selection; the
 * copies become the selection. The clipboard is untouched. A curve that ends with the clips
 * keeps its last point, under the first one of its copy.
 */
export function duplicateSelection(project: ProjectStore, ui: UiStore): boolean {
  const items = selectedItems(project, ui)
  if (sizeOf(items) === 0) return false
  const originals = new Set(items.keyframes.map((k) => k.keyframe.id))
  const shift = duplicateShift(project, items)
  return addCopies(project, ui, items, shift, inPlace(project), originals) > 0
}

/** Alt+drag: one copy of the clip at `start`, same length and lane, then selected. */
export function duplicateClipAt(project: ProjectStore, ui: UiStore, clipId: Id, start: Beat): void {
  for (const track of project.getState().project.program.tracks) {
    for (const lane of track.lanes) {
      const clip = lane.clips.find((c) => c.id === clipId)
      if (clip) {
        const copy = { trackId: track.id, param: lane.param, clip: { ...clip, start } }
        addCopies(project, ui, { clips: [copy], keyframes: [] }, 0, inPlace(project))
        return
      }
    }
  }
}
