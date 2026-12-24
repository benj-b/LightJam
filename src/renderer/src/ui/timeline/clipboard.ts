import type { Beat, Id, ParamId, Section, Track } from '@core/model/types'
import { newId } from '@core/model/ids'
import { beatsPerBarAt } from '@core/time/beatGrid'
import {
  copiedParams,
  describeTrack,
  findTargets,
  targetsFor,
  type ClipboardClip,
  type ClipboardKeyframe,
  type TimelineClipboard
} from '@core/project/timelineClipboard'
import {
  copyPart,
  pastePart,
  sectionTarget,
  targetAt,
  type PartTarget
} from '@core/project/partLighting'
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

/** The lights an item copied from a lane goes to; none: it is left out. */
type Place = (trackId: Id, param: ParamId) => Track['target'][]

/**
 * Adds a copy of each item, `shift` beats later, with a new id, as one undo step; the copies
 * become the selection. Pasted points replace those already there between the first and the
 * last of them, so that the lane gets the copied curve; those of `keep` stay. Missing tracks
 * are made. Returns how many items were placed; 0, with no undo entry, when none was. Every
 * path (paste, « Coller ici », duplicate, Alt+drag) comes here, so no copy keeps the
 * generated-salvo marker.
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
      const copy = { ...clip, id, start: clip.start + shift }
      copy.params = copiedParams(copy, project.getState().project)
      laneOf(target, param).clips.push(copy)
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

/** The only selected section, when no other one is. */
function selectedSection(project: ProjectStore, ui: UiStore): Section | null {
  const chosen = ui.getState().selection.filter((s) => s.kind === 'section')
  if (chosen.length !== 1) return null
  return project.getState().project.song?.sections.find((s) => s.id === chosen[0].id) ?? null
}

const NOTHING_COPIED = "Rien n'a été copié : ce morceau n'a pas encore d'éclairage."

/** « Copier l'éclairage » of a section: everything that lights it, on every track. */
export function copySectionLighting(project: ProjectStore, ui: UiStore, sectionId: Id): boolean {
  const { project: p } = project.getState()
  if (!p.song?.sections.some((s) => s.id === sectionId)) return false
  if (p.program.tracks.length === 0) {
    ui.getState().setNotice(NOTHING_COPIED)
    return false
  }
  ui.getState().setTimelineClipboard(copyPart(p, sectionId))
  return true
}

/**
 * Copies the selected clips and curve points; without any, the lighting of the selected
 * section. False, clipboard unchanged, when nothing can be copied.
 */
export function copySelection(project: ProjectStore, ui: UiStore): boolean {
  const items = selectedItems(project, ui)
  if (sizeOf(items) === 0) {
    const section = selectedSection(project, ui)
    return section !== null && copySectionLighting(project, ui, section.id)
  }
  const { project: p } = project.getState()
  const used = new Set([...items.clips, ...items.keyframes].map((x) => x.trackId))
  const tracks = p.program.tracks.filter((t) => used.has(t.id)).map((t) => describeTrack(p, t))
  ui.getState().setTimelineClipboard({ projectId: p.id, tracks, ...items })
  return true
}

/**
 * Whether what was copied can all go on one lane of `param`: the same setting everywhere, and
 * points of a single curve. The lighting of a section never does.
 */
export function fitsLane(clipboard: TimelineClipboard | null, param: ParamId): boolean {
  if (!clipboard || clipboard.part) return false
  const { clips, keyframes } = clipboard
  return (
    [...clips, ...keyframes].every((x) => x.param === param) &&
    new Set(keyframes.map((k) => k.trackId)).size <= 1
  )
}

const NO_LIGHT = "ce projet n'a pas d'appareil qui corresponde."
const NOTHING_PASTED = `Rien n'a été collé : ${NO_LIGHT}`

/** « 3 éléments n'ont pas été collés… », or null when everything was pasted. */
function pasteNotice(pasted: number, total: number): string | null {
  const left = total - pasted
  if (left === 0) return null
  if (pasted === 0) return NOTHING_PASTED
  if (left === 1) return `1 élément n'a pas été collé : ${NO_LIGHT}`
  return `${left} éléments n'ont pas été collés : ${NO_LIGHT}`
}

/**
 * Pastes the clipboard so that its earliest item lands on `at` (0 at least: the whole group
 * moves right, keeping its offsets). Without `lane`, each item goes back to its own lane, or
 * in another project to that of the most similar lights (`findTargets`); those without a
 * place are left out, and the notice says so. With `lane`, all go on that lane, which they
 * must fit. One undo step; the copies become the selection. Returns false, changing nothing,
 * when nothing was pasted.
 *
 * The lighting of a section replaces what is there: on the selected section when it is another
 * one, else from `at`, for as long as it lasted.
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
  if (clipboard.part) {
    const { start, length } = clipboard.part
    const section = selectedSection(project, ui)
    const isSource =
      clipboard.projectId === p.id && section && Math.abs(section.start - start) < EPS
    if (section && !isSource) return pasteOnSection(project, ui, section.id)
    return replaceLighting(project, ui, targetAt(p, Math.max(0, at), length))
  }
  const own = inPlace(project)
  const usual = targetsFor(p, findTargets(p, clipboard))
  const place: Place = (trackId, param) => (lane ? own(lane.trackId, param) : usual(trackId, param))
  const pasted = addCopies(project, ui, clipboard, Math.max(0, at) - startOf(clipboard), place)
  ui.getState().setNotice(pasteNotice(pasted, sizeOf(clipboard)))
  return pasted > 0
}

/**
 * « Remplacer par l'éclairage copié »: the lighting of the copied section takes the place of that
 * of `sectionId`, repeated or cut to its length. One undo step. False, changing nothing, when no
 * section was copied or no light is alike.
 */
export function pasteOnSection(project: ProjectStore, ui: UiStore, sectionId: Id): boolean {
  const { project: p } = project.getState()
  if (!p.song?.sections.some((s) => s.id === sectionId)) return false
  return replaceLighting(project, ui, sectionTarget(p, sectionId))
}

function replaceLighting(project: ProjectStore, ui: UiStore, to: PartTarget): boolean {
  const clipboard = ui.getState().timelineClipboard
  if (!clipboard?.part) return false
  const { program, pasted } = pastePart(project.getState().project, clipboard, to)
  ui.getState().setNotice(program ? pasteNotice(pasted, sizeOf(clipboard)) : NOTHING_PASTED)
  if (!program) return false
  project.getState().setProgram(program)
  // The blocks and points it replaced are gone.
  const { selection } = ui.getState()
  ui.getState().select(selection.filter((s) => s.kind !== 'clip' && s.kind !== 'keyframe'))
  return true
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

/** Alt+drag of a selection: copies of all of it `shift` beats away, then selected. */
export function duplicateSelectionBy(project: ProjectStore, ui: UiStore, shift: Beat): void {
  const items = selectedItems(project, ui)
  const originals = new Set(items.keyframes.map((k) => k.keyframe.id))
  addCopies(project, ui, items, shift, inPlace(project), originals)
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
