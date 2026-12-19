import { useRef, useState } from 'react'
import type { Beat, Section } from '@core/model/types'
import { beatToX } from './geometry'
import { startDrag, useTimeline } from './context'
import { projectStore } from '../../store/projectStore'
import { uiStore, useUiStore } from '../../store/uiStore'

interface Props {
  sections: Section[]
}

/** Song sections: rename (double-click), move a boundary (drag), context menu. */
export function SectionsLane({ sections }: Props): React.JSX.Element {
  const { view, width, snap, beatAt, openMenu } = useTimeline()
  const selection = useUiStore((s) => s.selection)
  const [editing, setEditing] = useState<string | null>(null)
  /** Boundary being dragged: section id and its previewed start. */
  const [boundary, setBoundary] = useState<{ id: string; beat: Beat } | null>(null)

  const startOf = (s: Section): Beat => (boundary?.id === s.id ? boundary.beat : s.start)
  const endOf = (i: number): Beat => {
    const next = sections[i + 1]
    return next && boundary?.id === next.id ? boundary.beat : sections[i].end
  }

  const dragBoundary = (e: React.PointerEvent, s: Section, i: number): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const prev = sections[i - 1]
    // Same bounds as the store: each side keeps at least one beat.
    const clamp = (b: Beat): Beat => Math.min(Math.max(b, prev.start + 1), s.end - 1)
    const at = (dx: number): Beat => clamp(snap(s.start + dx / view.zoom))
    startDrag(e, {
      move: (dx) => setBoundary({ id: s.id, beat: at(dx) }),
      end: (dx, _dy, moved) => {
        setBoundary(null)
        if (moved) projectStore.getState().moveSectionBoundary(s.id, at(dx))
      },
      cancel: () => setBoundary(null)
    })
  }

  const menu = (e: React.MouseEvent, s: Section): void => {
    e.preventDefault()
    e.stopPropagation()
    const beat = snap(beatAt(e.clientX))
    const st = projectStore.getState()
    openMenu(e, [
      { label: 'Renommer', onSelect: () => setEditing(s.id) },
      {
        label: 'Couper ici',
        onSelect: () => st.splitSection(beat),
        disabled: beat <= s.start || beat >= s.end
      },
      { label: 'Supprimer', onSelect: () => st.removeSection(s.id), disabled: sections.length < 2 },
      'separator',
      {
        label: 'Section sans tempo',
        checked: s.free,
        onSelect: () => st.setSectionFree(s.id, !s.free)
      }
    ])
  }

  return (
    <div className="tl-sections">
      {sections.map((s, i) => {
        const start = startOf(s)
        const end = endOf(i)
        const x = beatToX(start, view)
        const w = (end - start) * view.zoom
        if (x > width || x + w < 0) return null
        const selected = selection.some((k) => k.kind === 'section' && k.id === s.id)
        return (
          <div
            key={s.id}
            className={`tl-section tl-section-${i % 6}${s.free ? ' tl-section-free' : ''}`}
            data-section-id={s.id}
            data-selected={selected}
            title={s.free ? `${s.name} (sans tempo)` : s.name}
            style={{ left: x, width: w }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              uiStore.getState().select([{ kind: 'section', id: s.id }], e.shiftKey || e.ctrlKey)
            }}
            onContextMenu={(e) => menu(e, s)}
          >
            {i > 0 && (
              <div
                className="tl-boundary"
                data-boundary={s.id}
                onPointerDown={(e) => dragBoundary(e, s, i)}
              />
            )}
            {editing === s.id ? (
              <SectionNameInput
                initial={s.name}
                onDone={(name) => {
                  setEditing(null)
                  if (name !== null && name.trim() && name.trim() !== s.name) {
                    projectStore.getState().renameSection(s.id, name.trim())
                  }
                }}
              />
            ) : (
              <span
                className="tl-section-name"
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  setEditing(s.id)
                }}
              >
                {s.name}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Inline name editor: Enter (or leaving the field) commits, Escape cancels (null). */
function SectionNameInput({
  initial,
  onDone
}: {
  initial: string
  onDone(name: string | null): void
}): React.JSX.Element {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const finish = (name: string | null): void => {
    if (done.current) return
    done.current = true
    onDone(name)
  }
  return (
    <input
      className="tl-section-input"
      autoFocus
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(value)
        else if (e.key === 'Escape') finish(null)
      }}
      onBlur={() => finish(value)}
    />
  )
}
