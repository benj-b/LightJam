import { useState } from 'react'
import type { Clip, Id, ParamId, RGB } from '@core/model/types'
import { EFFECTS } from '@core/effects/registry'
import { clipRect, dragClip, type ClipDragMode } from './geometry'
import { startDrag, useTimeline, type MenuEntry } from './context'
import {
  copySelection,
  duplicateClipAt,
  duplicateSelection,
  duplicateSelectionBy,
  fitsLane,
  pasteClipboard
} from './clipboard'
import { deleteSelection } from './actions'
import { dragGroup } from './groupDrag'
import { projectStore } from '../../store/projectStore'
import { uiStore, useUiStore } from '../../store/uiStore'
import { clipColor, clipColorKeys, COLOR_LABELS, sameColor } from '../colorKeys'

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

/**
 * « Copier / Coller la couleur » for each colour setting of a clip (« Copier : <réglage> »
 * when it has several). A paste is one `updateClip`, none when the colour is already there.
 */
function colorEntries(clip: Clip, clipboard: RGB | null): MenuEntry[] {
  const keys = clipColorKeys(clip)
  const name = (verb: string, key: string): string =>
    keys.length === 1 ? `${verb} la couleur` : `${verb} : ${COLOR_LABELS[key] ?? key}`
  const copy = keys.map((key): MenuEntry => ({
    label: name('Copier', key),
    onSelect: () => uiStore.getState().setColorClipboard(clipColor(clip, key))
  }))
  const paste = keys.map((key): MenuEntry => ({
    label: name('Coller', key),
    disabled: clipboard === null,
    onSelect: () => {
      const current = clipColor(clip, key)
      if (!clipboard || (current && sameColor(current, clipboard))) return
      projectStore
        .getState()
        .updateClip(clip.id, { params: { ...clip.params, [key]: { ...clipboard } } })
    }
  }))
  return keys.length === 0 ? [] : [...copy, ...paste, 'separator']
}

/** Below this width (px) a clip has no resize handles: its body always moves (zoom in to resize). */
const MIN_HANDLES_WIDTH = 12
/** Handle width (px) on a wide clip; narrower clips get a quarter of their width. */
const HANDLE_WIDTH = 6

/** Menu entry of the clips: to set, copy or delete the same effect everywhere on its row. */
export const SELECT_SAME = 'Sélectionner les mêmes effets de la rangée'

function selectSameEffect(clip: Clip, trackId: Id, param: ParamId): void {
  const track = projectStore.getState().project.program.tracks.find((t) => t.id === trackId)
  const clips = track?.lanes.find((l) => l.param === param)?.clips ?? []
  uiStore
    .getState()
    .select(
      clips.filter((c) => c.effectId === clip.effectId).map((c) => ({ kind: 'clip', id: c.id }))
    )
}

/** Where a dragged clip would land; `copy` when an Alt+drag leaves the original in place. */
interface Preview {
  start: number
  length: number
  copy: boolean
}

/**
 * A clip: drag to move (with the rest of the selection when it is part of it), Alt+drag to move
 * a copy, drag an edge to resize (snapped), click to select. Maj+drag draws the selection
 * rectangle, and so does a drag from an unselected clip with the « Sélection » tool (see
 * `useMarquee`). Right-click: copy, paste (right after the clip), duplicate, copy / paste its
 * colours, delete (the whole selection when the clip is part of it).
 */
export function ClipView({
  clip,
  trackId,
  param
}: {
  clip: Clip
  /** The lane the clip sits on: « Coller » pastes there when the copied clips fit it. */
  trackId: Id
  param: ParamId
}): React.JSX.Element | null {
  const { view, width, snap, openMenu } = useTimeline()
  const selected = useUiStore((s) => s.selection.some((k) => k.kind === 'clip' && k.id === clip.id))
  const [own, setPreview] = useState<Preview | null>(null)
  const group = useUiStore((s) => (selected ? s.timelineDrag : null))
  const preview: Preview | null = group
    ? { start: clip.start + group.shift, length: clip.length, copy: group.copy }
    : own

  // An Alt+drag draws the copy at the preview, and the original where it is.
  const shown = preview && !preview.copy ? preview : clip
  const { x, w } = clipRect(shown, view)
  const ghost = preview?.copy ? clipRect(preview, view) : null
  const ghostShown = ghost !== null && ghost.x <= width && ghost.x + ghost.w >= 0
  if ((x > width || x + w < 0) && !ghostShown) return null
  // Handles follow the stored clip, so a resize that shrinks it keeps the handle being dragged.
  const storedWidth = clipRect(clip, view).w
  const handleWidth = storedWidth < MIN_HANDLES_WIDTH ? 0 : Math.min(HANDLE_WIDTH, storedWidth / 4)

  const onPointerDown = (e: React.PointerEvent, mode: ClipDragMode): void => {
    if (e.button !== 0) return
    const item = { kind: 'clip' as const, id: clip.id }
    const additive = e.shiftKey || e.ctrlKey || e.metaKey
    if (!e.altKey && (e.shiftKey || (uiStore.getState().selectTool && !selected))) {
      // A click selects (Maj: adds the clip or takes it out); a drag is the rectangle's, drawn by
      // the tracks.
      startDrag(
        e,
        {
          move: () => {},
          end: (_dx, _dy, moved) => {
            if (moved) return
            if (additive) uiStore.getState().toggleSelected(item)
            else uiStore.getState().select([item])
          },
          cancel: () => {}
        },
        { capture: false }
      )
      return
    }
    e.stopPropagation()
    e.preventDefault()
    // Only a move duplicates: Alt on a resize handle is a plain resize.
    const copy = mode === 'move' && e.altKey
    const at = (dx: number): { start: number; length: number } =>
      dragClip(clip, mode, dx / view.zoom, snap)
    const together = mode === 'move' ? dragGroup(clip.id) : null
    const shiftAt = (dx: number): number => together?.limit(at(dx).start - clip.start) ?? 0
    const drop = (): void => {
      if (together) uiStore.getState().setTimelineDrag(null)
      setPreview(null)
    }
    startDrag(e, {
      move: (dx) => {
        if (together) uiStore.getState().setTimelineDrag({ shift: shiftAt(dx), copy, values: {} })
        else setPreview({ ...at(dx), copy })
      },
      end: (dx, _dy, moved) => {
        drop()
        if (!moved) {
          const ui = uiStore.getState()
          if (additive) ui.toggleSelected(item)
          else ui.select([item])
          return
        }
        if (together) {
          const shift = shiftAt(dx)
          if (!copy) projectStore.getState().shiftTimelineItems(together.ids, shift)
          else if (shift !== 0) duplicateSelectionBy(projectStore, uiStore, shift)
          return
        }
        const r = at(dx)
        if (copy) {
          if (r.start !== clip.start) duplicateClipAt(projectStore, uiStore, clip.id, r.start)
          return
        }
        if (r.start !== clip.start || r.length !== clip.length)
          projectStore.getState().updateClip(clip.id, r)
        if (!selected) uiStore.getState().select([item])
      },
      cancel: drop
    })
  }

  const onContextMenu = (e: React.MouseEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    const ui = uiStore.getState()
    // A clip already selected keeps the selection: copy and duplicate act on all of it.
    if (!selected) ui.select([{ kind: 'clip', id: clip.id }])
    openMenu(e, [
      { label: 'Copier', onSelect: () => copySelection(projectStore, uiStore) },
      {
        label: 'Coller',
        disabled: ui.timelineClipboard === null,
        // Right after the clip; on its lane when all that was copied fits there.
        onSelect: () => {
          const fits = fitsLane(uiStore.getState().timelineClipboard, param)
          const end = clip.start + clip.length
          pasteClipboard(projectStore, uiStore, end, fits ? { trackId, param } : undefined)
        }
      },
      { label: 'Dupliquer', onSelect: () => duplicateSelection(projectStore, uiStore) },
      { label: SELECT_SAME, onSelect: () => selectSameEffect(clip, trackId, param) },
      'separator',
      ...colorEntries(clip, ui.colorClipboard),
      {
        label: 'Supprimer',
        // The menu kept the selection the clip is part of: delete all of it, like Suppr.
        onSelect: () =>
          selected
            ? deleteSelection(projectStore, uiStore)
            : projectStore.getState().removeClip(clip.id)
      }
    ])
  }

  const background = clipBackground(clip)
  const label = EFFECTS[clip.effectId].label
  return (
    <>
      <div
        className="tl-clip"
        data-clip-id={clip.id}
        data-selected={selected}
        data-dragging={preview !== null && !preview.copy}
        title={label}
        style={{ left: x, width: Math.max(2, w), background }}
        onPointerDown={(e) => onPointerDown(e, 'move')}
        onDoubleClick={(e) => e.stopPropagation()}
        onContextMenu={onContextMenu}
      >
        <span className="tl-clip-label">{label}</span>
        {handleWidth > 0 && (
          <>
            <div
              className="tl-clip-handle tl-clip-handle-start"
              data-handle="start"
              style={{ width: handleWidth }}
              onPointerDown={(e) => onPointerDown(e, 'start')}
            />
            <div
              className="tl-clip-handle tl-clip-handle-end"
              data-handle="end"
              style={{ width: handleWidth }}
              onPointerDown={(e) => onPointerDown(e, 'end')}
            />
          </>
        )}
      </div>
      {ghost && (
        <div
          className="tl-clip tl-clip-ghost"
          data-dragging="true"
          aria-hidden="true"
          style={{
            left: ghost.x,
            width: Math.max(2, ghost.w),
            background,
            pointerEvents: 'none'
          }}
        >
          <span className="tl-clip-label">{label}</span>
        </div>
      )}
    </>
  )
}
