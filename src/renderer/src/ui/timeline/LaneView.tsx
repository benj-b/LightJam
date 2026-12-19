import type { Lane, ParamId, Track } from '@core/model/types'
import { EFFECTS } from '@core/effects/registry'
import { beatsPerBarAt } from '@core/time/beatGrid'
import { newId } from '@core/model/ids'
import { useTimeline, type MenuEntry } from './context'
import { ClipView } from './ClipView'
import { KeyframeLane } from './KeyframeLane'
import { evaluatedValue } from './params'
import { projectStore } from '../../store/projectStore'
import { uiStore } from '../../store/uiStore'

interface Props {
  track: Track
  param: ParamId
  lane: Lane | undefined
}

const EFFECT_LIST = Object.values(EFFECTS)

/**
 * One param lane of a track. Double-click on empty space: menu of compatible effects;
 * Alt+click: keyframe at the snapped beat with the current value.
 */
export function LaneView({ track, param, lane }: Props): React.JSX.Element {
  const { grid, snap, beatAt, laneHeight, openMenu } = useTimeline()

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.target !== e.currentTarget || e.button !== 0) return
    if (!e.altKey) {
      uiStore.getState().clearSelection()
      return
    }
    e.preventDefault()
    const beat = Math.max(0, snap(beatAt(e.clientX)))
    const st = projectStore.getState()
    const id = newId()
    st.addKeyframe(track.id, param, {
      id,
      beat,
      value: evaluatedValue(st.project, track, param, beat),
      curve: 'linear'
    })
    uiStore.getState().select([{ kind: 'keyframe', id }])
  }

  const onDoubleClick = (e: React.MouseEvent): void => {
    if (e.target !== e.currentTarget) return
    const start = Math.max(0, snap(beatAt(e.clientX)))
    const effects = EFFECT_LIST.filter((fx) => fx.param === param)
    const entries: MenuEntry[] = effects.map((fx) => ({
      label: fx.label,
      onSelect: () => {
        const id = newId()
        projectStore.getState().addClip(track.id, param, {
          id,
          effectId: fx.id,
          start,
          length: beatsPerBarAt(grid, start),
          params: structuredClone(fx.defaults)
        })
        uiStore.getState().select([{ kind: 'clip', id }])
      }
    }))
    if (entries.length === 0)
      entries.push({ label: 'Aucun effet pour ce paramètre', onSelect: () => {}, disabled: true })
    openMenu(e, entries)
  }

  return (
    <div
      className="tl-lane"
      data-lane={`${track.id}:${param}`}
      data-param={param}
      style={{ height: laneHeight }}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onContextMenu={(e) => e.preventDefault()}
    >
      {lane?.clips.map((c) => (
        <ClipView key={c.id} clip={c} />
      ))}
      {lane && <KeyframeLane keyframes={lane.keyframes} param={param} height={laneHeight} />}
    </div>
  )
}
