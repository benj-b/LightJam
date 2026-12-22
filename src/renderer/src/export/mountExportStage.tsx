import { createRoot } from 'react-dom/client'
import { ExportStage, type ExportStageApi } from '../three/ExportStage'
import type { MountedStage, MountStageOptions } from './renderVideo'
import { GPU_RESET_ERROR } from './contextLoss'

/**
 * Mounts an `ExportStage` in its own React root, in `container` or else in a hidden element off
 * screen, and resolves once its scene is ready. An error of the scene before that rejects; after
 * it, a crash in a component (reported by React) or a lost WebGL context (the canvas's
 * `webglcontextlost` event, as `GPU_RESET_ERROR`) is kept, and the next `renderAt` or `check`
 * throws it, so a broken scene never makes a finished video. `ExportStage`'s own `renderAt` also
 * checks the context before each frame. `unmount` removes the root and frees its WebGL context.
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
    /** Rejects the waits for a scene that an error will never let settle. */
    const broken = new Set<(e: unknown) => void>()
    /** The canvas watched for a lost context, once the scene is ready. */
    let watched: HTMLCanvasElement | null = null
    const onContextLost = (): void => fail(new Error(GPU_RESET_ERROR))
    const unmount = (): void => {
      if (!mounted) return
      mounted = false
      watched?.removeEventListener('webglcontextlost', onContextLost)
      root.unmount()
      el.remove()
    }
    const fail = (e: unknown): void => {
      if (settled) {
        failure ??= { error: e }
        broken.forEach((reject) => reject(e))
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
          watched = scene.canvas
          watched.addEventListener('webglcontextlost', onContextLost)
          const api: ExportStageApi = {
            canvas: scene.canvas,
            renderAt: (t, clock) => {
              check()
              scene.renderAt(t, clock)
            },
            settled: async (shown) => {
              check()
              let stop = (): void => {}
              // A cancel ends the wait: the caller looks at the signal before going on.
              const over = new Promise<void>((done, no) => {
                const cancelled = (): void => done()
                broken.add(no)
                o.signal.addEventListener('abort', cancelled)
                if (o.signal.aborted) done()
                stop = () => {
                  broken.delete(no)
                  o.signal.removeEventListener('abort', cancelled)
                }
              })
              await Promise.race([scene.settled(shown), over]).finally(stop)
            }
          }
          resolve({ api, unmount, check })
        }}
      />
    )
  })
}
