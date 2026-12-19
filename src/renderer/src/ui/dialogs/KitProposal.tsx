import { useState } from 'react'
import type { KitLevel } from '@core/fixtures/kits'

export const KIT_LABELS: Record<KitLevel, string> = {
  debutant: 'Débutant',
  intermediaire: 'Intermédiaire',
  pro: 'Pro'
}

interface Props {
  suggested: KitLevel
  onChoose(level: KitLevel): void
}

export function KitProposal({ suggested, onChoose }: Props): React.JSX.Element {
  const [choosing, setChoosing] = useState(false)
  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label="Kit d'éclairage">
      <p>
        Aucun appareil sur scène. Je te propose le kit <em>{KIT_LABELS[suggested]}</em> adapté à ce
        lieu.
      </p>
      <button onClick={() => onChoose(suggested)}>Utiliser ce kit</button>
      <button onClick={() => setChoosing(true)}>Choisir un autre kit</button>
      {choosing &&
        (Object.keys(KIT_LABELS) as KitLevel[]).map((level) => (
          <button key={level} onClick={() => onChoose(level)}>
            {KIT_LABELS[level]}
          </button>
        ))}
    </div>
  )
}
