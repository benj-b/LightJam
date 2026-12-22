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
import { keyframeValue } from '../effects/evaluate'
import {
  copiedParams,
  describeTrack,
  findTargets,
  targetsFor,
  type TimelineClipboard
} from './timelineClipboard'

const EPS = 1e-6
/** A curve cut at a bound gets a point this long before it, so that it does not reach past it. */
const MARGIN: Beat = 1 / 16

interface Range {
  start: Beat
  end: Beat
}
/** Where a part is pasted. The blackout beat before the next section is that section's. */
export interface PartTarget extends Range {
  intensityEnd: Beat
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

/** Pieces of `clips` in the range. A confetti shot fires at its start only: whole, or not at all. */
const clipsIn = (clips: Clip[], range: Range, confetti: boolean): Clip[] =>
  confetti ? clips.filter((c) => within(c.start, range)) : inside(clips, range)

/** A point keeping the curve's value at `beat`. */
function pointAt(curve: Keyframe[], beat: Beat, shape: Keyframe['curve']): Keyframe[] {
  const value = keyframeValue(curve, beat)
  return value === undefined
    ? []
    : [{ id: newId(), beat, value: structuredClone(value), curve: shape }]
}

/** The part of a curve before `end`, which still reaches its value there when it goes on after. */
function curveBefore(curve: Keyframe[], end: Beat): Keyframe[] {
  const before = curve.filter((k) => k.beat < end - EPS)
  const last = before.at(-1)
  if (!last || before.length === curve.length || last.curve === 'step') return before
  return last.beat < end - MARGIN - EPS
    ? [...before, ...pointAt(curve, end - MARGIN, 'step')]
    : before
}

/** The part of a curve from `start` on, which begins at its value there. */
function curveFrom(curve: Keyframe[], start: Beat): Keyframe[] {
  const after = curve.filter((k) => k.beat >= start - EPS)
  const last = curve.findLast((k) => k.beat < start - EPS)
  if (!last || (after[0] && after[0].beat < start + EPS)) return after
  return [...pointAt(curve, start, last.curve), ...after]
}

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
    const confetti = drivesConfetti(project, track)
    for (const { param, clips, keyframes } of track.lanes) {
      const range = rangeOf(target, param)
      for (const clip of clipsIn(clips, range, confetti)) {
        // Without the blackout before the next section, which is not part of this one.
        const cut = param === 'intensity' && clip.start + clip.length > intensityEnd - EPS
        if (cut) clip.length = end - clip.start
        clipboard.clips.push({ trackId: track.id, param, clip: structuredClone(clip) })
      }
      for (const keyframe of curveFrom(curveBefore(keyframes, range.end), start))
        clipboard.keyframes.push({ trackId: track.id, param, keyframe: structuredClone(keyframe) })
    }
  }
  return clipboard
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

  // The lights of the copied tracks, alone or in their group.
  const lit = new Set([...found.values()].flat().map((t) => t.id))
  for (const g of project.groups) if (lit.has(g.id)) g.fixtureIds.forEach((id) => lit.add(id))
  const program = structuredClone(project.program)
  for (const track of program.tracks) {
    if (!lit.has(track.target.id)) continue
    const confetti = drivesConfetti(project, track)
    for (const lane of track.lanes) {
      const range = rangeOf(to, lane.param)
      if (confetti) lane.clips = lane.clips.filter((c) => !within(c.start, range))
      else carve(lane, range.start, range.end)
      lane.keyframes = [
        ...curveBefore(lane.keyframes, range.start),
        ...curveFrom(lane.keyframes, range.end)
      ]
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
      const copies = shifts.map((shift) => ({ ...clip, start: clip.start + shift }))
      for (const c of clipsIn(copies, rangeOf(to, param), drivesConfetti(project, track))) {
        lane.clips.push({ ...c, id: newId(), params: structuredClone(copiedParams(c)) })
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
    const curve = shifts.flatMap((shift) =>
      points.map(({ keyframe }) => ({ ...keyframe, beat: keyframe.beat + shift }))
    )
    for (const target of targets) {
      const { lane } = laneOf(target, param)
      const copies = curveBefore(curve, range.end).map((k) => ({
        ...structuredClone(k),
        id: newId()
      }))
      lane.keyframes = [...lane.keyframes, ...copies].sort((a, b) => a.beat - b.beat)
    }
  }
  return { program, pasted }
}
