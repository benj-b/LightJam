import { useLayoutEffect, useRef } from 'react'
import type { Beat, BeatGrid } from '@core/model/types'
import { barAt, beatToSeconds } from '@core/time/beatGrid'
import { uiStore } from '../../store/uiStore'
import { beatToX, type TimelineView } from './geometry'

interface Props {
  view: TimelineView
  width: number
  /** Called while playing when the playhead leaves the view (page flip). */
  onFollow(beat: Beat): void
}

/**
 * Playhead line. It follows `playheadBeat` through a store subscription that moves the
 * element directly: no React render per frame.
 */
export function Playhead({ view, width, onFollow }: Props): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const place = (beat: Beat, playing: boolean): void => {
      const el = ref.current
      if (!el) return
      const x = beatToX(beat, view)
      const visible = x >= 0 && x <= width
      el.style.transform = `translateX(${x}px)`
      el.style.visibility = visible ? 'visible' : 'hidden'
      if (playing && !visible) onFollow(beat)
    }
    const s = uiStore.getState()
    place(s.playheadBeat, false)
    return uiStore.subscribe((st, prev) => {
      if (st.playheadBeat !== prev.playheadBeat) place(st.playheadBeat, st.playing)
    })
  }, [view, width, onFollow])

  return <div ref={ref} className="tl-playhead" />
}

function pad(n: number, size: number): string {
  return String(n).padStart(size, '0')
}

/** « mesure.temps » and mm:ss.d of the playhead, updated without React renders. */
export function PositionReadout({ grid }: { grid: BeatGrid }): React.JSX.Element {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const show = (beat: Beat): void => {
      const el = ref.current
      if (!el) return
      const { bar, beatInBar } = barAt(grid, Math.max(0, beat))
      const sec = Math.max(0, beatToSeconds(grid, beat))
      const m = Math.floor(sec / 60)
      const s = sec - m * 60
      el.textContent = `${bar + 1}.${Math.floor(beatInBar) + 1}  ${m}:${pad(Math.floor(s), 2)}.${Math.floor((s % 1) * 10)}`
    }
    show(uiStore.getState().playheadBeat)
    return uiStore.subscribe((st, prev) => {
      if (st.playheadBeat !== prev.playheadBeat) show(st.playheadBeat)
    })
  }, [grid])

  return (
    <span ref={ref} className="tl-position" title="Position (mesure.temps et minutes:secondes)" />
  )
}
