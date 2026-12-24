import { useEffect, useRef, useState } from 'react'
import type { Beat, BeatGrid, Section } from '@core/model/types'
import { namesFromKinds } from '@core/model/sectionNames'
import { barAt, barStartBeat, beatsPerBarAt } from '@core/time/beatGrid'
import { beatToX } from './geometry'
import { copySectionLighting, pasteOnSection } from './clipboard'
import { startDrag, useTimeline, type NewSectionSpec } from './context'
import {
  othersToColor,
  sameColorLabel,
  SECTION_SWATCHES,
  sectionColor,
  textOn
} from './sectionColors'
import { addSectionWithTempo, errorText } from './sectionTempo'
import { retrackInWorker } from '../../audio/analyzeInWorker'
import { rgbToHex } from '../panels/format'
import { projectStore } from '../../store/projectStore'
import { uiStore, useUiStore } from '../../store/uiStore'

interface Props {
  sections: Section[]
  /** Height of the lane row. */
  height: number
}

const PLACING_HINT = 'Clique pour poser la section · Échap pour annuler'
const TOO_SHORT = 'Pas assez de place ici : une section dure au moins 1 mesure.'

/** Range of a new section of `bars` bars placed at `beat`: from the bar under it, clamped to the song end. */
function placedRange(
  grid: BeatGrid,
  beat: Beat,
  bars: number,
  songEnd: Beat
): { start: Beat; end: Beat } {
  const bar = barAt(grid, Math.max(0, beat)).bar
  return { start: barStartBeat(grid, bar), end: Math.min(songEnd, barStartBeat(grid, bar + bars)) }
}

/**
 * Song sections: rename (double-click), move a boundary (drag), context menu, and « + Section »:
 * a dialog, then a ghost aligned on bars follows the pointer; a click places it, Escape cancels.
 */
export function SectionsLane({ sections, height }: Props): React.JSX.Element {
  const { view, width, grid, snap, beatAt, openMenu, openDialog } = useTimeline()
  const selection = useUiStore((s) => s.selection)
  const retracking = useUiStore((s) => s.retracking)
  const [editing, setEditing] = useState<string | null>(null)
  /** Boundary being dragged: section id and its previewed start. */
  const [boundary, setBoundary] = useState<{ id: string; beat: Beat } | null>(null)
  /** New section being placed, and the beat under the pointer. */
  const [placing, setPlacing] = useState<NewSectionSpec | null>(null)
  const [ghostBeat, setGhostBeat] = useState<Beat | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const songEnd = sections.length > 0 ? sections[sections.length - 1].end : 0

  const stopPlacing = (): void => {
    setPlacing(null)
    setGhostBeat(null)
  }

  useEffect(() => {
    if (!placing) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setPlacing(null)
      setGhostBeat(null)
      setStatus(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [placing])

  // The refusal is a passing message.
  useEffect(() => {
    if (status !== TOO_SHORT) return
    const t = setTimeout(() => setStatus(null), 4000)
    return () => clearTimeout(t)
  }, [status])

  const openNewSection = (): void => {
    openDialog({
      kind: 'newSection',
      onPlace: (spec) => {
        setPlacing(spec)
        setStatus(PLACING_HINT)
      }
    })
  }

  const place = (spec: NewSectionSpec, beat: Beat): void => {
    stopPlacing()
    const { start, end } = placedRange(grid, beat, spec.bars, songEnd)
    if (end - start < beatsPerBarAt(grid, start) - 1e-6) {
      setStatus(TOO_SHORT)
      return
    }
    setStatus(null)
    uiStore.getState().setRetracking(true)
    // Let the status paint before the audio is decoded on this thread (when the range is re-tracked).
    setTimeout(() => {
      addSectionWithTempo(start, end, spec.kind, spec.bpm, {
        store: projectStore,
        retrack: retrackInWorker
      })
        .then((id) => uiStore.getState().select([{ kind: 'section', id }]))
        .catch((e: unknown) =>
          openDialog({ kind: 'message', title: 'Nouvelle section', text: errorText(e) })
        )
        .finally(() => uiStore.getState().setRetracking(false))
    }, 0)
  }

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
    const names = namesFromKinds(sections)
    const color = sectionColor(s, sections.indexOf(s))
    const others = othersToColor(sections, s)
    openMenu(e, [
      { label: 'Renommer', onSelect: () => setEditing(s.id) },
      {
        label: "Renommer tout d'après les types",
        disabled: sections.every((x, i) => x.name === names[i]),
        onSelect: () => st.nameSectionsFromKinds()
      },
      {
        label: 'Couper ici',
        onSelect: () => st.splitSection(beat),
        disabled: beat <= s.start || beat >= s.end
      },
      { label: 'Supprimer', onSelect: () => st.removeSection(s.id), disabled: sections.length < 2 },
      'separator',
      {
        label: 'Couleur de la section',
        swatches: SECTION_SWATCHES,
        current: color,
        onPick: (rgb) => st.setSectionColor([s.id], rgb)
      },
      {
        label: sameColorLabel(s),
        disabled: others.length === 0,
        onSelect: () =>
          st.setSectionColor(
            [s, ...others].map((x) => x.id),
            color
          )
      },
      {
        label: 'Couleur automatique',
        checked: !s.color,
        onSelect: () => st.setSectionColor([s.id], null)
      },
      'separator',
      {
        label: "Copier l'éclairage",
        onSelect: () => copySectionLighting(projectStore, uiStore, s.id)
      },
      {
        label: "Remplacer par l'éclairage copié",
        disabled: !uiStore.getState().timelineClipboard?.part,
        onSelect: () => pasteOnSection(projectStore, uiStore, s.id)
      },
      'separator',
      {
        label: 'Section sans tempo',
        checked: s.free,
        onSelect: () => st.setSectionFree(s.id, !s.free)
      }
    ])
  }

  const ghost =
    placing && ghostBeat !== null ? placedRange(grid, ghostBeat, placing.bars, songEnd) : null

  return (
    <div className="tl-row tl-top" style={{ height }}>
      <div className="tl-head">
        Sections
        <button
          type="button"
          className="tl-tool tl-tool-small"
          title="Ajouter une section d'un type donné, avec un éclairage proposé"
          disabled={retracking}
          onClick={openNewSection}
        >
          + Section
        </button>
      </div>
      <div className="tl-content">
        <div
          className="tl-sections"
          data-placing={placing !== null}
          onPointerMove={placing ? (e) => setGhostBeat(beatAt(e.clientX)) : undefined}
          onPointerDownCapture={
            placing
              ? (e) => {
                  if (e.button !== 0) return
                  e.stopPropagation()
                  e.preventDefault()
                  place(placing, beatAt(e.clientX))
                }
              : undefined
          }
        >
          {sections.map((s, i) => {
            const start = startOf(s)
            const end = endOf(i)
            const x = beatToX(start, view)
            const w = (end - start) * view.zoom
            if (x > width || x + w < 0) return null
            const selected = selection.some((k) => k.kind === 'section' && k.id === s.id)
            const color = sectionColor(s, i)
            return (
              <div
                key={s.id}
                className={`tl-section${s.free ? ' tl-section-free' : ''}`}
                data-section-id={s.id}
                data-selected={selected}
                title={s.free ? `${s.name} (sans tempo)` : s.name}
                style={{
                  left: x,
                  width: w,
                  backgroundColor: rgbToHex(color),
                  color: textOn(color)
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  uiStore
                    .getState()
                    .select([{ kind: 'section', id: s.id }], e.shiftKey || e.ctrlKey || e.metaKey)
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
          {ghost && ghost.end > ghost.start && (
            <div
              className="tl-section tl-section-ghost"
              aria-hidden="true"
              style={{
                left: beatToX(ghost.start, view),
                width: (ghost.end - ghost.start) * view.zoom
              }}
            />
          )}
        </div>
        {status && (
          <span className="tl-section-status" role="status">
            {status}
          </span>
        )}
      </div>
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
