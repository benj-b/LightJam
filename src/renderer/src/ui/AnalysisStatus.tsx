interface Props {
  analyzing: boolean
  usedFallback: boolean
  error: string | null
  notice?: string | null
}

export function AnalysisStatus({ analyzing, usedFallback, error, notice }: Props): React.JSX.Element {
  return (
    <>
      {analyzing && <p role="status">Analyse du morceau…</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {usedFallback && (
        <p role="status">
          Tempo non détecté : grille à 120 BPM par défaut, ajuste-la dans la timeline.
        </p>
      )}
    </>
  )
}
