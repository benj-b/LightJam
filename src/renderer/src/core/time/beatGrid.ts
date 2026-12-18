import type { Beat, BeatGrid, MeterChange } from '../model/types'

function check(grid: BeatGrid): void {
  if (grid.beatTimes.length < 2 || grid.meters.length < 1) throw new Error('Grille invalide')
}

/** Index de l'intervalle [i, i+1] contenant `beat`, borné aux intervalles existants (extrapolation hors bornes). */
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
  // plus grand i dans [0, max] tel que t[i] <= sec
  let lo = 0
  let hi = max
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (t[mid] <= sec) lo = mid
    else hi = mid - 1
  }
  return lo + (sec - t[lo]) / (t[lo + 1] - t[lo])
}

/** Index de la métrique en vigueur au beat donné (la 1re pour les beats négatifs). */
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
  check(grid)
  return grid.meters[meterIndexAt(grid.meters, beat)].beatsPerBar
}

/** Nombre de mesures (la dernière éventuellement raccourcie) dans le segment de métrique k. Infini pour le dernier segment. */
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
  /* inatteignable : le dernier segment est infini */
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

export function snapBeat(grid: BeatGrid, beat: Beat, mode: 'off' | 'beat' | 'bar' | 'half'): Beat {
  switch (mode) {
    case 'off': return beat
    case 'beat': return Math.round(beat)
    case 'half': return Math.round(beat * 2) / 2
    case 'bar': {
      const bar = barAt(grid, beat).bar
      const a = barStartBeat(grid, bar)
      const b = barStartBeat(grid, bar + 1)
      return beat - a <= b - beat ? a : b
    }
  }
}

export function bpmAt(grid: BeatGrid, beat: Beat): number {
  check(grid)
  const t = grid.beatTimes
  const i = intervalIndex(grid, beat)
  return 60 / (t[i + 1] - t[i])
}

export function constantGrid(bpm: number, durationSec: number, offsetSec = 0): BeatGrid {
  const interval = 60 / bpm
  const count = Math.max(2, Math.ceil(durationSec / interval) + 1)
  const beatTimes: number[] = []
  for (let i = 0; i < count; i++) beatTimes.push(offsetSec + i * interval)
  return { beatTimes, meters: [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }], tempoMarkers: [] }
}

export function setMeterFrom(grid: BeatGrid, atBeat: number, beatsPerBar: number, denominator: 2 | 4 | 8): BeatGrid {
  if (!Number.isInteger(atBeat) || atBeat < 0) throw new Error('atBeat doit être un entier >= 0')
  const meters = grid.meters.filter(m => m.atBeat !== atBeat)
  meters.push({ atBeat, beatsPerBar, denominator })
  meters.sort((a, b) => a.atBeat - b.atBeat)
  return { ...grid, meters }
}
