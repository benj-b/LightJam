import type { Beat, EffectId, Lane, ParamId, Track } from '@core/model/types'
import { EFFECTS } from '@core/effects/registry'
import { beatsPerBarAt } from '@core/time/beatGrid'
import { newId } from '@core/model/ids'
import { useTimeline, type MenuEntry } from './context'
import { ClipView } from './ClipView'
import { pasteClips } from './clipboard'
import { KeyframeLane } from './KeyframeLane'
import { evaluatedValue } from './params'
import { projectStore } from '../../store/projectStore'
import { uiStore } from '../../store/uiStore'
import { effectDragMatches, readEffectDrop } from '../effectDrag'

interface Props {
  track: Track
  param: ParamId
  lane: Lane | undefined
}

const EFFECT_LIST = Object.values(EFFECTS)

/**
 * One param lane of a track. Double-click on empty space: menu of compatible effects;
 * Alt+click: keyframe at the snapped beat with the current value. An effect dragged from the
 * library drops here as a one-bar clip, only when it drives this lane's param. Right-click on
 * empty space: « Coller ici » pastes the copied clips on this lane, at the snapped beat.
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

  /** One-bar clip of `effectId` with its default settings (one undo step), then selected. */
  const addEffectClip = (effectId: EffectId, start: Beat): void => {
    const id = newId()
    projectStore.getState().addClip(track.id, param, {
      id,
      effectId,
      start,
      length: beatsPerBarAt(grid, start),
      params: structuredClone(EFFECTS[effectId].defaults)
    })
    uiStore.getState().select([{ kind: 'clip', id }])
  }

  const onDoubleClick = (e: React.MouseEvent): void => {
    if (e.target !== e.currentTarget) return
    const start = Math.max(0, snap(beatAt(e.clientX)))
    const effects = EFFECT_LIST.filter((fx) => fx.param === param)
    const entries: MenuEntry[] = effects.map((fx) => ({
      label: fx.label,
      onSelect: () => addEffectClip(fx.id, start)
    }))
    if (entries.length === 0)
      entries.push({ label: 'Aucun effet pour ce paramètre', onSelect: () => {}, disabled: true })
    openMenu(e, entries)
  }

  const onContextMenu = (e: React.MouseEvent): void => {
    e.preventDefault()
    if (e.target !== e.currentTarget) return
    const at = snap(beatAt(e.clientX))
    const clipboard = uiStore.getState().clipClipboard
    const fits = clipboard.length > 0 && clipboard.every((c) => c.param === param)
    openMenu(e, [
      {
        label: 'Coller ici',
        disabled: !fits,
        onSelect: () => pasteClips(projectStore, uiStore, at, { trackId: track.id, param })
      }
    ])
  }

  const onDragOver = (e: React.DragEvent): void => {
    if (!effectDragMatches(e.dataTransfer, param)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const onDrop = (e: React.DragEvent): void => {
    const effectId = readEffectDrop(e.dataTransfer, param)
    if (!effectId) return
    e.preventDefault()
    addEffectClip(effectId, Math.max(0, snap(beatAt(e.clientX))))
  }

  return (
    <div
      className="tl-lane"
      data-lane={`${track.id}:${param}`}
      data-param={param}
      style={{ height: laneHeight }}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onContextMenu={onContextMenu}
    >
      {lane?.clips.map((c) => (
        <ClipView key={c.id} clip={c} trackId={track.id} param={param} />
      ))}
      {lane && <KeyframeLane keyframes={lane.keyframes} param={param} height={laneHeight} />}
    </div>
  )
}
