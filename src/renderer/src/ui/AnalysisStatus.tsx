interface Props {
  analyzing: boolean
  usedFallback: boolean
  error: string | null
}

export function AnalysisStatus({ analyzing, usedFallback, error }: Props): React.JSX.Element {
  return (
    <>
      {analyzing && <p role="status">Analyse du morceau…</p>}
      {error && <p role="alert">{error}</p>}
      {usedFallback && (
        <p role="status">
          Tempo non détecté : grille à 120 BPM par défaut, ajuste-la dans la timeline.
        </p>
      )}
    </>
  )
}
