import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Beat, BeatGrid, Song } from '@core/model/types'
import { snapBeat } from '@core/time/beatGrid'
import { projectStore, useProjectStore } from '../../store/projectStore'
import { uiStore, useUiStore, type SnapMode } from '../../store/uiStore'
import { getTransport } from '../../audio/transport'
import { gridEndBeat, visibleBars, xToBeat, type TimelineView } from './geometry'
import {
  TimelineContext,
  type DialogState,
  type MenuEntry,
  type TimelineContextValue
} from './context'
import {
  AUDIO_ERROR,
  deleteSelection,
  isEditableTarget,
  isModalOpen,
  toggleSectionLoop
} from './actions'
import { keys } from '../platform'
import { estimateBpm } from './tempoFix'
import { ContextMenu } from './ContextMenu'
import { TimelineDialog } from './TimelineDialogs'
import { Ruler } from './Ruler'
import { SectionsLane } from './SectionsLane'
import { TempoLane } from './TempoLane'
import { deleteTempoMarkers, errorText } from './sectionTempo'
import { retrackInWorker } from '../../audio/analyzeInWorker'
import { Waveform } from './Waveform'
import { TrackList } from './TrackList'
import { useMarquee } from './marquee'
import { Playhead, PositionReadout } from './Playhead'
import './timeline.css'

interface Props {
  /** Height in pixels; fills the parent when omitted. */
  height?: number
  compact?: boolean
}

const SIZES = {
  normal: { head: 212, ruler: 24, sections: 26, tempo: 20, wave: 56, lane: 30 },
  compact: { head: 176, ruler: 20, sections: 22, tempo: 18, wave: 34, lane: 22 }
}
const MIN_ZOOM = 2
const MAX_ZOOM = 400
/** Free space after the song end, in beats. */
const TAIL_BEATS = 8
/** Width assumed until the lane area can be measured (and in jsdom). */
const DEFAULT_WIDTH = 1000

const SNAP_OPTIONS: [SnapMode, string][] = [
  ['off', 'Off'],
  ['bar', 'Mesure'],
  ['beat', 'Temps'],
  ['half', '½ temps'],
  ['quarter', '¼ temps'],
  ['eighth', '⅛ temps']
]

/** DAW-like timeline: ruler, sections, tempo/meter, waveform and tracks. */
export function Timeline({ height, compact = false }: Props): React.JSX.Element {
  const song = useProjectStore((s) => s.project.song)
  // The transport loads the audio as soon as it is in the store, so Play works on first press.
  useEffect(() => {
    getTransport()
  }, [])
  const style = { height: height ?? '100%' }
  if (!song) {
    return (
      <div className="tl tl-empty" style={style}>
        Aucun morceau : importe un fichier audio pour programmer la lumière.
      </div>
    )
  }
  return <TimelineBody song={song} compact={compact} style={style} />
}

function TimelineBody({
  song,
  compact,
  style
}: {
  song: Song
  compact: boolean
  style: React.CSSProperties
}): React.JSX.Element {
  const size = compact ? SIZES.compact : SIZES.normal
  const grid = song.grid
  const zoom = useUiStore((s) => s.timelineZoom)
  const snapMode = useUiStore((s) => s.snap)

  const originRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const tracksRef = useRef<HTMLDivElement>(null)
  const hscrollRef = useRef<HTMLDivElement>(null)

  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const [scrollBeat, setScrollBeat] = useState(0)
  const [menu, setMenu] = useState<{ x: number; y: number; entries: MenuEntry[] } | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)

  const totalBeats = gridEndBeat(grid) + TAIL_BEATS
  const maxScroll = Math.max(0, totalBeats - width / zoom)
  const scroll = Math.min(scrollBeat, maxScroll)
  const view = useMemo<TimelineView>(() => ({ zoom, scrollBeat: scroll }), [zoom, scroll])

  // Latest values for the window/wheel listeners registered once.
  const live = useRef({ maxScroll, menuOpen: false })
  useLayoutEffect(() => {
    live.current = { maxScroll, menuOpen: menu !== null }
  })

  const setScroll = useCallback((next: Beat | ((prev: Beat) => Beat)): void => {
    setScrollBeat((prev) => {
      const b = typeof next === 'function' ? next(Math.min(prev, live.current.maxScroll)) : next
      return Math.min(Math.max(0, b), live.current.maxScroll)
    })
  }, [])

  // Lane area width.
  useLayoutEffect(() => {
    const el = originRef.current
    if (!el) return
    const measure = (): void => {
      if (el.clientWidth > 0) setWidth(el.clientWidth)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const zoomAround = useCallback(
    (factor: number, x: number): void => {
      const z = uiStore.getState().timelineZoom
      const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * factor))
      if (nz === z) return
      uiStore.getState().setZoom(nz)
      live.current.maxScroll = Math.max(
        0,
        totalBeats - (originRef.current?.clientWidth || DEFAULT_WIDTH) / nz
      )
      setScroll((prev) => x / z + prev - x / nz)
    },
    [setScroll, totalBeats]
  )

  // Wheel: Ctrl = zoom around the pointer, Shift (or horizontal wheel) = scroll in time,
  // plain wheel scrolls the tracks vertically (and in time over the top rows).
  useEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      const left = originRef.current?.getBoundingClientRect().left ?? 0
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        // A wheel notch is one full step; a trackpad sends many small moves for one gesture.
        const steps = Math.min(1, Math.abs(e.deltaY) / 20)
        zoomAround(1.15 ** (e.deltaY < 0 ? steps : -steps), Math.max(0, e.clientX - left))
        return
      }
      const overTracks = tracksRef.current?.contains(e.target as Node) ?? false
      const horizontal = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !overTracks
      if (!horizontal) return
      e.preventDefault()
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      setScroll((prev) => prev + delta / uiStore.getState().timelineZoom)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAround, setScroll])

  // Native horizontal scrollbar mirrors scrollBeat.
  useEffect(() => {
    const el = hscrollRef.current
    if (el && Math.abs(el.scrollLeft - scroll * zoom) > 1) el.scrollLeft = scroll * zoom
  }, [scroll, zoom])

  // Keyboard shortcuts (ignored while typing, or while a menu or any app modal is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isEditableTarget(e.target) || live.current.menuOpen || isModalOpen()) return
      // Ctrl shortcuts (undo / redo, file commands) are handled by the application.
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) getTransport().toggle()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        // A selected tempo marker takes the key alone: the marker is deleted (re-tracking its span), not the clips.
        const markers = uiStore.getState().selection.filter((k) => k.kind === 'tempoMarker').map((k) => k.id)
        if (markers.length > 0) {
          e.preventDefault()
          if (uiStore.getState().retracking) return
          deleteTempoMarkers(markers, { store: projectStore, retrack: retrackInWorker }, uiStore).catch((err: unknown) =>
            setDialog({ kind: 'message', title: 'Marqueur de tempo', text: errorText(err) })
          )
        } else if (deleteSelection(projectStore, uiStore)) e.preventDefault()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const marquee = useMarquee(tracksRef, size.head, view, setScroll)
  const selectTool = useUiStore((s) => s.selectTool)

  const bpm = useMemo(() => Math.round(estimateBpm(grid)), [grid])
  const snap = useCallback((b: Beat) => snapBeat(grid, b, snapMode), [grid, snapMode])
  const beatAt = useCallback(
    (clientX: number) =>
      xToBeat(clientX - (originRef.current?.getBoundingClientRect().left ?? 0), view),
    [view]
  )
  const openMenu = useCallback((at: { clientX: number; clientY: number }, entries: MenuEntry[]) => {
    setMenu({ x: at.clientX, y: at.clientY, entries })
  }, [])
  const closeMenu = useCallback(() => setMenu(null), [])
  const onFollow = useCallback((beat: Beat) => setScroll(beat - 1), [setScroll])

  const ctx = useMemo<TimelineContextValue>(
    () => ({
      view,
      width,
      grid,
      laneHeight: size.lane,
      snap,
      beatAt,
      openMenu,
      openDialog: setDialog
    }),
    [view, width, grid, size.lane, snap, beatAt, openMenu]
  )

  return (
    <TimelineContext.Provider value={ctx}>
      <div
        className={`tl${compact ? ' tl-compact' : ''}`}
        style={{ ...style, '--tl-head': `${size.head}px` } as React.CSSProperties}
      >
        <Toolbar grid={grid} onZoom={(f) => zoomAround(f, width / 2)} />
        <div className="tl-body" ref={bodyRef}>
          <GridLines grid={grid} view={view} width={width} />
          <div className="tl-row tl-top" style={{ height: size.ruler }}>
            <div className="tl-head">Mesures</div>
            <div className="tl-content" ref={originRef}>
              <Ruler />
            </div>
          </div>
          <SectionsLane sections={song.sections} height={size.sections} />
          <div className="tl-row tl-top" style={{ height: size.tempo }}>
            <div className="tl-head">
              <button
                type="button"
                className="tl-bpm"
                title="Corriger le tempo…"
                onClick={() => setDialog({ kind: 'tempo' })}
              >
                {bpm} BPM
              </button>
              <button
                type="button"
                className="tl-tool tl-tool-small"
                aria-label="+ Changement de tempo"
                title="Ajouter un changement de tempo à la tête de lecture"
                onClick={() =>
                  setDialog({ kind: 'marker', atBeat: Math.max(0, Math.round(uiStore.getState().playheadBeat)) })
                }
              >
                + Tempo
              </button>
            </div>
            <div className="tl-content">
              <TempoLane grid={grid} />
            </div>
          </div>
          <div
            className="tl-row"
            style={{ height: size.wave }}
            onPointerDown={marquee.onPointerDown}
          >
            <div className="tl-head">Audio</div>
            <div className="tl-content">
              <Waveform height={size.wave} />
            </div>
          </div>
          <div
            className="tl-tracks"
            ref={tracksRef}
            data-select-tool={selectTool}
            onPointerDown={marquee.onPointerDown}
          >
            <TrackList />
            {marquee.box && <div className="tl-marquee" style={marquee.box} />}
          </div>
          <div className="tl-overlay">
            <Playhead view={view} width={width} onFollow={onFollow} />
          </div>
        </div>
        <div
          className="tl-hscroll"
          ref={hscrollRef}
          onScroll={(e) => {
            const b = e.currentTarget.scrollLeft / zoom
            if (Math.abs(b - scroll) * zoom > 1) setScroll(b)
          }}
        >
          <div style={{ width: totalBeats * zoom, height: 1 }} />
        </div>
        {menu && <ContextMenu x={menu.x} y={menu.y} entries={menu.entries} onClose={closeMenu} />}
        {dialog && <TimelineDialog dialog={dialog} grid={grid} onClose={() => setDialog(null)} />}
      </div>
    </TimelineContext.Provider>
  )
}

function Toolbar({
  grid,
  onZoom
}: {
  grid: BeatGrid
  onZoom(factor: number): void
}): React.JSX.Element {
  const playing = useUiStore((s) => s.playing)
  const audioStatus = useUiStore((s) => s.audioStatus)
  const snap = useUiStore((s) => s.snap)
  const loop = useUiStore((s) => s.loop)
  const metronome = useUiStore((s) => s.metronome)
  const selectTool = useUiStore((s) => s.selectTool)
  const name = useId()

  return (
    <div className="tl-toolbar">
      <button
        type="button"
        className="tl-tool"
        aria-label="Revenir au début"
        title="Revenir au début"
        onClick={() => getTransport().seek(0)}
      >
        ⏮
      </button>
      <button
        type="button"
        className="tl-tool tl-play"
        aria-label={playing ? 'Pause' : 'Lecture'}
        title={
          audioStatus === 'loading'
            ? "Chargement de l'audio…"
            : playing
              ? 'Pause (Espace)'
              : 'Lecture (Espace)'
        }
        disabled={audioStatus !== 'ready'}
        onClick={() => getTransport().toggle()}
      >
        {playing ? '❚❚' : '▶'}
      </button>
      <PositionReadout grid={grid} />
      {audioStatus === 'error' && (
        <span role="alert" className="tl-audio-error">
          {AUDIO_ERROR}
        </span>
      )}
      <button
        type="button"
        className="tl-tool"
        aria-pressed={loop !== null}
        title={keys('Boucle (Maj+glisser sur la règle pour la définir)')}
        onClick={() => toggleSectionLoop(projectStore, uiStore)}
      >
        Boucle
      </button>
      <button
        type="button"
        className="tl-tool"
        aria-pressed={metronome}
        title="Un clic sur chaque temps, plus aigu au début de chaque mesure"
        onClick={() => uiStore.getState().setMetronome(!metronome)}
      >
        Métronome
      </button>
      <button
        type="button"
        className="tl-tool"
        aria-pressed={selectTool}
        title="Trace un rectangle autour des blocs, même en partant d'un bloc, puis copie-les, supprime-les ou déplace-les ensemble"
        onClick={() => uiStore.getState().setSelectTool(!selectTool)}
      >
        Sélection
      </button>
      <div className="tl-snap" role="radiogroup" aria-label="Aimantation">
        <span className="tl-snap-label">Aimantation</span>
        {SNAP_OPTIONS.map(([mode, label]) => (
          <label key={mode} className="tl-snap-option" data-checked={snap === mode}>
            <input
              type="radio"
              name={name}
              checked={snap === mode}
              onChange={(e) => {
                uiStore.getState().setSnap(mode)
                // Do not keep focus: Space must keep toggling playback.
                e.currentTarget.blur()
              }}
            />
            {label}
          </label>
        ))}
      </div>
      <div className="tl-zoom">
        <button
          type="button"
          className="tl-tool"
          aria-label="Dézoomer"
          title={keys('Dézoomer (Ctrl+molette)')}
          onClick={() => onZoom(1 / 1.5)}
        >
          −
        </button>
        <button
          type="button"
          className="tl-tool"
          aria-label="Zoomer"
          title={keys('Zoomer (Ctrl+molette)')}
          onClick={() => onZoom(1.5)}
        >
          +
        </button>
      </div>
    </div>
  )
}

/** Bar and beat lines behind the lanes. */
function GridLines({
  grid,
  view,
  width
}: {
  grid: BeatGrid
  view: TimelineView
  width: number
}): React.JSX.Element {
  const d = useMemo(() => {
    const bars = visibleBars(grid, view, width)
    let barPath = ''
    let beatPath = ''
    bars.forEach((b, i) => {
      barPath += `M${b.x.toFixed(1)} 0V4000`
      const next = bars[i + 1]?.beat
      if (view.zoom >= 10 && next !== undefined) {
        for (let t = b.beat + 1; t < next; t++)
          beatPath += `M${((t - view.scrollBeat) * view.zoom).toFixed(1)} 0V4000`
      }
    })
    return { barPath, beatPath }
  }, [grid, view, width])
  return (
    <svg className="tl-grid" width={width} height="100%" aria-hidden="true">
      {d.beatPath && <path d={d.beatPath} className="tl-grid-beat" />}
      {d.barPath && <path d={d.barPath} className="tl-grid-bar" />}
    </svg>
  )
}
