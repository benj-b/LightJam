import { useMemo } from 'react'
import { useProjectStore } from '../../store/projectStore'
import { peaksFor, type Peaks } from '../../audio/peaks'
import { useTimeline } from './context'
import { waveformPath } from './waveformPath'

/** Waveform of the song audio (peaks computed once per audio, visible slice drawn as SVG). */
export function Waveform({ height }: { height: number }): React.JSX.Element {
  const audio = useProjectStore((s) => s.audio)
  const { view, width, grid } = useTimeline()

  const peaks = useMemo((): Peaks | null => {
    if (!audio) return null
    try {
      return peaksFor(audio)
    } catch {
      return null
    }
  }, [audio])

  const d = useMemo(
    () => (peaks ? waveformPath(peaks, grid, view, width, height) : ''),
    [peaks, grid, view, width, height]
  )

  return (
    <div className="tl-wave">
      <svg width={width} height={height} aria-hidden="true">
        <line x1={0} x2={width} y1={height / 2} y2={height / 2} className="tl-wave-axis" />
        {d && <path d={d} className="tl-wave-path" />}
      </svg>
    </div>
  )
}
