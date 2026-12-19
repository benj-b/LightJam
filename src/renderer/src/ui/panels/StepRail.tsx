import { useState } from 'react'
import type { Project } from '@core/model/types'
import { useProjectStore } from '../../store/projectStore'
import { ConfirmDialog } from './fields'
import type { LibraryTab } from './Library'
import './panels.css'

type StepId = 'scene' | 'groupe' | 'lumieres' | 'morceau' | 'programmation' | 'rendu' | 'live'

interface Step {
  id: StepId
  label: string
  done(p: Project): boolean
  /** Phase 1: not available yet. */
  soon?: boolean
}

const STEPS: Step[] = [
  { id: 'scene', label: 'Scène', done: () => true },
  { id: 'groupe', label: 'Groupe', done: (p) => p.members.length > 0 },
  { id: 'lumieres', label: 'Lumières', done: (p) => p.fixtures.length > 0 },
  { id: 'morceau', label: 'Morceau', done: (p) => p.song !== null },
  {
    id: 'programmation',
    label: 'Programmation',
    done: (p) => p.program.tracks.some((t) => t.lanes.some((l) => l.clips.length > 0))
  },
  { id: 'rendu', label: 'Rendu', done: () => false, soon: true },
  { id: 'live', label: 'Live', done: () => false, soon: true }
]

const LIBRARY_TAB: Partial<Record<StepId, LibraryTab>> = {
  scene: 'lieu',
  groupe: 'groupe',
  lumieres: 'appareils'
}

interface Props {
  onOpenLibrary(tab: LibraryTab): void
  /** Starts the audio import (file picker). */
  onImportSong(): void
  /** Brings the timeline into view. */
  onShowProgram(): void
  /** Vertical list (default) or a row of chips. */
  layout?: 'column' | 'row'
}

/** The steps of a show, ticked as the project fills up. */
export function StepRail({
  onOpenLibrary,
  onImportSong,
  onShowProgram,
  layout = 'column'
}: Props): React.JSX.Element {
  const project = useProjectStore((s) => s.project)
  const [confirmReplace, setConfirmReplace] = useState(false)

  const open = (id: StepId): void => {
    const tab = LIBRARY_TAB[id]
    if (tab) onOpenLibrary(tab)
    else if (id === 'morceau') {
      if (project.song) setConfirmReplace(true)
      else onImportSong()
    } else if (id === 'programmation') onShowProgram()
  }

  return (
    <nav className={`pn pn-steps${layout === 'row' ? ' pn-steps-row' : ''}`} aria-label="Étapes">
      <ol>
        {STEPS.map((step, i) => {
          const done = step.done(project)
          return (
            <li key={step.id}>
              <button
                type="button"
                className="pn-step"
                data-step={step.id}
                data-done={done}
                disabled={step.soon}
                title={step.soon ? 'Bientôt disponible' : done ? 'Étape faite' : undefined}
                onClick={() => open(step.id)}
              >
                <span className="pn-step-mark" aria-hidden="true">
                  {done ? '✓' : i + 1}
                </span>
                <span>{step.label}</span>
              </button>
            </li>
          )
        })}
      </ol>
      {confirmReplace && (
        <ConfirmDialog
          message="Remplacer le morceau actuel ?"
          confirmLabel="Remplacer"
          onCancel={() => setConfirmReplace(false)}
          onConfirm={() => {
            setConfirmReplace(false)
            onImportSong()
          }}
        />
      )}
    </nav>
  )
}
