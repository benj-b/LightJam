interface Props {
  canSave: boolean
  onImport(): void
  onOpen(): void
  onSave(): void
}

export function FileBar({ canSave, onImport, onOpen, onSave }: Props): React.JSX.Element {
  return (
    <div className="file-bar">
      <button onClick={onImport}>Importer un morceau</button>
      <button onClick={onOpen}>Ouvrir…</button>
      <button onClick={onSave} disabled={!canSave}>
        Enregistrer
      </button>
    </div>
  )
}
