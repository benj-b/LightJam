// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

/** The fake scene: renders nothing, gives its api once mounted, and can be made to crash. */
const h = vi.hoisted(() => ({
  crash: null as null | ((message: string) => void),
  crashOnMount: null as string | null,
  rendered: [] as number[]
}))

vi.mock('../../src/renderer/src/three/ExportStage', async () => {
  const React = await import('react')
  return {
    ExportStage: (props: {
      onReady: (api: { canvas: HTMLCanvasElement; renderAt(t: number): void }) => void
    }): null => {
      const [error, setError] = React.useState<string | null>(h.crashOnMount)
      if (error) throw new Error(error)
      React.useEffect(() => {
        h.crash = (message) => setError(message)
        props.onReady({
          canvas: document.createElement('canvas'),
          renderAt: (t) => {
            h.rendered.push(t)
          }
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])
      return null
    }
  }
})

import { mountExportStage } from '../../src/renderer/src/export/mountExportStage'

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
  document.body.innerHTML = ''
})

describe('mountExportStage', () => {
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
})
