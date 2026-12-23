import type { GridShift } from '@core/time/shiftGrid'
import { useUiStore } from '../../store/uiStore'
import { moveGrid } from './moveGrid'

const STEPS: readonly { label: string; by(sign: 1 | -1): GridShift }[] = [
  { label: '1 temps', by: (sign) => ({ beats: sign }) },
  { label: '½ temps', by: (sign) => ({ beats: sign / 2 }) },
  { label: '10 ms', by: (sign) => ({ seconds: sign * 0.01 }) }
]

/**
 * Moves the grid over the sound. Not modal: the timeline shows each move, and the song can play
 * with the metronome meanwhile.
 */
export function GridShiftPanel({ onClose }: { onClose(): void }): React.JSX.Element {
  const retracking = useUiStore((s) => s.retracking)
  return (
    <div className="tl-dialog tl-shift" role="dialog" aria-label="Décaler la grille">
      <h3>Décaler la grille</h3>
      <p>Les mesures, les sections et les lumières bougent ensemble par rapport au son.</p>
      {STEPS.map(({ label, by }) => (
        <div key={label} className="tl-shift-row">
          <button
            type="button"
            aria-label={`${label} plus tôt`}
            disabled={retracking}
            onClick={() => moveGrid(by(-1))}
          >
            <span aria-hidden="true">◀ </span>
            Plus tôt
          </button>
          <span>{label}</span>
          <button
            type="button"
            aria-label={`${label} plus tard`}
            disabled={retracking}
            onClick={() => moveGrid(by(1))}
          >
            Plus tard
            <span aria-hidden="true"> ▶</span>
          </button>
        </div>
      ))}
      <div className="tl-dialog-buttons">
        <button type="button" onClick={onClose}>
          Fermer
        </button>
      </div>
    </div>
  )
}
