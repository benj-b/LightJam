import { useRef } from 'react'
import { OUT_SEC } from '@core/setlist/interlude'
import { renderConcert } from '../../export/renderConcert'
import { setlistStore, useSetlistStore } from '../../store/setlistStore'
import { setlistWaits, useUiStore } from '../../store/uiStore'
import { fileLabel } from '../windowTitle'
import { concertSeconds } from './concertSeconds'
import { videoSize } from './renderFormat'
import { usePreviewSize, useVideoExport } from './useVideoExport'
import { VideoFields, VideoRun } from './VideoExport'
import './render.css'

/** In place of the stage: the whole concert as one video. */
export function ConcertExport({ onClose }: { onClose(): void }): React.JSX.Element {
  const { songs, infos, filePath } = useSetlistStore((s) => s)
  const settings = useUiStore((s) => s.exportSettings)
  const waits = useUiStore(setlistWaits)
  const box = useRef<HTMLDivElement>(null)
  /** Off-screen element the export canvas is mounted in. */
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useVideoExport(host, canvas)
  const { width, height } = videoSize(settings.format, settings.resolution)
  const preview = usePreviewSize(box, width, height)
  const seconds = concertSeconds(songs, infos)
  const name = filePath ? fileLabel(filePath).replace(/\.setlist$/i, '') : 'Concert'

  return (
    <div className="render-tab">
      <section className="pn render-panel" aria-label="Exporter le concert">
        <div className="pn-body pn-form">
          <div className="pn-title">Le concert en une vidéo</div>
          <VideoFields disabled={video.busy} />
          <VideoRun
            video={video}
            seconds={seconds > 0 ? seconds + OUT_SEC : 0}
            disabled={seconds === 0 || waits !== null}
            onStart={() =>
              void video.start(name, (job) =>
                renderConcert({ ...job, songs: setlistStore.getState().songs })
              )
            }
          />
          <button type="button" className="pn-button" disabled={video.busy} onClick={onClose}>
            Retour
          </button>
        </div>
      </section>
      <div ref={box} className="render-preview" aria-label="Aperçu">
        {video.phase.kind === 'exporting' ? (
          <canvas
            ref={canvas}
            className="render-frame"
            width={preview.width}
            height={preview.height}
          />
        ) : (
          <p className="pn-dim">L&apos;image apparaît ici pendant l&apos;export.</p>
        )}
        {/* The export canvas, at its real size, off screen. */}
        <div ref={host} className="render-export-host" aria-hidden="true" />
      </div>
    </div>
  )
}
