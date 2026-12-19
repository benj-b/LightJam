import type { Project, Track } from '@core/model/types'
import { useProjectStore, projectStore } from '../../store/projectStore'
import { uiStore, useUiStore } from '../../store/uiStore'
import { clipRect } from './geometry'
import { useTimeline } from './context'
import { LaneView } from './LaneView'
import { PARAM_LABELS, trackLabel, trackParams } from './params'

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
  const { laneHeight } = useTimeline()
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
        <div className="tl-head tl-track-head" onClick={select} title={label}>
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

/** Read-only overview of every clip of the track. */
function TrackSummary({ track }: { track: Track }): React.JSX.Element {
  const { view, width } = useTimeline()
  return (
    <>
      {track.lanes.flatMap((lane) =>
        lane.clips.map((c) => {
          const { x, w } = clipRect(c, view)
          if (x > width || x + w < 0) return null
          return (
            <div
              key={c.id}
              className={`tl-mini tl-mini-${lane.param}`}
              style={{ left: x, width: Math.max(1, w) }}
            />
          )
        })
      )}
    </>
  )
}
