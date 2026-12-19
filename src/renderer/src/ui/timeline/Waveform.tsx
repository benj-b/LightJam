import { useEffect, useMemo, useState } from 'react'
import { useProjectStore } from '../../store/projectStore'
import { peaksFor, type Peaks } from '../../audio/peaks'
import { useTimeline } from './context'
import { waveformPath } from './waveformPath'
import { AUDIO_ERROR } from './actions'
import { useUiStore } from '../../store/uiStore'

/** Waveform of the song audio (peaks computed once per audio, visible slice drawn as SVG). */
export function Waveform({ height }: { height: number }): React.JSX.Element {
  const audio = useProjectStore((s) => s.audio)
  const playerError = useUiStore((s) => s.audioStatus === 'error')
  const { view, width, grid } = useTimeline()

  // Peaks need an async decode: nothing is drawn (and no error shown) until they are ready.
  const [state, setState] = useState<{ audio: unknown; peaks: Peaks | null; failed: boolean } | null>(
    null
  )
  useEffect(() => {
    if (!audio) return
    let alive = true
    peaksFor(audio).then(
      (peaks) => alive && setState({ audio, peaks, failed: false }),
      () => alive && setState({ audio, peaks: null, failed: true })
    )
    return () => {
      alive = false
    }
  }, [audio])
  const current = state && state.audio === audio ? state : null
  const peaks = current?.peaks ?? null
  const failed = current?.failed ?? false

  const d = useMemo(
    () => (peaks ? waveformPath(peaks, grid, view, width, height) : ''),
    [peaks, grid, view, width, height]
  )

  // Undecodable audio: no waveform, only the status (never throw from render).
  if (audio && (failed || playerError)) {
    return (
      <div className="tl-wave tl-wave-error" data-wave-error>
        {AUDIO_ERROR}
      </div>
    )
  }

  return (
    <div className="tl-wave">
      <svg width={width} height={height} aria-hidden="true">
        <line x1={0} x2={width} y1={height / 2} y2={height / 2} className="tl-wave-axis" />
        {d && <path d={d} className="tl-wave-path" />}
      </svg>
    </div>
  )
}
