import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project } from '@core/model/types'
import { newSetlistSong, type SetlistSong, type TransitionKind } from '@core/setlist/setlist'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { setlistStore } from '../../src/renderer/src/store/setlistStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import type { ReadSong } from '../../src/renderer/src/setlist/readSong'
import { walkAt } from '@core/setlist/walk'
import { interludeNow, stageInterlude, stageLight } from '../../src/renderer/src/setlist/stageInterlude'
import { cameraPresets, type CameraPreset } from '../../src/renderer/src/three/cameraPresets'
import {
  renderConcert,
  type RenderConcertDeps,
  type RenderConcertOptions
} from '../../src/renderer/src/export/renderConcert'
import type { AudioFeed } from '../../src/renderer/src/export/encoder'
import { showProject } from '../helpers/shows'

const FPS = 10
interface Shown {
  title: string
  t: number
  clock: number
  dark: number
  wait: number
  pose: CameraPreset
}
let files: Record<string, ReadSong>
let shown: Shown[]
let calls: string[]
/** For each frame, the song that ended whose special effects may still be seen. */
let left: (string | undefined)[]
let put: [number, number][]
let sound: AudioFeed | null
let decoded: string[]
let mountedOn: string | undefined

const title = (): string | undefined => projectStore.getState().project.song?.title
function song(path: string, durationSec = 2, change: (p: Project) => void = () => {}): void {
  const p = showProject({ title: path, durationSec })
  change(p)
  files[path] = { status: 'ok', project: p, audio: { name: 'a', bytes: new TextEncoder().encode(path) } } as ReadSong
}
const list = (...items: [string, TransitionKind, number][]): SetlistSong[] =>
  items.map(([path, kind, sec]) => ({ ...newSetlistSong(path), transition: { kind, sec } }))

function deps(over: Partial<RenderConcertDeps> = {}): RenderConcertDeps {
  let camera: (t: number) => CameraPreset
  return {
    pause: () => calls.push('pause'),
    read: async (path) => files[path] ?? { status: 'absent' },
    loadAudio: async (bytes, start, end) => {
      const name = new TextDecoder().decode(bytes)
      if (name.startsWith('muet')) throw new Error('decode')
      decoded.push(name)
      return { name, start, end } as unknown as AudioBuffer
    },
    createSound: () => {
      let frames = 0
      return {
        put: (at, b) => put.push([at, (b as unknown as { end: number }).end]),
        extend: (to) => (frames = to),
        frames: () => frames,
        read: () => ({}) as AudioBuffer,
        held: () => 0
      }
    },
    mountStage: async (o) => {
      calls.push('mount')
      mountedOn = title()
      camera = o.camera
      return {
        api: {
          canvas: {} as HTMLCanvasElement,
          settled: async (p) => {
            expect(projectStore.getState().project).toBe(p)
            calls.push(`settled ${p.song!.title}`)
          },
          renderAt: (t, clock = t) => {
            const { dark, wait } = stageLight()
            left.push(stageInterlude()?.left?.project.song?.title)
            shown.push({ title: title()!, t, clock, dark, wait, pose: camera(t) })
          }
        },
        unmount: () => calls.push('unmount'),
        check: () => {}
      }
    },
    createEncoder: (o) => {
      sound = o.audio as AudioFeed
      return {
        addFrame: async () => {},
        finish: async () => {
          calls.push('finish')
          return 'Concert.mp4'
        },
        cancel: async () => {
          calls.push('cancel')
        }
      }
    },
    abortSink: async () => {
      calls.push('abortSink')
    },
    now: () => 0,
    ...over
  }
}
const options = (songs: SetlistSong[], over: Partial<RenderConcertOptions> = {}): RenderConcertOptions => ({
  songs, width: 640, height: 360, fps: FPS, camera: 'realisateur', sinkId: 3,
  onProgress: () => {}, signal: new AbortController().signal, ...over
})
const of = (name: string): Shown[] => shown.filter((s) => s.title === name)

let open: ReturnType<typeof projectStore.getState>
beforeEach(() => {
  files = {}
  shown = []
  calls = []
  left = []
  put = []
  decoded = []
  sound = null
  mountedOn = undefined
  setlistStore.getState().reset()
  projectStore.getState().loadFrom(showProject({ title: 'Ouvert' }), { name: 'o', bytes: new Uint8Array([9]) }, 'C:\\o.show')
  projectStore.getState().setStage({ haze: 0.9 })
  uiStore.getState().setPlayhead(7)
  open = { ...projectStore.getState() }
  for (const s of ['A', 'B', 'C']) song(s)
})
const givenBack = (): void => {
  const now = projectStore.getState()
  expect(now.project).toBe(open.project)
  for (const k of ['audio', 'past', 'future', 'dirty', 'filePath'] as const) expect(now[k], k).toBe(open[k])
  expect(uiStore.getState().playheadBeat).toBe(7)
  expect(stageInterlude()).toBeNull()
}

describe('the whole concert in one video', () => {
  it('films every song and what is between them, picture and sound at the same time', async () => {
    const r = await renderConcert(options(list(['A', 'tamisee', 3], ['B', 'noir', 2], ['C', 'noir', 9])), deps())
    expect(r).toEqual({ status: 'done', fileName: 'Concert.mp4', skipped: [] })
    // 2 + 3 + 2 + 2 + 2 s, 0.8 s to go dark, and one frame all black.
    expect(shown).toHaveLength(119)
    shown.forEach((s, i) => expect(s.clock).toBeCloseTo(i / FPS))
    // Each song from its first instant, where its sound is.
    expect(put).toEqual([[0, 2], [5 * 48000, 2], [9 * 48000, 2]])
    for (const [name, at] of [['A', 0], ['B', 50], ['C', 90]] as const)
      for (const k of [0, 1, 19]) expect(shown[at + k]).toMatchObject({ title: name, t: k / FPS })
    expect(sound!.frames()).toBeCloseTo(11.9 * 48000)
    expect(mountedOn).toBe('A')
    expect(calls.at(-1)).toBe('unmount')
    givenBack()
  })

  it('shows the light of each transition, and goes dark at the end', async () => {
    await renderConcert(options(list(['A', 'tamisee', 3], ['B', 'noir', 2])), deps())
    expect(shown[19]).toMatchObject({ dark: 0, wait: 0 })
    expect(shown[35]).toMatchObject({ dark: 0, wait: 1 })
    expect(shown[49]).toMatchObject({ title: 'B', t: 0, wait: 1 })
    // The first beat, then the song's light takes over in 0.25 s.
    expect([50, 51, 52].map((i) => shown[i].wait)).toEqual([1, expect.closeTo(0.6), expect.closeTo(0.2)])
    expect(shown[53]).toMatchObject({ dark: 0, wait: 0 })
    expect(shown[69].dark).toBe(0)
    expect(shown.at(-1)!.dark).toBeCloseTo(1)
  })

  it('changes a different stage in the dark, once it is drawn', async () => {
    song('B', 2, (p) => (p.stage.width = 15))
    await renderConcert(options(list(['A', 'couleur', 3], ['B', 'noir', 2])), deps())
    expect(of('B')[0].dark).toBeCloseTo(1)
    expect(calls).toContain('settled B')
    expect(shown[45].dark).toBe(0)
    expect([left[19], left[20], left[27], left[28], left[69]]).toEqual([undefined, 'A', 'A', undefined, undefined])
  })

  it('passes over what cannot be played, without a hole, and says so', async () => {
    song('muet')
    const songs = list(['X', 'noir', 5], ['A', 'noir', 2], ['muet', 'noir', 7], ['B', 'noir', 2], ['Y', 'noir', 2])
    const r = await renderConcert(options(songs), deps())
    expect(r).toMatchObject({ status: 'done', skipped: ['X : fichier introuvable', 'muet : son illisible', 'Y : fichier introuvable'] })
    expect(shown).toHaveLength(20 + 20 + 20 + 9)
    expect(of('muet')).toEqual([])
    givenBack()
  })

  it('nothing to film: the file goes, with an explanation', async () => {
    await expect(renderConcert(options(list(['X', 'noir', 1])), deps())).rejects.toThrow('Aucun morceau')
    expect(calls).toContain('abortSink')
    expect(calls).not.toContain('mount')
    givenBack()
  })

  it('decodes a song only when its turn comes', async () => {
    const seen: number[] = []
    await renderConcert(
      options(list(['A', 'noir', 2], ['B', 'noir', 2], ['C', 'noir', 2]), { onProgress: () => seen.push(decoded.length) }),
      deps()
    )
    expect(seen[18]).toBe(1)
    expect(seen[45]).toBe(2)
  })

  it('gives the project back when cancelled, at any moment', async () => {
    const total = 20 + 20 + 20 + 9
    for (const at of [1, 19, 20, 21, 28, 39, 41, total]) {
      calls = []
      const ctrl = new AbortController()
      const r = await renderConcert(
        options(list(['A', 'tamisee', 2], ['B', 'noir', 2]), {
          signal: ctrl.signal,
          onProgress: (p) => {
            if (p.frame === at) ctrl.abort()
          }
        }),
        deps()
      )
      expect(r, `${at}`).toEqual({ status: 'cancelled' })
      expect(calls, `${at}`).toContain('cancel')
      expect(calls, `${at}`).not.toContain('finish')
      givenBack()
    }
  })

  it('gives it back after an error of the scene, also while a song is put on it', async () => {
    song('B', 2, (p) => (p.stage.width = 15))
    const broken = deps()
    const mount = broken.mountStage
    broken.mountStage = async (o) => {
      const m = await mount(o)
      m.api.settled = () => Promise.reject(new Error('scène cassée'))
      return m
    }
    await expect(renderConcert(options(list(['A', 'noir', 2], ['B', 'noir', 2])), broken)).rejects.toThrow('scène cassée')
    expect(calls).toContain('cancel')
    givenBack()
  })

  it('« Réalisateur » shows the whole stage during a lit transition; a fixed camera stays', async () => {
    const wide = cameraPresets((files.A as { project: Project }).project.stage).face
    const songs = list(['A', 'public', 3], ['B', 'noir', 2])
    await renderConcert(options(songs), deps())
    for (const i of [20, 30, 49]) expect(shown[i].pose).toEqual(wide)
    shown = []
    await renderConcert(options(songs, { camera: 'plongee' }), deps())
    expect(new Set(shown.map((s) => JSON.stringify(s.pose))).size).toBe(1)
  })

  it('the progress ends at its total, right from the start when the list was read', async () => {
    const songs = list(['A', 'noir', 2], ['B', 'noir', 2])
    setlistStore.setState({ songs })
    for (const s of songs)
      setlistStore.getState().setInfo(s.id, s.path, { status: 'ok', durationSec: 2, members: [] } as never)
    const seen: { frame: number; total: number }[] = []
    await renderConcert(options(songs, { onProgress: (p) => seen.push(p) }), deps())
    expect(new Set(seen.map((p) => p.total))).toEqual(new Set([69]))
    expect(seen.at(-1)!.frame).toBe(69)
  })

  it('the band walks on before the first song, off and back between two, off at the end', async () => {
    const band = (p: Project): void => {
      p.members = [{
        id: 'l', name: 'Léa', instrument: 'guitare', sings: false, second: null, rotationY: 0, position: { x: 2, y: 0, z: -3 }, look: {}
      } as never]
    }
    song('A', 2, band)
    song('B', 2, band)
    const seen: { x: number | undefined; now: number }[] = []
    const d = deps()
    const mount = d.mountStage
    d.mountStage = async (o) => {
      const m = await mount(o)
      const { renderAt } = m.api
      m.api.renderAt = (t, clock) => {
        const walk = stageInterlude()?.walks.get('l')
        seen.push({ x: walk && walkAt(walk, interludeNow()).x, now: interludeNow() })
        renderAt(t, clock)
      }
      return m
    }
    const songs = list(['A', 'tamisee', 12], ['B', 'noir', 2])
    songs[0].transition.leave = true
    const totals: number[] = []
    await renderConcert(
      options(songs, { entrance: true, exit: true, onProgress: (p) => totals.push(p.total) }), d
    )
    // 6.2 s of entrance, 2 + 12 + 2 s, 6 s to walk off, 0.8 s to go dark and one frame.
    expect(shown).toHaveLength(62 + 160 + 60 + 9)
    expect(totals.at(-1)).toBe(shown.length)
    expect(put).toEqual([[6.2 * 48000, 2], [20.2 * 48000, 2]])
    expect(shown[0].dark).toBeCloseTo(1)
    expect(shown[10]).toMatchObject({ title: 'A', t: 0, dark: 0, wait: 1 })
    expect(seen[0].x).toBeGreaterThan(5)
    expect(seen[60].x).toBeCloseTo(2)
    expect(shown[62]).toMatchObject({ title: 'A', t: 0 })
    expect(shown[70]).toMatchObject({ dark: 0, wait: 0 })
    // Between the two: off, the other song, and back.
    expect(seen[82 + 57].x).toBeGreaterThan(5)
    expect(shown[82 + 57].title).toBe('A')
    expect(shown[82 + 60].title).toBe('B')
    expect(seen[82 + 118].x).toBeCloseTo(2)
    expect(shown[82 + 58].dark).toBe(0)
    // The end.
    expect(seen[222 + 59].x).toBeGreaterThan(5)
    expect(shown[222 + 59].dark).toBe(0)
    expect(shown.at(-1)!.dark).toBeCloseTo(1)
    givenBack()
  })

  it('has the musicians walk on the clock of the video', async () => {
    const at = (x: number) => (p: Project): void => {
      p.members = [{
        id: 'l', name: 'Léa', instrument: 'guitare', sings: false, second: null, rotationY: 0, position: { x, y: 0, z: -3 }, look: {}
      } as never]
    }
    song('A', 2, at(-2))
    song('B', 2, at(2))
    const until: (number | undefined)[] = []
    const d = deps()
    const mount = d.mountStage
    d.mountStage = async (o) => {
      const m = await mount(o)
      const { renderAt } = m.api
      m.api.renderAt = (t, clock) => {
        until.push(stageInterlude()?.walks.get('l')?.until)
        renderAt(t, clock)
      }
      return m
    }
    await renderConcert(options(list(['A', 'tamisee', 5], ['B', 'noir', 2])), d)
    expect(until[27]).toBeUndefined()
    expect(until[30]).toBeCloseTo(0.8 + 4 / 1.3)
  })
})
