import { memo, useEffect, useRef, useState } from 'react'
import {
  formatDecimal,
  getMidiMonitor,
  type DeviceState,
  type LogLine,
  type MidiMonitor,
  type MidiSnapshot
} from '../../midi/midiMonitor'
import '../panels/panels.css'
import './live.css'

/** The screen reads the monitor this often: messages come far too fast to render each one. */
const REFRESH_MS = 100
/** How long « Relevé copié » stays. */
const COPIED_MS = 3000

/** What to try, in order. The names in capitals are those on the Quad Cortex screen. */
const STEPS = [
  'Branche le Quad Cortex en USB et allume-le.',
  'Dans ses réglages MIDI : MIDI OVER USB activé, MIDI CLOCK OUT sur USB, MIDI THRU coupé.',
  "Passe son tempo en mode GLOBAL, puis tape un tempo au pied : il doit s'afficher ici.",
  'Tape un autre tempo : il doit changer ici aussi. Change ensuite de preset : il ne doit pas bouger.',
  'Appuie sur les footswitches à qui tu as donné un message MIDI.',
  'Copie le relevé et colle-le dans notre conversation.'
]

/**
 * The « Live » tab. For now it only shows what MIDI devices send (nothing reacts to it), to
 * learn how the user's floor unit behaves before the show follows it.
 */
export function LiveTab({
  monitor = getMidiMonitor()
}: {
  monitor?: MidiMonitor
}): React.JSX.Element {
  const [state, setState] = useState<MidiSnapshot>(() => monitor.snapshot(performance.now()))
  const [note, setNote] = useState<string | null>(null)
  const noteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    const show = (): void => setState(monitor.snapshot(performance.now()))
    void monitor.start().then(show)
    const timer = setInterval(show, REFRESH_MS)
    return () => {
      clearInterval(timer)
      monitor.stop()
    }
  }, [monitor])
  useEffect(() => () => clearTimeout(noteTimer.current), [])

  const copy = async (): Promise<void> => {
    let text = 'Relevé copié'
    try {
      await navigator.clipboard.writeText(monitor.report(performance.now()))
    } catch {
      text = 'Copie impossible'
    }
    setNote(text)
    clearTimeout(noteTimer.current)
    noteTimer.current = setTimeout(() => setNote(null), COPIED_MS)
  }

  return (
    <div className="live-tab">
      <section className="pn live-panel" aria-label="Test MIDI">
        <div className="pn-body">
          <h2 className="live-title">Test MIDI</h2>
          <p className="live-intro">
            Cet écran montre ce que ton Quad Cortex envoie. Les lumières n&apos;y réagissent pas
            encore.
          </p>
          <ol className="live-steps">
            {STEPS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <h3 className="live-title">Appareils</h3>
          <Devices state={state} />
        </div>
      </section>
      <section className="pn live-log" aria-label="Messages reçus">
        <header className="live-log-head">
          <h2 className="live-title">Messages reçus</h2>
          <span role="status">{note}</span>
          <button type="button" className="pn-button" onClick={() => void copy()}>
            Copier le relevé
          </button>
          <button
            type="button"
            className="pn-button"
            onClick={() => {
              monitor.clear()
              setState(monitor.snapshot(performance.now()))
            }}
          >
            Effacer
          </button>
        </header>
        <Log log={state.log} />
      </section>
    </div>
  )
}

function Devices({ state }: { state: MidiSnapshot }): React.JSX.Element {
  if (state.status === 'indisponible') {
    return (
      <p role="alert" className="live-warning">
        Windows ne donne pas accès au MIDI. Ferme les autres logiciels de musique, puis reviens sur
        cet onglet.
      </p>
    )
  }
  if (state.devices.length === 0) {
    return (
      <p className="live-intro">
        {state.status === 'ecoute'
          ? "Aucun appareil MIDI détecté. Branche-le : il s'affichera tout seul. S'il est déjà branché, ferme les autres logiciels de musique et relance LightJam."
          : 'Recherche des appareils…'}
      </p>
    )
  }
  return (
    <ul className="live-devices">
      {state.devices.map((d) => (
        <Device key={d.id} device={d} />
      ))}
    </ul>
  )
}

function Device({
  device: { name, maker, connected, clock }
}: {
  device: DeviceState
}): React.JSX.Element {
  const signal =
    clock.state === 'absent'
      ? 'Aucun tempo reçu'
      : clock.state === 'mesure'
        ? 'Mesure du tempo…'
        : clock.state === 'coupe'
          ? 'Signal coupé'
          : 'Tempo reçu en continu'
  return (
    <li className="live-device" data-connected={connected}>
      <div className="live-device-head">
        <strong>{name}</strong>
        <span>{connected ? 'Branché' : 'Débranché'}</span>
      </div>
      {maker && <div className="live-dim">{maker}</div>}
      {clock.bpm !== null && (
        <output
          className="live-bpm"
          aria-label="Tempo reçu"
          aria-live="off"
          data-state={clock.state}
        >
          {formatDecimal(clock.bpm)} BPM
        </output>
      )}
      <div className="live-dim">{signal}</div>
      {clock.min !== null && clock.max !== null && clock.jitterMs !== null && (
        <dl className="live-facts">
          <dt>Plus bas / plus haut</dt>
          <dd>
            {formatDecimal(clock.min)} / {formatDecimal(clock.max)}
          </dd>
          <dt>Irrégularité</dt>
          <dd>{formatDecimal(clock.jitterMs)} ms</dd>
          <dt>Signaux perdus</dt>
          <dd>{clock.lost}</dd>
          <dt>Coupures</dt>
          <dd>{clock.cuts}</dd>
        </dl>
      )}
    </li>
  )
}

/** Newest first. Only drawn again when a line was written. */
const Log = memo(function Log({ log }: { log: readonly LogLine[] }): React.JSX.Element {
  if (log.length === 0) return <p className="live-empty">Rien reçu pour l&apos;instant.</p>
  return (
    <div className="live-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Heure</th>
            <th scope="col">Appareil</th>
            <th scope="col">Message</th>
            <th scope="col">Octets</th>
          </tr>
        </thead>
        <tbody>
          {[...log].reverse().map((l) => (
            <tr key={l.id}>
              <td>{l.clock}</td>
              <td>{l.device}</td>
              <td>{l.text}</td>
              <td>{l.hex}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
})
