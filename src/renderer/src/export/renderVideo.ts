import { cameraAt, exportShots, type ExportCamera } from './shots'
import { getTransport } from '../audio/transport'
import { projectStore } from '../store/projectStore'
import { uiStore } from '../store/uiStore'
import type { CameraPreset } from '../three/cameraPresets'
import type { ExportStageApi } from '../three/ExportStage'
import { audioRange, decodeSongAudio, EXPORT_CHANNELS, EXPORT_SAMPLE_RATE, fileRange } from './audioRange'
import {
  createVideoEncoder,
  EXPORT_CANCELLED,
  type AudioFeed,
  type ExportEncoder,
  type VideoEncoderOptions
} from './encoder'

export interface RenderProgress {
  /** Frames done. */
  frame: number
  total: number
  elapsedSec: number
  /** Mean time per frame so far × frames left. */
  remainingSec: number
}

export interface RenderVideoOptions {
  width: number
  height: number
  fps: number
  /** Range of the song to render, in seconds. */
  start: number
  end: number
  camera: ExportCamera
  /** Handle of the file opened by main (`exportChooseFile`). */
  sinkId: number
  onProgress(p: RenderProgress): void
  signal: AbortSignal
  /** Element the export canvas is mounted in; a hidden element off screen when absent. */
  container?: HTMLElement
}

export interface MountStageOptions {
  width: number
  height: number
  fps: number
  camera: (t: number) => CameraPreset
  container?: HTMLElement
  /** Aborting before the scene is ready rejects the mount. */
  signal: AbortSignal
}

export interface MountedStage {
  /** Its `renderAt` throws a scene error reported since the previous call. */
  api: ExportStageApi
  /** Throws the scene error reported since it was ready, if any. */
  check(): void
  unmount(): void
}

/** What `film` works with (replaced by fakes in the tests). */
export interface FilmDeps {
  mountStage(o: MountStageOptions): Promise<MountedStage>
  createEncoder(o: VideoEncoderOptions): ExportEncoder
  /** Deletes the file opened by main. */
  abortSink(sinkId: number): Promise<void>
  /** Milliseconds, for the progress times. */
  now(): number
}

export interface RenderVideoDeps extends FilmDeps {
  /** Stops playback (the transport stays paused during the export). */
  pause(): void
  /** `[start, end)` seconds of the audio file `bytes`, at 48 kHz stereo. */
  loadAudio(bytes: Uint8Array, start: number, end: number): Promise<AudioBuffer>
}

export const defaultDeps: RenderVideoDeps = {
  pause: () => getTransport().pause(),
  loadAudio: async (bytes, start, end) =>
    audioRange(
      await decodeSongAudio(bytes),
      start,
      end,
      new OfflineAudioContext(EXPORT_CHANNELS, 1, EXPORT_SAMPLE_RATE)
    ),
  // Loaded on demand: the 3D scene is not needed until an export starts.
  mountStage: async (o) => (await import('./mountExportStage')).mountExportStage(o),
  createEncoder: createVideoEncoder,
  abortSink: (id) => window.api.exportAbort(id),
  now: () => performance.now()
}

/** How an export ended: `fileName` is the base name the video was saved under. */
export type RenderResult = { status: 'done'; fileName: string } | { status: 'cancelled' }

const CANCELLED: RenderResult = { status: 'cancelled' }

/** What `film` records. */
export interface Film {
  audio: AudioBuffer | AudioFeed | null
  camera: (t: number) => CameraPreset
  /** Frames in all, as far as it is known. */
  total(): number
  /** Draws frame `i`; false when the film was over before it. */
  draw(stage: MountedStage, i: number): boolean | Promise<boolean>
}

export type FilmOptions = Omit<RenderVideoOptions, 'start' | 'end' | 'camera'>

/**
 * Records a film into the file `sinkId`, frame by frame. Resolves `cancelled` when `signal`
 * aborts (the file is deleted), `done` with the base name the video was saved under once the file
 * is written. On error the file is deleted and the error passed on. `prepare` runs first: its
 * failure deletes the file too.
 */
export async function film(
  opts: FilmOptions,
  deps: FilmDeps,
  prepare: () => Promise<Film>
): Promise<RenderResult> {
  const { width, height, fps, sinkId, signal } = opts
  let stage: MountedStage | null = null
  let encoder: ExportEncoder | null = null
  /**
   * Deletes the file: through the encoder once it exists, else through the sink. A failure is
   * logged, not thrown: an error that led here stays the one reported.
   */
  const discard = async (): Promise<void> => {
    try {
      if (encoder) await encoder.cancel()
      else await deps.abortSink(sinkId)
    } catch (e) {
      console.error("Le fichier vidéo n'a pas pu être supprimé :", e)
    }
  }

  try {
    const { audio, camera, total, draw } = await prepare()
    if (signal.aborted) {
      await discard()
      return CANCELLED
    }
    try {
      stage = await deps.mountStage({
        width,
        height,
        fps,
        camera,
        container: opts.container,
        signal
      })
    } catch (e) {
      if (!signal.aborted) throw e
    }
    if (!stage || signal.aborted) {
      await discard()
      return CANCELLED
    }
    encoder = deps.createEncoder({ canvas: stage.api.canvas, width, height, fps, audio, sinkId })

    const began = deps.now()
    for (let i = 0; ; i++) {
      const drawn = !signal.aborted && (await draw(stage, i))
      if (signal.aborted) {
        await discard()
        return CANCELLED
      }
      if (!drawn) break
      await encoder.addFrame(i)
      const elapsedSec = (deps.now() - began) / 1000
      const done = i + 1
      opts.onProgress({
        frame: done,
        total: total(),
        elapsedSec,
        remainingSec: (elapsedSec / done) * (total() - done)
      })
    }
    // A scene error reported after the last frame was drawn.
    stage.check()

    // A cancel while finishing deletes the file, unless main was already closing it.
    const enc: ExportEncoder = encoder
    const onAbort = (): void => void enc.cancel()
    signal.addEventListener('abort', onAbort)
    let fileName: string
    try {
      fileName = await enc.finish()
    } catch (e) {
      if (signal.aborted && e instanceof Error && e.message === EXPORT_CANCELLED) return CANCELLED
      throw e
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
    return { status: 'done', fileName }
  } catch (e) {
    await discard()
    throw e
  } finally {
    stage?.unmount()
  }
}

/**
 * Renders `[start, end)` of the song into the file `sinkId` (see `film`): frame `i` shows song
 * time `start + i / fps`, and the audio covers exactly the frames rendered.
 * Playback is stopped first; the playhead comes back where it was, and playback stays stopped.
 * The editor's quality and camera are not touched: the export renders at « haute » on its own
 * canvas, with its own camera.
 */
export async function renderVideo(
  opts: RenderVideoOptions,
  deps: RenderVideoDeps = defaultDeps
): Promise<RenderResult> {
  const { fps, start } = opts
  deps.pause()
  const savedPlayhead = uiStore.getState().playheadBeat
  const savedQuality = projectStore.getState().project.ui.quality
  try {
    return await film(opts, deps, async () => {
      const { project, audio } = projectStore.getState()
      const song = project.song
      if (!song) throw new Error('Aucun morceau à exporter')
      const total = Math.round((opts.end - start) * fps)
      if (total < 1) throw new Error('La plage à exporter est vide')
      // The video lasts total / fps: the audio covers the same range.
      const end = start + total / fps
      const shots = exportShots(opts.camera, song, project.stage, { start, end })
      return {
        audio: audio ? await deps.loadAudio(audio.bytes, ...fileRange(audio.trim, start, end)) : null,
        camera: (t) => cameraAt(shots, t),
        total: () => total,
        draw: (stage, i) => {
          if (i >= total) return false
          stage.api.renderAt(start + i / fps)
          return true
        }
      }
    })
  } finally {
    uiStore.getState().setPlayhead(savedPlayhead)
    if (uiStore.getState().playing) deps.pause()
    if (projectStore.getState().project.ui.quality !== savedQuality)
      projectStore.getState().setQuality(savedQuality)
  }
}
