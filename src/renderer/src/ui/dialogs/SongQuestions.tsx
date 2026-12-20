import { useState } from 'react'
import type { GenreId, MoodId, RGB } from '@core/model/types'
import { MOODS } from '@core/analysis/mood'
import { GENRES, suggestedMainColor } from '@core/autoprog/genres'
import { readLastGenre, writeLastGenre } from '../lastGenre'
import { hexToRgb, rgbToHex } from '../panels/format'

export interface SongAnswers {
  kind: 'reprise' | 'compo'
  title: string
  artist: string | null
  mood: MoodId
  genre: GenreId
  /** `null`: the colour proposed for the genre and mood. */
  mainColor: RGB | null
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
  const [genre, setGenre] = useState<GenreId>(readLastGenre)
  // `null` until the user picks a colour: the field then follows the genre and the mood.
  const [chosen, setChosen] = useState<RGB | null>(null)
  const mainColor = chosen ?? suggestedMainColor(genre, mood)

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    writeLastGenre(genre)
    onDone({ kind, title, artist: kind === 'reprise' ? artist : null, mood, genre, mainColor: chosen })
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
      <label>
        Genre
        <select value={genre} onChange={(e) => setGenre(e.target.value as GenreId)}>
          {GENRES.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Couleur principale
        <input
          type="color"
          value={rgbToHex(mainColor)}
          onChange={(e) => setChosen(hexToRgb(e.target.value) ?? chosen)}
        />
      </label>
      <button type="button" onClick={onCancel}>
        Annuler
      </button>
      <button type="submit">Générer l&apos;éclairage</button>
    </form>
  )
}
