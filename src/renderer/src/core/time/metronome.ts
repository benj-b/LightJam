import type { Song } from '../model/types'
import { barAt, secondsToBeat } from './beatGrid'

/** One tick of the metronome, at a position of the song in seconds. */
export interface Click {
  sec: number
  /** First beat of a bar. */
  strong: boolean
}

/**
 * Ticks of the song from `fromSec` (included) to `toSec` (excluded): one per beat of its grid,
 * none in the sections without a tempo.
 */
export function metronomeClicks(
  song: Pick<Song, 'grid' | 'sections'>,
  fromSec: number,
  toSec: number
): Click[] {
  const { grid, sections } = song
  const clicks: Click[] = []
  const first = Math.max(0, Math.floor(secondsToBeat(grid, fromSec)))
  for (let beat = first; beat < grid.beatTimes.length && grid.beatTimes[beat] < toSec; beat++) {
    const sec = grid.beatTimes[beat]
    if (sec < fromSec) continue
    if (sections.some((s) => s.free && s.start <= beat && beat < s.end)) continue
    clicks.push({ sec, strong: barAt(grid, beat).beatInBar === 0 })
  }
  return clicks
}
