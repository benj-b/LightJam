import { useState } from 'react'
import type { BeatGrid, SectionKind, TempoMarker } from '@core/model/types'
import { SECTION_KINDS } from '@core/model/sectionKinds'
import { barAt, beatsPerBarAt, bpmAt } from '@core/time/beatGrid'
import { projectStore } from '../../store/projectStore'
import { uiStore } from '../../store/uiStore'
import { analyzeInWorker, retrackInWorker } from '../../audio/analyzeInWorker'
import { errorText, measuredRangeBpm, setTempoMarkerBpm, tempoMarkerSpan } from './sectionTempo'
import type { DialogState, NewSectionSpec } from './context'
import {
  clampBpm,
  correctTempo,
  doubleBpm,
  estimateBpm,
  halveBpm,
  MAX_BPM,
  MIN_BPM
} from './tempoFix'

interface Props {
  dialog: DialogState
  grid: BeatGrid
  onClose(): void
}

export function TimelineDialog({ dialog, grid, onClose }: Props): React.JSX.Element {
  switch (dialog.kind) {
    case 'meter':
      return <MeterDialog atBeat={dialog.atBeat} grid={grid} onClose={onClose} />
    case 'marker': {
      const existing = dialog.markerId ? grid.tempoMarkers.find((m) => m.id === dialog.markerId) : undefined
      if (existing?.kind === 'feel') return <FeelMarkerDialog marker={existing} onClose={onClose} />
      if (existing) return <TempoMarkerBpmDialog marker={existing} grid={grid} onClose={onClose} />
      return <TempoMarkerDialog atBeat={dialog.atBeat} onClose={onClose} />
    }
    case 'message':
      return <MessageDialog title={dialog.title} text={dialog.text} onClose={onClose} />
    case 'tempo':
      return <TempoFixDialog grid={grid} onClose={onClose} />
    case 'newSection':
      return <NewSectionDialog onPlace={dialog.onPlace} onClose={onClose} />
  }
}

function Frame({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="tl-dialog-backdrop">
      <div className="tl-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  )
}

function MeterDialog({
  atBeat,
  grid,
  onClose
}: {
  atBeat: number
  grid: BeatGrid
  onClose(): void
}): React.JSX.Element {
  const current = grid.meters.filter((m) => m.atBeat <= atBeat).pop() ?? grid.meters[0]
  const [beats, setBeats] = useState(String(beatsPerBarAt(grid, atBeat)))
  const [unit, setUnit] = useState<2 | 4 | 8>(current.denominator)
  const n = Number(beats)
  const valid = Number.isInteger(n) && n >= 1 && n <= 16
  return (
    <Frame title="Changer la mesure ici">
      <p>À partir de la mesure {barAt(grid, atBeat).bar + 1}</p>
      <label>
        Temps par mesure
        <input
          type="number"
          min={1}
          max={16}
          step={1}
          value={beats}
          onChange={(e) => setBeats(e.target.value)}
        />
      </label>
      <label>
        Unité
        <select value={unit} onChange={(e) => setUnit(Number(e.target.value) as 2 | 4 | 8)}>
          <option value={2}>2</option>
          <option value={4}>4</option>
          <option value={8}>8</option>
        </select>
      </label>
      <div className="tl-dialog-buttons">
        <button type="button" onClick={onClose}>
          Annuler
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => {
            projectStore.getState().setMeter(atBeat, n, unit)
            onClose()
          }}
        >
          Valider
        </button>
      </div>
    </Frame>
  )
}

function TempoMarkerDialog({
  atBeat,
  onClose
}: {
  atBeat: number
  onClose(): void
}): React.JSX.Element {
  const [ratio, setRatio] = useState('2')
  const r = Number(ratio.replace(',', '.'))
  const valid = Number.isFinite(r) && r > 0
  return (
    <Frame title="Marqueur de tempo">
      <p>Rapport de tempo à partir de ce point (pour les effets rythmiques).</p>
      <div className="tl-dialog-choices">
        <button type="button" aria-pressed={r === 0.5} onClick={() => setRatio('0.5')}>
          ×0,5
        </button>
        <button type="button" aria-pressed={r === 2} onClick={() => setRatio('2')}>
          ×2
        </button>
      </div>
      <label>
        Valeur libre
        <input
          type="number"
          min={0.05}
          step={0.05}
          value={ratio}
          onChange={(e) => setRatio(e.target.value)}
        />
      </label>
      <div className="tl-dialog-buttons">
        <button type="button" onClick={onClose}>
          Annuler
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => {
            projectStore.getState().addTempoMarker(atBeat, r)
            onClose()
          }}
        >
          Valider
        </button>
      </div>
    </Frame>
  )
}

function MessageDialog({
  title,
  text,
  onClose
}: {
  title: string
  text: string
  onClose(): void
}): React.JSX.Element {
  return (
    <Frame title={title}>
      <p role="alert">{text}</p>
      <div className="tl-dialog-buttons">
        <button type="button" onClick={onClose}>
          OK
        </button>
      </div>
    </Frame>
  )
}

/** Edits a felt marker: x0.5 / x1 / x2. */
function FeelMarkerDialog({
  marker,
  onClose
}: {
  marker: TempoMarker
  onClose(): void
}): React.JSX.Element {
  const [ratio, setRatio] = useState<0.5 | 1 | 2>(
    marker.ratio === 0.5 || marker.ratio === 2 ? marker.ratio : 1
  )
  return (
    <Frame title="Marqueur de tempo">
      <p>Rapport de tempo à partir de ce point (pour les effets rythmiques).</p>
      <div className="tl-dialog-choices">
        {([0.5, 1, 2] as const).map((r) => (
          <button key={r} type="button" aria-pressed={ratio === r} onClick={() => setRatio(r)}>
            {r === 0.5 ? '×0,5' : `×${r}`}
          </button>
        ))}
      </div>
      <div className="tl-dialog-buttons">
        <button type="button" onClick={onClose}>
          Annuler
        </button>
        <button
          type="button"
          onClick={() => {
            projectStore.getState().setTempoMarkerFeel(marker.id, ratio)
            onClose()
          }}
        >
          Valider
        </button>
      </div>
    </Frame>
  )
}

/** Edits the BPM of a tempo marker: its span (up to the next tempo marker) is re-tracked. */
function TempoMarkerBpmDialog({
  marker,
  grid,
  onClose
}: {
  marker: TempoMarker
  grid: BeatGrid
  onClose(): void
}): React.JSX.Element {
  const [value, setValue] = useState(() => {
    const song = projectStore.getState().project.song
    const { start, end } = song ? tempoMarkerSpan(song, marker) : { start: 0, end: 0 }
    return String(Math.round((song ? measuredRangeBpm(song, start, end) : bpmAt(grid, marker.atBeat)) * 10) / 10)
  })
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bpm = clampBpm(Number(value))
  const valid = Number.isFinite(Number(value)) && Number(value) > 0

  const run = (): void => {
    setRunning(true)
    setError(null)
    uiStore.getState().setRetracking(true)
    // Let the status paint before the audio is decoded on this thread.
    setTimeout(() => {
      setTempoMarkerBpm(marker.id, bpm, { store: projectStore, retrack: retrackInWorker })
        .then(onClose)
        .catch((e: unknown) => {
          setError(errorText(e))
          setRunning(false)
        })
        .finally(() => uiStore.getState().setRetracking(false))
    }, 0)
  }

  return (
    <Frame title="Marqueur de tempo">
      {running ? (
        <p role="status">Recalage…</p>
      ) : (
        <>
          <p>La plage jusqu&apos;au marqueur de tempo suivant est re-suivie à ce tempo.</p>
          <label>
            Tempo (BPM)
            <input
              type="number"
              min={MIN_BPM}
              max={MAX_BPM}
              step={0.1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && valid) run()
              }}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="tl-dialog-buttons">
            <button type="button" onClick={onClose}>
              Annuler
            </button>
            <button type="button" disabled={!valid} onClick={run}>
              Valider
            </button>
          </div>
        </>
      )}
    </Frame>
  )
}

function TempoFixDialog({ grid, onClose }: { grid: BeatGrid; onClose(): void }): React.JSX.Element {
  const [value, setValue] = useState(() => String(Math.round(estimateBpm(grid) * 10) / 10))
  const [step, setStep] = useState<'edit' | 'confirm' | 'running'>('edit')
  const [error, setError] = useState<string | null>(null)
  const bpm = clampBpm(Number(value))
  const round = (b: number): string => String(Math.round(b * 10) / 10)

  const run = (): void => {
    setStep('running')
    setError(null)
    // Let the status paint before the WAV is decoded on this thread.
    setTimeout(() => {
      correctTempo(bpm, { store: projectStore, ui: uiStore, analyze: analyzeInWorker })
        .then(onClose)
        .catch((e: unknown) => {
          setError(e instanceof Error ? e.message : "Échec de l'analyse")
          setStep('edit')
        })
    }, 0)
  }

  return (
    <Frame title="Corriger le tempo">
      {step === 'edit' && (
        <>
          <label>
            Tempo (BPM)
            <input
              type="number"
              min={MIN_BPM}
              max={MAX_BPM}
              step={0.1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={() => setValue(round(bpm))}
            />
          </label>
          <div className="tl-dialog-choices">
            <button type="button" onClick={() => setValue(round(doubleBpm(bpm)))}>
              ×2
            </button>
            <button type="button" onClick={() => setValue(round(halveBpm(bpm)))}>
              ÷2
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="tl-dialog-buttons">
            <button type="button" onClick={onClose}>
              Annuler
            </button>
            <button
              type="button"
              onClick={() => {
                setValue(round(bpm))
                setStep('confirm')
              }}
            >
              Valider
            </button>
          </div>
        </>
      )}
      {step === 'confirm' && (
        <>
          <p>Nouveau tempo : {round(bpm)} BPM.</p>
          <p>La grille et les sections seront recalculées et l&apos;éclairage régénéré.</p>
          <div className="tl-dialog-buttons">
            <button type="button" onClick={onClose}>
              Annuler
            </button>
            <button type="button" onClick={run}>
              Confirmer
            </button>
          </div>
        </>
      )}
      {step === 'running' && <p role="status">Analyse du morceau…</p>}
    </Frame>
  )
}

/** Default length of a new section, in bars: 4 for a pre-refrain or a silence, else 8. */
function defaultBars(kind: SectionKind): number {
  return kind === 'pre-refrain' || kind === 'silence' ? 4 : 8
}

/** « + Section »: kind, tempo (the song's base tempo by default) and length, then placement. */
function NewSectionDialog({
  onPlace,
  onClose
}: {
  onPlace(spec: NewSectionSpec): void
  onClose(): void
}): React.JSX.Element {
  const [kind, setKind] = useState<SectionKind>('couplet')
  const [bpm, setBpm] = useState(() => {
    const base = projectStore.getState().project.song?.baseBpm ?? 120
    return String(Math.round(base * 10) / 10)
  })
  const [bars, setBars] = useState(String(defaultBars('couplet')))
  /** Once the length is typed, a change of kind no longer resets it. */
  const [barsTyped, setBarsTyped] = useState(false)
  const n = Number(bars)
  const validBpm = Number.isFinite(Number(bpm)) && Number(bpm) > 0
  const valid = validBpm && Number.isInteger(n) && n >= 1 && n <= 999
  const place = (): void => {
    if (!valid) return
    onClose()
    onPlace({ kind, bpm: clampBpm(Number(bpm)), bars: n })
  }
  const onEnter = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter') place()
  }
  return (
    <Frame title="Nouvelle section">
      <label>
        Type de partie
        <select
          value={kind}
          onChange={(e) => {
            const k = e.target.value as SectionKind
            setKind(k)
            if (!barsTyped) setBars(String(defaultBars(k)))
          }}
        >
          {SECTION_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tempo (BPM)
        <input
          type="number"
          min={MIN_BPM}
          max={MAX_BPM}
          step={0.1}
          value={bpm}
          onChange={(e) => setBpm(e.target.value)}
          onKeyDown={onEnter}
        />
      </label>
      <label>
        Longueur (mesures)
        <input
          type="number"
          min={1}
          max={999}
          step={1}
          value={bars}
          onChange={(e) => {
            setBars(e.target.value)
            setBarsTyped(true)
          }}
          onKeyDown={onEnter}
        />
      </label>
      <p>Ensuite, clique sur la ligne des sections pour la poser.</p>
      <div className="tl-dialog-buttons">
        <button type="button" onClick={onClose}>
          Annuler
        </button>
        <button type="button" disabled={!valid} onClick={place}>
          Placer
        </button>
      </div>
    </Frame>
  )
}
