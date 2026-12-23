interface Props {
  name: string
  /** Milliseconds since 1970. */
  savedAt: number
  onResume(): void
  /** The copy stays, and is offered again at the next start. */
  onLater(): void
  onForget(): void
}

const WHEN = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit'
})

/** At the start, when LightJam stopped with unsaved work: take it back? */
export function ResumeWork({
  name,
  savedAt,
  onResume,
  onLater,
  onForget
}: Props): React.JSX.Element {
  return (
    <div className="pn-backdrop">
      <div
        className="pn-dialog resume-work"
        role="dialog"
        aria-modal="true"
        aria-label="Reprendre ton travail ?"
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.stopPropagation()
          onLater()
        }}
      >
        <strong>Reprendre ton travail ?</strong>
        <p>
          LightJam s&apos;est arrêté avant que tu enregistres «&nbsp;{name}&nbsp;». Une copie a été
          gardée le {WHEN.format(savedAt)}.
        </p>
        <div className="pn-dialog-buttons">
          <button type="button" className="pn-danger" onClick={onForget}>
            Supprimer la copie
          </button>
          <button type="button" onClick={onLater}>
            Plus tard
          </button>
          <button type="button" autoFocus onClick={onResume}>
            Reprendre
          </button>
        </div>
      </div>
    </div>
  )
}
