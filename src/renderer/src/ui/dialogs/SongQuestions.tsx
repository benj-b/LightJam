import { useState } from 'react'
import type { MoodId } from '@core/model/types'
import { MOODS } from '@core/analysis/mood'

export interface SongAnswers {
  kind: 'reprise' | 'compo'
  title: string
  artist: string | null
  mood: MoodId
}

interface Props {
  suggestedMood: MoodId
  defaultTitle: string
  onDone(r: SongAnswers): void
  /** Aborts the import: the project is left untouched. */
  onCancel(): void
}

export function SongQuestions({
  suggestedMood,
  defaultTitle,
  onDone,
  onCancel
}: Props): React.JSX.Element {
  const [kind, setKind] = useState<'reprise' | 'compo'>('reprise')
  const [title, setTitle] = useState(defaultTitle)
  const [artist, setArtist] = useState('')
  const [mood, setMood] = useState<MoodId>(suggestedMood)

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    onDone({ kind, title, artist: kind === 'reprise' ? artist : null, mood })
  }

  return (
    <form
      className="dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Le morceau"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      <fieldset>
        <label>
          <input type="radio" name="kind" checked={kind === 'reprise'} onChange={() => setKind('reprise')} />
          Reprise
        </label>
        <label>
          <input type="radio" name="kind" checked={kind === 'compo'} onChange={() => setKind('compo')} />
          Compo
        </label>
      </fieldset>
      <label>
        Titre
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      {kind === 'reprise' && (
        <label>
          Artiste original
          <input value={artist} onChange={(e) => setArtist(e.target.value)} />
        </label>
      )}
      <fieldset>
        {Object.values(MOODS).map((m) => (
          <label key={m.id}>
            <input
              type="radio"
              name="mood"
              checked={mood === m.id}
              onChange={() => setMood(m.id)}
            />
            {m.label}
            {m.id === suggestedMood && <em> suggérée</em>}
          </label>
        ))}
      </fieldset>
      <button type="button" onClick={onCancel}>
        Annuler
      </button>
      <button type="submit">Générer l&apos;éclairage</button>
    </form>
  )
}
