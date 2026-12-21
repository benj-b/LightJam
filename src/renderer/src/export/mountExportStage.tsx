import { createRoot } from 'react-dom/client'
import { ExportStage } from '../three/ExportStage'
import type { MountedStage, MountStageOptions } from './renderVideo'

/**
 * Mounts an `ExportStage` in its own React root, in `container` or else in a hidden element off
 * screen, and resolves once its scene is ready. `unmount` removes it and frees its WebGL context.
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
    const unmount = (): void => {
      if (!mounted) return
      mounted = false
      root.unmount()
      el.remove()
    }
    const fail = (e: unknown): void => {
      if (settled) return
      settled = true
      o.signal.removeEventListener('abort', onAbort)
      // Unmounting from inside React's error handling is not allowed: wait a task.
      setTimeout(unmount, 0)
      reject(e)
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
        onReady={(api) => {
          if (settled) return
          settled = true
          o.signal.removeEventListener('abort', onAbort)
          resolve({ api, unmount })
        }}
      />
    )
  })
}
