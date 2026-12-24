// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTransport, type Transport } from '../../src/renderer/src/audio/transport'
import type { Player } from '../../src/renderer/src/audio/player'
import { createProjectStore, type ProjectStore } from '../../src/renderer/src/store/projectStore'
import { createSetlistStore, type SetlistStore } from '../../src/renderer/src/store/setlistStore'
import { createUiStore, type UiStore } from '../../src/renderer/src/store/uiStore'
import { createSetlistRunner, type SetlistRunner } from '../../src/renderer/src/setlist/setlistRunner'
import { interludeNow, stageInterlude, stageLight } from '../../src/renderer/src/setlist/stageInterlude'
import type { ReadSong } from '../../src/renderer/src/setlist/readSong'
import type { Walk } from '@core/setlist/walk'
import { constantGrid } from '@core/time/beatGrid'
import { showProject } from '../helpers/shows'

let project: ProjectStore
let ui: UiStore
let setlist: SetlistStore
let transport: Transport
let runner: SetlistRunner
let end: (atSec?: number) => void
let played: (string | undefined)[]
/** What each path gives, and how long its decoding takes. */
let files: Record<string, { read: ReadSong; decodeMs: number }>
let readMs: number

const title = (): string | undefined => project.getState().project.song?.title
const view = (): ReturnType<SetlistRunner['view']['getState']> => runner.view.getState()
/** The picture is dark, or going so. */
const dark = (): boolean => {
  const i = stageInterlude()
  return i !== null && i.darkFrom !== null && i.start === null && (i.kind === 'noir' || i.changed === null)
}
const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function song(path: string, decodeMs = 100): void {
  const p = showProject({ title: path })
  p.ui.quality = 'haute'
  files[path] = { read: { status: 'ok', project: p, audio: { name: 'a.wav', bytes: new TextEncoder().encode(path) } } as ReadSong, decodeMs }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  files = {}
  readMs = 50
  played = []
  project = createProjectStore()
  ui = createUiStore()
  setlist = createSetlistStore()
  let ended = (): void => {}
  let sec = 0
  const player: Player = {
    load: async (bytes) => {
      const f = files[new TextDecoder().decode(bytes)]
      await wait(f?.decodeMs ?? 0)
      if (f && f.decodeMs < 0) throw new Error('decode')
    },
    play: (from) => {
      sec = from
      played.push(title())
    },
    pause: () => {},
    currentSec: () => sec,
    onEnded: (cb) => {
      ended = cb
    },
    setVolume: () => {},
    setClicks: () => {}
  }
  end = (atSec) => {
    sec = atSec ?? sec
    ended()
  }
  // The open project: a song with an edit that is not saved.
  project.getState().loadFrom(showProject({ title: 'Ouvert' }), { name: 'o.wav', bytes: new Uint8Array([9]) }, 'C:\\ouvert.show')
  project.getState().setStage({ haze: 0.9 })
  transport = createTransport(player, project, ui, { request: () => 0, cancel: () => {} })
  runner = createSetlistRunner({
    project, ui, setlist, transport,
    read: async (path) => {
      await wait(readMs)
      return files[path]?.read ?? { status: 'absent' }
    }
  })
  for (const p of ['A', 'B', 'C']) song(p)
  setlist.getState().add(['A', 'B', 'C'])
})
afterEach(() => vi.useRealTimers())

describe('playing a setlist', () => {
  it('plays the songs in order, dark in between for the time set, then gives the project back', async () => {
    await pass(10)
    const before = { ...project.getState() }
    ui.getState().setPlayhead(7)
    ui.getState().setLoop({ start: 4, end: 8 })
    setlist.getState().setTransition(setlist.getState().songs[0].id, { sec: 6 })
    runner.start()
    expect(ui.getState().setlist).toBe(true)
    expect(view()).toMatchObject({ phase: 'entracte', index: 0 })
    expect(dark()).toBe(true)
    // Nothing changes on stage before the light is out.
    await pass(700)
    expect(title()).toBe('Ouvert')
    await pass(400)
    expect(view()).toMatchObject({ phase: 'joue', index: 0 })
    expect(dark()).toBe(false)
    expect([played, ui.getState().playheadBeat, ui.getState().loop]).toEqual([['A'], 0, null])
    expect(project.getState()).toMatchObject({ dirty: true, filePath: 'C:\\ouvert.show', past: [], future: [] })
    expect(project.getState().project.ui.quality).toBe(before.project.ui.quality)

    end()
    expect(view()).toMatchObject({ phase: 'entracte', index: 1 })
    expect(dark()).toBe(true)
    await pass(5900)
    expect(played).toEqual(['A'])
    await pass(200)
    expect(played).toEqual(['A', 'B'])
    end()
    await pass(4100)
    end()
    expect(view()).toMatchObject({ phase: 'fin', index: 2 })
    expect(dark()).toBe(true)
    await pass(1000)
    expect(view()).toMatchObject({ phase: 'arret', index: null, skipped: [] })
    const { project: p, audio, past, future, dirty, filePath } = before
    expect(project.getState()).toMatchObject({ audio, dirty, filePath })
    expect(project.getState().project).toBe(p)
    expect([project.getState().past, project.getState().future]).toEqual([past, future])
    expect([ui.getState().playheadBeat, ui.getState().loop, ui.getState().setlist]).toEqual([7, { start: 4, end: 8 }, false])
    project.getState().undo()
    expect(project.getState().project.stage.haze).not.toBe(0.9)
  })

  it('stays dark longer when the next song is long to load', async () => {
    song('B', 9000)
    runner.start()
    await pass(1100)
    end()
    await pass(8000)
    expect(view()).toMatchObject({ phase: 'entracte' })
    expect(dark()).toBe(true)
    await pass(3000)
    expect(played).toEqual(['A', 'B'])
  })

  it('pausing is not the end of the song', async () => {
    runner.start(1)
    await pass(1100)
    runner.togglePause()
    expect([view().phase, ui.getState().playing]).toEqual(['pause', false])
    await pass(9000)
    expect(played).toEqual(['B'])
    runner.togglePause()
    expect([view().phase, ui.getState().playing]).toEqual(['joue', true])
    runner.togglePause()
    runner.next()
    await pass(4100)
    expect([played.at(-1), view().phase]).toEqual(['C', 'joue'])
    runner.next()
    expect(view()).toMatchObject({ phase: 'joue', index: 2 })
  })

  it('« suivant » in the dark goes one further; nothing of the dropped song starts', async () => {
    runner.start()
    await pass(30)
    runner.next()
    runner.next()
    await pass(20000)
    expect(played).toEqual(['C'])
  })

  it('stopping at any moment gives the project back, and nothing starts later', async () => {
    for (const ms of [0, 30, 700, 850, 905, 1100, 1500]) {
      runner.start()
      await pass(ms)
      runner.stop()
      expect([title(), ui.getState().setlist, ui.getState().playing, view().phase], `${ms} ms`).toEqual(['Ouvert', false, false, 'arret'])
      const n = played.length
      await pass(20000)
      expect([title(), played.length], `${ms} ms`).toEqual(['Ouvert', n])
      expect(ui.getState().audioStatus).toBe('ready')
    }
    runner.stop()
  })

  it('passes over the songs it cannot play, and says so', async () => {
    song('B', -1)
    delete files.A
    runner.start()
    await pass(20000)
    expect(played).toEqual(['C'])
    expect(view().skipped).toEqual(['A : fichier introuvable', 'B : son illisible'])
    delete files.C
    runner.stop()
    runner.start()
    await pass(20000)
    expect(view()).toMatchObject({ phase: 'arret' })
    expect(dark()).toBe(false)
    expect(view().skipped).toHaveLength(3)
    expect(title()).toBe('Ouvert')
  })

  it('a file whose reading fails outright is passed over', async () => {
    Object.defineProperty(files, 'A', { get: () => { throw new Error('disk') } })
    runner.start()
    await pass(5000)
    expect([played, view().skipped]).toEqual([['B'], ['A : fichier illisible']])
  })

  it('does not start over an export, a live song, a tempo search or an import', async () => {
    const st = ui.getState()
    for (const set of [st.setExporting, st.setLive, st.setRetracking]) {
      set(true)
      runner.start()
      expect(ui.getState().setlist).toBe(false)
      set(false)
    }
    const done = st.beginFileWork()
    runner.start()
    expect(ui.getState().setlist).toBe(false)
    done()
    setlist.getState().reset()
    runner.start()
    expect(ui.getState().setlist).toBe(false)
  })

  it('starting stops the open song; the song read at its turn updates the list', async () => {
    await pass(10)
    transport.play()
    runner.start()
    expect(ui.getState().playing).toBe(false)
    await pass(1100)
    const { songs, infos } = setlist.getState()
    expect(infos[songs[0].id]).toMatchObject({ status: 'ok', durationSec: 16 })
  })
})

describe('a lit transition', () => {
  const settle = async (kind: 'tamisee' | 'couleur' | 'public', sec = 6): Promise<void> => {
    for (const s of setlist.getState().songs) setlist.getState().setTransition(s.id, { kind, sec })
    runner.start()
    await pass(1400)
    expect(view().phase).toBe('joue')
  }
  const show = (path: string): ReturnType<typeof showProject> => (files[path].read as { project: ReturnType<typeof showProject> }).project
  const place = (path: string, x: number): void => {
    show(path).members = [{
      id: 'lea', name: 'Léa', instrument: 'guitare', sings: false, second: null, rotationY: 0,
      position: { x, y: 0, z: -3 }, look: {}
    } as never]
  }

  it('holds from the end of a song to the first beat of the next, the same stage staying lit', async () => {
    show('B').song!.mainColor = { r: 0, g: 1, b: 0 }
    await settle('couleur')
    expect(stageLight()).toEqual({ dark: 0, wait: 0, idle: 0 })
    end()
    expect(stageInterlude()).toMatchObject({ kind: 'couleur', darkFrom: null, start: null })
    await pass(1000)
    expect(title()).toBe('B')
    expect(stageInterlude()).toMatchObject({ color: { r: 0, g: 1, b: 0 }, darkFrom: null })
    expect(stageLight()).toEqual({ dark: 0, wait: 1, idle: 1 })
    await pass(4900)
    expect(played).toEqual(['A'])
    await pass(150)
    expect(played).toEqual(['A', 'B'])
    await pass(300)
    expect(stageLight()).toEqual({ dark: 0, wait: 0, idle: 0 })
  })

  it('changes the scene in a short black', async () => {
    show('B').stage.width = 14
    await settle('tamisee')
    end()
    let changedIn = 0
    let was = title()
    for (let ms = 0; ms < 1500; ms += 10) {
      await pass(10)
      if (title() !== was) changedIn = stageLight().dark
      was = title()
    }
    expect(title()).toBe('B')
    expect(changedIn).toBeCloseTo(1)
    expect(stageLight()).toEqual({ dark: 0, wait: 1, idle: 1 })
  })

  it('waits at the first instant of the song, not at its beat 0', async () => {
    show('B').song!.grid = constantGrid(120, 16, -1)
    await settle('tamisee')
    end()
    await pass(1500)
    expect(title()).toBe('B')
    expect(ui.getState().playheadBeat).toBeCloseTo(2)
    expect(stageInterlude()!.left).toMatchObject({ project: { song: { title: 'A' } } })
  })

  it('a black cut short goes on from where it is, never through the light', async () => {
    show('B').stage.width = 14
    await settle('tamisee', 4)
    for (const again of [650, 900, 1200]) {
      runner.stop()
      await pass(100)
      runner.start()
      await pass(1500)
      end()
      let was = stageLight().dark
      for (let ms = 0; ms < 2600; ms += 10) {
        if (ms === again) runner.next()
        await pass(10)
        const { dark } = stageLight()
        expect(Math.abs(dark - was), `${again} ${ms}`).toBeLessThan(0.05)
        was = dark
      }
      // What the last song fired is not seen on another stage.
      expect(stageInterlude()!.left).toBeNull()
    }
  })

  it('has the musicians walk to their new place, there before the first beat', async () => {
    place('A', -2)
    place('B', 1)
    await settle('public')
    end()
    await pass(1000)
    const walk = stageInterlude()!.walks.get('lea')!
    expect(walk.start.x).toBe(-2)
    expect(walk.end.x).toBe(1)
    expect(walk.from).toBeCloseTo(stageInterlude()!.changed!)
    expect(walk.until).toBeLessThan(6)
  })

  it('holds the light while a long song loads, and starts as soon as it can', async () => {
    song('B', 9000)
    await settle('tamisee', 2)
    end()
    await pass(8000)
    expect(stageLight()).toEqual({ dark: 0, wait: 1, idle: 1 })
    expect(view().phase).toBe('entracte')
    await pass(2500)
    expect(played).toEqual(['A', 'B'])
  })

  it('goes dark after the last song, also when the last ones cannot be played', async () => {
    delete files.C
    await settle('tamisee', 3)
    runner.next()
    await pass(3100)
    expect(played).toEqual(['A', 'B'])
    end()
    await pass(600)
    expect(view().phase).toBe('fin')
    expect(stageLight().dark).toBe(1)
    await pass(1000)
    expect([view().phase, stageInterlude()]).toEqual(['arret', null])
  })

  it('« suivant » twice keeps the light and the clock going', async () => {
    await settle('tamisee')
    runner.next()
    await pass(1500)
    const t = interludeNow()
    runner.next()
    expect(interludeNow()).toBeCloseTo(t)
    expect(stageLight().wait).toBe(1)
    await pass(6200)
    expect(played).toEqual(['A', 'C'])
  })

  it('the band stays where the song left it when it ends', async () => {
    await settle('tamisee')
    end(16)
    // 16 s at 120 BPM: the part ends at beat 32.
    expect(ui.getState().playheadBeat).toBeLessThan(32)
    expect(ui.getState().playheadBeat).toBeGreaterThan(31.9)
  })
})

describe('walking on and off the stage', () => {
  const members = [{
    id: 'lea', name: 'Léa', instrument: 'guitare', sings: false, second: null, rotationY: 0,
    position: { x: 2, y: 0, z: -3 }, look: {}
  } as never]
  const walk = (): Walk | undefined => stageInterlude()?.walks.get('lea')
  beforeEach(async () => {
    for (const { read } of Object.values(files))
      (read as { project: ReturnType<typeof showProject> }).project.members = members
    const { songs, setInfo, setTransition } = setlist.getState()
    for (const s of songs) {
      setInfo(s.id, s.path, { status: 'ok', durationSec: 16, members } as never)
      setTransition(s.id, { kind: 'tamisee' })
    }
  })

  it('the band comes in on the lit stage of the first song, which starts once it is there', async () => {
    runner.start()
    await pass(1500)
    expect(title()).toBe('A')
    expect(played).toEqual([])
    expect(stageLight()).toMatchObject({ dark: 0, wait: 1 })
    expect(walk()).toMatchObject({ enters: true })
    expect(walk()!.start.x).toBeGreaterThan(5)
    expect(walk()!.end.x).toBe(2)
    expect(walk()!.until).toBeLessThan(7)
    await pass(5600)
    expect(played).toEqual(['A'])
  })

  it('not when the user does not want it, nor from another song than the first', async () => {
    setlist.getState().setWalkOn({ entrance: false })
    runner.start()
    await pass(1100)
    expect(played).toEqual(['A'])
    runner.stop()
    setlist.getState().setWalkOn({ entrance: true })
    runner.start(1)
    await pass(1100)
    expect(played).toEqual(['A', 'B'])
  })

  it('a transition where they leave: off, then back, with time for both', async () => {
    const [a] = setlist.getState().songs
    setlist.getState().setTransition(a.id, { leave: true })
    expect(setlist.getState().songs[0].transition).toEqual({ kind: 'tamisee', sec: 12, leave: true })
    runner.start()
    await pass(7200)
    end()
    await pass(100)
    expect(walk()).toMatchObject({ leaves: true })
    expect(walk()!.end.x).toBeGreaterThan(5)
    await pass(5000)
    expect(title()).toBe('A')
    expect(walk()!.until).toBeLessThan(5.9)
    await pass(1000)
    expect(title()).toBe('B')
    expect(walk()).toMatchObject({ enters: true })
    expect(stageLight().dark).toBe(0)
    await pass(6000)
    expect(played).toEqual(['A', 'B'])
  })

  it('a long song to load leaves them the time to come back', async () => {
    song('B', 100)
    ;(files.B.read as { project: ReturnType<typeof showProject> }).project.members = members
    const [a] = setlist.getState().songs
    setlist.getState().setTransition(a.id, { leave: true })
    runner.start(0)
    await pass(7200)
    readMs = 11_500
    end()
    await pass(12_500)
    expect([title(), played]).toEqual(['B', ['A']])
    expect(walk()).toMatchObject({ enters: true })
    await pass(3000)
    expect(played).toEqual(['A', 'B'])
  })

  it('« suivant » while they come in: they start again from the sides, in the dark', async () => {
    const [a] = setlist.getState().songs
    setlist.getState().setTransition(a.id, { leave: true })
    runner.start()
    await pass(7200)
    end()
    await pass(8000)
    expect(title()).toBe('B')
    runner.next()
    let dark = 0
    for (let ms = 0; ms < 1000 && title() === 'B'; ms += 10) {
      await pass(10)
      dark = stageLight().dark
    }
    expect(title()).toBe('C')
    expect(dark).toBeCloseTo(1)
    expect(walk()).toMatchObject({ enters: true })
  })

  it('after the last song they walk off, then the light goes', async () => {
    runner.start(2)
    await pass(1100)
    end()
    await pass(3000)
    expect(view().phase).toBe('fin')
    expect(walk()).toMatchObject({ leaves: true })
    expect(stageLight()).toMatchObject({ dark: 0, wait: 1 })
    await pass(3500)
    expect(stageLight().dark).toBe(1)
    await pass(700)
    expect([view().phase, title()]).toEqual(['arret', 'Ouvert'])
  })
})
