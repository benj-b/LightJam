import type { Beat, Keyframe, ParamValue } from '../model/types'
import { newId } from '../model/ids'
import { keyframeValue } from './evaluate'

const EPS = 1e-6
/** Straight pieces drawing a whole soft segment: a cut one is within 1.2 % of its shape. */
const EASE_PIECES = 8

/**
 * The part of a curve in [start, end), with the same values there and no response outside: points
 * are added at the bounds where the curve goes through them. The other points keep their id.
 */
export function sliceCurve(curve: Keyframe[], start: Beat, end: Beat): Keyframe[] {
  const points = [...curve].sort((a, b) => a.beat - b.beat)
  const out: Keyframe[] = []
  points.forEach((p, i) => {
    const next = points.at(i + 1)
    const segmentEnd = next?.beat ?? Infinity
    const from = Math.max(p.beat, start)
    const to = Math.min(segmentEnd, end)
    const inside = p.beat > start + EPS && p.beat < end - EPS
    if (p.curve === 'end' || segmentEnd - p.beat <= EPS) {
      // What comes before still goes to this point; at the start there is nothing before.
      if (inside) out.push(p)
      return
    }
    if (to - from <= EPS) return
    const at = (beat: Beat): ParamValue => keyframeValue(next ? [p, next] : [p], beat)!
    const whole = from === p.beat && to === segmentEnd
    if (p.curve === 'ease' && next && !whole) {
      const pieces = Math.ceil((EASE_PIECES * (to - from)) / (next.beat - p.beat))
      for (let n = 0; n < pieces; n++) {
        const beat = from + (n * (to - from)) / pieces
        out.push({ id: beat === p.beat ? p.id : newId(), beat, value: at(beat), curve: 'linear' })
      }
    } else if (from === p.beat) out.push(p)
    else out.push({ ...p, id: newId(), beat: from, value: at(from) })
    if (segmentEnd >= end - EPS && end < Infinity) {
      // Up to the bound, where the next point may be.
      const value = next && segmentEnd <= end + EPS && p.curve !== 'step' ? next.value : at(end)
      out.push({ id: newId(), beat: end, value, curve: 'end' })
    }
  })
  return structuredClone(out)
}

/** Curves one after the other; an end where the next one goes on from the same value is dropped. */
export function joinCurves(...curves: Keyframe[][]): Keyframe[] {
  const all = curves.flat()
  return all.filter((k, i) => {
    const next = all.at(i + 1)
    if (k.curve !== 'end' || !next || next.beat - k.beat > EPS) return true
    return JSON.stringify(next.value) !== JSON.stringify(k.value)
  })
}
