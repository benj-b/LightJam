import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { uiStore, useUiStore } from '../../store/uiStore'
import type { ExportCamera } from '../../export/shots'
import type { FilmOptions, RenderProgress, RenderResult } from '../../export/renderVideo'
import { checkEncodable, EXPORT_CANCELLED } from '../../export/encoder'
import { errorMessage, videoSize } from './renderFormat'

/** Longest side of the preview image, in pixels (the real size is only used by the export). */
const PREVIEW_MAX = 960
/** Preview size before the tab is laid out (and in tests, which have no layout). */
const PREVIEW_FALLBACK = 640
/** Room around the preview frame, in pixels. */
const PREVIEW_MARGIN = 24
/** The preview shows the frame being exported at most this often, in milliseconds. */
const EXPORT_PREVIEW_MS = 100

export type ExportPhase =
  | { kind: 'idle' }
  /** Checking the size, then the save dialog. */
  | { kind: 'preparing' }
  | { kind: 'exporting'; progress: RenderProgress | null }
  /** `revealFailed`: « Afficher dans le dossier » could not open the folder. */
  | { kind: 'done'; fileName: string; id: number; skipped: string[]; revealFailed?: boolean }
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string }
  /** The size cannot be encoded on this machine (no file was created). */
  | { kind: 'unsupported'; message: string }

/** What an export is given: the settings, the file and how to follow it. */
export type VideoJob = FilmOptions & { camera: ExportCamera }

export interface VideoExport {
  phase: ExportPhase
  busy: boolean
  /** Asks for a file, `name` proposed, then has `render` fill it. */
  start(
    name: string,
    render: (job: VideoJob) => Promise<RenderResult & { skipped?: string[] }>
  ): Promise<void>
  abort(): void
  /** « Afficher dans le dossier ». */
  reveal(): void
}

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

/** Size of a preview of `width` × `height` in the element `ref`, followed as it changes. */
export function usePreviewSize(
  ref: React.RefObject<HTMLElement | null>,
  width: number,
  height: number
): { width: number; height: number } {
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
  return fitPreview(size, width, height)
}

/**
 * An export with the settings of the « Rendu » tab, from the click to its end. The rest of the
 * app is blocked meanwhile (`uiStore.exporting`). The video is drawn in a canvas inside `host`,
 * and copied now and then into `preview`.
 */
export function useVideoExport(
  host: React.RefObject<HTMLElement | null>,
  preview: React.RefObject<HTMLCanvasElement | null>
): VideoExport {
  const exporting = useUiStore((s) => s.exporting)
  const [phase, setPhase] = useState<ExportPhase>({ kind: 'idle' })
  const abortRef = useRef<AbortController | null>(null)
  const lastCopy = useRef(0)
  const busy = exporting || phase.kind === 'preparing' || phase.kind === 'exporting'

  // Leaving the tab (it cannot happen during an export) stops an export all the same.
  useEffect(() => () => abortRef.current?.abort(), [])
  // Main stops the export when the window closes (« Fermer » in its question).
  useEffect(() => window.api.onAbortExport(() => abortRef.current?.abort()), [])

  /** The export canvas, copied into the preview (throttled). */
  const showExportFrame = (force: boolean): void => {
    const now = performance.now()
    if (!force && now - lastCopy.current < EXPORT_PREVIEW_MS) return
    const source = host.current?.querySelector('canvas')
    const target = preview.current
    const ctx = target?.getContext('2d')
    if (!source || !target || !ctx) return
    lastCopy.current = now
    ctx.drawImage(source, 0, 0, target.width, target.height)
  }

  const start: VideoExport['start'] = async (name, render) => {
    if (busy) return
    // The rest of the app is blocked from the click on (tabs, undo, file menu): the panel cannot
    // go away while the size is checked or the dialog is open, so the export never runs hidden.
    const controller = new AbortController()
    abortRef.current = controller
    uiStore.getState().setExporting(true)
    setPhase({ kind: 'preparing' })
    const { format, resolution, fps, camera } = uiStore.getState().exportSettings
    const { width, height } = videoSize(format, resolution)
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
      let file: { id: number; fileName: string } | null
      try {
        file = await window.api.exportChooseFile(name)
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
      const result = await render({
        width,
        height,
        fps,
        camera,
        sinkId: file.id,
        container: host.current ?? undefined,
        signal: controller.signal,
        onProgress: (p) => {
          showExportFrame(p.frame === p.total)
          setPhase({ kind: 'exporting', progress: p })
        }
      })
      setPhase(
        result.status === 'done'
          ? {
              kind: 'done',
              fileName: result.fileName,
              id: file.id,
              skipped: result.skipped ?? []
            }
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

  const reveal = (): void => {
    if (phase.kind !== 'done') return
    window.api.exportReveal(phase.id).catch(() => {
      setPhase((p) => (p === phase ? { ...phase, revealFailed: true } : p))
    })
  }

  return { phase, busy, start, abort: () => abortRef.current?.abort(), reveal }
}
