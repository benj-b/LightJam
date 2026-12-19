import { useState } from 'react'
import type { Clip, RGB } from '@core/model/types'
import { EFFECTS } from '@core/effects/registry'
import { clipRect, dragClip, type ClipDragMode } from './geometry'
import { startDrag, useTimeline } from './context'
import { projectStore } from '../../store/projectStore'
import { uiStore, useUiStore } from '../../store/uiStore'

function css(c: RGB): string {
  return `rgb(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)})`
}

function isRGB(v: unknown): v is RGB {
  return typeof v === 'object' && v !== null && 'r' in v
}

/** Colour clips show their colour(s); others use the param colour from the stylesheet. */
function clipBackground(clip: Clip): string | undefined {
  const p = clip.params
  if (isRGB(p.color)) return css(p.color)
  if (isRGB(p.from) && isRGB(p.to)) return `linear-gradient(90deg, ${css(p.from)}, ${css(p.to)})`
  return undefined
}

/** A clip: drag to move, drag an edge to resize (snapped), click to select. */
export function ClipView({ clip }: { clip: Clip }): React.JSX.Element | null {
  const { view, width, snap, openMenu } = useTimeline()
  const selected = useUiStore((s) => s.selection.some((k) => k.kind === 'clip' && k.id === clip.id))
  const [preview, setPreview] = useState<{ start: number; length: number } | null>(null)

  const shown = preview ?? clip
  const { x, w } = clipRect(shown, view)
  if (x > width || x + w < 0) return null

  const onPointerDown = (e: React.PointerEvent, mode: ClipDragMode): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const additive = e.shiftKey || e.ctrlKey || e.metaKey
    const at = (dx: number): { start: number; length: number } =>
      dragClip(clip, mode, dx / view.zoom, snap)
    startDrag(e, {
      move: (dx) => setPreview(at(dx)),
      end: (dx, _dy, moved) => {
        setPreview(null)
        if (!moved) {
          uiStore.getState().select([{ kind: 'clip', id: clip.id }], additive)
          return
        }
        const r = at(dx)
        if (r.start !== clip.start || r.length !== clip.length)
          projectStore.getState().updateClip(clip.id, r)
        if (!selected) uiStore.getState().select([{ kind: 'clip', id: clip.id }])
      },
      cancel: () => setPreview(null)
    })
  }

  const background = clipBackground(clip)
  return (
    <div
      className="tl-clip"
      data-clip-id={clip.id}
      data-selected={selected}
      data-dragging={preview !== null}
      title={EFFECTS[clip.effectId].label}
      style={{ left: x, width: Math.max(2, w), background }}
      onPointerDown={(e) => onPointerDown(e, 'move')}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        uiStore.getState().select([{ kind: 'clip', id: clip.id }])
        openMenu(e, [
          { label: 'Supprimer', onSelect: () => projectStore.getState().removeClip(clip.id) }
        ])
      }}
    >
      <span className="tl-clip-label">{EFFECTS[clip.effectId].label}</span>
      <div
        className="tl-clip-handle tl-clip-handle-start"
        data-handle="start"
        onPointerDown={(e) => onPointerDown(e, 'start')}
      />
      <div
        className="tl-clip-handle tl-clip-handle-end"
        data-handle="end"
        onPointerDown={(e) => onPointerDown(e, 'end')}
      />
    </div>
  )
}
