import { MOODS } from '@core/analysis/mood'
import { byStrength, MAX_MOODS } from '@core/autoprog/moods'
import type { MoodId, RGB } from '@core/model/types'
import { rgbToHex } from './panels/format'

interface Props {
  /** The main one first. */
  moods: MoodId[]
  onChange(moods: MoodId[]): void
  /** Colour of a chosen mood. */
  colorOf(mood: MoodId): RGB
  suggested?: MoodId
}

/** Where the moods go in the song; null for a single one. */
function shares(moods: MoodId[]): string | null {
  const names = byStrength(moods).map((m) => MOODS[m].label)
  if (names.length < 2) return null
  const last = `Refrains et breakdowns : ${names[names.length - 1]}`
  return names.length === 2
    ? `Couplets : ${names[0]}. ${last}. Le reste : selon l'énergie.`
    : `Couplets : ${names[0]}. Pré-refrains, ponts et solos : ${names[1]}. ${last}.`
}

/** Up to three moods, shared between the parts of the song. */
export function MoodPicker({ moods, onChange, colorOf, suggested }: Props): React.JSX.Element {
  const share = shares(moods)
  return (
    <fieldset className="mood-picker" aria-label="Ambiance">
      <p>Ambiance : une seule, ou jusqu&apos;à {MAX_MOODS} à mélanger.</p>
      {Object.values(MOODS).map(({ id, label }) => {
        const on = moods.includes(id)
        const alone = on && moods.length === 1
        const full = !on && moods.length >= MAX_MOODS
        return (
          <label
            key={id}
            title={
              alone
                ? "Il en faut au moins une : coche d'abord l'autre"
                : full
                  ? `${MAX_MOODS} au plus : décoches-en une`
                  : undefined
            }
          >
            <input
              type="checkbox"
              name="mood"
              checked={on}
              disabled={alone || full}
              // Clicked: the space bar goes on playing the song.
              onClick={(e) => e.detail > 0 && e.currentTarget.blur()}
              onChange={() => onChange(on ? moods.filter((m) => m !== id) : [...moods, id])}
            />
            {label}
            {on && <i className="mood-dot" style={{ background: rgbToHex(colorOf(id)) }} />}
            {id === suggested && <em> suggérée</em>}
          </label>
        )
      })}
      {share && <p>{share}</p>}
    </fieldset>
  )
}
