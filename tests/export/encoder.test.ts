import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Calls of the mocked mediabunny objects and of window.api, in order. */
const h = vi.hoisted(() => ({
  calls: [] as string[],
  output: null as null | Record<string, ReturnType<typeof vi.fn>>,
  video: null as null | Record<string, ReturnType<typeof vi.fn>>,
  canEncodeVideo: vi.fn(async () => true),
  canEncodeAudio: vi.fn(async () => true)
}))

vi.mock('mediabunny', () => {
  class Output {
    constructor() {
      h.output = this as unknown as Record<string, ReturnType<typeof vi.fn>>
    }
    addVideoTrack = vi.fn()
    addAudioTrack = vi.fn()
    start = vi.fn(async () => {
      h.calls.push('start')
    })
    finalize = vi.fn(async () => {
      h.calls.push('finalize')
    })
    cancel = vi.fn(async () => {
      h.calls.push('output.cancel')
    })
  }
  class CanvasSource {
    constructor() {
      h.video = this as unknown as Record<string, ReturnType<typeof vi.fn>>
    }
    add = vi.fn(async (t: number) => {
      h.calls.push(`add ${t}`)
    })
    close = vi.fn()
  }
  return {
    Output,
    CanvasSource,
    AudioBufferSource: class {
      add = vi.fn(async () => undefined)
      close = vi.fn()
    },
    Mp4OutputFormat: class {},
    StreamTarget: class {},
    Quality: class {},
    canEncodeVideo: h.canEncodeVideo,
    canEncodeAudio: h.canEncodeAudio
  }
})

import {
  ENCODE_UNSUPPORTED,
  EXPORT_CANCELLED,
  checkEncodable,
  createVideoEncoder
} from '../../src/renderer/src/export/encoder'

const api = {
  exportWrite: vi.fn(async () => undefined),
  exportClose: vi.fn(async () => {
    h.calls.push('exportClose')
    return 'Mon morceau (2).mp4'
  }),
  exportAbort: vi.fn(async () => {
    h.calls.push('exportAbort')
  })
}

beforeEach(() => {
  h.calls = []
  vi.clearAllMocks()
  vi.stubGlobal('window', { api })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const make = (): ReturnType<typeof createVideoEncoder> =>
  createVideoEncoder({
    canvas: {} as HTMLCanvasElement,
    width: 1280,
    height: 720,
    fps: 30,
    audio: null,
    sinkId: 7
  })

describe('createVideoEncoder', () => {
  it('finish finalizes, then closes the file; a later cancel does nothing', async () => {
    const enc = make()
    await enc.addFrame(0)
    await enc.addFrame(1)
    // Resolves the name main saved the video under.
    await expect(enc.finish()).resolves.toBe('Mon morceau (2).mp4')
    await enc.cancel()
    expect(h.calls).toEqual(['start', 'add 0', `add ${1 / 30}`, 'finalize', 'exportClose'])
    expect(api.exportClose).toHaveBeenCalledWith(7)
  })

  it('cancel calls output.cancel, then exportAbort, once', async () => {
    const enc = make()
    await enc.addFrame(0)
    await enc.cancel()
    await enc.cancel()
    expect(h.calls).toEqual(['start', 'add 0', 'output.cancel', 'exportAbort'])
    expect(api.exportAbort).toHaveBeenCalledWith(7)
    await expect(enc.addFrame(1)).rejects.toThrow()
  })

  it('an error in addFrame deletes the file, then rethrows; the caller cancel is a no-op', async () => {
    const enc = make()
    h.video!.add.mockRejectedValueOnce(new Error('encoder broke'))
    await expect(enc.addFrame(0)).rejects.toThrow('encoder broke')
    expect(h.calls).toEqual(['start', 'output.cancel', 'exportAbort'])
    await enc.cancel()
    expect(api.exportAbort).toHaveBeenCalledTimes(1)
    expect(api.exportClose).not.toHaveBeenCalled()
  })

  it('an error in finish deletes the file, then rethrows', async () => {
    const enc = make()
    await enc.addFrame(0)
    h.output!.finalize.mockRejectedValueOnce(new Error('finalize broke'))
    await expect(enc.finish()).rejects.toThrow('finalize broke')
    expect(api.exportAbort).toHaveBeenCalledTimes(1)
    expect(api.exportClose).not.toHaveBeenCalled()
  })

  it('a cancel during finish waits for it, then deletes the file instead of closing it', async () => {
    const enc = make()
    await enc.addFrame(0)
    let release!: () => void
    h.output!.finalize.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          release = () => {
            h.calls.push('finalize')
            r()
          }
        })
    )
    const finishing = enc.finish()
    const finishResult = finishing.catch((e: Error) => e)
    await Promise.resolve()
    let cancelled = false
    const cancelling = enc.cancel().then(() => {
      cancelled = true
    })
    await new Promise((r) => setTimeout(r, 0))
    expect(cancelled).toBe(false) // waits for the finish in progress
    release()
    await cancelling
    expect(((await finishResult) as Error).message).toBe(EXPORT_CANCELLED)
    expect(api.exportClose).not.toHaveBeenCalled()
    expect(api.exportAbort).toHaveBeenCalledTimes(1)
    expect(h.calls.indexOf('finalize')).toBeLessThan(h.calls.indexOf('exportAbort'))
  })
})

describe('checkEncodable', () => {
  it('is null when both codecs are encodable, else the French message', async () => {
    expect(await checkEncodable(1920, 1080, 30)).toBeNull()
    expect(h.canEncodeVideo).toHaveBeenCalledWith(
      'avc',
      expect.objectContaining({ width: 1920, height: 1080, frameRate: 30 })
    )
    h.canEncodeVideo.mockResolvedValueOnce(false)
    expect(await checkEncodable(3840, 2160, 60)).toBe(ENCODE_UNSUPPORTED)
    h.canEncodeAudio.mockRejectedValueOnce(new Error('no WebCodecs'))
    expect(await checkEncodable(1280, 720, 30)).toBe(ENCODE_UNSUPPORTED)
  })
})
