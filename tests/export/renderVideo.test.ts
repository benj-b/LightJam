import { beforeEach, describe, expect, it, vi } from 'vitest'
import { constantGrid } from '@core/time/beatGrid'
import { cameraAt, directorShots } from '../../src/renderer/src/export/shots'
import type { Song } from '@core/model/types'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import {
  renderVideo,
  type RenderVideoDeps,
  type RenderVideoOptions
} from '../../src/renderer/src/export/renderVideo'
import { EXPORT_CANCELLED } from '../../src/renderer/src/export/encoder'
import type { CameraPreset } from '../../src/renderer/src/three/cameraPresets'

const song: Song = {
  kind: 'compo',
  title: 't',
  artist: null,
  mood: 'energique',
  audioFileName: 'a.wav',
  durationSec: 20,
  grid: constantGrid(120, 20),
  sections: [
    { id: 'A', name: 'A', kind: 'couplet', start: 0, end: 16, free: false },
    { id: 'B', name: 'B', kind: 'refrain', start: 16, end: 40, free: false }
  ],
  energyPerBeat: Array(41).fill(0.5),
  kicks: [],
  mode: 'majeur',
  genre: 'rock',
  mainColor: { r: 1, g: 0, b: 0 },
  mainColorCustom: false,
  programSeed: 4,
  baseBpm: 120
}
const bytes = new Uint8Array([1, 2, 3])
const audioBuffer = { duration: 2 } as unknown as AudioBuffer

type FakeFn = ReturnType<typeof vi.fn>
interface Fakes {
  calls: string[]
  times: number[]
  frames: number[]
  encoder: { addFrame: FakeFn; finish: FakeFn; cancel: FakeFn }
  deps: RenderVideoDeps
  canvas: HTMLCanvasElement
  camera: () => ((t: number) => CameraPreset) | null
}

/** Fake scene and encoder recording their calls in order. */
function fakes(
  o: { failAt?: number; throwOnCreate?: boolean; sceneErrorAfter?: number } = {}
): Fakes {
  const calls: string[] = []
  const times: number[] = []
  const frames: number[] = []
  let camera: ((t: number) => CameraPreset) | null = null
  let clock = 1000
  const canvas = {} as HTMLCanvasElement
  const encoder = {
    addFrame: vi.fn(async (i: number) => {
      if (i === o.failAt) throw new Error('encodeur en panne')
      frames.push(i)
      calls.push(`addFrame ${i}`)
    }),
    finish: vi.fn(async () => {
      calls.push('finish')
      // The name main saved the video under (here another one: the target was locked).
      return 'Clics (2).mp4'
    }),
    cancel: vi.fn(async () => {
      calls.push('cancel')
    })
  }
  const deps: RenderVideoDeps = {
    pause: vi.fn(() => {
      calls.push('pause')
      uiStore.getState().setPlaying(false)
    }),
    loadAudio: vi.fn(async () => {
      calls.push('loadAudio')
      return audioBuffer
    }),
    mountStage: vi.fn(async (m) => {
      calls.push(`mount ${m.width}x${m.height}@${m.fps}`)
      camera = m.camera
      return {
        api: {
          canvas,
          renderAt: (t: number) => {
            // The playhead is the scene's to set; the fake records the time only.
            times.push(t)
            uiStore.getState().setPlayhead(t * 2)
          }
        },
        unmount: () => calls.push('unmount'),
        check: () => {
          // A scene error reported by React after the given frame (not thrown by renderAt).
          if (o.sceneErrorAfter !== undefined && times.length > o.sceneErrorAfter)
            throw new Error('scène cassée')
        }
      }
    }),
    createEncoder: vi.fn((e) => {
      calls.push(`createEncoder ${e.sinkId}`)
      if (o.throwOnCreate) throw new Error('pas de codec')
      return encoder
    }),
    abortSink: vi.fn(async (id: number) => {
      calls.push(`abortSink ${id}`)
    }),
    now: () => (clock += 100)
  }
  return { calls, times, frames, encoder, deps, canvas, camera: () => camera }
}

const options = (over: Partial<RenderVideoOptions> = {}): RenderVideoOptions => ({
  width: 1280,
  height: 720,
  fps: 30,
  start: 3,
  end: 5,
  camera: 'realisateur',
  sinkId: 7,
  onProgress: () => undefined,
  signal: new AbortController().signal,
  ...over
})

beforeEach(() => {
  projectStore.getState().setSong(song, { name: 'a.wav', bytes })
  projectStore.getState().setQuality('basse')
  uiStore.getState().setPlayhead(12.5)
  uiStore.getState().setPlaying(true)
})

describe('renderVideo', () => {
  it('2 s at 30 fps renders 60 frames at t = start + i/30', async () => {
    const f = fakes()
    await expect(renderVideo(options(), f.deps)).resolves.toEqual({
      status: 'done',
      fileName: 'Clics (2).mp4'
    })
    expect(f.times).toHaveLength(60)
    f.times.forEach((t, i) => expect(t).toBe(3 + i / 30))
    expect(f.frames).toEqual(Array.from({ length: 60 }, (_, i) => i))
    expect(f.deps.loadAudio).toHaveBeenCalledWith(bytes, 3, 5)
    expect(f.deps.createEncoder).toHaveBeenCalledWith({
      canvas: f.canvas,
      width: 1280,
      height: 720,
      fps: 30,
      audio: audioBuffer,
      sinkId: 7
    })
    expect(f.calls.slice(0, 4)).toEqual([
      'pause',
      'loadAudio',
      'mount 1280x720@30',
      'createEncoder 7'
    ])
    expect(f.calls.slice(-2)).toEqual(['finish', 'unmount'])
    expect(f.encoder.cancel).not.toHaveBeenCalled()
    // The scene's camera follows the « Réalisateur » shots of the range.
    const shots = directorShots(song, projectStore.getState().project.stage, { start: 3, end: 5 })
    expect(f.camera()!(4.2)).toEqual(cameraAt(shots, 4.2))
  })

  it('abort after 10 frames returns `cancelled` and calls `cancel`', async () => {
    const f = fakes()
    const ctrl = new AbortController()
    const result = await renderVideo(
      options({
        signal: ctrl.signal,
        onProgress: (p) => {
          if (p.frame === 10) ctrl.abort()
        }
      }),
      f.deps
    )
    expect(result).toEqual({ status: 'cancelled' })
    expect(f.times).toHaveLength(10)
    expect(f.encoder.cancel).toHaveBeenCalledTimes(1)
    expect(f.encoder.finish).not.toHaveBeenCalled()
    expect(f.calls.at(-1)).toBe('unmount')
  })

  it('an encoder error cancels, rethrows and restores the playhead', async () => {
    const f = fakes({ failAt: 5 })
    await expect(renderVideo(options(), f.deps)).rejects.toThrow('encodeur en panne')
    expect(f.encoder.cancel).toHaveBeenCalledTimes(1)
    expect(f.encoder.finish).not.toHaveBeenCalled()
    expect(uiStore.getState().playheadBeat).toBe(12.5)
    expect(uiStore.getState().playing).toBe(false)
    expect(projectStore.getState().project.ui.quality).toBe('basse')
    expect(f.calls.at(-1)).toBe('unmount')
  })

  it('progress reports increase and the last one is total', async () => {
    const f = fakes()
    const reports: { frame: number; total: number; elapsedSec: number; remainingSec: number }[] = []
    await renderVideo(options({ onProgress: (p) => reports.push(p) }), f.deps)
    expect(reports).toHaveLength(60)
    reports.forEach((p, i) => {
      expect(p.total).toBe(60)
      if (i > 0) {
        expect(p.frame).toBeGreaterThan(reports[i - 1].frame)
        expect(p.elapsedSec).toBeGreaterThan(reports[i - 1].elapsedSec)
      }
    })
    expect(reports.at(-1)!.frame).toBe(60)
    expect(reports.at(-1)!.remainingSec).toBe(0)
    // 0.1 s per frame (fake clock): after 30 frames, 30 left take 3 s.
    expect(reports[29].elapsedSec).toBeCloseTo(3, 9)
    expect(reports[29].remainingSec).toBeCloseTo(3, 9)
  })

  it('restores the playhead and leaves playback stopped after a normal end', async () => {
    const f = fakes()
    await renderVideo(options(), f.deps)
    expect(uiStore.getState().playheadBeat).toBe(12.5)
    expect(uiStore.getState().playing).toBe(false)
    expect(projectStore.getState().project.ui.quality).toBe('basse')
  })

  it('an encoder that fails to build deletes the file through the sink', async () => {
    const f = fakes({ throwOnCreate: true })
    await expect(renderVideo(options(), f.deps)).rejects.toThrow('pas de codec')
    expect(f.deps.abortSink).toHaveBeenCalledWith(7)
    expect(f.calls.at(-1)).toBe('unmount')
    expect(uiStore.getState().playheadBeat).toBe(12.5)
  })

  it('an abort before the first frame deletes the file and returns `cancelled`', async () => {
    const f = fakes()
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(renderVideo(options({ signal: ctrl.signal }), f.deps)).resolves.toEqual({
      status: 'cancelled'
    })
    expect(f.deps.abortSink).toHaveBeenCalledWith(7)
    expect(f.times).toHaveLength(0)
  })

  it('a cancel during finish returns `cancelled`', async () => {
    const f = fakes()
    const ctrl = new AbortController()
    f.encoder.finish.mockImplementation(async () => {
      ctrl.abort()
      await Promise.resolve()
      throw new Error(EXPORT_CANCELLED)
    })
    await expect(renderVideo(options({ signal: ctrl.signal }), f.deps)).resolves.toEqual({
      status: 'cancelled'
    })
    expect(f.encoder.cancel).toHaveBeenCalled()
  })

  it('the audio covers exactly the frames rendered', async () => {
    const f = fakes()
    // 1.01 s at 30 fps rounds to 30 frames: the audio stops at 1 s too.
    await renderVideo(options({ start: 2, end: 3.01 }), f.deps)
    expect(f.times).toHaveLength(30)
    expect(f.deps.loadAudio).toHaveBeenCalledWith(bytes, 2, 3)
  })

  it('a shortened song: the sound comes from what is kept of its file', async () => {
    const trim = { start: 10, end: 14.5 }
    projectStore.getState().setSong(song, { name: 'a.wav', bytes, trim })
    const f = fakes()
    await renderVideo(options(), f.deps)
    expect(f.deps.loadAudio).toHaveBeenCalledWith(bytes, 13, 14.5)
  })

  it('a scene error reported after the last frame fails the export instead of finishing', async () => {
    const f = fakes({ sceneErrorAfter: 59 })
    await expect(renderVideo(options(), f.deps)).rejects.toThrow('scène cassée')
    expect(f.encoder.finish).not.toHaveBeenCalled()
    expect(f.encoder.cancel).toHaveBeenCalledTimes(1)
  })

  it('a failed delete is logged and the original error is the one rethrown', async () => {
    const f = fakes({ failAt: 3 })
    f.encoder.cancel.mockImplementation(async () => {
      throw new Error('suppression impossible')
    })
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      await expect(renderVideo(options(), f.deps)).rejects.toThrow('encodeur en panne')
      expect(log).toHaveBeenCalledTimes(1)
      expect(String(log.mock.calls[0])).toContain('suppression impossible')
    } finally {
      log.mockRestore()
    }
  })

  it('a failed delete on a plain cancel is logged', async () => {
    const f = fakes()
    ;(f.deps.abortSink as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      throw new Error('fichier verrouillé')
    })
    const ctrl = new AbortController()
    ctrl.abort()
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      await expect(renderVideo(options({ signal: ctrl.signal }), f.deps)).resolves.toEqual({
        status: 'cancelled'
      })
      expect(String(log.mock.calls[0])).toContain('fichier verrouillé')
    } finally {
      log.mockRestore()
    }
  })
})
