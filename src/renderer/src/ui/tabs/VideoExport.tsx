import { uiStore, useUiStore, type ExportSettings } from '../../store/uiStore'
import type { ExportCamera } from '../../export/shots'
import type { RenderProgress } from '../../export/renderVideo'
import { SelectField } from '../panels/fields'
import { formatClock, videoSize } from './renderFormat'
import type { VideoExport } from './useVideoExport'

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

/** Format, size, rate and camera of the exported videos. */
export function VideoFields({ disabled }: { disabled: boolean }): React.JSX.Element {
  const settings = useUiStore((s) => s.exportSettings)
  const set = (patch: Partial<ExportSettings>): void => uiStore.getState().setExportSettings(patch)
  return (
    <>
      <SelectField
        label="Format"
        value={settings.format}
        options={FORMATS}
        disabled={disabled}
        onChange={(format) => set({ format })}
      />
      <SelectField
        label="Résolution"
        value={String(settings.resolution) as '720' | '1080' | '2160'}
        options={RESOLUTIONS}
        disabled={disabled}
        onChange={(v) => set({ resolution: Number(v) as ExportSettings['resolution'] })}
      />
      <SelectField
        label="Images par seconde"
        value={String(settings.fps) as '30' | '60'}
        options={FPS}
        disabled={disabled}
        onChange={(v) => set({ fps: Number(v) as ExportSettings['fps'] })}
      />
      <SelectField
        label="Caméra"
        value={settings.camera}
        options={CAMERAS}
        disabled={disabled}
        onChange={(camera) => set({ camera })}
      />
    </>
  )
}

interface RunProps {
  video: VideoExport
  /** Length of the video, in seconds. */
  seconds: number
  disabled?: boolean
  onStart(): void
}

/** The size of the video, the export button, its progress and how it ended. */
export function VideoRun({ video, seconds, disabled, onStart }: RunProps): React.JSX.Element {
  const { format, resolution, fps } = useUiStore((s) => s.exportSettings)
  const { width, height } = videoSize(format, resolution)
  const { phase, busy, abort, reveal } = video
  return (
    <>
      <p className="pn-hint">
        {`Vidéo de ${formatClock(seconds)}, ${width}×${height}, ${fps} images/s`}
      </p>

      <button
        type="button"
        className="pn-button render-export"
        disabled={busy || disabled}
        onClick={onStart}
      >
        Exporter la vidéo…
      </button>

      {phase.kind === 'exporting' && (
        <div className="render-progress">
          <progress max={phase.progress?.total ?? 1} value={phase.progress?.frame ?? 0} />
          <p>{progressLine(phase.progress)}</p>
          <button type="button" className="pn-button" onClick={abort}>
            Annuler
          </button>
        </div>
      )}

      <div role="status" className="render-status">
        {phase.kind === 'done' && (
          <>
            <p>{`Vidéo enregistrée : ${phase.fileName}`}</p>
            {phase.skipped.length > 0 && (
              <p className="render-skipped">Passé : {phase.skipped.join(' ; ')}</p>
            )}
            <div className="render-reveal">
              <button type="button" className="pn-button" onClick={reveal}>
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
    </>
  )
}

function progressLine(p: RenderProgress | null): string {
  if (!p) return "Préparation de l'export…"
  const percent = Math.floor((p.frame / p.total) * 100)
  return `Image ${p.frame} / ${p.total} — ${percent} % — écoulé ${formatClock(p.elapsedSec)} — reste environ ${formatClock(p.remainingSec)}`
}
