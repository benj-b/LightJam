// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLiveRunner, type LiveRunner } from '../../src/renderer/src/live/liveRunner'
import { createMidiMonitor } from '../../src/renderer/src/midi/midiMonitor'
import { createProjectStore, type ProjectStore } from '../../src/renderer/src/store/projectStore'
import { createUiStore, type UiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Project, Section } from '@core/model/types'
import { fakeAccess, fakeInput, type FakeInput } from '../helpers/fakeMidi'

function withSong(sections: [string, number, number, boolean?][]): Project {
  const p = createEmptyProject('Test')
  p.song = {
    kind: 'compo', title: 'T', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: 60,
    grid: constantGrid(120, 60),
    sections: sections.map(([kind, start, end, free], i) => ({
      id: `s${i}`, name: kind, kind, start, end, free: free ?? false
    })) as Section[],
    energyPerBeat: [], kicks: [], mode: 'mineur', genre: 'rock', mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
  return p
}
const SONG: [string, number, number][] = [['couplet', 0, 32], ['refrain', 32, 64]]

let now = 0
let lastTick = 0
let project: ProjectStore
let ui: UiStore
let qc: FakeInput
let runner: LiveRunner
let frame: (() => void) | null = null

/** Runs until `ms`, a frame every 20 ms, the device sending its clock at `bpm` (0: silent). */
function until(ms: number, bpm = 0): void {
  const step = bpm > 0 ? 60000 / bpm / 24 : Infinity
  // One clock from a call to the next, as a real device's.
  let tick = Math.max(now, Math.min(lastTick + step, now + step))
  while (now < ms) {
    const next = Math.min(ms, now + 20)
    while (tick <= next) {
      qc.send([0xf8], tick)
      lastTick = tick
      tick += step
    }
    now = next
    const f = frame
    frame = null
    f?.()
  }
}
const beat = (): number => ui.getState().playheadBeat

beforeEach(async () => {
  now = 0
  lastTick = 0
  frame = null
  localStorage.clear()
  project = createProjectStore()
  project.getState().loadFrom(withSong(SONG), null, null)
  ui = createUiStore()
  qc = fakeInput('a', 'QC')
  runner = createLiveRunner({
    monitor: createMidiMonitor({
      request: async () => fakeAccess([qc]) as unknown as MIDIAccess,
      timeOrigin: 0
    }),
    project,
    ui,
    now: () => now,
    frames: { request: (cb) => ((frame = cb), 1), cancel: () => (frame = null) }
  })
  await runner.open()
})
afterEach(() => {
  runner.close()
  vi.restoreAllMocks()
})

describe('live runner', () => {
  it('moves the playhead at the tempo of the device, and blocks the app meanwhile', () => {
    until(4000, 126)
    expect(beat()).toBe(0)
    expect(ui.getState().live).toBe(false)
    runner.start()
    expect(ui.getState().live).toBe(true)
    until(14000, 126)
    expect(beat()).toBeCloseTo(21, 1)
    expect(runner.view.getState().show).toMatchObject({ source: 'recu', section: 0 })
    expect(runner.view.getState().device).toBe('QC')
    runner.stop()
    expect([beat(), ui.getState().live]).toEqual([0, false])
  })

  it('a bad tap does not make the lights run away', () => {
    until(4000, 120)
    runner.start()
    until(10000, 120)
    until(20000, 240)
    until(25000, 93)
    // 21 s at 120 BPM.
    expect(beat()).toBeCloseTo(42, 0)
    expect(runner.view.getState().received).toBeCloseTo(93, 0)
  })

  it('goes on when the signal stops, and says so', () => {
    until(4000, 126)
    runner.start()
    until(9000, 126)
    until(14000)
    expect(beat()).toBeCloseTo(21, 1)
    expect(runner.view.getState()).toMatchObject({ signal: 'coupe', show: { source: 'garde' } })
  })

  it('unlocks at the end of the song', () => {
    runner.start()
    until(33000)
    expect(runner.view.getState().show?.phase).toBe('fini')
    expect([beat(), ui.getState().live]).toEqual([64, false])
  })

  it('learns the footswitches, remembers them, and obeys them at the time of the press', () => {
    runner.learn('depart')
    expect(runner.view.getState().learning).toBe('depart')
    qc.send([0xb0, 43, 127], 100)
    expect(runner.view.getState().learning).toBeNull()
    expect(runner.view.getState().switches.depart).toEqual({
      key: 'cc/1/43', label: 'Commande 43, canal 1', momentary: false
    })
    // Learning is not starting, and neither is the pedal coming back up.
    qc.send([0xb0, 43, 0], 300)
    expect(ui.getState().live).toBe(false)
    runner.learn('recaler')
    qc.send([0xc0, 5], 1000)
    until(5000)
    qc.send([0xb0, 43, 127], 4990)
    expect(ui.getState().live).toBe(true)
    until(17000)
    expect(beat()).toBeCloseTo(24.02, 2)
    qc.send([0xc0, 5], 17000)
    expect(runner.view.getState().show).toMatchObject({ beat: 32, section: 1 })

    const again = createLiveRunner({
      monitor: createMidiMonitor({ request: null, timeOrigin: 0 }), project, ui, now: () => now,
      frames: { request: () => 0, cancel: () => undefined }
    })
    expect(again.view.getState().switches).toEqual(runner.view.getState().switches)
    runner.forget('recaler')
    expect(runner.view.getState().switches.recaler).toBeNull()
  })

  it('one footswitch may do both: start, then realign', () => {
    for (const action of ['depart', 'recaler'] as const) {
      runner.learn(action)
      qc.send([0xc0, 5], now)
      until(now + 1000)
    }
    qc.send([0xc0, 5], now)
    expect([ui.getState().live, beat()]).toEqual([true, 0])
    until(now + 12000)
    qc.send([0xc0, 5], now)
    until(now + 20)
    expect(beat()).toBeCloseTo(32, 1)
  })

  it('a pedal held down is one press: seen when learning, remembered afterwards', () => {
    runner.learn('depart')
    qc.send([0xb0, 43, 127], 100)
    qc.send([0xb0, 43, 0], 1500)
    expect(runner.view.getState().switches.depart?.momentary).toBe(true)
    expect(ui.getState().live).toBe(false)
    runner.learn('recaler')
    qc.send([0xb0, 43, 127], 5000)
    qc.send([0xb0, 43, 0], 5700)
    until(10000)
    qc.send([0xb0, 43, 127], now)
    until(11200)
    qc.send([0xb0, 43, 0], now)
    until(12000)
    expect(beat()).toBeCloseTo(4, 1)
  })

  it('a toggling pedal learned on its 0 or its 127 works at each press', () => {
    runner.learn('depart')
    qc.send([0xb0, 43, 0], 100)
    expect(runner.view.getState().switches.depart?.momentary).toBe(false)
    qc.send([0xb0, 43, 127], 5000)
    expect(ui.getState().live).toBe(true)
  })

  it('starting gives up learning: the footswitch is obeyed', () => {
    runner.learn('recaler')
    qc.send([0xc0, 5], 0)
    runner.learn('recaler')
    runner.start()
    expect(runner.view.getState().learning).toBeNull()
    until(12000)
    qc.send([0xc0, 5], 12000)
    expect(runner.view.getState().show?.beat).toBe(32)
  })

  it('waits for a tempo computation to end before starting', () => {
    ui.getState().setRetracking(true)
    runner.start()
    expect(ui.getState().live).toBe(false)
    ui.getState().setRetracking(false)
    runner.start()
    expect(ui.getState().live).toBe(true)
  })

  it('follows the tempo changes even when no frame comes (hidden window)', () => {
    const play = (hide: boolean): number => {
      until(now + 4000, 120)
      runner.start()
      const next = frame
      if (hide) frame = null
      until(now + 9000, 120)
      until(now + 4000, 100)
      frame = next
      until(now + 20, 100)
      const reached = beat()
      runner.stop()
      return reached
    }
    const visible = play(false)
    // 9 s at 120, 4 s at 100, the new tempo being recognised after two beats.
    expect(Math.abs(visible - 24.7)).toBeLessThan(0.9)
    expect(Math.abs(play(true) - visible)).toBeLessThan(0.2)
  })

  it('damaged or foreign saved footswitches are ignored', () => {
    for (const raw of ['{', 'null', '{"depart":5}', '{"depart":{"key":1,"label":"x"}}']) {
      localStorage.setItem('lightjam.liveSwitches', raw)
      const r = createLiveRunner({
        monitor: createMidiMonitor({ request: null, timeOrigin: 0 }), project, ui, now: () => now,
        frames: { request: () => 0, cancel: () => undefined }
      })
      expect(r.view.getState().switches, raw).toEqual({ depart: null, recaler: null })
    }
  })

  it('closing the tab stops everything and unlocks; another song is taken as it comes', async () => {
    runner.start()
    until(2000)
    runner.close()
    expect([ui.getState().live, frame]).toEqual([false, null])
    qc.send([0xc0, 5], 3000)
    await runner.open()
    project.getState().loadFrom(withSong([['silence', 0, 8], ['intro', 8, 16]]), null, null)
    expect(runner.view.getState().show).toMatchObject({ phase: 'pret', beat: 8 })
    expect(beat()).toBe(8)
    project.getState().loadFrom(createEmptyProject('Vide'), null, null)
    expect(runner.view.getState().show).toBeNull()
    runner.start()
    expect(ui.getState().live).toBe(false)
  })
})
