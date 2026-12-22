// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LiveTab } from '../../src/renderer/src/ui/tabs/LiveTab'
import { createLiveRunner, type LiveRunner } from '../../src/renderer/src/live/liveRunner'
import { createMidiMonitor, type MidiMonitor } from '../../src/renderer/src/midi/midiMonitor'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Project, Section } from '@core/model/types'
import { fakeAccess, fakeInput, type FakeInput } from '../helpers/fakeMidi'

vi.mock('../../src/renderer/src/audio/transport', () => ({ getTransport: () => ({ pause: vi.fn() }) }))

function withSong(): Project {
  const p = createEmptyProject('Test')
  const parts: [string, string, number, number, boolean][] = [
    ['Intro', 'intro', 0, 16, true], ['Couplet 1', 'couplet', 16, 48, false], ['Refrain 1', 'refrain', 48, 80, false]
  ]
  p.song = {
    kind: 'compo', title: 'Mon morceau', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: 60,
    grid: constantGrid(120, 60),
    sections: parts.map(([name, kind, start, end, free], i) => ({ id: `s${i}`, name, kind, start, end, free })) as Section[],
    energyPerBeat: [], kicks: [], mode: 'mineur', genre: 'rock', mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
  return p
}

let now = 0
let frame: (() => void) | null = null
let qc: FakeInput
let monitor: MidiMonitor
let runner: LiveRunner
const until = (ms: number, bpm = 0): void =>
  act(() => {
    if (bpm > 0) for (let t = now; t < ms; t += 60000 / bpm / 24) qc.send([0xf8], t)
    now = ms
    const f = frame
    frame = null
    f?.()
  })
const text = (): string => screen.getByRole('region', { name: 'Morceau en live' }).textContent ?? ''
const key = (k: string, init = {}): boolean => fireEvent.keyDown(document.body, { key: k, ...init })

beforeEach(async () => {
  localStorage.clear()
  now = 0
  uiStore.setState({ activeTab: 'live', live: false, exporting: false })
  projectStore.getState().loadFrom(withSong(), null, null)
  qc = fakeInput('a', 'QC')
  monitor = createMidiMonitor({ request: async () => fakeAccess([qc]) as unknown as MIDIAccess, timeOrigin: 0 })
  runner = createLiveRunner({
    monitor, project: projectStore, ui: uiStore, now: () => now,
    frames: { request: (cb) => ((frame = cb), 1), cancel: () => (frame = null) }
  })
  await act(async () => void render(<LiveTab runner={runner} monitor={monitor} />))
})
afterEach(cleanup)

describe('Live screen', () => {
  it('announces the song, its parts and what comes next, all along', () => {
    expect(text()).toContain('Mon morceau')
    expect(text()).toContain('Prêt')
    expect(text()).toContain('Pas de tempo reçu : tempo de la timeline')
    key(' ')
    until(2000)
    expect(text()).toContain('Intro')
    expect(text()).toContain('Ensuite : Couplet 1, à ton appui')
    until(20000)
    key(' ')
    until(22000)
    expect(screen.getByRole('heading', { name: 'Couplet 1' })).toBeTruthy()
    // Beat 20 of a part ending at 48: 7 bars of 4.
    expect(text()).toContain('Ensuite : Refrain 1, dans 7 mesures')
    until(35000)
    expect(text()).toContain('Ensuite : Refrain 1, dans 1 mesure')
    until(37000)
    expect(text()).toContain('Fin dans 8 mesures')
    until(60000)
    expect(screen.getByRole('heading', { name: 'Fin' })).toBeTruthy()
  })

  it('says where the tempo comes from', () => {
    until(4000, 126)
    key(' ')
    until(4020, 126)
    expect(screen.getByLabelText('Tempo suivi').textContent).toBe('126')
    expect(text()).toContain('Suit QC')
    until(9000, 93)
    expect(text()).toContain('Tempo reçu ignoré : 93,0 (prévu 120)')
    until(12000)
    expect(text()).toContain('Signal coupé : dernier tempo gardé')
  })

  it('keys: Entrée realigns, Échap stops, a held key counts once', () => {
    key(' ')
    until(2000)
    key('Enter')
    expect(runner.view.getState().show).toMatchObject({ section: 1, beat: 16 })
    until(4000)
    key('Enter', { repeat: true })
    expect(runner.view.getState().show?.beat).toBeCloseTo(20, 6)
    expect(screen.getByRole('button', { name: /^Recaler/ }).textContent).toContain('Couplet 1')
    key('Escape')
    expect(runner.view.getState().show).toMatchObject({ phase: 'pret', beat: 0 })
  })

  it('Espace starts the song even right after a click on a button', () => {
    const tab = screen.getByRole('tab', { name: 'Concert' })
    tab.focus()
    fireEvent.click(tab, { detail: 1 })
    expect(document.activeElement).toBe(document.body)
    // Reached with the keyboard, a button keeps its own Space.
    tab.focus()
    fireEvent.keyDown(tab, { key: ' ' })
    expect(uiStore.getState().live).toBe(false)
  })

  it('Entrée still works after a start from the keyboard on the button itself', () => {
    const start = screen.getByRole('button', { name: /^Départ/ }) as HTMLButtonElement
    start.focus()
    act(() => start.click())
    until(2000)
    runner.start() // Leaves the free intro: the button is disabled now.
    until(16000)
    expect(start.disabled).toBe(true)
    fireEvent.keyDown(start, { key: 'Enter' })
    expect(runner.view.getState().show).toMatchObject({ section: 2, beat: 48 })
  })

  it('counts bars across a change of meter, and offers no next part after the last one', () => {
    const p = withSong()
    p.song!.grid.meters = [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }, { atBeat: 32, beatsPerBar: 7, denominator: 8 }]
    p.song!.sections = [
      { id: 'a', name: 'Couplet', kind: 'couplet', start: 0, end: 88, free: false },
      { id: 'b', name: 'Final', kind: 'outro', start: 88, end: 104, free: true }
    ]
    act(() => projectStore.getState().loadFrom(p, null, null))
    key(' ')
    until(100)
    expect(text()).toContain('Ensuite : Final, dans 16 mesures')
    until(46000)
    expect(text()).toContain('Final')
    expect((screen.getByRole('button', { name: /^Départ/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('learns a footswitch, gives up with Échap, forgets it; not during a song', () => {
    const [learn] = screen.getAllByRole('button', { name: /^Apprendre/ })
    fireEvent.click(learn)
    expect(screen.getByText('Appuie sur le footswitch…')).toBeTruthy()
    key('Escape')
    expect(screen.queryByText('Appuie sur le footswitch…')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: /^Apprendre/ })[0])
    act(() => qc.send([0xb0, 43, 127], 10))
    expect(screen.getByText('Commande 43, canal 1')).toBeTruthy()
    key(' ')
    expect((screen.getAllByRole('button', { name: /^Apprendre/ })[0] as HTMLButtonElement).disabled).toBe(true)
    key('Escape')
    fireEvent.click(screen.getByRole('button', { name: /^Oublier/ }))
    expect(screen.queryByText('Commande 43, canal 1')).toBeNull()
  })

  it('without a song says what to do; the MIDI test stays at hand', () => {
    act(() => projectStore.getState().loadFrom(createEmptyProject('Vide'), null, null))
    expect(screen.getByText(/Importe un morceau/)).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Test MIDI' }))
    expect(screen.getByRole('region', { name: 'Messages reçus' })).toBeTruthy()
  })

  it('the song goes on behind the MIDI test, and stops with the tab', () => {
    key(' ')
    fireEvent.click(screen.getByRole('tab', { name: 'Test MIDI' }))
    until(2000)
    expect(uiStore.getState().playheadBeat).toBeCloseTo(4, 6)
    cleanup()
    expect(uiStore.getState().live).toBe(false)
  })
})
