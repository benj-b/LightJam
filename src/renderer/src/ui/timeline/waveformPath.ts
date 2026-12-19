import type { BeatGrid } from '@core/model/types'
import { beatToSeconds } from '@core/time/beatGrid'
import type { Peaks } from '../../audio/peaks'
import { xToBeat, type TimelineView } from './geometry'

/** Pixels per waveform column. */
const COLUMN_PX = 2

/**
 * SVG path (closed min/max envelope) of the visible slice of the waveform. Columns are
 * mapped through the beat grid so the waveform lines up with beats even when the tempo drifts.
 */
export function waveformPath(
  peaks: Peaks,
  grid: BeatGrid,
  view: TimelineView,
  widthPx: number,
  height: number
): string {
  const n = peaks.min.length
  if (n === 0 || widthPx <= 0) return ''
  const mid = height / 2
  const top: string[] = []
  const bottom: string[] = []
  for (let x = 0; x <= widthPx; x += COLUMN_PX) {
    const s0 = beatToSeconds(grid, xToBeat(x, view))
    const s1 = beatToSeconds(grid, xToBeat(x + COLUMN_PX, view))
    const i0 = Math.max(0, Math.floor(s0 * peaks.bucketsPerSec))
    const i1 = Math.min(n, Math.max(i0 + 1, Math.ceil(s1 * peaks.bucketsPerSec)))
    let lo = 0
    let hi = 0
    for (let i = i0; i < i1; i++) {
      if (peaks.min[i] < lo) lo = peaks.min[i]
      if (peaks.max[i] > hi) hi = peaks.max[i]
    }
    top.push(`${x} ${(mid - hi * mid).toFixed(1)}`)
    bottom.push(`${x} ${(mid - lo * mid).toFixed(1)}`)
  }
  return `M${top.join('L')}L${bottom.reverse().join('L')}Z`
}
