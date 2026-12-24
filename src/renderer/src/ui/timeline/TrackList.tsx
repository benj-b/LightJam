import { useMemo } from 'react'
import type { Project, Track } from '@core/model/types'
import { useProjectStore, projectStore } from '../../store/projectStore'
import { uiStore, useUiStore } from '../../store/uiStore'
import { clipRect } from './geometry'
import { deleteSelection } from './actions'
import { copySelection, duplicateSelection, pasteClipboard } from './clipboard'
import { useTimeline } from './context'
import { LaneView } from './LaneView'
import { hasMode, trackEntries } from './programLight'
import { PARAM_LABELS, summaryBlocks, trackLabel, trackParams } from './params'

/** Expandable tracks (group or fixture), one lane per param when expanded. */
export function TrackList(): React.JSX.Element {
  const project = useProjectStore((s) => s.project)
  const selection = useUiStore((s) => s.selection)
  const tracks = project.program.tracks

  if (tracks.length === 0) {
    return (
      <div className="tl-tracks-empty">
        Aucune piste : génère l&apos;éclairage ou ajoute des appareils.
      </div>
    )
  }

  return (
    <>
      {tracks.map((t) => (
        <TrackRows
          key={t.id}
          project={project}
          track={t}
          selected={selection.some((s) => s.kind === t.target.kind && s.id === t.target.id)}
        />
      ))}
    </>
  )
}

function TrackRows({
  project,
  track,
  selected
}: {
  project: Project
  track: Track
  selected: boolean
}): React.JSX.Element {
  const { laneHeight, openMenu } = useTimeline()
  const label = trackLabel(project, track)
  const params = trackParams(project, track)
  const select = (e: React.MouseEvent): void => {
    uiStore
      .getState()
      .select(
        [{ kind: track.target.kind, id: track.target.id }],
        e.shiftKey || e.ctrlKey || e.metaKey
      )
  }

  return (
    <div className="tl-track" data-track-id={track.id} data-selected={selected}>
      <div className="tl-row tl-track-row" style={{ height: laneHeight }}>
        <div
          className="tl-head tl-track-head"
          onClick={select}
          onContextMenu={(e) => {
            e.preventDefault()
            openMenu(e, trackEntries(project, track))
          }}
          title={label}
        >
          <button
            type="button"
            className="tl-expand"
            aria-label={track.expanded ? 'Replier la piste' : 'Déplier la piste'}
            aria-expanded={track.expanded}
            onClick={(e) => {
              e.stopPropagation()
              projectStore.getState().toggleTrackExpanded(track.id)
            }}
          >
            {track.expanded ? '▾' : '▸'}
          </button>
          <span className="tl-track-kind" aria-hidden="true">
            {track.target.kind === 'group' ? '◫' : '◦'}
          </span>
          <span className="tl-track-name">{label}</span>
          {hasMode(project, track) && (
            <button
              type="button"
              className="tl-mode"
              data-solo={track.solo === true}
              title={
                track.target.kind === 'group'
                  ? track.solo
                    ? 'Solo : éteintes quand leur ligne est vide. Clique pour suivre leurs groupes.'
                    : 'Groupe : elles suivent leurs groupes quand leur ligne est vide. Clique pour passer en solo.'
                  : track.solo
                    ? 'Solo : éteint quand sa ligne est vide. Clique pour suivre le groupe.'
                    : 'Groupe : suit le groupe quand sa ligne est vide. Clique pour passer en solo.'
              }
              onClick={(e) => {
                e.stopPropagation()
                projectStore.getState().setTrackSolo(track.id, !track.solo)
              }}
            >
              {track.solo ? 'Solo' : 'Groupe'}
            </button>
          )}
        </div>
        <div className="tl-content tl-track-summary">
          <TrackSummary track={track} />
        </div>
      </div>
      {track.expanded &&
        params.map((param) => (
          <div key={param} className="tl-row" style={{ height: laneHeight }}>
            <div className="tl-head tl-param-head">{PARAM_LABELS[param]}</div>
            <div className="tl-content">
              <LaneView
                track={track}
                param={param}
                lane={track.lanes.find((l) => l.param === param)}
              />
            </div>
          </div>
        ))}
    </div>
  )
}

/** Below this width a block shows no label. */
const MIN_LABEL_PX = 24

/**
 * Clips of the track on its header row. Collapsed: full-height labelled blocks (clicking
 * one selects its clips, right-click copies, duplicates or deletes the selection); expanded: a thin overview, the lanes below show the details.
 */
function TrackSummary({ track }: { track: Track }): React.JSX.Element {
  const { view, width, openMenu } = useTimeline()
  const selection = useUiStore((s) => s.selection)
  const drag = useUiStore((s) => s.timelineDrag)
  const blocks = useMemo(() => {
    if (!drag || drag.copy) return summaryBlocks(track)
    // Selected clips being dragged: shown where they are for now.
    const chosen = new Set(selection.filter((s) => s.kind === 'clip').map((s) => s.id))
    const lanes = track.lanes.map((l) => ({
      ...l,
      clips: l.clips.map((c) => (chosen.has(c.id) ? { ...c, start: c.start + drag.shift } : c))
    }))
    return summaryBlocks({ ...track, lanes })
  }, [track, drag, selection])
  return (
    <>
      {blocks.map((b) => {
        const { x, w } = clipRect(b, view)
        if (x > width || x + w < 0) return null
        const key = `${b.start}:${b.length}`
        if (track.expanded) {
          return (
            <div
              key={key}
              className={`tl-mini tl-mini-${b.params[0]}`}
              style={{ left: x, width: Math.max(1, w) }}
            />
          )
        }
        const isChosen = (id: string): boolean =>
          selection.some((s) => s.kind === 'clip' && s.id === id)
        const selected = b.clipIds.some(isChosen)
        const clips = b.clipIds.map((id) => ({ kind: 'clip' as const, id }))
        return (
          <div
            key={key}
            className={`tl-block tl-block-${b.params[0]}`}
            data-block={key}
            data-selected={selected}
            title={b.label}
            style={{ left: x, width: Math.max(2, w) }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              uiStore.getState().select(clips, e.shiftKey || e.ctrlKey || e.metaKey)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              // A block already selected keeps the selection: the menu acts on all of it.
              if (!b.clipIds.every(isChosen)) uiStore.getState().select(clips)
              openMenu(e, [
                { label: 'Copier', onSelect: () => copySelection(projectStore, uiStore) },
                {
                  label: 'Coller',
                  disabled: uiStore.getState().timelineClipboard === null,
                  onSelect: () => pasteClipboard(projectStore, uiStore, b.start + b.length)
                },
                { label: 'Dupliquer', onSelect: () => duplicateSelection(projectStore, uiStore) },
                'separator',
                { label: 'Supprimer', onSelect: () => deleteSelection(projectStore, uiStore) }
              ])
            }}
          >
            {w >= MIN_LABEL_PX && <span className="tl-block-label">{b.label}</span>}
          </div>
        )
      })}
    </>
  )
}
