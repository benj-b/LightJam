import { describe, expect, it, vi } from 'vitest'
import { createExportActivity } from '../../src/main/exportActivity'

/** A fake powerSaveBlocker: ids from 1, and the ids still started. */
function fakeBlocker(): {
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  started: Set<number>
} {
  const started = new Set<number>()
  let next = 1
  return {
    started,
    start: vi.fn(() => {
      const id = next++
      started.add(id)
      return id
    }),
    stop: vi.fn((id: number) => {
      started.delete(id)
    })
  }
}

/** A promise with its resolve function. */
function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

describe('createExportActivity', () => {
  it('keeps the computer awake while exporting (prevent-app-suspension), once', () => {
    const blocker = fakeBlocker()
    const activity = createExportActivity(blocker)
    expect(activity.exporting).toBe(false)
    activity.setExporting(true)
    activity.setExporting(true)
    expect(activity.exporting).toBe(true)
    expect(blocker.start).toHaveBeenCalledTimes(1)
    expect(blocker.start).toHaveBeenCalledWith('prevent-app-suspension')
    expect(blocker.started.size).toBe(1)
    // The end of the export (done, cancelled or failed: the renderer clears its flag).
    activity.setExporting(false)
    expect(blocker.started.size).toBe(0)
    activity.setExporting(false)
    expect(blocker.stop).toHaveBeenCalledTimes(1)
  })

  it('anything but true from the renderer counts as not exporting', () => {
    const blocker = fakeBlocker()
    const activity = createExportActivity(blocker)
    activity.setExporting('oui')
    activity.setExporting(1)
    expect(activity.exporting).toBe(false)
    expect(blocker.start).not.toHaveBeenCalled()
  })

  it('the window going away stops the blocker', () => {
    const blocker = fakeBlocker()
    const activity = createExportActivity(blocker)
    activity.setExporting(true)
    activity.windowGone()
    expect(activity.exporting).toBe(false)
    expect(blocker.started.size).toBe(0)
  })

  it('a close with no export is not intercepted', () => {
    const activity = createExportActivity(fakeBlocker())
    const ask = vi.fn(async () => true)
    expect(activity.interceptClose({ ask, stop: vi.fn(), closeAgain: vi.fn() })).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })

  it('« Continuer l’export » keeps the window and the export', async () => {
    const blocker = fakeBlocker()
    const activity = createExportActivity(blocker)
    activity.setExporting(true)
    const stop = vi.fn(async () => undefined)
    const closeAgain = vi.fn()
    expect(activity.interceptClose({ ask: async () => false, stop, closeAgain })).toBe(true)
    await flush()
    expect(stop).not.toHaveBeenCalled()
    expect(closeAgain).not.toHaveBeenCalled()
    expect(activity.exporting).toBe(true)
    expect(blocker.started.size).toBe(1)
  })

  it('« Fermer » stops the export, then closes again (the normal close goes on)', async () => {
    const blocker = fakeBlocker()
    const activity = createExportActivity(blocker)
    activity.setExporting(true)
    const order: string[] = []
    const stopped = deferred<void>()
    const stop = vi.fn(() => {
      order.push('stop')
      return stopped.promise
    })
    const closeAgain = vi.fn(() => {
      order.push('closeAgain')
      // The close runs the normal way now: not intercepted again.
      expect(activity.interceptClose({ ask: vi.fn(), stop: vi.fn(), closeAgain: vi.fn() })).toBe(
        false
      )
    })
    expect(activity.interceptClose({ ask: async () => true, stop, closeAgain })).toBe(true)
    await flush()
    // The file is deleted before the window closes.
    expect(order).toEqual(['stop'])
    stopped.resolve()
    await flush()
    expect(order).toEqual(['stop', 'closeAgain'])
    expect(activity.exporting).toBe(false)
    expect(blocker.started.size).toBe(0)
  })

  it('asks once while its question is shown', async () => {
    const activity = createExportActivity(fakeBlocker())
    activity.setExporting(true)
    const answer = deferred<boolean>()
    const ask = vi.fn(() => answer.promise)
    const hooks = { ask, stop: vi.fn(async () => undefined), closeAgain: vi.fn() }
    expect(activity.interceptClose(hooks)).toBe(true)
    expect(activity.interceptClose(hooks)).toBe(true)
    expect(ask).toHaveBeenCalledTimes(1)
    answer.resolve(false)
    await flush()
    // Asked again on the next close.
    expect(activity.interceptClose(hooks)).toBe(true)
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('a failed question keeps the window', async () => {
    const activity = createExportActivity(fakeBlocker())
    activity.setExporting(true)
    const closeAgain = vi.fn()
    activity.interceptClose({
      ask: async () => {
        throw new Error('dialog broke')
      },
      stop: vi.fn(),
      closeAgain
    })
    await flush()
    expect(closeAgain).not.toHaveBeenCalled()
    expect(activity.exporting).toBe(true)
  })
})
