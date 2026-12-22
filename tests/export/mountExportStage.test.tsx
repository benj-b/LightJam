// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

/** The fake scene: renders nothing, gives its api once mounted, and can be made to crash. */
const h = vi.hoisted(() => ({
  crash: null as null | ((message: string) => void),
  crashOnMount: null as string | null,
  rendered: [] as number[],
  canvas: null as HTMLCanvasElement | null,
  /** The new scene is on stage. */
  settled: Promise.resolve()
}))

vi.mock('../../src/renderer/src/three/ExportStage', async () => {
  const React = await import('react')
  return {
    ExportStage: (props: {
      onReady: (api: {
        canvas: HTMLCanvasElement
        renderAt(t: number): void
        settled(): Promise<void>
      }) => void
    }): null => {
      const [error, setError] = React.useState<string | null>(h.crashOnMount)
      if (error) throw new Error(error)
      React.useEffect(() => {
        h.crash = (message) => setError(message)
        h.canvas = document.createElement('canvas')
        props.onReady({
          canvas: h.canvas,
          renderAt: (t) => {
            h.rendered.push(t)
          },
          settled: () => h.settled
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])
      return null
    }
  }
})

import { mountExportStage } from '../../src/renderer/src/export/mountExportStage'
import { GPU_RESET_ERROR } from '../../src/renderer/src/export/contextLoss'

// React runs as in the app (its own scheduler, errors to the root's handlers), not under act().
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false

const options = (
  signal = new AbortController().signal
): Parameters<typeof mountExportStage>[0] => ({
  width: 64,
  height: 36,
  fps: 30,
  camera: () => ({ position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: -1 } }),
  signal
})

afterEach(() => {
  h.crash = null
  h.crashOnMount = null
  h.rendered = []
  h.canvas = null
  h.settled = Promise.resolve()
  document.body.innerHTML = ''
})

describe('mountExportStage', () => {
  it('waits for a new scene; a crash or a cancel ends the wait', async () => {
    const ctrl = new AbortController()
    const { api, unmount } = await mountExportStage(options(ctrl.signal))
    const scene = { stage: {}, fixtures: [], members: [] } as never
    await api.settled(scene)
    h.settled = new Promise(() => {})
    const cancelled = api.settled(scene)
    ctrl.abort()
    await cancelled
    await api.settled(scene)
    unmount()

    const other = await mountExportStage(options())
    const broken = other.api.settled(scene)
    h.crash!('scène cassée')
    await expect(broken).rejects.toThrow('scène cassée')
    await expect(other.api.settled(scene)).rejects.toThrow('scène cassée')
    other.unmount()
  })

  it('resolves with the scene api once it is ready, and unmount removes it', async () => {
    const stage = await mountExportStage(options())
    stage.api.renderAt(1.5)
    expect(h.rendered).toEqual([1.5])
    expect(() => stage.check()).not.toThrow()
    expect(document.body.children).toHaveLength(1)
    stage.unmount()
    expect(document.body.children).toHaveLength(0)
  })

  it('a scene error before it is ready rejects the mount', async () => {
    h.crashOnMount = 'pas de WebGL'
    await expect(mountExportStage(options())).rejects.toThrow('pas de WebGL')
  })

  it('a scene error after it is ready makes the next renderAt and check throw it', async () => {
    const stage = await mountExportStage(options())
    stage.api.renderAt(1)
    expect(() => stage.check()).not.toThrow()
    h.crash!('contexte WebGL perdu')
    await vi.waitFor(() => expect(() => stage.check()).toThrow('contexte WebGL perdu'))
    expect(() => stage.api.renderAt(2)).toThrow('contexte WebGL perdu')
    expect(() => stage.check()).toThrow('contexte WebGL perdu')
    // The broken scene is not drawn again.
    expect(h.rendered).toEqual([1])
    stage.unmount()
  })

  it('a lost WebGL context makes the next renderAt and check throw the French message', async () => {
    const stage = await mountExportStage(options())
    stage.api.renderAt(1)
    // What the browser sends on a GPU reset (Windows TDR, driver update, resume from sleep).
    h.canvas!.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    expect(() => stage.api.renderAt(2)).toThrow(GPU_RESET_ERROR)
    expect(() => stage.check()).toThrow(GPU_RESET_ERROR)
    expect(GPU_RESET_ERROR).toBe(
      "La carte graphique a été réinitialisée pendant l'export. Relance l'export."
    )
    expect(h.rendered).toEqual([1])
    stage.unmount()
  })

  it('a context lost after unmount is not listened to anymore', async () => {
    const stage = await mountExportStage(options())
    const canvas = h.canvas!
    const remove = vi.spyOn(canvas, 'removeEventListener')
    stage.unmount()
    expect(remove).toHaveBeenCalledWith('webglcontextlost', expect.any(Function))
  })
})
