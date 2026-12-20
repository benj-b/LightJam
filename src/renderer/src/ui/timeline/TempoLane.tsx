import type { BeatGrid, TempoMarker } from '@core/model/types'
import { useState } from 'react'
import { beatToX } from './geometry'
import { startDrag, useTimeline, type MenuEntry } from './context'
import { formatRatio } from './tempoFix'
import { projectStore } from '../../store/projectStore'
import { bpmAt, snapBeat } from '@core/time/beatGrid'
import { uiStore, useUiStore } from '../../store/uiStore'
import { retrackInWorker } from '../../audio/analyzeInWorker'
import { deleteTempoMarkers, errorText } from './sectionTempo'

const MARKER_HINT = 'Glisser pour déplacer · double-clic pour modifier · Suppr pour effacer'

/** Meter changes and tempo markers; context menu to edit the grid. */
export function TempoLane({ grid }: { grid: BeatGrid }): React.JSX.Element {
  const { view, width, snap, beatAt, openMenu, openDialog } = useTimeline()
  const selection = useUiStore((s) => s.selection)
  const retracking = useUiStore((s) => s.retracking)
  /** Marker being dragged and its previewed position. */
  const [drag, setDrag] = useState<{ id: string; beat: number } | null>(null)

  const dragMarker = (e: React.PointerEvent, t: TempoMarker): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    if (retracking) return
    uiStore.getState().select([{ kind: 'tempoMarker', id: t.id }])
    e.preventDefault()
    const at = (dx: number): number => Math.max(0, snap(t.atBeat + dx / view.zoom))
    startDrag(e, {
      move: (dx) => setDrag({ id: t.id, beat: at(dx) }),
      end: (dx, _dy, moved) => {
        setDrag(null)
        if (moved) projectStore.getState().moveTempoMarker(t.id, at(dx))
      },
      cancel: () => setDrag(null)
    })
  }

  const removeMarker = (id: string): void => {
    deleteTempoMarkers([id], { store: projectStore, retrack: retrackInWorker }, uiStore).catch((e: unknown) =>
      openDialog({ kind: 'message', title: 'Marqueur de tempo', text: errorText(e) })
    )
  }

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
        onSelect: () => removeMarker(marker.id)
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
        const x = beatToX(drag?.id === t.id ? drag.beat : t.atBeat, view)
        return inView(x) ? (
          <span
            key={t.id}
            className="tl-tempo-marker"
            data-marker-id={t.id}
            data-selected={selection.some((k) => k.kind === 'tempoMarker' && k.id === t.id)}
            data-dragging={drag?.id === t.id}
            data-busy={retracking}
            style={{ left: x }}
            title={MARKER_HINT}
            onPointerDown={(e) => dragMarker(e, t)}
            onDoubleClick={(e) => {
              e.stopPropagation()
              if (!retracking) openDialog({ kind: 'marker', atBeat: t.atBeat, markerId: t.id })
            }}
            onContextMenu={(e) => menu(e, t)}
          >
            {t.kind === 'feel' && <span className="tl-tempo-ratio">{formatRatio(t.ratio)} </span>}
            {grid.beatTimes.length >= 2 ? `${Math.round(bpmAt(grid, t.atBeat))} BPM` : formatRatio(t.ratio)}
          </span>
        ) : null
      })}
      {retracking && (
        <span className="tl-tempo-status" role="status">
          Recalage…
        </span>
      )}
      <button
        type="button"
        className="tl-tool tl-tool-small tl-tempo-add"
        onClick={(e) => {
          e.stopPropagation()
          openDialog({ kind: 'marker', atBeat: Math.max(0, snap(uiStore.getState().playheadBeat)) })
        }}
      >
        + Changement de tempo
      </button>
    </div>
  )
}
