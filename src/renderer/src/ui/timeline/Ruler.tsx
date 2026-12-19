import { useMemo } from 'react'
import { beatsPerBarAt } from '@core/time/beatGrid'
import { beatToX, visibleBars } from './geometry'
import { startDrag, useTimeline } from './context'
import { uiStore, useUiStore } from '../../store/uiStore'
import { getTransport } from '../../audio/transport'

/** Minimum spacing between two bar numbers, in pixels. */
const LABEL_SPACING = 36

/** Bar ruler: click to move the playhead (drag to scrub), Shift+drag to set the loop. */
export function Ruler(): React.JSX.Element {
  const { view, width, grid, snap, beatAt } = useTimeline()
  const loop = useUiStore((s) => s.loop)

  const bars = useMemo(() => visibleBars(grid, view, width), [grid, view, width])
  // Label every n-th bar (n a power of two) so numbers never overlap.
  let every = 1
  const barPx = (bars[0] ? beatsPerBarAt(grid, bars[0].beat) : 4) * view.zoom
  while (barPx * every < LABEL_SPACING) every *= 2
  const showBeats = view.zoom >= 10

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    e.preventDefault()
    const anchor = snap(beatAt(e.clientX))
    if (e.shiftKey) {
      const setFrom = (clientX: number): void => {
        const b = snap(beatAt(clientX))
        if (b !== anchor)
          uiStore.getState().setLoop({ start: Math.min(anchor, b), end: Math.max(anchor, b) })
      }
      startDrag(e, {
        move: (_dx, _dy, ev) => setFrom(ev.clientX),
        end: (_dx, _dy, moved, ev) => {
          if (moved) setFrom(ev.clientX)
        },
        cancel: () => {}
      })
      return
    }
    // Scrub: the playhead follows the pointer (frames stop overwriting it); the sound
    // restarts at the release position.
    const transport = getTransport()
    let at = Math.max(0, anchor)
    transport.beginScrub()
    uiStore.getState().setPlayhead(at)
    startDrag(e, {
      move: (_dx, _dy, ev) => {
        at = Math.max(0, snap(beatAt(ev.clientX)))
        uiStore.getState().setPlayhead(at)
      },
      end: (_dx, _dy, moved, ev) => {
        if (moved) at = Math.max(0, snap(beatAt(ev.clientX)))
        transport.endScrub(at)
      },
      cancel: () => transport.endScrub(at)
    })
  }

  return (
    <div className="tl-ruler" data-ruler onPointerDown={onPointerDown}>
      {loop && (
        <div
          className="tl-ruler-loop"
          style={{ left: beatToX(loop.start, view), width: (loop.end - loop.start) * view.zoom }}
        />
      )}
      {bars.map((b, i) => {
        const next = bars[i + 1]?.beat ?? b.beat + beatsPerBarAt(grid, b.beat)
        const ticks: number[] = []
        if (showBeats) for (let t = b.beat + 1; t < next; t++) ticks.push(t)
        return (
          <div key={b.bar}>
            <div className="tl-ruler-bar" data-bar={b.bar + 1} style={{ left: b.x }}>
              {b.bar % every === 0 ? b.bar + 1 : ''}
            </div>
            {ticks.map((t) => (
              <div key={t} className="tl-ruler-tick" style={{ left: beatToX(t, view) }} />
            ))}
          </div>
        )
      })}
    </div>
  )
}
