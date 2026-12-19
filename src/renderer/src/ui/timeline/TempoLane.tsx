import type { BeatGrid, TempoMarker } from '@core/model/types'
import { beatToX } from './geometry'
import { useTimeline, type MenuEntry } from './context'
import { formatRatio } from './tempoFix'
import { projectStore } from '../../store/projectStore'
import { snapBeat } from '@core/time/beatGrid'

/** Meter changes and tempo markers; context menu to edit the grid. */
export function TempoLane({ grid }: { grid: BeatGrid }): React.JSX.Element {
  const { view, width, snap, beatAt, openMenu, openDialog } = useTimeline()

  const menu = (e: React.MouseEvent, marker?: TempoMarker): void => {
    e.preventDefault()
    e.stopPropagation()
    const beat = Math.max(0, beatAt(e.clientX))
    const entries: MenuEntry[] = [
      {
        label: 'Changer la mesure ici…',
        onSelect: () =>
          openDialog({
            kind: 'meter',
            atBeat: Math.max(0, Math.round(snapBeat(grid, beat, 'bar')))
          })
      },
      {
        label: 'Marqueur de tempo…',
        onSelect: () => openDialog({ kind: 'marker', atBeat: Math.max(0, snap(beat)) })
      },
      { label: 'Corriger le tempo…', onSelect: () => openDialog({ kind: 'tempo' }) }
    ]
    if (marker) {
      entries.push('separator', {
        label: 'Supprimer le marqueur',
        onSelect: () => projectStore.getState().removeTempoMarker(marker.id)
      })
    }
    openMenu(e, entries)
  }

  const inView = (x: number): boolean => x >= -40 && x <= width

  return (
    <div className="tl-tempo" data-tempo-lane onContextMenu={(e) => menu(e)}>
      {grid.meters.map((m) => {
        const x = beatToX(m.atBeat, view)
        return inView(x) ? (
          <span key={`m${m.atBeat}`} className="tl-meter" style={{ left: x }}>
            {m.beatsPerBar}/{m.denominator}
          </span>
        ) : null
      })}
      {grid.tempoMarkers.map((t) => {
        const x = beatToX(t.atBeat, view)
        return inView(x) ? (
          <span
            key={t.id}
            className="tl-tempo-marker"
            style={{ left: x }}
            title="Marqueur de tempo"
            onContextMenu={(e) => menu(e, t)}
          >
            {formatRatio(t.ratio)}
          </span>
        ) : null
      })}
    </div>
  )
}
