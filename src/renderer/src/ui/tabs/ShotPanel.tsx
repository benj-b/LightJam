import type { Id, Section, Song } from '@core/model/types'
import { beatToSeconds } from '@core/time/beatGrid'
import { projectStore } from '../../store/projectStore'
import { keys } from '../platform'
import { formatClock } from './renderFormat'

/** The end of a part's shot which the mouse frames. */
export type FramingEnd = 'start' | 'end'

interface Props {
  song: Song
  /** The part chosen in the list. */
  selected: Section | null
  /** What the mouse frames now; null when the preview shows the film. */
  framing: FramingEnd | null
  disabled: boolean
  onFrame: (section: Section, end: FramingEnd) => void
}

function shotLabel({ shot }: Section): string {
  if (!shot) return 'Auto'
  return shot.to ? 'Mon plan, début → fin' : 'Mon plan, fixe'
}

/** « Mes plans »: the parts of the song with who films them, and what to do with the chosen one. */
export function ShotPanel({
  song,
  selected,
  framing,
  disabled,
  onFrame
}: Props): React.JSX.Element {
  const sections = [...song.sections].sort((a, b) => a.start - b.start)
  const setShots = projectStore.getState().setSectionShots
  const shot = selected?.shot
  const button = (label: string, enabled: boolean, onClick: () => void): React.JSX.Element => (
    <button type="button" className="pn-button" disabled={disabled || !enabled} onClick={onClick}>
      {label}
    </button>
  )
  const frameButton = (label: string, end: FramingEnd): React.JSX.Element => (
    <button
      type="button"
      className="pn-button"
      aria-pressed={framing === end}
      disabled={disabled || !selected}
      onClick={() => selected && onFrame(selected, end)}
    >
      {label}
    </button>
  )
  const all: Id[] = sections.map((s) => s.id)

  return (
    <div className="render-shots">
      <ul className="pn-list render-shot-list" aria-label="Plans par partie">
        {sections.map((s) => (
          <li key={s.id} className="pn-list-item">
            <button
              type="button"
              className="pn-list-main"
              aria-pressed={s.id === selected?.id}
              disabled={disabled}
              onClick={() => onFrame(s, 'start')}
            >
              <span className="render-shot-name">{s.name}</span>
              <span className="pn-dim">
                {formatClock(Math.max(0, beatToSeconds(song.grid, s.start)))}
              </span>
              <span className={s.shot ? 'render-shot-own' : 'pn-dim'}>{shotLabel(s)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="pn-hint">
        {framing
          ? keys(
              "Dans l'aperçu : glisser pour tourner, molette pour zoomer, Maj+glisser ou clic droit glissé pour décaler."
            )
          : "Choisir une partie pour la cadrer dans l'aperçu. Le « Réalisateur » filme les parties « Auto »."}
      </p>
      <div className="render-shot-actions">
        {frameButton('Cadrer le début', 'start')}
        {frameButton('Cadrer la fin', 'end')}
        {button('Enlever le mouvement', shot?.to !== undefined, () => {
          if (selected && shot) setShots([selected.id], { from: shot.from })
        })}
        {button('Remettre en auto', shot !== undefined, () => {
          if (selected) setShots([selected.id], null)
        })}
        {button('Même plan partout', shot !== undefined && all.length > 1, () => {
          if (shot) setShots(all, shot)
        })}
      </div>
    </div>
  )
}
