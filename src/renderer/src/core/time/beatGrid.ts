import type { Beat, BeatGrid, MeterChange, TempoMarker } from '../model/types'

function check(grid: BeatGrid): void {
  if (grid.beatTimes.length < 2 || grid.meters.length < 1) throw new Error('Grille invalide')
}

/** Index of the interval [i, i+1] containing `beat`, clamped to existing intervals (edge intervals are extrapolated outside the range). */
function intervalIndex(grid: BeatGrid, beat: Beat): number {
  const i = Math.floor(beat)
  const max = grid.beatTimes.length - 2
  return i < 0 ? 0 : i > max ? max : i
}

export function beatToSeconds(grid: BeatGrid, beat: Beat): number {
  check(grid)
  const t = grid.beatTimes
  const i = intervalIndex(grid, beat)
  return t[i] + (beat - i) * (t[i + 1] - t[i])
}

export function secondsToBeat(grid: BeatGrid, sec: number): Beat {
  check(grid)
  const t = grid.beatTimes
  const max = t.length - 2
  // largest i in [0, max] such that t[i] <= sec
  let lo = 0
  let hi = max
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (t[mid] <= sec) lo = mid
    else hi = mid - 1
  }
  return lo + (sec - t[lo]) / (t[lo + 1] - t[lo])
}

/** Index of the meter in effect at the given beat (the first one for negative beats). */
function meterIndexAt(meters: MeterChange[], beat: Beat): number {
  let lo = 0
  let hi = meters.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (meters[mid].atBeat <= beat) lo = mid
    else hi = mid - 1
  }
  return lo
}

export function beatsPerBarAt(grid: BeatGrid, beat: Beat): number {
  return meterAt(grid, beat).beatsPerBar
}

/** Meter (time signature) in effect at the given beat. */
export function meterAt(grid: BeatGrid, beat: Beat): MeterChange {
  check(grid)
  return grid.meters[meterIndexAt(grid.meters, beat)]
}

/** Number of bars in meter segment k (the last one possibly shortened). Infinite for the last segment. */
function segmentBars(meters: MeterChange[], k: number): number {
  if (k >= meters.length - 1) return Infinity
  return Math.ceil((meters[k + 1].atBeat - meters[k].atBeat) / meters[k].beatsPerBar)
}

export function barAt(grid: BeatGrid, beat: Beat): { bar: number; beatInBar: number } {
  check(grid)
  const meters = grid.meters
  if (beat < 0) {
    const bpb = meters[0].beatsPerBar
    const bar = Math.floor(beat / bpb)
    return { bar, beatInBar: beat - bar * bpb }
  }
  const k = meterIndexAt(meters, beat)
  let barsBefore = 0
  for (let j = 0; j < k; j++) barsBefore += segmentBars(meters, j)
  const m = meters[k]
  const local = Math.floor((beat - m.atBeat) / m.beatsPerBar)
  return { bar: barsBefore + local, beatInBar: beat - (m.atBeat + local * m.beatsPerBar) }
}

export function barStartBeat(grid: BeatGrid, bar: number): Beat {
  check(grid)
  const meters = grid.meters
  if (bar < 0) return bar * meters[0].beatsPerBar
  let remaining = bar
  for (let k = 0; k < meters.length; k++) {
    const n = segmentBars(meters, k)
    if (remaining < n) return meters[k].atBeat + remaining * meters[k].beatsPerBar
    remaining -= n
  }
  /* unreachable: the last segment is infinite */
  return NaN
}

export function barCount(grid: BeatGrid): number {
  check(grid)
  const end = grid.beatTimes.length - 1
  const meters = grid.meters
  let count = 0
  for (let k = 0; k < meters.length && meters[k].atBeat < end; k++) {
    const segEnd = k + 1 < meters.length ? Math.min(meters[k + 1].atBeat, end) : end
    count += Math.ceil((segEnd - meters[k].atBeat) / meters[k].beatsPerBar)
  }
  return count
}

/** Timeline snap: none, the nearest bar line, or the nearest beat, ½, ¼ or ⅛ beat. */
export type SnapMode = 'off' | 'bar' | 'beat' | 'half' | 'quarter' | 'eighth'

export function snapBeat(grid: BeatGrid, beat: Beat, mode: SnapMode): Beat {
  switch (mode) {
    case 'off': return beat
    case 'beat': return Math.round(beat)
    case 'half': return Math.round(beat * 2) / 2
    case 'quarter': return Math.round(beat * 4) / 4
    case 'eighth': return Math.round(beat * 8) / 8
    case 'bar': {
      const bar = barAt(grid, beat).bar
      const a = barStartBeat(grid, bar)
      const b = barStartBeat(grid, bar + 1)
      return beat - a <= b - beat ? a : b
    }
  }
}

/** Feel markers (half-time / double-time) sorted by position (a new array); `tempo` markers do not count. */
export function feelMarkers(grid: BeatGrid): TempoMarker[] {
  return grid.tempoMarkers.filter((m) => m.kind === 'feel').sort((a, b) => a.atBeat - b.atBeat)
}

/** Felt-tempo ratio in effect at `beat`: that of the last feel marker at or before it, 1 before the first. */
export function feltRatioAt(grid: BeatGrid, beat: Beat): number {
  let ratio = 1
  for (const m of feelMarkers(grid)) {
    if (m.atBeat <= beat) ratio = m.ratio
    else break
  }
  return ratio
}

/**
 * Felt beat position: piecewise integral of the feel-marker ratios. Each marker's ratio applies
 * from its `atBeat` to the next feel marker; before the first one the ratio is 1 (negative beats
 * included). The grid itself is untouched.
 */
export function feltBeat(grid: BeatGrid, beat: Beat): number {
  return feltBeatWith(feelMarkers(grid), beat)
}

/** `feltBeat` given the grid's sorted feel markers (`feelMarkers`); allocates nothing. */
export function feltBeatWith(markers: readonly TempoMarker[], beat: Beat): number {
  let felt = beat
  for (let i = 0; i < markers.length && markers[i].atBeat < beat; i++) {
    const to = i + 1 < markers.length ? Math.min(beat, markers[i + 1].atBeat) : beat
    felt += (to - markers[i].atBeat) * (markers[i].ratio - 1)
  }
  return felt
}

/** Inverse of `feltBeat`: the grid beat whose felt position is `felt` (feel ratios are positive). */
export function beatAtFelt(grid: BeatGrid, felt: number): Beat {
  return beatAtFeltWith(feelMarkers(grid), felt)
}

/** `beatAtFelt` given the grid's sorted feel markers (`feelMarkers`); allocates nothing. */
export function beatAtFeltWith(markers: readonly TempoMarker[], felt: number): Beat {
  if (markers.length === 0 || felt <= markers[0].atBeat) return felt
  // Felt position of each marker, walking the segments in order.
  let at = markers[0].atBeat
  let f = at
  for (let i = 0; i < markers.length; i++) {
    const ratio = markers[i].ratio
    const next = i + 1 < markers.length ? markers[i + 1].atBeat : Infinity
    const fNext = f + (next - at) * ratio
    if (felt <= fNext) return at + (felt - f) / ratio
    at = next
    f = fNext
  }
  /* unreachable: the last segment is infinite */
  return felt
}

/** Beats on each side of the playhead used to estimate the local tempo. */
const LOCAL_TEMPO_HALF_WINDOW = 4

/**
 * Local tempo: least-squares slope of beat time against beat index over ±4 beats, so that
 * frame-quantised beat times (alternating short / long intervals) do not make it flicker.
 * The window stays inside the tempo segment of `beat`: `tempo` markers are real tempo changes
 * (`feel` markers do not move the grid). The measured tempo is scaled by the felt ratio, so a
 * half-time section of a 120 grid reads 60.
 */
export function bpmAt(grid: BeatGrid, beat: Beat): number {
  check(grid)
  const t = grid.beatTimes
  const last = t.length - 1
  const i = intervalIndex(grid, beat)
  let segStart = 0
  let segEnd = last
  for (const m of grid.tempoMarkers) {
    if (m.kind === 'feel') continue
    const at = Math.round(m.atBeat)
    if (at <= i && at > segStart) segStart = at
    else if (at > i && at < segEnd) segEnd = at
  }
  const lo = Math.max(segStart, i - LOCAL_TEMPO_HALF_WINDOW)
  const hi = Math.min(segEnd, i + 1 + LOCAL_TEMPO_HALF_WINDOW)
  const n = hi - lo + 1
  const meanI = (lo + hi) / 2
  let meanT = 0
  for (let k = lo; k <= hi; k++) meanT += t[k]
  meanT /= n
  let num = 0
  let den = 0
  for (let k = lo; k <= hi; k++) {
    num += (k - meanI) * (t[k] - meanT)
    den += (k - meanI) * (k - meanI)
  }
  return (60 / (num / den)) * feltRatioAt(grid, beat)
}

export function constantGrid(bpm: number, durationSec: number, offsetSec = 0): BeatGrid {
  const interval = 60 / bpm
  const count = Math.max(2, Math.ceil(durationSec / interval) + 1)
  const beatTimes: number[] = []
  for (let i = 0; i < count; i++) beatTimes.push(offsetSec + i * interval)
  return { beatTimes, meters: [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }], tempoMarkers: [] }
}

const sameMeter = (a: MeterChange, b: MeterChange): boolean =>
  a.beatsPerBar === b.beatsPerBar && a.denominator === b.denominator

/** Meters without the changes that change nothing: the same meter again, on one of its bar lines. */
function withoutRepeats(meters: MeterChange[]): MeterChange[] {
  const out: MeterChange[] = []
  for (const m of meters) {
    const last = out[out.length - 1]
    if (last && sameMeter(last, m) && (m.atBeat - last.atBeat) % m.beatsPerBar === 0) continue
    out.push(m)
  }
  return out
}

/** True when the meter change `k` holds for a single bar (possibly cut short). */
function isSingleBar(meters: MeterChange[], k: number): boolean {
  return segmentBars(meters, k) === 1
}

/**
 * Sets the meter from `atBeat` on, up to the next change. On a change that holds for a single bar,
 * that bar takes its new length: the next change moves to its end, or goes when it only came back
 * to the meter now set.
 */
export function setMeterFrom(grid: BeatGrid, atBeat: number, beatsPerBar: number, denominator: 2 | 4 | 8): BeatGrid {
  if (!Number.isInteger(atBeat) || atBeat < 0) throw new Error('atBeat doit être un entier >= 0')
  const set: MeterChange = { atBeat, beatsPerBar, denominator }
  const before = grid.meters.filter((m) => m.atBeat < atBeat)
  let after = grid.meters.filter((m) => m.atBeat > atBeat)
  const k = grid.meters.findIndex((m) => m.atBeat === atBeat)
  if (k >= 0 && isSingleBar(grid.meters, k)) {
    const [next, ...rest] = after
    const end = atBeat + beatsPerBar
    if (sameMeter(next, set)) after = rest
    else if (rest.length === 0 || end < rest[0].atBeat) after = [{ ...next, atBeat: end }, ...rest]
  }
  return { ...grid, meters: withoutRepeats([...before, set, ...after]) }
}

/**
 * Removes the meter change on `atBeat`: the meter before it goes on. An odd bar and the return to
 * the meter after it are two changes for one bar: they go together, whichever is named. The first
 * meter of the song stays.
 */
export function removeMeterChange(grid: BeatGrid, atBeat: number): BeatGrid {
  const m = grid.meters
  const k = m.findIndex((x) => x.atBeat === atBeat)
  if (k <= 0) return grid
  const oddBar = (i: number): boolean =>
    i > 0 && i + 1 < m.length && isSingleBar(m, i) && sameMeter(m[i - 1], m[i + 1])
  const gone = oddBar(k) ? [k, k + 1] : oddBar(k - 1) ? [k - 1, k] : [k]
  return { ...grid, meters: withoutRepeats(m.filter((_, i) => !gone.includes(i))) }
}

/**
 * Meters with a bar line on `beat` (an integer): when the bar lines miss it, the bar that holds
 * it is shortened to end there, with a meter of r beats on that bar's line, then the meter in
 * force again on `beat`. Unchanged when `beat` is already a bar line, or when that bar starts on
 * a meter change of its own (the change is kept). Does not mutate `meters`.
 */
export function withBarLineAt(meters: MeterChange[], beat: number): MeterChange[] {
  const m = meters[meterIndexAt(meters, beat)]
  const r = (((beat - m.atBeat) % m.beatsPerBar) + m.beatsPerBar) % m.beatsPerBar
  const shortBar = beat - r
  if (r === 0 || shortBar <= m.atBeat) return meters
  return [
    ...meters.filter((x) => x.atBeat < shortBar),
    { atBeat: shortBar, beatsPerBar: r, denominator: m.denominator },
    { atBeat: beat, beatsPerBar: m.beatsPerBar, denominator: m.denominator },
    ...meters.filter((x) => x.atBeat > beat)
  ]
}

const FALLBACK_BPM = 120

/**
 * Song tempo from the grid: least-squares slope of beat time against beat index. Unlike a
 * median interval, it is not biased by frame-quantised beat times (alternating intervals).
 */
export function estimateBpm(grid: BeatGrid): number {
  const t = grid.beatTimes
  const n = t.length
  if (n < 2) return FALLBACK_BPM
  const meanI = (n - 1) / 2
  let meanT = 0
  for (const x of t) meanT += x
  meanT /= n
  let num = 0
  let den = 0
  for (let i = 0; i < n; i++) {
    num += (i - meanI) * (t[i] - meanT)
    den += (i - meanI) * (i - meanI)
  }
  const period = num / den
  return period > 0 ? 60 / period : FALLBACK_BPM
}
