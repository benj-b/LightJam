import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Beat, CameraPose, Id, Section, Song } from '@core/model/types'
import { beatToSeconds, secondsToBeat } from '@core/time/beatGrid'
import { getTransport } from '../../audio/transport'
import { projectStore, useProjectStore } from '../../store/projectStore'
import { uiStore, useUiStore, type UiState } from '../../store/uiStore'
import { ExportStage, type ExportStageApi } from '../../three/ExportStage'
import { cameraAt, exportShots, type ExportCamera, type TimeRange } from '../../export/shots'
import { renderVideo } from '../../export/renderVideo'
import { SelectField } from '../panels/fields'
import { videoSize } from './renderFormat'
import { FramingLayer } from './FramingLayer'
import { ShotPanel, type FramingEnd } from './ShotPanel'
import { usePreviewSize, useVideoExport } from './useVideoExport'
import { VideoFields, VideoRun } from './VideoExport'
import '../panels/panels.css'
import './render.css'

const RANGES = [
  ['song', 'Morceau entier'],
  ['loop', 'Boucle sélectionnée']
] as const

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
  const stage = useProjectStore((s) => s.project.stage)
  /** Off-screen element the export canvas is mounted in. */
  const exportHost = useRef<HTMLDivElement>(null)
  const previewBox = useRef<HTMLDivElement>(null)
  const exportPreview = useRef<HTMLCanvasElement>(null)
  const video = useVideoExport(exportHost, exportPreview)
  const { busy } = video

  const { width, height } = videoSize(settings.format, settings.resolution)
  const clippedLoop = loopRange(song, loop)
  const rangeKind = settings.range === 'loop' && clippedLoop ? 'loop' : 'song'
  const range =
    rangeKind === 'loop' && clippedLoop ? clippedLoop : { start: 0, end: song.durationSec }
  const frames = Math.round((range.end - range.start) * settings.fps)

  const preview = usePreviewSize(previewBox, width, height)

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

  const startExport = (): Promise<void> =>
    video.start(song.title.trim() || projectStore.getState().project.name, (job) =>
      renderVideo({ ...job, start: range.start, end: range.end })
    )

  return (
    <div className="render-tab">
      <aside className="pn render-panel" aria-label="Réglages de la vidéo">
        <div className="pn-body pn-form">
          <div className="pn-title">Vidéo</div>
          <VideoFields disabled={busy} />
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
            onChange={(r) => uiStore.getState().setExportSettings({ range: r })}
          />
          <VideoRun
            video={video}
            seconds={frames / settings.fps}
            onStart={() => void startExport()}
          />
        </div>
      </aside>

      <div ref={previewBox} className="render-preview" aria-label="Aperçu">
        {video.phase.kind === 'exporting' ? (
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
