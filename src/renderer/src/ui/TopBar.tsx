import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { Beat, BeatGrid, Quality } from '@core/model/types'
import { barAt, bpmAt, meterAt } from '@core/time/beatGrid'
import { projectStore, useProjectStore } from '../store/projectStore'
import { blockedBy, uiStore, useUiStore, type AppTab } from '../store/uiStore'
import { getTransport } from '../audio/transport'
import { toggleSectionLoop } from './timeline/actions'
import { TAB_LABELS } from './tabs/tabLabels'
import { keys } from './platform'
import { fileLabel, folderLabel } from './windowTitle'
import './shell.css'

export interface FileCommands {
  onNew(): void
  onNewSongSameRig(): void
  onOpen(): void
  onOpenRecent(path: string): void
  onSave(): void
  onSaveAs(): void
  onImport(): void
}

interface Props extends FileCommands {
  /** An audio import is running: commands that would replace the project wait. */
  busy: boolean
  helpOpen: boolean
  onHelp(): void
}

const TABS: readonly AppTab[] = [
  'scene',
  'studio',
  'programmation',
  'rendu',
  'setlist',
  'live'
]

/** Tabs that need a song (they are disabled without one). */
const NEEDS_SONG: readonly AppTab[] = ['rendu']

const QUALITY_LABELS: Record<Quality, string> = {
  basse: 'Basse',
  moyenne: 'Moyenne',
  haute: 'Haute'
}

/** Application bar: file menu, workspaces, transport, display quality and history. */
export function TopBar({ busy, helpOpen, onHelp, ...commands }: Props): React.JSX.Element {
  return (
    <header className="tb">
      <span className="tb-logo">
        Light<b>Jam</b>
      </span>
      <FileName />
      <FileMenu busy={busy} {...commands} />
      <Tabs />
      <span className="tb-spacer" />
      <Transport />
      <span className="tb-spacer" />
      <QualitySelect />
      <History />
      <button
        type="button"
        className="tb-btn"
        aria-pressed={helpOpen}
        title="Comment faire quoi dans LightJam (F1)"
        onClick={onHelp}
      >
        Aide
      </button>
    </header>
  )
}

/** The open file's name, « • » while there are unsaved changes; the full path as tooltip. */
function FileName(): React.JSX.Element {
  const filePath = useProjectStore((s) => s.filePath)
  const dirty = useProjectStore((s) => s.dirty)
  return (
    <span className="tb-file" title={filePath ?? undefined}>
      {fileLabel(filePath)}
      {dirty && ' •'}
    </span>
  )
}

interface MenuItem {
  label: string
  shortcut?: string
  disabled?: boolean
  run(): void
}

function FileMenu({ busy, ...c }: FileCommands & { busy: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  // An export blocks every file command.
  const blocked = useUiStore(blockedBy)
  // There the file shortcuts are the setlist's.
  const inSetlist = useUiStore((s) => s.activeTab === 'setlist')

  /** The files used last, without the open one; read each time the menu opens. */
  const [recents, setRecents] = useState<string[]>([])
  useEffect(() => {
    if (!open) return
    const current = projectStore.getState().filePath
    let gone = false
    window.api.recentShows().then(
      (paths) => !gone && setRecents(paths.filter((p) => p !== current)),
      () => {}
    )
    return () => {
      gone = true
      // Never shown again as they were: the open file has changed since.
      setRecents([])
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    // Before the page: a press it keeps for itself closes the menu too.
    window.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const items: (MenuItem | 'separator')[] = [
    { label: 'Nouveau', shortcut: 'Ctrl+N', disabled: busy, run: c.onNew },
    { label: 'Nouveau morceau avec la même scène…', disabled: busy, run: c.onNewSongSameRig },
    { label: 'Ouvrir…', shortcut: 'Ctrl+O', disabled: busy, run: c.onOpen },
    'separator',
    { label: 'Enregistrer', shortcut: 'Ctrl+S', run: c.onSave },
    { label: 'Enregistrer sous…', shortcut: 'Ctrl+Maj+S', run: c.onSaveAs },
    'separator',
    { label: 'Importer un morceau…', disabled: busy, run: c.onImport }
  ]

  return (
    <div className="tb-menu" ref={rootRef}>
      <button
        type="button"
        className="tb-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={blocked !== null}
        title={blocked ?? undefined}
        onClick={() => setOpen((o) => !o)}
      >
        Fichier
      </button>
      {open && blocked === null && (
        <div className="tb-menu-list" role="menu" aria-label="Fichier">
          {items.map((it, i) =>
            it === 'separator' ? (
              <div key={`s${i}`} className="tb-menu-sep" role="separator" />
            ) : (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                className="tb-menu-item"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false)
                  it.run()
                }}
              >
                <span>{it.label}</span>
                {it.shortcut && !inSetlist && <kbd aria-hidden="true">{keys(it.shortcut)}</kbd>}
              </button>
            )
          )}
          {recents.length > 0 && (
            <div role="group" aria-label="Fichiers récents">
              <div className="tb-menu-sep" role="separator" />
              <div className="tb-menu-title">Fichiers récents</div>
              {recents.map((path) => (
                <button
                  key={path}
                  type="button"
                  role="menuitem"
                  className="tb-menu-item tb-recent"
                  disabled={busy}
                  title={path}
                  onClick={() => {
                    setOpen(false)
                    c.onOpenRecent(path)
                  }}
                >
                  <span>{fileLabel(path)}</span>
                  <span className="tb-recent-folder">{folderLabel(path)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Tabs(): React.JSX.Element {
  const active = useUiStore((s) => s.activeTab)
  const blocked = useUiStore(blockedBy)
  const hasSong = useProjectStore((s) => s.project.song !== null)
  return (
    <nav className="tb-tabs" role="tablist" aria-label="Espaces de travail">
      {TABS.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          className="tb-tab"
          aria-selected={active === id}
          disabled={blocked !== null || (NEEDS_SONG.includes(id) && !hasSong)}
          title={
            blocked ??
            (NEEDS_SONG.includes(id) && !hasSong ? "Importe un morceau d'abord" : undefined)
          }
          onClick={() => uiStore.getState().setTab(id)}
        >
          {TAB_LABELS[id]}
        </button>
      ))}
    </nav>
  )
}

function Transport(): React.JSX.Element {
  const playing = useUiStore((s) => s.playing)
  const audioStatus = useUiStore((s) => s.audioStatus)
  const loop = useUiStore((s) => s.loop)
  // In these tabs the playhead belongs to the show.
  const blocked = useUiStore(
    (s) => blockedBy(s) !== null || s.activeTab === 'live' || s.activeTab === 'setlist'
  )
  const grid = useProjectStore((s) => s.project.song?.grid ?? null)

  // Created up front so that the song audio is decoded whatever the tab.
  useEffect(() => {
    getTransport()
  }, [])

  return (
    <div className="tb-transport" role="group" aria-label="Transport">
      <button
        type="button"
        className="tb-btn"
        aria-label="Revenir au début"
        title="Revenir au début"
        disabled={!grid || blocked}
        onClick={() => getTransport().seek(0)}
      >
        ⏮
      </button>
      <button
        type="button"
        className="tb-btn tb-play"
        aria-label={playing ? 'Pause' : 'Lecture'}
        title={
          audioStatus === 'loading'
            ? "Chargement de l'audio…"
            : playing
              ? 'Pause (Espace)'
              : 'Lecture (Espace)'
        }
        disabled={audioStatus !== 'ready' || blocked}
        onClick={() => getTransport().toggle()}
      >
        {playing ? '⏸' : '▶'}
      </button>
      <button
        type="button"
        className="tb-btn"
        aria-pressed={loop !== null}
        title="Boucle sur la section en cours"
        disabled={!grid || blocked}
        onClick={() => toggleSectionLoop(projectStore, uiStore)}
      >
        Boucle
      </button>
      <Readouts grid={grid} />
      <Volume />
    </div>
  )
}

/** Volume of the song: the speaker cuts the sound and gives it back. */
function Volume(): React.JSX.Element {
  const volume = useUiStore((s) => s.volume)
  /** Volume to come back to once the sound was cut. */
  const [before, setBefore] = useState(1)
  const { setVolume } = uiStore.getState()
  const percent = Math.round(volume * 100)
  return (
    <span className="tb-volume" title={`Volume du morceau : ${percent} %`}>
      <button
        type="button"
        className="tb-btn"
        aria-label={volume > 0 ? 'Couper le son' : 'Remettre le son'}
        onClick={() => {
          if (volume > 0) setBefore(volume)
          setVolume(volume > 0 ? 0 : before)
        }}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="currentColor" />
          <path
            d={
              volume > 0
                ? 'M10.5 5.5a3.5 3.5 0 0 1 0 5M12.3 3.5a6.3 6.3 0 0 1 0 9'
                : 'M10.5 6l4 4m0-4l-4 4'
            }
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <input
        type="range"
        aria-label="Volume"
        min={0}
        max={100}
        value={percent}
        onChange={(e) => setVolume(Number(e.target.value) / 100)}
        // Do not keep focus after the mouse: Space must keep toggling playback.
        onPointerUp={(e) => e.currentTarget.blur()}
      />
    </span>
  )
}

/** Position, local tempo and metre at the playhead, written to the DOM without React renders. */
function Readouts({ grid }: { grid: BeatGrid | null }): React.JSX.Element {
  const position = useRef<HTMLSpanElement>(null)
  const tempo = useRef<HTMLSpanElement>(null)
  const meter = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const write = (el: HTMLElement | null, text: string): void => {
      if (el && el.textContent !== text) el.textContent = text
    }
    const show = (beat: Beat): void => {
      if (!grid) {
        write(position.current, '–.–')
        write(tempo.current, '– BPM')
        write(meter.current, '–/–')
        return
      }
      const b = Math.max(0, beat)
      const { bar, beatInBar } = barAt(grid, b)
      const m = meterAt(grid, b)
      write(position.current, `${bar + 1}.${Math.floor(beatInBar) + 1}`)
      write(tempo.current, `${Math.round(bpmAt(grid, b))} BPM`)
      write(meter.current, `${m.beatsPerBar}/${m.denominator}`)
    }
    show(uiStore.getState().playheadBeat)
    return uiStore.subscribe((s, prev) => {
      if (s.playheadBeat !== prev.playheadBeat) show(s.playheadBeat)
    })
  }, [grid])

  return (
    <>
      <span ref={position} className="tb-lcd tb-lcd-position" title="Position (mesure.temps)" />
      <span ref={tempo} className="tb-lcd" title="Tempo local" />
      <span ref={meter} className="tb-lcd" title="Mesure" />
    </>
  )
}

function QualitySelect(): React.JSX.Element {
  const quality = useProjectStore((s) => s.project.ui.quality)
  // In the Live tab a list left focused would keep Espace, which starts the song.
  const blocked = useUiStore(
    (s) => blockedBy(s) ?? (s.activeTab === 'live' ? 'Se règle dans les autres onglets' : null)
  )
  const id = useId()
  return (
    <span className="tb-quality">
      <label htmlFor={id}>Qualité</label>
      <select
        id={id}
        value={quality}
        disabled={blocked !== null}
        title={blocked ?? undefined}
        onChange={(e) => {
          projectStore.getState().setQuality(e.target.value as Quality)
          // Do not keep focus: Space must keep toggling playback.
          e.currentTarget.blur()
        }}
      >
        {(Object.keys(QUALITY_LABELS) as Quality[]).map((q) => (
          <option key={q} value={q}>
            {QUALITY_LABELS[q]}
          </option>
        ))}
      </select>
    </span>
  )
}

function History(): React.JSX.Element {
  // The history is the project's, which the Setlist tab does not edit.
  const blocked = useUiStore(
    (s) => blockedBy(s) ?? (s.activeTab === 'setlist' ? 'setlist' : null)
  )
  const canUndo = useProjectStore((s) => s.past.length > 0) && blocked === null
  const canRedo = useProjectStore((s) => s.future.length > 0) && blocked === null
  return (
    <div className="tb-history" role="group" aria-label="Historique">
      <button
        type="button"
        className="tb-btn"
        aria-label="Annuler"
        title={keys('Annuler (Ctrl+Z)')}
        disabled={!canUndo}
        onClick={() => projectStore.getState().undo()}
      >
        ↶
      </button>
      <button
        type="button"
        className="tb-btn"
        aria-label="Rétablir"
        title={keys('Rétablir (Ctrl+Y)')}
        disabled={!canRedo}
        onClick={() => projectStore.getState().redo()}
      >
        ↷
      </button>
    </div>
  )
}
