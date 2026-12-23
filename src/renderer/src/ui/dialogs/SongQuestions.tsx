import { useState } from 'react'
import { sameTrim, type AudioTrim } from '@core/analysis/trim'
import type { WholeSound } from '../../audio/importSong'
import type { AudioData } from '../../store/projectStore'
import type { GenreId, MoodId, RGB } from '@core/model/types'
import { MOODS } from '@core/analysis/mood'
import { GENRES, suggestedMainColor } from '@core/autoprog/genres'
import { readLastGenre, writeLastGenre } from '../lastGenre'
import { hexToRgb, rgbToHex } from '../panels/format'
import { TrimEditor } from './TrimEditor'

export interface SongAnswers {
  kind: 'reprise' | 'compo'
  title: string
  artist: string | null
  mood: MoodId
  genre: GenreId
  /** `null`: the colour proposed for the genre and mood. */
  mainColor: RGB | null
  /** One of `tempos`. */
  bpm: number
  /** What is kept of the audio file; null = all of it. */
  trim: AudioTrim | null
}

interface Props {
  suggestedMood: MoodId
  defaultTitle: string
  /** The most likely tempo, chosen at first. */
  bpm: number
  /** The tempos the song may be felt at (none when no tempo was found). */
  tempos: number[]
  /** Its `trim` is the one proposed. */
  audio: AudioData
  sound: WholeSound
  /** May take a while, for another tempo or other blanks; a failure is shown and the answers stay. */
  onDone(r: SongAnswers): void | Promise<void>
  /** Aborts the import: the project is left untouched. */
  onCancel(): void
}

export function SongQuestions({
  suggestedMood,
  defaultTitle,
  bpm: likelyBpm,
  tempos,
  audio,
  sound,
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
  const [bpm, setBpm] = useState(likelyBpm)
  const found = audio.trim ?? null
  const [trim, setTrim] = useState(found)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mainColor = chosen ?? suggestedMainColor(genre, mood)

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (waiting) return
    writeLastGenre(genre)
    setError(null)
    setWaiting(true)
    try {
      await onDone({
        kind,
        title,
        artist: kind === 'reprise' ? artist : null,
        mood,
        genre,
        mainColor: chosen,
        bpm,
        trim
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'analyse")
    } finally {
      setWaiting(false)
    }
  }

  return (
    <form
      className="dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Le morceau"
      onSubmit={(e) => void submit(e)}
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
      <TrimEditor sound={sound} bytes={audio.bytes} found={found} trim={trim} onChange={setTrim} />
      {tempos.length === 1 && <p>Tempo trouvé : {Math.round(tempos[0])} BPM</p>}
      {tempos.length > 1 && (
        <fieldset className="dialog-tempo" aria-label="Tempo">
          {tempos.map((t) => (
            <label key={t}>
              <input type="radio" name="bpm" checked={bpm === t} onChange={() => setBpm(t)} />
              {Math.round(t)} BPM
              {t === likelyBpm && <em> suggéré</em>}
            </label>
          ))}
          <p>Tempo : choisis celui que tu tapes du pied.</p>
        </fieldset>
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
      <button type="submit" disabled={waiting}>
        Générer l&apos;éclairage
      </button>
      {waiting && (
        <p role="status">
          {sameTrim(trim, found)
            ? `Recalcul des temps à ${Math.round(bpm)} BPM…`
            : 'Analyse du morceau raccourci…'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
