import { useState } from 'react'
import type { Keyframe, ParamId, ParamValue, RGB } from '@core/model/types'
import { beatToX } from './geometry'
import { startDrag, useTimeline } from './context'
import { dragGroup, raisedValues } from './groupDrag'
import { PARAM_RANGES } from './params'
import { copySelection, duplicateSelection } from './clipboard'
import { deleteSelection, SELECT_CURVE, selectKeyframes } from './actions'
import { projectStore } from '../../store/projectStore'
import { uiStore, useUiStore } from '../../store/uiStore'
import { sameColor } from '../colorKeys'

const PAD = 4
const CURVE_LABELS: [Keyframe['curve'], string][] = [
  ['linear', 'Linéaire'],
  ['step', 'Palier'],
  ['ease', 'Adouci'],
  ['end', 'Fin de la courbe']
]

function isRGB(v: ParamValue): v is RGB {
  return typeof v === 'object' && 'r' in v
}

interface Props {
  keyframes: Keyframe[]
  param: ParamId
  height: number
}

/** Keyframes of a lane: curve (numeric params) and draggable points. */
export function KeyframeLane({ keyframes, param, height }: Props): React.JSX.Element | null {
  const { view, width, snap, openMenu } = useTimeline()
  const selection = useUiStore((s) => s.selection)
  const [preview, setPreview] = useState<{ id: string; beat: number; value: ParamValue } | null>(
    null
  )
  const drag = useUiStore((s) => s.timelineDrag)
  const range = PARAM_RANGES[param]
  const isSelected = (k: Keyframe): boolean =>
    selection.some((s) => s.kind === 'keyframe' && s.id === k.id)

  if (keyframes.length === 0) return null

  const valueToY = (v: ParamValue): number => {
    if (!range || typeof v !== 'number') return height / 2
    const u = Math.min(1, Math.max(0, (v - range.min) / (range.max - range.min)))
    return PAD + (1 - u) * (height - 2 * PAD)
  }

  const shown = keyframes
    .map((k) => {
      if (drag && !drag.copy && isSelected(k))
        return { ...k, beat: k.beat + drag.shift, value: drag.values[k.id] ?? k.value }
      return preview?.id === k.id ? { ...k, beat: preview.beat, value: preview.value } : k
    })
    .sort((a, b) => a.beat - b.beat)

  // Curve: nothing before the first keyframe nor after an end one (the lane does not respond
  // there), held after the last.
  let d = ''
  if (range) {
    let pts: string[] = []
    const draw = (): void => {
      if (pts.length > 1) d += `M${pts.join('L')}`
      pts = []
    }
    shown.forEach((k, i) => {
      const x = beatToX(k.beat, view)
      const y = valueToY(k.value)
      pts.push(`${x.toFixed(1)} ${y.toFixed(1)}`)
      if (k.curve === 'end') {
        draw()
        return
      }
      const next = shown[i + 1]
      if (!next) return
      const nx = beatToX(next.beat, view)
      const ny = valueToY(next.value)
      if (k.curve === 'step') pts.push(`${nx.toFixed(1)} ${y.toFixed(1)}`)
      else if (k.curve === 'ease') {
        for (let s = 1; s < 12; s++) {
          const u = s / 12
          const e = u * u * (3 - 2 * u)
          pts.push(`${(x + (nx - x) * u).toFixed(1)} ${(y + (ny - y) * e).toFixed(1)}`)
        }
      }
    })
    const last = shown[shown.length - 1]
    if (last.curve !== 'end')
      pts.push(
        `${Math.max(width, beatToX(last.beat, view)).toFixed(1)} ${valueToY(last.value).toFixed(1)}`
      )
    draw()
  }

  /** Shift+click: the points from the last one chosen on this lane to `k`. */
  const selectUpTo = (k: Keyframe): void => {
    const last = uiStore
      .getState()
      .selection.findLast((s) => s.kind === 'keyframe' && keyframes.some((x) => x.id === s.id))
    const from = keyframes.find((x) => x.id === last?.id) ?? k
    const [a, b] = from.beat <= k.beat ? [from.beat, k.beat] : [k.beat, from.beat]
    selectKeyframes(
      uiStore,
      keyframes.filter((x) => x.beat >= a && x.beat <= b),
      true
    )
  }

  const onPointerDown = (e: React.PointerEvent, k: Keyframe): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const additive = e.ctrlKey || e.metaKey
    const upTo = e.shiftKey
    const at = (dx: number, dy: number): { beat: number; value: ParamValue } => {
      const beat = Math.max(0, snap(k.beat + dx / view.zoom))
      if (!range || typeof k.value !== 'number') return { beat, value: k.value }
      const value = k.value - (dy / (height - 2 * PAD)) * (range.max - range.min)
      return { beat, value: dy === 0 ? k.value : Math.min(range.max, Math.max(range.min, value)) }
    }
    // A point of the selection takes the rest along; the points of its curve go up or down too.
    const together = dragGroup(k.id)
    const curve = together ? keyframes.filter(isSelected) : []
    const groupAt = (dx: number, dy: number): { shift: number; values: Record<string, number> } => ({
      shift: together?.limit(at(dx, 0).beat - k.beat) ?? 0,
      values: range
        ? raisedValues(curve, (-dy / (height - 2 * PAD)) * (range.max - range.min), range)
        : {}
    })
    const drop = (): void => {
      if (together) uiStore.getState().setTimelineDrag(null)
      setPreview(null)
    }
    startDrag(e, {
      move: (dx, dy) => {
        if (together) uiStore.getState().setTimelineDrag({ ...groupAt(dx, dy), copy: false })
        else setPreview({ id: k.id, ...at(dx, dy) })
      },
      end: (dx, dy, moved) => {
        drop()
        if (!moved) {
          if (upTo) selectUpTo(k)
          else selectKeyframes(uiStore, [k], additive)
          return
        }
        if (together) {
          const { shift, values } = groupAt(dx, dy)
          projectStore.getState().shiftTimelineItems(together.ids, shift, values)
          return
        }
        const r = at(dx, dy)
        if (r.beat !== k.beat || r.value !== k.value)
          projectStore.getState().updateKeyframe(k.id, r)
        selectKeyframes(uiStore, [k])
      },
      cancel: drop
    })
  }

  return (
    <svg className="tl-kf" width={width} height={height} aria-hidden="true">
      {d && <path d={d} className="tl-kf-curve" />}
      {shown.map((k) => {
        const x = beatToX(k.beat, view)
        if (x < -8 || x > width + 8) return null
        const selected = isSelected(k)
        return (
          <circle
            key={k.id}
            className="tl-kf-point"
            data-keyframe-id={k.id}
            data-selected={selected}
            cx={x}
            cy={valueToY(k.value)}
            r={selected ? 5 : 4}
            style={
              isRGB(k.value)
                ? { fill: `rgb(${k.value.r * 255}, ${k.value.g * 255}, ${k.value.b * 255})` }
                : undefined
            }
            onPointerDown={(e) => onPointerDown(e, k)}
            onDoubleClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              const st = projectStore.getState()
              // A point already selected keeps the selection: the menu acts on all of it.
              if (!selected) selectKeyframes(uiStore, [k])
              const clipboard = uiStore.getState().colorClipboard
              const value = k.value
              // A colour keyframe: copy its colour, or paste one (one `updateKeyframe`).
              const colorItems = isRGB(value)
                ? [
                    'separator' as const,
                    {
                      label: 'Copier la couleur',
                      onSelect: () => uiStore.getState().setColorClipboard(value)
                    },
                    {
                      label: 'Coller la couleur',
                      disabled: clipboard === null,
                      onSelect: () => {
                        if (clipboard && !sameColor(value, clipboard))
                          st.updateKeyframe(k.id, { value: { ...clipboard } })
                      }
                    }
                  ]
                : []
              openMenu(e, [
                { label: 'Copier', onSelect: () => copySelection(projectStore, uiStore) },
                { label: 'Dupliquer', onSelect: () => duplicateSelection(projectStore, uiStore) },
                { label: SELECT_CURVE, onSelect: () => selectKeyframes(uiStore, keyframes) },
                'separator' as const,
                ...CURVE_LABELS.map(([curve, label]) => ({
                  label,
                  checked: k.curve === curve,
                  onSelect: () => {
                    if (k.curve !== curve) st.updateKeyframe(k.id, { curve })
                  }
                })),
                ...colorItems,
                'separator' as const,
                { label: 'Supprimer', onSelect: () => deleteSelection(projectStore, uiStore) }
              ])
            }}
          />
        )
      })}
    </svg>
  )
}
