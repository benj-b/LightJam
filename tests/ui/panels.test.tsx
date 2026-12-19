// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import { StepRail } from '../../src/renderer/src/ui/panels/StepRail'
import { PlanView } from '../../src/renderer/src/ui/panels/PlanView'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { Library } from '../../src/renderer/src/ui/panels/Library'
import { Timeline } from '../../src/renderer/src/ui/timeline/Timeline'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Fixture, Project, Song } from '@core/model/types'

function fixture(id: string, x: number): Fixture {
  return {
    id, typeId: 'lyre-wash', name: `Lyre ${id}`, role: 'mobile-wash', position: { x, y: 6, z: -2 },
    aim: { pan: 0, tilt: -90 }, mount: 'pont', dmx: { universe: 1, address: 1, modeId: '14ch' }
  }
}

function song(): Song {
  return {
    kind: 'compo', title: 'Mon morceau', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 60, grid: constantGrid(120, 60),
    sections: [{ id: 'S1', name: 'Intro', start: 0, end: 32, free: false }],
    energyPerBeat: [], kicks: [], mode: 'majeur'
  }
}

/** Full project: a member, two fixtures in a group, a song and one `cercle` clip. */
function fullProject(): Project {
  const p = createEmptyProject('Test')
  p.members = [{ id: 'M1', name: 'Léa', instrument: 'chant', position: { x: 0, y: 0, z: -1 }, rotationY: 0 }]
  p.fixtures = [fixture('F1', 0), fixture('F2', 2)]
  p.groups = [{ id: 'G1', name: 'Lyres', fixtureIds: ['F1', 'F2'] }]
  p.song = song()
  p.program = {
    tracks: [{
      id: 'T1', target: { kind: 'group', id: 'G1' }, expanded: true,
      lanes: [{
        param: 'movement',
        clips: [{ id: 'C1', effectId: 'cercle', start: 0, length: 8, params: { barsPerTurn: 1, amplitude: 30, spread: 0.25 } }],
        keyframes: []
      }]
    }]
  }
  return p
}

interface FakeDataTransfer {
  readonly types: string[]
  setData(type: string, value: string): void
  getData(type: string): string
  effectAllowed: string
  dropEffect: string
}

/** Minimal DataTransfer stand-in (jsdom has none). */
function fakeDataTransfer(): FakeDataTransfer {
  const data = new Map<string, string>()
  return {
    get types() { return [...data.keys()] },
    setData(type: string, value: string) { data.set(type, value) },
    getData(type: string) { return data.get(type) ?? '' },
    effectAllowed: 'all',
    dropEffect: 'none'
  }
}

/** jsdom has no DragEvent: drag events are plain Events, so clientX is set by hand. */
function dragEvent(kind: 'dragOver' | 'drop', target: Element, dataTransfer: object, clientX: number): boolean {
  const ev = createEvent[kind](target, { dataTransfer })
  Object.defineProperty(ev, 'clientX', { value: clientX })
  return fireEvent(target, ev)
}

function el(selector: string): Element {
  const found = document.querySelector(selector)
  if (!found) throw new Error(`missing ${selector}`)
  return found
}

beforeEach(() => {
  projectStore.getState().loadFrom(createEmptyProject('Vide'), null, null)
  uiStore.setState({
    selection: [], playheadBeat: 0, playing: false, loop: null, snap: 'beat', timelineZoom: 24, audioStatus: 'none'
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const noop = (): void => {}

describe('StepRail', () => {
  it('on an empty project only Scène is done', () => {
    render(<StepRail onOpenLibrary={noop} onImportSong={noop} onShowProgram={noop} />)
    const done = [...document.querySelectorAll('[data-done="true"]')].map((e) => e.getAttribute('data-step'))
    expect(done).toEqual(['scene'])
    expect(screen.getAllByText('✓')).toHaveLength(1)
  })

  it('with members, fixtures, a song and clips five steps are done; Rendu and Live are disabled', () => {
    projectStore.getState().loadFrom(fullProject(), null, null)
    render(<StepRail onOpenLibrary={noop} onImportSong={noop} onShowProgram={noop} />)
    expect(screen.getAllByText('✓')).toHaveLength(5)
    expect((screen.getByRole('button', { name: /Rendu/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Live/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('routes clicks: Groupe opens its library tab, Morceau starts the import', () => {
    const onOpenLibrary = vi.fn()
    const onImportSong = vi.fn()
    render(<StepRail onOpenLibrary={onOpenLibrary} onImportSong={onImportSong} onShowProgram={noop} />)
    fireEvent.click(screen.getByRole('button', { name: /Groupe/ }))
    expect(onOpenLibrary).toHaveBeenCalledWith('groupe')
    fireEvent.click(screen.getByRole('button', { name: /Morceau/ }))
    expect(onImportSong).toHaveBeenCalledTimes(1)
  })
})

describe('PlanView', () => {
  beforeEach(() => projectStore.getState().loadFrom(fullProject(), null, null))

  it('clicking a fixture dot selects it, Shift+click adds to the selection', () => {
    render(<PlanView />)
    const f1 = el('[data-fixture-id="F1"]')
    fireEvent.pointerDown(f1, { clientX: 100, clientY: 100, button: 0, pointerId: 1 })
    fireEvent.pointerUp(f1, { clientX: 100, clientY: 100, pointerId: 1 })
    expect(uiStore.getState().selection).toEqual([{ kind: 'fixture', id: 'F1' }])

    const f2 = el('[data-fixture-id="F2"]')
    fireEvent.pointerDown(f2, { clientX: 180, clientY: 100, button: 0, pointerId: 1, shiftKey: true })
    fireEvent.pointerUp(f2, { clientX: 180, clientY: 100, pointerId: 1 })
    expect(uiStore.getState().selection).toEqual([
      { kind: 'fixture', id: 'F1' },
      { kind: 'fixture', id: 'F2' }
    ])
  })

  it('dragging a dot 50 px moves the fixture with one updateFixture call on release', () => {
    const spy = vi.spyOn(projectStore.getState(), 'updateFixture')
    render(<PlanView />)
    const f1 = el('[data-fixture-id="F1"]')
    fireEvent.pointerDown(f1, { clientX: 100, clientY: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(f1, { clientX: 130, clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(f1, { clientX: 150, clientY: 100, pointerId: 1 })
    expect(spy).not.toHaveBeenCalled()
    fireEvent.pointerUp(f1, { clientX: 150, clientY: 100, pointerId: 1 })
    expect(spy).toHaveBeenCalledTimes(1)
    const [id, patch] = spy.mock.calls[0]
    expect(id).toBe('F1')
    expect(patch.position!.x).toBeGreaterThan(0)
    expect(patch.position!.z).toBe(-2)
    expect(patch.position!.y).toBe(6)
  })

  it('« Grouper la sélection » needs two fixtures and creates « Groupe n »', () => {
    render(<PlanView />)
    const button = screen.getByRole('button', { name: 'Grouper la sélection' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    act(() => uiStore.getState().select([{ kind: 'fixture', id: 'F1' }, { kind: 'fixture', id: 'F2' }]))
    expect(button.disabled).toBe(false)
    fireEvent.click(button)
    const groups = projectStore.getState().project.groups
    expect(groups).toHaveLength(2)
    expect(groups[1]).toMatchObject({ name: 'Groupe 2', fixtureIds: ['F1', 'F2'] })
  })
})

describe('Inspector', () => {
  beforeEach(() => projectStore.getState().loadFrom(fullProject(), null, null))

  it('a `cercle` clip shows the barsPerTurn, amplitude and spread sliders; releasing one calls updateClip once', () => {
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
    const spy = vi.spyOn(projectStore.getState(), 'updateClip')
    render(<Inspector />)
    const sliders = screen.getAllByRole('slider')
    expect(sliders.map((s) => s.getAttribute('data-param'))).toEqual(['barsPerTurn', 'amplitude', 'spread'])
    const amplitude = sliders[1]
    // A drag fires `input` events; the store only changes on release.
    fireEvent.input(amplitude, { target: { value: '45' } })
    fireEvent.input(amplitude, { target: { value: '60' } })
    expect(spy).not.toHaveBeenCalled()
    fireEvent.pointerUp(amplitude)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('C1', { params: { barsPerTurn: 1, amplitude: 60, spread: 0.25 } })
  })

  it('« Régénérer l\'éclairage » asks for confirmation first', () => {
    const spy = vi.spyOn(projectStore.getState(), 'regenerateProgram')
    render(<Inspector />)
    fireEvent.click(screen.getByRole('button', { name: "Régénérer l'éclairage" }))
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(within(dialog).getByText('Remplacer toute la programmation actuelle ?')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    expect(spy).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: "Régénérer l'éclairage" }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remplacer' }))
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('a fixture name commits on Enter, Escape reverts', () => {
    uiStore.getState().select([{ kind: 'fixture', id: 'F1' }])
    render(<Inspector />)
    const name = screen.getByLabelText('Nom') as HTMLInputElement
    fireEvent.change(name, { target: { value: 'Lyre gauche' } })
    fireEvent.keyDown(name, { key: 'Escape' })
    expect(name.value).toBe('Lyre F1')
    fireEvent.change(name, { target: { value: 'Lyre gauche' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(projectStore.getState().project.fixtures[0].name).toBe('Lyre gauche')
  })
})

describe('Library', () => {
  it('Appareils: clicking a type adds it at stage centre; a kit over existing fixtures asks first', () => {
    render(<Library tab="appareils" onTabChange={noop} />)
    fireEvent.click(screen.getByRole('button', { name: /^Lyre spot/ }))
    const added = projectStore.getState().project.fixtures
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({ typeId: 'lyre-spot', mount: 'pont' })
    expect(added[0].position).toEqual({ x: 0, y: 6, z: -3.5 })

    fireEvent.click(screen.getAllByRole('button', { name: 'Installer ce kit' })[0])
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Remplacer les appareils actuels ?')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remplacer' }))
    expect(projectStore.getState().project.fixtures.length).toBeGreaterThan(1)
  })

  it('Groupe: adds members on distinct spots', () => {
    render(<Library tab="groupe" onTabChange={noop} />)
    fireEvent.change(screen.getByLabelText('Nom du membre'), { target: { value: 'Léa' } })
    fireEvent.change(screen.getByLabelText('Instrument'), { target: { value: 'chant' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    fireEvent.change(screen.getByLabelText('Nom du membre'), { target: { value: 'Tom' } })
    fireEvent.change(screen.getByLabelText('Instrument'), { target: { value: 'guitare' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    const members = projectStore.getState().project.members
    expect(members.map((m) => [m.name, m.instrument])).toEqual([['Léa', 'chant'], ['Tom', 'guitare']])
    const [a, b] = members.map((m) => m.position)
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1)
    expect(screen.getByText('Tom')).toBeTruthy()
  })

  it('Effets → timeline: an effect drops only on a lane of its param, as a one-bar clip at the snapped beat', () => {
    projectStore.getState().loadFrom(fullProject(), null, null)
    const p = structuredClone(projectStore.getState().project)
    p.fixtures = [{ ...fixture('F1', 0), typeId: 'par-led', dmx: { universe: 1, address: 1, modeId: '7ch' } }]
    p.groups = [{ id: 'G1', name: 'Lyres', fixtureIds: ['F1'] }]
    p.program.tracks[0].lanes = []
    projectStore.getState().loadFrom(p, null, null)
    render(
      <>
        <Library tab="effets" onTabChange={noop} />
        <Timeline />
      </>
    )
    const dt = fakeDataTransfer()
    fireEvent.dragStart(screen.getByText('Cercle'), { dataTransfer: dt })
    const intensity = el('[data-lane="T1:intensity"]')
    // Movement effect over an intensity lane: refused.
    expect(dragEvent('dragOver', intensity, dt, 100)).toBe(true)
    dragEvent('drop', intensity, dt, 100)
    expect(projectStore.getState().project.program.tracks[0].lanes.flatMap((l) => l.clips)).toHaveLength(0)

    const dt2 = fakeDataTransfer()
    fireEvent.dragStart(screen.getByText('Niveau'), { dataTransfer: dt2 })
    expect(dragEvent('dragOver', intensity, dt2, 100)).toBe(false)
    dragEvent('drop', intensity, dt2, 100)
    const lane = projectStore.getState().project.program.tracks[0].lanes.find((l) => l.param === 'intensity')!
    expect(lane.clips).toHaveLength(1)
    expect(lane.clips[0]).toMatchObject({ effectId: 'niveau', start: 4, length: 4, params: { level: 1 } })
    expect(uiStore.getState().selection).toEqual([{ kind: 'clip', id: lane.clips[0].id }])
  })
})
