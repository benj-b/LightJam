import { useEffect, useRef } from 'react'
import { useStore } from 'zustand'
import type { Section, Song } from '@core/model/types'
import { barAt } from '@core/time/beatGrid'
import type { LiveState } from '@core/live/liveShow'
import type { LiveRunner, LiveView } from '../../live/liveRunner'
import type { LiveAction } from '../../live/switches'
import { formatDecimal } from '../../midi/midiMonitor'
import { useProjectStore } from '../../store/projectStore'
import { useUiStore } from '../../store/uiStore'
import { StageSlot } from './StageSlot'

const ACTIONS: readonly (readonly [LiveAction, string])[] = [
  ['depart', 'Départ'],
  ['recaler', 'Recaler']
]

/** The 3D stage, and what the band needs to read from afar. */
export function LiveConcert({ runner }: { runner: LiveRunner }): React.JSX.Element {
  const song = useProjectStore((s) => s.project.song)
  return (
    <div className="live-concert">
      <StageSlot showCameraButtons className="live-stage" />
      <section className="pn live-now" aria-label="Morceau en live">
        {song ? (
          <Now runner={runner} song={song} />
        ) : (
          <p className="live-empty">
            Importe un morceau ou ouvre un projet : ses lumières suivront ici le tempo de ton Quad
            Cortex.
          </p>
        )}
      </section>
      <aside className="pn live-side">
        <div className="pn-body">
          <Commands runner={runner} />
          <Switches runner={runner} />
        </div>
      </aside>
    </div>
  )
}

function comingNext(song: Song, sections: readonly Section[], s: LiveState): string {
  if (s.phase === 'pret') return `Départ : ${sections[s.section]?.name ?? 'début du morceau'}`
  if (s.phase === 'fini') return 'Départ pour recommencer'
  const here = sections[s.section]
  const next = sections[s.section + 1]
  if (here?.free && next) return `Ensuite : ${next.name}, à ton appui`
  if (!here) return ''
  // Bars left, the one being played included; the end may fall inside a bar.
  const end = barAt(song.grid, here.end - 1e-6).bar
  const bars = Math.max(1, end - barAt(song.grid, s.beat).bar + 1)
  const when = `dans ${bars} mesure${bars > 1 ? 's' : ''}`
  return next ? `Ensuite : ${next.name}, ${when}` : `Fin ${when}`
}

function tempoStatus({ show, device, signal, received }: LiveView): string {
  if (!show) return ''
  if (show.source === 'recu') return `Suit ${device}`
  if (show.source === 'ignore' && received !== null) {
    return `Tempo reçu ignoré : ${formatDecimal(received)} (prévu ${Math.round(show.planned)})`
  }
  const kept = show.source === 'garde' ? 'dernier tempo gardé' : 'tempo de la timeline'
  if (signal === 'absent') return `Pas de tempo reçu : ${kept}`
  if (signal === 'coupe') return `Signal coupé : ${kept}`
  return `Tempo reçu pas encore stable : ${kept}`
}

function Now({ runner, song }: { runner: LiveRunner; song: Song }): React.JSX.Element {
  // Each text only renders again when it changes, not at each frame.
  const title = useStore(runner.view, ({ show, sections }) =>
    !show || show.phase === 'pret'
      ? 'Prêt'
      : show.phase === 'fini'
        ? 'Fin'
        : (sections[show.section]?.name ?? song.title)
  )
  const next = useStore(runner.view, ({ show, sections }) =>
    show ? comingNext(song, sections, show) : ''
  )
  const bpm = useStore(runner.view, ({ show }) => (show ? Math.round(show.bpm) : null))
  const status = useStore(runner.view, tempoStatus)
  const source = useStore(runner.view, ({ show }) => show?.source)
  return (
    <>
      <div className="live-part">
        <span className="live-dim">{song.title}</span>
        <h2>{title}</h2>
        <p>{next}</p>
      </div>
      <div className="live-tempo" data-source={source}>
        <div>
          <span aria-label="Tempo suivi" role="img" className="live-tempo-value">
            {bpm}
          </span>{' '}
          BPM
        </div>
        <p>{status}</p>
      </div>
      <Strip runner={runner} />
    </>
  )
}

/** The whole song, its parts, and where it is. */
function Strip({ runner }: { runner: LiveRunner }): React.JSX.Element {
  const sections = useStore(runner.view, (v) => v.sections)
  const current = useStore(runner.view, (v) => v.show?.section ?? -1)
  const cursor = useRef<HTMLSpanElement>(null)
  const from = sections[0]?.start ?? 0
  const length = (sections[sections.length - 1]?.end ?? 0) - from

  useEffect(() => {
    const place = ({ show }: LiveView): void => {
      if (!cursor.current || !show || length <= 0) return
      const share = Math.min(1, Math.max(0, (show.beat - from) / length))
      cursor.current.style.left = `${share * 100}%`
    }
    place(runner.view.getState())
    return runner.view.subscribe(place)
  }, [runner, from, length])

  return (
    <div className="live-strip" aria-hidden="true">
      {sections.map((s, i) => (
        <span
          key={s.id}
          data-current={i === current}
          data-free={s.free}
          style={{ flexGrow: s.end - s.start }}
          title={s.name}
        >
          {s.name}
        </span>
      ))}
      <span ref={cursor} className="live-cursor" />
    </div>
  )
}

function Commands({ runner }: { runner: LiveRunner }): React.JSX.Element {
  const phase = useStore(runner.view, (v) => v.show?.phase)
  // Waiting at the end of the last part would lead nowhere: it just ends.
  const free = useStore(
    runner.view,
    ({ show, sections }) =>
      !!show && sections[show.section]?.free === true && show.section + 1 < sections.length
  )
  const retracking = useUiStore((s) => s.retracking)
  const target = useStore(runner.view, (v) => v.sections[v.show?.target ?? -1]?.name)
  const running = phase === 'joue' || phase === 'attend'
  return (
    <div className="live-commands">
      <button
        type="button"
        className="pn-button live-start"
        disabled={!phase || (running ? !free : retracking)}
        onClick={() => runner.start()}
      >
        {running && free ? 'Partie suivante' : 'Départ'} <kbd>Espace</kbd>
      </button>
      {retracking && !running && <p role="status">Calcul du tempo en cours : patiente un peu.</p>}
      <button
        type="button"
        className="pn-button"
        disabled={!running}
        onClick={() => runner.realign()}
      >
        Recaler{running && target ? ` sur ${target}` : ''} <kbd>Entrée</kbd>
      </button>
      <button
        type="button"
        className="pn-button"
        disabled={!running && phase !== 'fini'}
        onClick={() => runner.stop()}
      >
        Arrêter <kbd>Échap</kbd>
      </button>
    </div>
  )
}

function Switches({ runner }: { runner: LiveRunner }): React.JSX.Element {
  const switches = useStore(runner.view, (v) => v.switches)
  const learning = useStore(runner.view, (v) => v.learning)
  const running = useStore(
    runner.view,
    (v) => v.show?.phase === 'joue' || v.show?.phase === 'attend'
  )
  return (
    <>
      <h3 className="live-title">Footswitchs</h3>
      <p className="live-intro">
        Donne un message MIDI au footswitch dans «&nbsp;Preset MIDI Out&nbsp;» du Quad Cortex,
        clique sur Apprendre, puis appuie dessus. Un seul peut servir aux deux.
      </p>
      <ul className="live-devices">
        {ACTIONS.map(([action, label]) => (
          <li key={action} className="live-device">
            <div className="live-device-head">
              <strong>{label}</strong>
              <span>{learning === action ? '' : (switches[action]?.label ?? 'Aucun')}</span>
            </div>
            {learning === action ? (
              <div className="live-switch">
                <span role="status">Appuie sur le footswitch…</span>
                <button type="button" className="pn-button" onClick={() => runner.learn(null)}>
                  Annuler
                </button>
              </div>
            ) : (
              <div className="live-switch">
                <button
                  type="button"
                  className="pn-button"
                  aria-label={`Apprendre : ${label}`}
                  disabled={running}
                  onClick={() => runner.learn(action)}
                >
                  Apprendre
                </button>
                {switches[action] && (
                  <button
                    type="button"
                    className="pn-button"
                    aria-label={`Oublier : ${label}`}
                    disabled={running}
                    onClick={() => runner.forget(action)}
                  >
                    Oublier
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
