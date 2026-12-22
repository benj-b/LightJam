import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Beat, CameraPose, Id, Section, Song } from '@core/model/types'
import { beatToSeconds, secondsToBeat } from '@core/time/beatGrid'
import { getTransport } from '../../audio/transport'
import { projectStore, useProjectStore } from '../../store/projectStore'
import { uiStore, useUiStore, type ExportSettings, type UiState } from '../../store/uiStore'
import { ExportStage, type ExportStageApi } from '../../three/ExportStage'
import { cameraAt, exportShots, type ExportCamera, type TimeRange } from '../../export/shots'
import { renderVideo, type RenderProgress } from '../../export/renderVideo'
import { checkEncodable, EXPORT_CANCELLED } from '../../export/encoder'
import { SelectField } from '../panels/fields'
import { errorMessage, formatClock, videoSize } from './renderFormat'
import { FramingLayer } from './FramingLayer'
import { ShotPanel, type FramingEnd } from './ShotPanel'
import '../panels/panels.css'
import './render.css'

const FORMATS = [
  ['horizontal', 'Horizontal 16:9'],
  ['vertical', 'Vertical 9:16']
] as const
const RESOLUTIONS = [
  ['720', '720p'],
  ['1080', '1080p'],
  ['2160', '4K']
] as const
const FPS = [
  ['30', '30'],
  ['60', '60']
] as const
const CAMERAS: readonly (readonly [ExportCamera, string])[] = [
  ['realisateur', 'Réalisateur'],
  ['plans', 'Mes plans'],
  ['face', 'Face'],
  ['cote', 'Côté'],
  ['plongee', 'Plongée']
]
const RANGES = [
  ['song', 'Morceau entier'],
  ['loop', 'Boucle sélectionnée']
] as const

/** Longest side of the preview image, in pixels (the real size is only used by the export). */
const PREVIEW_MAX = 960
/** Preview size before the tab is laid out (and in tests, which have no layout). */
const PREVIEW_FALLBACK = 640
/** Room around the preview frame, in pixels. */
const PREVIEW_MARGIN = 24
/** The preview shows the frame being exported at most this often, in milliseconds. */
const EXPORT_PREVIEW_MS = 100

/**
 * The loop clipped to the song, in seconds; null without a loop or when it lies wholly outside
 * the song (it then counts as no loop).
 */
function loopRange(song: Song, loop: UiState['loop']): TimeRange | null {
  if (!loop) return null
  const start = Math.max(0, beatToSeconds(song.grid, loop.start))
  const end = Math.min(song.durationSec, beatToSeconds(song.grid, loop.end))
  return end > start ? { start, end } : null
}

/** The end of a part is framed this long before it (beats, half the part at most). */
const BEFORE_END: Beat = 0.05

/** The part and the end of its shot being framed, with the playhead held at `beat`. */
interface Framing {
  sectionId: Id
  end: FramingEnd
  beat: Beat
}

/** Where a part's start or end is framed: inside the audio, which its beats may go beyond. */
function framingBeat(song: Song, section: Section, end: FramingEnd): Beat {
  const back = Math.min(BEFORE_END, (section.end - section.start) / 2)
  const beat = end === 'start' ? section.start : section.end - back
  const last = secondsToBeat(song.grid, song.durationSec) - BEFORE_END
  return Math.max(secondsToBeat(song.grid, 0), Math.min(beat, last))
}

/** The framing of a part's start or end: the user's, or what « Réalisateur » shows there. */
function framedPose(
  song: Song,
  stage: Parameters<typeof exportShots>[2],
  section: Section,
  end: FramingEnd
): CameraPose {
  if (section.shot)
    return end === 'end' ? (section.shot.to ?? section.shot.from) : section.shot.from
  const whole = { start: 0, end: song.durationSec }
  const beat = framingBeat(song, section, end)
  return cameraAt(exportShots('realisateur', song, stage, whole), beatToSeconds(song.grid, beat))
}

type Phase =
  | { kind: 'idle' }
  /** Checking the size, then the save dialog. */
  | { kind: 'preparing' }
  | { kind: 'exporting'; progress: RenderProgress | null }
  /** `revealFailed`: « Afficher dans le dossier » could not open the folder. */
  | { kind: 'done'; fileName: string; id: number; revealFailed?: boolean }
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string }
  /** The size cannot be encoded on this machine (no file was created). */
  | { kind: 'unsupported'; message: string }

/** Size of the preview frame fitted in `box` (or a default size when it has no layout). */
function fitPreview(
  box: { width: number; height: number } | null,
  width: number,
  height: number
): { width: number; height: number } {
  const room =
    box && box.width > PREVIEW_MARGIN * 2 && box.height > PREVIEW_MARGIN * 2
      ? { width: box.width - PREVIEW_MARGIN * 2, height: box.height - PREVIEW_MARGIN * 2 }
      : { width: PREVIEW_FALLBACK, height: PREVIEW_FALLBACK }
  const k = Math.min(
    room.width / width,
    room.height / height,
    PREVIEW_MAX / Math.max(width, height)
  )
  return {
    width: Math.max(16, Math.floor(width * k)),
    height: Math.max(16, Math.floor(height * k))
  }
}

/** Layout size of an element, followed as it changes (null without ResizeObserver). */
function useBoxSize(
  ref: React.RefObject<HTMLElement | null>
): { width: number; height: number } | null {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize((s) => (s && s.width === width && s.height === height ? s : { width, height }))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return size
}

/**
 * The « Rendu » tab: the video settings, a preview of the framing at the playhead, and the
 * export with its progress. During the export the rest of the app is blocked
 * (`uiStore.exporting`) and the preview shows the frame being rendered.
 */
export function RenderTab(): React.JSX.Element | null {
  const song = useProjectStore((s) => s.project.song)
  if (!song) return null
  return <RenderPanel song={song} />
}

function RenderPanel({ song }: { song: Song }): React.JSX.Element {
  const settings = useUiStore((s) => s.exportSettings)
  const loop = useUiStore((s) => s.loop)
  const exporting = useUiStore((s) => s.exporting)
  const stage = useProjectStore((s) => s.project.stage)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const abortRef = useRef<AbortController | null>(null)
  /** Off-screen element the export canvas is mounted in. */
  const exportHost = useRef<HTMLDivElement>(null)
  const previewBox = useRef<HTMLDivElement>(null)
  const exportPreview = useRef<HTMLCanvasElement>(null)
  const lastCopy = useRef(0)

  const { width, height } = videoSize(settings.format, settings.resolution)
  const clippedLoop = loopRange(song, loop)
  const rangeKind = settings.range === 'loop' && clippedLoop ? 'loop' : 'song'
  const range =
    rangeKind === 'loop' && clippedLoop ? clippedLoop : { start: 0, end: song.durationSec }
  const frames = Math.round((range.end - range.start) * settings.fps)
  const busy = exporting || phase.kind === 'preparing' || phase.kind === 'exporting'

  const box = useBoxSize(previewBox)
  const preview = fitPreview(box, width, height)

  // Leaving the tab (it cannot happen during an export) stops an export all the same.
  useEffect(() => () => abortRef.current?.abort(), [])
  // Main stops the export when the window closes (« Fermer » in its question).
  useEffect(() => window.api.onAbortExport(() => abortRef.current?.abort()), [])

  const [framing, setFraming] = useState<Framing | null>(null)
  /** The framing under the mouse, during a gesture. */
  const [gesture, setGesture] = useState<CameraPose | null>(null)
  // Playing, or moving the playhead, shows the film again.
  const atFraming = useUiStore(
    (s) => framing !== null && !s.playing && Math.abs(s.playheadBeat - framing.beat) < 1e-3
  )
  const chosen =
    (settings.camera === 'plans' && song.sections.find((s) => s.id === framing?.sectionId)) || null
  const framed = framing && chosen && atFraming && !busy ? framing : null
  const pose = useMemo(
    () => (framed && chosen ? framedPose(song, stage, chosen, framed.end) : null),
    [framed, chosen, song, stage]
  )

  const frame = (section: Section, end: FramingEnd): void => {
    if (uiStore.getState().playing) getTransport().pause()
    const beat = framingBeat(song, section, end)
    getTransport().seek(beat)
    setFraming({ sectionId: section.id, end, beat })
  }
  // Playing shows the shot from its beginning, also when its end was being framed.
  const restartAt = framed?.end === 'end' && chosen ? framingBeat(song, chosen, 'start') : null
  useEffect(() => {
    if (restartAt === null) return
    return uiStore.subscribe((s, prev) => {
      if (s.playing && !prev.playing) getTransport().seek(restartAt)
    })
  }, [restartAt])

  const saveFraming = (section: Section, end: FramingEnd, to: CameraPose): void => {
    const from = section.shot?.from ?? framedPose(song, stage, section, 'start')
    projectStore
      .getState()
      .setSectionShots([section.id], end === 'start' ? { ...section.shot, from: to } : { from, to })
  }

  const set = (patch: Partial<ExportSettings>): void => uiStore.getState().setExportSettings(patch)

  /** The export canvas, copied into the preview (throttled). */
  const showExportFrame = (force: boolean): void => {
    const now = performance.now()
    if (!force && now - lastCopy.current < EXPORT_PREVIEW_MS) return
    const source = exportHost.current?.querySelector('canvas')
    const target = exportPreview.current
    const ctx = target?.getContext('2d')
    if (!source || !target || !ctx) return
    lastCopy.current = now
    ctx.drawImage(source, 0, 0, target.width, target.height)
  }

  const startExport = async (): Promise<void> => {
    if (busy) return
    // The rest of the app is blocked from the click on (tabs, undo, file menu): the panel cannot
    // go away while the size is checked or the dialog is open, so the export never runs hidden.
    const controller = new AbortController()
    abortRef.current = controller
    uiStore.getState().setExporting(true)
    setPhase({ kind: 'preparing' })
    const { fps, camera } = settings
    const { start, end } = range
    try {
      const problem = await checkEncodable(width, height, fps)
      if (controller.signal.aborted) {
        setPhase({ kind: 'cancelled' })
        return
      }
      if (problem) {
        setPhase({ kind: 'unsupported', message: problem })
        return
      }
      const project = projectStore.getState().project
      let file: { id: number; fileName: string } | null
      try {
        file = await window.api.exportChooseFile(song.title.trim() || project.name)
      } catch (e) {
        setPhase({ kind: 'error', message: errorMessage(e) })
        return
      }
      if (!file) {
        setPhase({ kind: 'idle' })
        return
      }
      if (controller.signal.aborted) {
        await window.api.exportAbort(file.id).catch(() => undefined)
        setPhase({ kind: 'cancelled' })
        return
      }

      lastCopy.current = 0
      setPhase({ kind: 'exporting', progress: null })
      const result = await renderVideo({
        width,
        height,
        fps,
        start,
        end,
        camera,
        sinkId: file.id,
        container: exportHost.current ?? undefined,
        signal: controller.signal,
        onProgress: (p) => {
          showExportFrame(p.frame === p.total)
          setPhase({ kind: 'exporting', progress: p })
        }
      })
      setPhase(
        result.status === 'done'
          ? { kind: 'done', fileName: result.fileName, id: file.id }
          : { kind: 'cancelled' }
      )
    } catch (e) {
      // A cancel that reached the encoder while it was finishing, or an error caused by the
      // cancel (main deleted the file when the window began to close).
      if (controller.signal.aborted || (e instanceof Error && e.message === EXPORT_CANCELLED))
        setPhase({ kind: 'cancelled' })
      else setPhase({ kind: 'error', message: errorMessage(e) })
    } finally {
      abortRef.current = null
      uiStore.getState().setExporting(false)
    }
  }

  return (
    <div className="render-tab">
      <aside className="pn render-panel" aria-label="Réglages de la vidéo">
        <div className="pn-body pn-form">
          <div className="pn-title">Vidéo</div>
          <SelectField
            label="Format"
            value={settings.format}
            options={FORMATS}
            disabled={busy}
            onChange={(format) => set({ format })}
          />
          <SelectField
            label="Résolution"
            value={String(settings.resolution) as '720' | '1080' | '2160'}
            options={RESOLUTIONS}
            disabled={busy}
            onChange={(v) => set({ resolution: Number(v) as ExportSettings['resolution'] })}
          />
          <SelectField
            label="Images par seconde"
            value={String(settings.fps) as '30' | '60'}
            options={FPS}
            disabled={busy}
            onChange={(v) => set({ fps: Number(v) as ExportSettings['fps'] })}
          />
          <SelectField
            label="Caméra"
            value={settings.camera}
            options={CAMERAS}
            disabled={busy}
            onChange={(camera) => set({ camera })}
          />
          {settings.camera === 'plans' && (
            <ShotPanel
              song={song}
              selected={chosen}
              framing={framed?.end ?? null}
              disabled={busy}
              onFrame={frame}
            />
          )}
          <SelectField
            label="Durée"
            value={rangeKind}
            options={RANGES}
            disabledOptions={clippedLoop ? [] : ['loop']}
            disabled={busy}
            onChange={(r) => set({ range: r })}
          />
          <p className="pn-hint">
            {`Vidéo de ${formatClock(frames / settings.fps)}, ${width}×${height}, ${settings.fps} images/s`}
          </p>

          <button
            type="button"
            className="pn-button render-export"
            disabled={busy}
            onClick={() => void startExport()}
          >
            Exporter la vidéo…
          </button>

          {phase.kind === 'exporting' && (
            <div className="render-progress">
              <progress max={phase.progress?.total ?? 1} value={phase.progress?.frame ?? 0} />
              <p>{progressLine(phase.progress)}</p>
              <button type="button" className="pn-button" onClick={() => abortRef.current?.abort()}>
                Annuler
              </button>
            </div>
          )}

          <div role="status" className="render-status">
            {phase.kind === 'done' && (
              <>
                <p>{`Vidéo enregistrée : ${phase.fileName}`}</p>
                <div className="render-reveal">
                  <button
                    type="button"
                    className="pn-button"
                    onClick={() => {
                      const done = phase
                      window.api.exportReveal(done.id).catch(() => {
                        setPhase((p) => (p === done ? { ...done, revealFailed: true } : p))
                      })
                    }}
                  >
                    Afficher dans le dossier
                  </button>
                  {phase.revealFailed && (
                    <span className="pn-hint">{"Impossible d'ouvrir le dossier."}</span>
                  )}
                </div>
              </>
            )}
            {phase.kind === 'cancelled' && <p>Export annulé</p>}
            {phase.kind === 'error' && (
              <p className="pn-danger">{`L'export a échoué : ${phase.message}`}</p>
            )}
            {phase.kind === 'unsupported' && <p className="pn-danger">{phase.message}</p>}
          </div>
        </div>
      </aside>

      <div ref={previewBox} className="render-preview" aria-label="Aperçu">
        {phase.kind === 'exporting' ? (
          <canvas
            ref={exportPreview}
            className="render-frame"
            width={preview.width}
            height={preview.height}
          />
        ) : (
          <div className="render-frame" style={{ width: preview.width, height: preview.height }}>
            <PlayheadPreview
              song={song}
              stage={stage}
              camera={settings.camera}
              pose={framed ? (gesture ?? pose) : null}
              range={range}
              width={preview.width}
              height={preview.height}
            />
            {framed && chosen && pose && (
              <FramingLayer
                key={`${framed.sectionId}:${framed.end}`}
                label={`${chosen.name}, ${framed.end === 'start' ? 'début' : 'fin'}`}
                pose={pose}
                height={preview.height}
                onPreview={setGesture}
                onCommit={(p) => saveFraming(chosen, framed.end, p)}
              />
            )}
          </div>
        )}
        {/* The export canvas, at its real size, off screen. */}
        <div ref={exportHost} className="render-export-host" aria-hidden="true" />
      </div>
    </div>
  )
}

function progressLine(p: RenderProgress | null): string {
  if (!p) return "Préparation de l'export…"
  const percent = Math.floor((p.frame / p.total) * 100)
  return `Image ${p.frame} / ${p.total} — ${percent} % — écoulé ${formatClock(p.elapsedSec)} — reste environ ${formatClock(p.remainingSec)}`
}

interface PreviewProps {
  song: Song
  stage: Parameters<typeof exportShots>[2]
  camera: ExportCamera
  /** Shown instead of the film while a part is framed. */
  pose: CameraPose | null
  range: TimeRange
  width: number
  height: number
}

/**
 * The export scene at a small size, showing the frame at the playhead with the export camera.
 * It draws only when something changes: the playhead, the project, the settings or its size.
 */
function PlayheadPreview({
  song,
  stage,
  camera,
  pose,
  range,
  width,
  height
}: PreviewProps): React.JSX.Element {
  const api = useRef<ExportStageApi | null>(null)
  const frame = useRef<number | null>(null)
  /** True while the preview itself writes the playhead (`renderAt` sets it). */
  const writing = useRef(false)

  const shots = useMemo(
    () => exportShots(camera, song, stage, range),
    // The range by value: a new object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [camera, song, stage, range.start, range.end]
  )
  const cameraFn = useCallback((t: number) => pose ?? cameraAt(shots, t), [shots, pose])

  const draw = useCallback((): void => {
    if (frame.current !== null) return
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      const scene = api.current
      const grid = projectStore.getState().project.song?.grid
      if (!scene || !grid) return
      const t = Math.max(0, beatToSeconds(grid, uiStore.getState().playheadBeat))
      writing.current = true
      try {
        scene.renderAt(t)
      } finally {
        writing.current = false
      }
    })
  }, [])

  // Redraw after each change that shows in the image.
  useEffect(draw, [draw, cameraFn, width, height])
  useEffect(() => {
    const offUi = uiStore.subscribe((s, prev) => {
      if (s.playheadBeat !== prev.playheadBeat && !writing.current) draw()
    })
    const offProject = projectStore.subscribe((s, prev) => {
      if (s.project !== prev.project) draw()
    })
    return () => {
      offUi()
      offProject()
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      frame.current = null
    }
  }, [draw])

  return (
    <ExportStage
      width={width}
      height={height}
      camera={cameraFn}
      onReady={(scene) => {
        api.current = scene
        draw()
      }}
    />
  )
}
