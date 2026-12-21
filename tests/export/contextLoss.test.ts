import { describe, expect, it } from 'vitest'
import { GPU_RESET_ERROR, throwIfContextLost } from '../../src/renderer/src/export/contextLoss'

/** A fake WebGLRenderer: only its context's lost state. */
const renderer = (lost: boolean): { getContext(): { isContextLost(): boolean } } => ({
  getContext: () => ({ isContextLost: () => lost })
})

describe('throwIfContextLost', () => {
  it('does nothing while the context is alive', () => {
    expect(() => throwIfContextLost(renderer(false))).not.toThrow()
  })

  it('throws the French message once the context is lost', () => {
    expect(() => throwIfContextLost(renderer(true))).toThrow(GPU_RESET_ERROR)
  })
})
