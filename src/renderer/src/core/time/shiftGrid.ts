import type { Beat, BeatGrid, Keyframe, Project, Track } from '../model/types'
import { beatToSeconds, secondsToBeat } from './beatGrid'
import { interpolateAt } from './retime'

/** How far to move the grid over the sound: in beats (fractions allowed) or in seconds. */
export type GridShift = { beats: number } | { seconds: number }

/** The grid may start this long after 0 s, as after the analysis. */
const START_TOLERANCE_SEC = 0.05
const EPS = 1e-6

/**
 * Moves the whole grid later (> 0) or earlier over the sound: bars, sections, tempo markers and
 * lights keep their places on each other. The kicks and the energy, measured in the sound, stay
 * where they are heard.
 *
 * The grid still covers the song: whole bars are added before it or taken away, and beats at its
 * end; what touched the start or the end of the song still does. The input is not mutated.
 */
export function shiftGrid(project: Project, by: GridShift): Project {
  const song = project.song
  if (!song) return project
  const old = song.grid
  const oldLast = old.beatTimes.length - 1
  const amount = 'beats' in by ? by.beats : by.seconds
  if (!Number.isFinite(amount) || amount === 0) return project

  const times = old.beatTimes.map((t, beat) =>
    'beats' in by ? beatToSeconds(old, beat + by.beats) : t + by.seconds
  )
  // Whole bars before the first one, or fewer of them, so that the bar lines stay.
  const bar = old.meters[0].beatsPerBar
  let pad = 0
  while (times[0] > START_TOLERANCE_SEC) {
    const period = times[1] - times[0]
    for (let i = 0; i < bar; i++) times.unshift(times[0] - period)
    pad += bar
  }
  const nextMeter = old.meters[1]?.atBeat ?? Infinity
  while (times.length > bar + 2 && times[bar] <= 0 && nextMeter + pad - bar > 0) {
    times.splice(0, bar)
    pad -= bar
  }
  while (times[times.length - 1] < song.durationSec) {
    const n = times.length
    times.push(times[n - 1] + (times[n - 1] - times[n - 2]))
  }
  while (times.length > 2 && times[times.length - 2] >= song.durationSec) times.pop()
  const last = times.length - 1

  /** Start and end of something: moved with the grid, still touching what it touched. */
  const span = (start: Beat, end: Beat): [Beat, Beat] => [
    start <= EPS ? 0 : Math.max(0, start + pad),
    Math.abs(end - oldLast) <= EPS ? last : end + pad
  ]
  const grid: BeatGrid = {
    beatTimes: times,
    meters: old.meters
      .map((m, i) => ({ ...m, atBeat: i === 0 ? 0 : m.atBeat + pad }))
      .filter((m) => m.atBeat < last),
    tempoMarkers: old.tempoMarkers.map((m) => ({
      ...m,
      atBeat: m.atBeat <= EPS ? 0 : Math.max(0, m.atBeat + pad)
    }))
  }
  const sections = song.sections
    .map((s) => {
      const [start, end] = span(s.start, s.end)
      return { ...s, start, end: Math.min(end, last) }
    })
    .filter((s) => s.end - s.start > EPS)
  if (sections.length > 0) sections[sections.length - 1].end = last

  const track = (t: Track): Track => ({
    ...t,
    lanes: t.lanes.map((lane) => ({
      ...lane,
      clips: lane.clips
        .map((c) => {
          const [start, end] = span(c.start, c.start + c.length)
          return { ...c, start, length: end - start }
        })
        .filter((c) => c.length > EPS),
      keyframes: fromStart(lane.keyframes.map((k) => ({ ...k, beat: k.beat + pad })))
    }))
  })
  return {
    ...project,
    song: {
      ...song,
      grid,
      sections,
      kicks: song.kicks
        .map((k) => secondsToBeat(grid, beatToSeconds(old, k)))
        .filter((k) => k >= 0),
      energyPerBeat: times
        .slice(0, -1)
        .map((t) => interpolateAt(old.beatTimes, song.energyPerBeat, t))
    },
    program: { ...project.program, tracks: project.program.tracks.map(track) }
  }
}

/** Curve points from beat 0 on: of those before it, the last one is kept, on beat 0. */
function fromStart(points: Keyframe[]): Keyframe[] {
  const first = points.findIndex((k) => k.beat >= 0)
  const before = first < 0 ? points.length : first
  const kept = points.slice(before)
  if (before === 0 || kept[0]?.beat === 0) return kept
  return [{ ...points[before - 1], beat: 0 }, ...kept]
}
