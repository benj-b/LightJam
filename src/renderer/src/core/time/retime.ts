import type { Beat, BeatGrid, Project, Song } from '../model/types'
import { beatToSeconds, secondsToBeat } from './beatGrid'

/** Linear interpolation of `values` (located at `times`, ascending) at `sec`, clamped at both ends. */
export function interpolateAt(times: number[], values: number[], sec: number): number {
  const n = Math.min(times.length, values.length)
  if (n === 0) return 0
  if (sec <= times[0]) return values[0]
  if (sec >= times[n - 1]) return values[n - 1]
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= sec) lo = mid
    else hi = mid
  }
  const u = (sec - times[lo]) / (times[hi] - times[lo])
  return values[lo] + (values[hi] - values[lo]) * u
}

/**
 * Re-time a project to new beat times: every beat-positioned item keeps its position in seconds.
 * Each position goes through the OLD grid to seconds, then back through the NEW grid to beats.
 * Positions outside the grid rely on the extrapolation of `beatToSeconds` / `secondsToBeat`.
 * `energyPerBeat` is resampled by linear interpolation in seconds (value i sits at beat i).
 * The input is not mutated.
 */
export function retimeProject(project: Project, newBeatTimes: number[]): Project {
  const song = project.song
  if (!song) return project
  const oldGrid = song.grid
  const newGrid: BeatGrid = { ...oldGrid, beatTimes: newBeatTimes }
  const move = (b: Beat): Beat => secondsToBeat(newGrid, beatToSeconds(oldGrid, b))

  const grid: BeatGrid = {
    beatTimes: newBeatTimes,
    meters: oldGrid.meters.map((m) => ({ ...m, atBeat: Math.round(move(m.atBeat)) })),
    tempoMarkers: oldGrid.tempoMarkers.map((m) => ({ ...m, atBeat: move(m.atBeat) }))
  }
  const energyPerBeat = newBeatTimes.slice(0, -1).map((t) => interpolateAt(oldGrid.beatTimes, song.energyPerBeat, t))
  const newSong: Song = {
    ...song,
    grid,
    sections: song.sections.map((s) => ({ ...s, start: move(s.start), end: move(s.end) })),
    kicks: song.kicks.map(move),
    energyPerBeat
  }
  return {
    ...project,
    song: newSong,
    program: {
      ...project.program,
      tracks: project.program.tracks.map((track) => ({
        ...track,
        lanes: track.lanes.map((lane) => ({
          ...lane,
          clips: lane.clips.map((c) => {
            const start = move(c.start)
            return { ...c, start, length: move(c.start + c.length) - start }
          }),
          keyframes: lane.keyframes.map((k) => ({ ...k, beat: move(k.beat) }))
        }))
      }))
    }
  }
}
