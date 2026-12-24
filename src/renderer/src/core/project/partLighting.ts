import type {
  Beat,
  Clip,
  Id,
  Keyframe,
  Lane,
  ParamId,
  Program,
  Project,
  Track
} from '../model/types'
import { newId } from '../model/ids'
import { carve } from '../autoprog/generate'
import { drivesConfetti, inside, sectionWriteRange } from '../autoprog/generateSection'
import { joinCurves, sliceCurve } from '../effects/curve'
import {
  copiedParams,
  describeTrack,
  findTargets,
  targetsFor,
  type TimelineClipboard
} from './timelineClipboard'

const EPS = 1e-6

interface Range {
  start: Beat
  end: Beat
}
/** Where a part is pasted. The blackout beat before the next section is that section's. */
export interface PartTarget extends Range {
  intensityEnd: Beat
}

/** From `start`, as long as the copied part, up to the end of the song. */
export function targetAt(project: Project, start: Beat, length: Beat): PartTarget {
  const sections = project.song?.sections ?? []
  const songEnd = Math.max(0, ...sections.map((s) => s.end))
  const end = songEnd > start + EPS ? Math.min(start + length, songEnd) : start + length
  const last = sections.find((s) => Math.abs(s.end - end) < EPS)
  const intensityEnd = last ? sectionWriteRange(project, last.id).intensity.end : end
  return { start, end, intensityEnd: Math.max(start, intensityEnd) }
}

export function sectionTarget(project: Project, sectionId: Id): PartTarget {
  const { start, end, intensity } = sectionWriteRange(project, sectionId)
  return { start, end, intensityEnd: intensity.end }
}

const rangeOf = ({ start, end, intensityEnd }: PartTarget, param: ParamId): Range => ({
  start,
  end: param === 'intensity' ? intensityEnd : end
})

const within = (beat: Beat, { start, end }: Range): boolean =>
  beat >= start - EPS && beat < end - EPS

/** A confetti shot fires at the start of its block only: whole, or not at all. */
const isShot = (project: Project, track: Track, param: ParamId): boolean =>
  param === 'tir' && drivesConfetti(project, track)

/** Copies of the pieces of `clips` in the range. */
const clipsIn = (clips: Clip[], range: Range, shot: boolean): Clip[] =>
  shot ? structuredClone(clips.filter((c) => within(c.start, range))) : inside(clips, range)

/** What lights section `sectionId`: the pieces of blocks and curves in it, on every track. */
export function copyPart(project: Project, sectionId: Id): TimelineClipboard {
  const target = sectionTarget(project, sectionId)
  const { start, end, intensityEnd } = target
  const clipboard: TimelineClipboard = {
    projectId: project.id,
    tracks: project.program.tracks.map((t) => describeTrack(project, t)),
    clips: [],
    keyframes: [],
    part: { start, length: end - start }
  }
  for (const track of project.program.tracks) {
    for (const { param, clips, keyframes } of track.lanes) {
      const shot = isShot(project, track, param)
      for (const clip of clipsIn(clips, rangeOf(target, param), shot)) {
        // Without the blackout before the next section, which is not part of this one.
        const cut = param === 'intensity' && clip.start + clip.length > intensityEnd - EPS
        if (cut) clip.length = end - clip.start
        clipboard.clips.push({ trackId: track.id, param, clip })
      }
      for (const keyframe of sliceCurve(keyframes, start, end))
        clipboard.keyframes.push({ trackId: track.id, param, keyframe })
    }
  }
  return clipboard
}

/** Puts `curve` in the range, in place of what the lane had there. */
function putCurve(lane: Lane, { start, end }: Range, curve: Keyframe[]): void {
  lane.keyframes = joinCurves(
    sliceCurve(lane.keyframes, -Infinity, start),
    curve,
    sliceCurve(lane.keyframes, end, Infinity)
  )
}

/**
 * Puts a copied part in `to`, in place of the lighting there, on the lights the copied tracks go
 * to (`findTargets`); the others keep theirs. A shorter part is repeated, a longer one is cut.
 * `pasted` counts the copied items that found a place. `program` is null when no light is alike.
 */
export function pastePart(
  project: Project,
  clipboard: TimelineClipboard,
  to: PartTarget
): { program: Program | null; pasted: number } {
  const { part } = clipboard
  const found = findTargets(project, clipboard)
  if (!part || found.size === 0) return { program: null, pasted: 0 }

  // The lights of the copied tracks, alone or in their group, and the groups made only of them.
  const lit = new Set([...found.values()].flat().map((t) => t.id))
  for (const g of project.groups) if (lit.has(g.id)) g.fixtureIds.forEach((id) => lit.add(id))
  for (const g of project.groups)
    if (g.fixtureIds.length > 0 && g.fixtureIds.every((id) => lit.has(id))) lit.add(g.id)
  const program = structuredClone(project.program)
  for (const track of program.tracks) {
    if (!lit.has(track.target.id)) continue
    for (const lane of track.lanes) {
      const range = rangeOf(to, lane.param)
      if (isShot(project, track, lane.param))
        lane.clips = lane.clips.filter((c) => !within(c.start, range))
      else carve(lane, range.start, range.end)
      putCurve(lane, range, [])
    }
  }

  const laneOf = (target: Track['target'], param: ParamId): { track: Track; lane: Lane } => {
    let track = program.tracks.find(
      (t) => t.target.kind === target.kind && t.target.id === target.id
    )
    if (!track) {
      track = { id: newId(), target: { ...target }, lanes: [], expanded: false }
      program.tracks.push(track)
    }
    let lane = track.lanes.find((l) => l.param === param)
    if (!lane) track.lanes.push((lane = { param, clips: [], keyframes: [] }))
    return { track, lane }
  }
  const place = targetsFor(project, found)
  const shifts: Beat[] = []
  for (let at = to.start; at < to.end - EPS; at += part.length) shifts.push(at - part.start)

  let pasted = 0
  for (const { trackId, param, clip } of clipboard.clips) {
    const targets = place(trackId, param)
    if (targets.length > 0) pasted++
    for (const target of targets) {
      const { track, lane } = laneOf(target, param)
      const shot = isShot(project, track, param)
      // The cannons are loaded once: a repeated part does not fire them again.
      const copies = (shot ? shifts.slice(0, 1) : shifts).map((shift) => ({
        ...clip,
        start: clip.start + shift
      }))
      for (const c of clipsIn(copies, rangeOf(to, param), shot)) {
        lane.clips.push({ ...c, id: newId(), params: structuredClone(copiedParams(c, project)) })
      }
    }
  }
  const curves = new Map<string, typeof clipboard.keyframes>()
  for (const k of clipboard.keyframes) {
    const key = `${k.trackId}:${k.param}`
    curves.set(key, [...(curves.get(key) ?? []), k])
  }
  for (const points of curves.values()) {
    const { trackId, param } = points[0]
    const targets = place(trackId, param)
    if (targets.length > 0) pasted += points.length
    const range = rangeOf(to, param)
    const copies = shifts.map((shift) =>
      points.map(({ keyframe }) => ({ ...keyframe, beat: keyframe.beat + shift }))
    )
    const curve = sliceCurve(joinCurves(...copies), range.start, range.end)
    for (const target of targets)
      putCurve(
        laneOf(target, param).lane,
        range,
        curve.map((k) => ({ ...structuredClone(k), id: newId() }))
      )
  }
  return { program, pasted }
}
