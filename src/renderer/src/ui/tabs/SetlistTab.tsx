import { useEffect, useMemo, useState } from 'react'
import { useStore } from 'zustand'
import type { Id } from '@core/model/types'
import { compareRigs, rigSummary, type RigDiff } from '@core/setlist/compat'
import { COME_BACK_SEC } from '@core/setlist/interlude'
import { TRANSITION_SEC, type SetlistSong, type TransitionKind } from '@core/setlist/setlist'
import { moves } from '@core/setlist/walk'
import { getTransport } from '../../audio/transport'
import { keepScreenOn } from '../../live/keepScreenOn'
import {
  checkSongs,
  locateSong,
  newSetlist,
  openSetlist,
  pickAndAddSongs,
  saveSetlist
} from '../../setlist/setlistActions'
import { getSetlistRunner, type SetlistView } from '../../setlist/setlistRunner'
import { useProjectStore } from '../../store/projectStore'
import { setlistStore, useSetlistStore, type SongInfo } from '../../store/setlistStore'
import { setlistWaits, uiStore, useUiStore } from '../../store/uiStore'
import { NumberField, SelectField } from '../panels/fields'
import { isEditableTarget, isModalOpen } from '../timeline/actions'
import { fileLabel } from '../windowTitle'
import { ConcertExport } from './ConcertExport'
import { concertSeconds } from './concertSeconds'
import { formatClock } from './renderFormat'
import { StageSlot } from './StageSlot'
import '../panels/panels.css'
import './setlist.css'

const report = (message: string): void => uiStore.getState().setNotice(message)

const DIFF_LABELS: Record<RigDiff['kind'], string> = {
  manquant: 'manquant',
  'en-plus': 'en plus',
  type: 'autre type',
  dmx: 'autre adresse DMX'
}

const PHASE_LABELS: Record<SetlistView['phase'], string> = {
  arret: '',
  entracte: 'Va commencer',
  joue: 'En cours',
  pause: 'En pause',
  fin: 'Fin du concert'
}

const TRANSITIONS: readonly (readonly [TransitionKind, string])[] = [
  ['noir', 'Noir'],
  ['tamisee', 'Lumière tamisée'],
  ['couleur', 'Couleur du morceau suivant'],
  ['public', 'Lumière sur le public']
]

/** The « Setlist » tab: the songs of a concert, played one after the other. */
export function SetlistTab(): React.JSX.Element {
  const runner = getSetlistRunner()
  const view = useStore(runner.view)
  const running = useUiStore((s) => s.setlist)
  const exporting = useUiStore((s) => s.exporting)
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => {
    if (uiStore.getState().playing) getTransport().pause()
    // A song may have been saved, or moved, since the last time.
    void checkSongs()
    const allowSleep = keepScreenOn()
    return () => {
      allowSleep()
      runner.stop()
    }
  }, [runner])

  useEffect(() => {
    const leaveButton = (): void => {
      if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
    }
    // A click must not keep Espace for the button clicked.
    leaveButton()
    const onClick = (e: MouseEvent): void => {
      if (e.detail > 0) leaveButton()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || isModalOpen()) return
      if (isEditableTarget(e.target)) return
      if (uiStore.getState().exporting) return
      if (e.key === 'Escape') {
        if (!uiStore.getState().setlist) setExportOpen(false)
        return runner.stop()
      }
      if (e.key !== ' ') return
      if (e.target instanceof Element && e.target.closest('button:not(:disabled)')) return
      e.preventDefault()
      if (uiStore.getState().setlist) runner.togglePause()
      else if (!exportOpen) runner.start()
    }
    window.addEventListener('click', onClick)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', onClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [runner, exportOpen])

  return (
    <div className="setlist-tab">
      <SetlistPanel view={view} running={running || exporting} />
      {exportOpen && !running ? (
        <ConcertExport onClose={() => setExportOpen(false)} />
      ) : (
        <div className="setlist-show">
          <StageSlot showCameraButtons className="setlist-stage" />
          <Controls view={view} running={running} onExport={() => setExportOpen(true)} />
        </div>
      )}
    </div>
  )
}

interface PartProps {
  view: SetlistView
  /** The setlist plays, or is being exported: it cannot change. */
  running: boolean
}

function SetlistPanel({ view, running }: PartProps): React.JSX.Element {
  const { songs, entrance, exit, infos, filePath, dirty } = useSetlistStore((s) => s)
  const openPath = useProjectStore((s) => (s.dirty ? s.filePath : null))
  const [dragged, setDragged] = useState<Id | null>(null)

  const reference = songs.map((s) => infos[s.id]).find((i) => i?.status === 'ok')
  const diffs = useMemo(() => {
    const rig = reference?.status === 'ok' ? reference.fixtures : []
    return new Map(
      songs.map((s) => {
        const info = infos[s.id]
        return [s.id, info?.status === 'ok' ? compareRigs(rig, info.fixtures) : []]
      })
    )
  }, [songs, infos, reference])

  const files: [string, () => void, boolean][] = [
    ['Nouvelle', () => void newSetlist(report), false],
    ['Ouvrir…', () => void openSetlist(report), false],
    ['Enregistrer', () => void saveSetlist(false, report), songs.length === 0 && !dirty],
    ['Enregistrer sous…', () => void saveSetlist(true, report), songs.length === 0 && !dirty]
  ]

  return (
    <aside className="pn setlist-side" aria-label="Setlist">
      <div className="setlist-head">
        <span className="pn-title" title={filePath ?? undefined}>
          {filePath ? fileLabel(filePath) : 'Nouvelle setlist'}
          {dirty && ' •'}
        </span>
        <div className="setlist-files">
          {files.map(([label, run, off]) => (
            <button
              key={label}
              type="button"
              className="pn-button"
              disabled={running || off}
              onClick={run}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="pn-body">
        {songs.length === 0 && (
          <p className="pn-dim">
            Ajoute les fichiers .show de tes morceaux, dans l&apos;ordre du concert.
          </p>
        )}
        {songs.length > 0 && (
          <label className="pn-check setlist-walk">
            <input
              type="checkbox"
              checked={entrance}
              disabled={running}
              onChange={(e) => setlistStore.getState().setWalkOn({ entrance: e.target.checked })}
            />
            Les musiciens entrent en scène au début
          </label>
        )}
        <ol className="setlist-songs" aria-label="Morceaux de la setlist">
          {songs.map((song, i) => (
            <SongRow
              key={song.id}
              song={song}
              index={i}
              count={songs.length}
              info={infos[song.id]}
              next={songs
                .slice(i + 1)
                .map((s) => infos[s.id])
                .find((n) => n?.status === 'ok')}
              diffs={diffs.get(song.id) ?? []}
              stale={openPath !== null && openPath === song.path}
              current={view.index === i}
              running={running}
              dragged={dragged}
              onDrag={setDragged}
            />
          ))}
        </ol>
        {songs.length > 0 && (
          <label className="pn-check setlist-walk">
            <input
              type="checkbox"
              checked={exit}
              disabled={running}
              onChange={(e) => setlistStore.getState().setWalkOn({ exit: e.target.checked })}
            />
            Les musiciens sortent de scène à la fin
          </label>
        )}
        <button
          type="button"
          className="pn-button"
          disabled={running}
          onClick={() => void pickAndAddSongs()}
        >
          Ajouter des morceaux…
        </button>
      </div>
      {songs.length > 0 && (
        <p className="setlist-total pn-dim">
          {songs.length} morceau{songs.length > 1 ? 'x' : ''},{' '}
          {formatClock(concertSeconds(songs, infos, entrance, exit))} en tout
        </p>
      )}
    </aside>
  )
}

interface RowProps {
  song: SetlistSong
  index: number
  count: number
  info: SongInfo | undefined
  /** The next song that can be played. */
  next: SongInfo | undefined
  diffs: RigDiff[]
  /** The song is open in the app, with changes that are not saved. */
  stale: boolean
  current: boolean
  running: boolean
  dragged: Id | null
  onDrag(id: Id | null): void
}

function SongRow({
  song,
  index,
  count,
  info,
  next,
  diffs,
  stale,
  current,
  running,
  dragged,
  onDrag
}: RowProps): React.JSX.Element {
  const { move, remove, setTransition } = setlistStore.getState()
  const { id, title } = song
  const last = index === count - 1
  const waits = useUiStore(setlistWaits)
  const actions: [string, string, () => void, boolean][] = [
    ['▶', 'Lancer', () => getSetlistRunner().start(index), waits !== null],
    ['↑', 'Monter', () => move(id, index - 1), index === 0],
    ['↓', 'Descendre', () => move(id, index + 1), last],
    ['×', 'Retirer', () => remove(id), false]
  ]
  return (
    <li
      className="setlist-song"
      aria-current={current || undefined}
      data-target={dragged !== null && dragged !== id}
      draggable={!running}
      onDragStart={(e) => {
        // From the number field, a drag selects its text.
        if (isEditableTarget(e.target)) return e.preventDefault()
        e.dataTransfer.setData('text/plain', title)
        e.dataTransfer.effectAllowed = 'move'
        onDrag(id)
      }}
      onDragEnd={() => onDrag(null)}
      onDragOver={(e) => {
        if (dragged !== null) e.preventDefault()
      }}
      onDrop={(e) => {
        if (dragged === null) return
        e.preventDefault()
        move(dragged, index)
        onDrag(null)
      }}
    >
      <div className="setlist-line">
        <span className="setlist-number">{index + 1}</span>
        <span className="setlist-title" title={song.path}>
          {title}
        </span>
        <span className="pn-dim">{info?.status === 'ok' ? formatClock(info.durationSec) : ''}</span>
        {actions.map(([sign, label, run, off]) => (
          <button
            key={label}
            type="button"
            className="setlist-act"
            aria-label={`${label} ${title}`}
            title={label === 'Lancer' ? (waits ?? "Lancer d'ici") : label}
            disabled={running || off}
            onClick={run}
          >
            {sign}
          </button>
        ))}
      </div>
      <Status info={info} diffs={diffs} />
      {stale && info?.status !== 'absent' && (
        <p className="setlist-warn">
          Ouvert avec des modifications non enregistrées : la setlist joue la version enregistrée.
        </p>
      )}
      {info?.status === 'absent' && (
        <button
          type="button"
          className="pn-button"
          disabled={running}
          onClick={() => void locateSong(id)}
        >
          Retrouver…
        </button>
      )}
      {!last && (
        <div className="setlist-gap">
          <SelectField
            label={`Après ${title}`}
            value={song.transition.kind}
            options={TRANSITIONS}
            disabled={running}
            onChange={(kind) => setTransition(id, { kind })}
          />
          <NumberField
            label="Durée (secondes)"
            value={song.transition.sec}
            min={TRANSITION_SEC.min}
            max={TRANSITION_SEC.max}
            decimals={1}
            disabled={running}
            onCommit={(sec) => setTransition(id, { sec })}
          />
          <label className="pn-check">
            <input
              type="checkbox"
              checked={song.transition.leave === true}
              disabled={running}
              onChange={(e) => setTransition(id, { leave: e.target.checked || undefined })}
            />
            Les musiciens sortent de scène, puis reviennent
          </label>
          <Moves song={song} info={info} next={next} />
        </div>
      )}
    </li>
  )
}

/** Who changes place before the next song. */
function Moves({
  song,
  info,
  next
}: Pick<RowProps, 'song' | 'info' | 'next'>): React.JSX.Element | null {
  const { transition } = song
  const { names, seen } = useMemo(
    () =>
      info?.status === 'ok' && next?.status === 'ok'
        ? moves(info, next, transition)
        : { names: [], seen: true },
    [info, next, transition]
  )
  if (transition.leave && transition.kind === 'noir')
    return <p className="pn-dim">Dans le noir : on ne les voit pas marcher.</p>
  if (transition.leave && transition.sec < COME_BACK_SEC * 2)
    return <p className="pn-dim">Trop court pour les voir sortir et revenir.</p>
  if (names.length === 0) return null
  const why = transition.kind === 'noir' ? ' (dans le noir)' : ' (trop court pour les voir marcher)'
  return (
    <p className="pn-dim">
      {names.length > 1 ? 'Changent' : 'Change'} de place : {names.join(', ')}
      {seen ? '' : why}
    </p>
  )
}

function Status({
  info,
  diffs
}: {
  info: SongInfo | undefined
  diffs: RigDiff[]
}): React.JSX.Element | null {
  if (!info) return <p className="pn-dim">Lecture du fichier…</p>
  if (info.status === 'absent') return <p className="setlist-warn">Fichier introuvable</p>
  if (info.status === 'illisible') return <p className="setlist-warn">{info.message}</p>
  if (info.status === 'sans-morceau')
    return <p className="setlist-warn">Pas de morceau dans ce fichier</p>
  if (diffs.length === 0) return null
  return (
    <p
      className="setlist-warn"
      title={diffs.map((d) => `${d.name} : ${DIFF_LABELS[d.kind]}`).join('\n')}
    >
      ⚠ {rigSummary(diffs)}, par rapport au premier morceau
    </p>
  )
}

/** Under the stage: what plays, what follows, and the buttons. */
function Controls({
  view,
  running,
  onExport
}: PartProps & { onExport(): void }): React.JSX.Element {
  const runner = getSetlistRunner()
  const { songs, infos } = useSetlistStore((s) => s)
  const waits = useUiStore(setlistWaits)
  const { phase, index, skipped } = view
  const song = index === null ? undefined : songs[index]
  const next = index === null ? undefined : songs[index + 1]
  return (
    <div className="pn setlist-bar">
      <div className="setlist-now" aria-live="polite">
        {song ? (
          <>
            <h2>{song.title}</h2>
            <p className="pn-dim">
              {PHASE_LABELS[phase]}
              {phase === 'fin' ? '' : next ? `, puis ${next.title}` : ', dernier morceau'}
            </p>
          </>
        ) : (
          <p className="pn-dim">Espace : lancer ou mettre en pause. Échap : arrêter.</p>
        )}
        {skipped.length > 0 && <p className="setlist-warn">Passé : {skipped.join(' ; ')}</p>}
      </div>
      {running ? (
        <>
          <button
            type="button"
            className="pn-button"
            disabled={phase === 'entracte' || phase === 'fin'}
            onClick={runner.togglePause}
          >
            {phase === 'pause' ? 'Reprendre' : 'Pause'}
          </button>
          <button type="button" className="pn-button" disabled={!next} onClick={runner.next}>
            Morceau suivant
          </button>
          <button type="button" className="pn-button" onClick={runner.stop}>
            Arrêter
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="pn-button"
            disabled={waits !== null || !songs.some((s) => infos[s.id]?.status === 'ok')}
            title={waits ?? undefined}
            onClick={onExport}
          >
            Exporter le concert…
          </button>
          <button
            type="button"
            className="pn-button setlist-start"
            disabled={songs.length === 0 || waits !== null}
            title={waits ?? undefined}
            onClick={() => runner.start()}
          >
            Lancer
          </button>
        </>
      )}
    </div>
  )
}
