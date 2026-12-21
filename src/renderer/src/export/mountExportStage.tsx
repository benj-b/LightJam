import { createRoot } from 'react-dom/client'
import { ExportStage, type ExportStageApi } from '../three/ExportStage'
import type { MountedStage, MountStageOptions } from './renderVideo'

/**
 * Mounts an `ExportStage` in its own React root, in `container` or else in a hidden element off
 * screen, and resolves once its scene is ready. An error of the scene before that rejects; an
 * error after it (a lost WebGL context, a crash in a component) is kept, and the next `renderAt`
 * or `check` throws it, so a broken scene never makes a finished video. `unmount` removes the
 * root and frees its WebGL context.
 */
export function mountExportStage(o: MountStageOptions): Promise<MountedStage> {
  const el = document.createElement('div')
  if (o.container) o.container.appendChild(el)
  else {
    Object.assign(el.style, {
      position: 'fixed',
      left: '-100000px',
      top: '0',
      pointerEvents: 'none'
    })
    document.body.appendChild(el)
  }

  return new Promise((resolve, reject) => {
    let settled = false
    let mounted = true
    /** The first scene error after it was ready. */
    let failure: { error: unknown } | null = null
    const unmount = (): void => {
      if (!mounted) return
      mounted = false
      root.unmount()
      el.remove()
    }
    const fail = (e: unknown): void => {
      if (settled) {
        failure ??= { error: e }
        return
      }
      settled = true
      o.signal.removeEventListener('abort', onAbort)
      // Unmounting from inside React's error handling is not allowed: wait a task.
      setTimeout(unmount, 0)
      reject(e)
    }
    const check = (): void => {
      if (failure) throw failure.error
    }
    const onAbort = (): void => fail(new DOMException('Export annulé', 'AbortError'))
    const root = createRoot(el, {
      onUncaughtError: (e) => fail(e),
      onCaughtError: (e) => fail(e)
    })
    o.signal.addEventListener('abort', onAbort)
    if (o.signal.aborted) onAbort()
    root.render(
      <ExportStage
        width={o.width}
        height={o.height}
        fps={o.fps}
        camera={o.camera}
        onReady={(scene) => {
          if (settled) return
          settled = true
          o.signal.removeEventListener('abort', onAbort)
          const api: ExportStageApi = {
            canvas: scene.canvas,
            renderAt: (t) => {
              check()
              scene.renderAt(t)
            }
          }
          resolve({ api, unmount, check })
        }}
      />
    )
  })
}
