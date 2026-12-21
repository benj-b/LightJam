// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import { StepRail } from '../../src/renderer/src/ui/panels/StepRail'
import { PlanView } from '../../src/renderer/src/ui/panels/PlanView'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { Library } from '../../src/renderer/src/ui/panels/Library'
import { Timeline } from '../../src/renderer/src/ui/timeline/Timeline'
import { projectStore, type ProjectState } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { suggestedMainColor } from '@core/autoprog/genres'
import { constantGrid } from '@core/time/beatGrid'
import type { Clip, Fixture, Keyframe, Project, Song } from '@core/model/types'
import { lookFromId } from '@core/model/memberLook'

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
    sections: [{ id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 32, free: false }],
    energyPerBeat: [], kicks: [], mode: 'majeur',
    genre: 'metal', mainColor: { r: 1, g: 0, b: 0 }, mainColorCustom: false, programSeed: 7, baseBpm: 120
  }
}

/** Full project: a member, two fixtures in a group, a song and one `cercle` clip. */
function fullProject(): Project {
  const p = createEmptyProject('Test')
  p.members = [{ id: 'M1', name: 'Léa', instrument: 'chant', position: { x: 0, y: 0, z: -1 }, rotationY: 0, sings: false, second: null, look: lookFromId('x') }]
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

/**
 * Spy on a store action with an empty call history. Zustand copies the state object on
 * every change, so a spy from an earlier test can live on in later states; vi.spyOn then
 * returns that same mock with its old calls.
 */
type StoreAction = 'newProgramSeed' | 'setSectionKind' | 'updateFixture' | 'updateMember' | 'updateClip' | 'regenerateProgram' | 'setStage' | 'setMeter'

function spyStore<K extends StoreAction>(name: K): MockInstance<ProjectState[K]> {
  const spy = vi.spyOn(projectStore.getState(), name) as unknown as MockInstance<ProjectState[K]>
  spy.mockClear()
  return spy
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
  vi.useRealTimers()
})

const noop = (): void => {}

describe('StepRail', () => {
  it('on an empty project only Scène is done', () => {
    render(<StepRail onOpenLibrary={noop} onImportSong={noop} onShowProgram={noop} />)
    const done = [...document.querySelectorAll('[data-done="true"]')].map((e) => e.getAttribute('data-step'))
    expect(done).toEqual(['scene'])
    expect(screen.getAllByText('✓')).toHaveLength(1)
  })

  it('with members, fixtures, a song and clips five steps are done; Live opens its tab', () => {
    projectStore.getState().loadFrom(fullProject(), null, null)
    render(<StepRail onOpenLibrary={noop} onImportSong={noop} onShowProgram={noop} />)
    expect(screen.getAllByText('✓')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: /Live/ }))
    expect(uiStore.getState().activeTab).toBe('live')
  })

  it('the Rendu step is disabled without a song, and opens the Rendu tab with one', () => {
    uiStore.setState({ activeTab: 'scene' })
    render(<StepRail onOpenLibrary={noop} onImportSong={noop} onShowProgram={noop} />)
    const rendu = (): HTMLButtonElement =>
      screen.getByRole('button', { name: /Rendu/ }) as HTMLButtonElement
    expect(rendu().disabled).toBe(true)
    expect(rendu().title).not.toMatch(/Bientôt/)
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    expect(rendu().disabled).toBe(false)
    expect(rendu().title).not.toMatch(/Bientôt/)
    fireEvent.click(rendu())
    expect(uiStore.getState().activeTab).toBe('rendu')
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
    const spy = spyStore('updateFixture')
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
    const spy = spyStore('updateClip')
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

  it('a « Tir » clip shows Hauteur, Couleurs and Ensemble / En alternance', () => {
    const p = fullProject()
    p.program.tracks[0].lanes.push({
      param: 'tir', keyframes: [],
      clips: [{ id: 'CT', effectId: 'tir', start: 0, length: 4, params: { hauteur: 3, couleurs: 'morceau', mode: 'ensemble' } }]
    })
    projectStore.getState().loadFrom(p, null, null)
    uiStore.getState().select([{ kind: 'clip', id: 'CT' }])
    render(<Inspector />)
    expect(screen.getByText('Effet : Tir')).toBeTruthy()
    expect(screen.getAllByRole('slider').map((s) => s.getAttribute('data-param'))).toEqual(['hauteur'])
    expect(screen.getByRole('option', { name: 'Multicolore' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'En alternance' })).toBeTruthy()
  })

  /** A « Tir » clip `CT` on a group track over one pyro unit of each listed kind, selected. */
  function tirClipOn(
    kinds: Fixture['typeId'][],
    params: Clip['params'] = { hauteur: 1.5, couleurs: 'morceau', mode: 'ensemble' }
  ): void {
    const p = fullProject()
    kinds.forEach((typeId, i) => {
      p.fixtures.push({
        id: `P${i}`, typeId, name: `${typeId} ${i}`, role: 'pyro', position: { x: i, y: 0.2, z: 0.3 },
        aim: { pan: 0, tilt: 90 }, mount: 'sol', dmx: { universe: 1, address: 40 + 2 * i, modeId: '1ch' }
      })
    })
    p.groups.push({ id: 'GP', name: 'Pyro', fixtureIds: kinds.map((_, i) => `P${i}`) })
    p.program.tracks.push({
      id: 'TP', target: { kind: 'group', id: 'GP' }, expanded: true,
      lanes: [{
        param: 'tir', keyframes: [],
        clips: [{ id: 'CT', effectId: 'tir', start: 0, length: 4, params }]
      }]
    })
    projectStore.getState().loadFrom(p, null, null)
    uiStore.getState().select([{ kind: 'clip', id: 'CT' }])
    render(<Inspector />)
  }
  const hauteur = (): HTMLInputElement | null => document.querySelector('input[data-param="hauteur"]')
  const couleurs = (): Element | null => document.querySelector('select[data-param="couleurs"]')
  const mode = (): Element | null => document.querySelector('select[data-param="mode"]')

  it('« Tir » on flames: Hauteur from 2 to 4 m (a 1.5 m clip shows the 2 m it fires at), no Couleurs', () => {
    tirClipOn(['flammes', 'flammes'])
    expect(hauteur()).not.toBeNull()
    expect([hauteur()!.min, hauteur()!.max, hauteur()!.value]).toEqual(['2', '4', '2'])
    expect(couleurs()).toBeNull()
    expect(mode()).not.toBeNull()
  })

  it('« Tir » on sparks: Hauteur from 1 to 4 m', () => {
    tirClipOn(['etincelles'])
    expect([hauteur()!.min, hauteur()!.max, hauteur()!.value]).toEqual(['1', '4', '1.5'])
    expect(couleurs()).toBeNull()
  })

  it('« Tir » on CO₂: only Ensemble / En alternance', () => {
    tirClipOn(['co2'])
    expect(hauteur()).toBeNull()
    expect(couleurs()).toBeNull()
    expect(mode()).not.toBeNull()
  })

  it('« Tir » on confettis: Couleurs, no Hauteur', () => {
    tirClipOn(['confettis'])
    expect(hauteur()).toBeNull()
    expect(couleurs()).not.toBeNull()
    expect(mode()).not.toBeNull()
  })

  it('a generated salvo: its « auto » marker is not shown and survives an edit', () => {
    tirClipOn(['confettis'], { hauteur: 3, couleurs: 'morceau', mode: 'ensemble', auto: 1 })
    expect(document.querySelector('[data-param="auto"]')).toBeNull()
    expect(screen.queryByText('auto')).toBeNull()
    expect(screen.getAllByRole('combobox').map((s) => s.getAttribute('data-param'))).toEqual(['couleurs', 'mode'])
    fireEvent.change(couleurs()!, { target: { value: 'multi' } })
    const clip = projectStore.getState().project.program.tracks.flatMap((t) => t.lanes.flatMap((l) => l.clips)).find((c) => c.id === 'CT')!
    expect(clip.params).toEqual({ hauteur: 3, couleurs: 'multi', mode: 'ensemble', auto: 1 })
  })

  it('« Tir » on a mixed group: the union of the settings, Hauteur covering every kind', () => {
    tirClipOn(['flammes', 'etincelles', 'confettis'])
    expect([hauteur()!.min, hauteur()!.max]).toEqual(['1', '4'])
    expect(couleurs()).not.toBeNull()
    expect(mode()).not.toBeNull()
  })

  it('« Rôle »: a light fixture is not offered « Effet spécial »; a special effect has its role fixed', () => {
    uiStore.getState().select([{ kind: 'fixture', id: 'F1' }])
    const { unmount } = render(<Inspector />)
    const role = screen.getByLabelText('Rôle')
    expect(within(role).queryByRole('option', { name: 'Effet spécial' })).toBeNull()
    expect(within(role).getByRole('option', { name: 'Mobile (wash)' })).toBeTruthy()
    unmount()

    const p = fullProject()
    p.fixtures.push({
      id: 'P1', typeId: 'flammes', name: 'Flammes 1', role: 'pyro', position: { x: 0, y: 0.2, z: 0.3 },
      aim: { pan: 0, tilt: 90 }, mount: 'sol', dmx: { universe: 1, address: 40, modeId: '2ch' }
    })
    projectStore.getState().loadFrom(p, null, null)
    uiStore.getState().select([{ kind: 'fixture', id: 'P1' }])
    render(<Inspector />)
    expect(screen.queryByLabelText('Rôle')).toBeNull()
    expect(screen.getByText('Effet spécial')).toBeTruthy()
  })

  it('« Accroche »: a light fixture can choose it; a special effect is read-only « Au sol »', () => {
    uiStore.getState().select([{ kind: 'fixture', id: 'F1' }])
    const { unmount } = render(<Inspector />)
    expect(screen.getByLabelText('Accroche')).toBeTruthy()
    unmount()

    const p = fullProject()
    p.fixtures.push({
      id: 'P1', typeId: 'flammes', name: 'Flammes 1', role: 'pyro', position: { x: 0, y: 0.2, z: 0.3 },
      aim: { pan: 0, tilt: 90 }, mount: 'sol', dmx: { universe: 1, address: 40, modeId: '2ch' }
    })
    projectStore.getState().loadFrom(p, null, null)
    uiStore.getState().select([{ kind: 'fixture', id: 'P1' }])
    render(<Inspector />)
    expect(screen.queryByLabelText('Accroche')).toBeNull()
    expect(screen.getByText('Au sol')).toBeTruthy()
  })

  it('« Régénérer l\'éclairage » asks for confirmation first', () => {
    const spy = spyStore('regenerateProgram')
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

  it('« Couleur principale » shows « personnalisée » after a change and can go back', () => {
    render(<Inspector />)
    expect(screen.queryByText('personnalisée')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Revenir à la couleur proposée' })).toBeNull()
    const color = screen.getByLabelText('Couleur principale')
    fireEvent.change(color, { target: { value: '#8000ff' } })
    fireEvent.blur(color)
    expect(projectStore.getState().project.song?.mainColorCustom).toBe(true)
    expect(screen.getByText('personnalisée')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Revenir à la couleur proposée' }))
    const s = projectStore.getState().project.song
    expect(s?.mainColorCustom).toBe(false)
    expect(s?.mainColor).toEqual(suggestedMainColor('metal', 'energique'))
    expect(screen.queryByText('personnalisée')).toBeNull()
  })

  it('the genre list changes the song genre and the followed colour', () => {
    render(<Inspector />)
    fireEvent.change(screen.getByLabelText('Genre'), { target: { value: 'pop' } })
    const s = projectStore.getState().project.song
    expect(s?.genre).toBe('pop')
    expect(s?.mainColor).toEqual(suggestedMainColor('pop', 'energique'))
  })

  it('« Type de partie » calls setSectionKind', () => {
    uiStore.getState().select([{ kind: 'section', id: 'S1' }])
    const spy = spyStore('setSectionKind')
    render(<Inspector />)
    const list = screen.getByLabelText('Type de partie') as HTMLSelectElement
    expect(list.options).toHaveLength(10)
    fireEvent.change(list, { target: { value: 'refrain' } })
    expect(spy).toHaveBeenCalledWith('S1', 'refrain')
    expect(projectStore.getState().project.song?.sections[0].kind).toBe('refrain')
  })

  it('« Autre variante » changes the seed and regenerates after confirmation, in one undo entry', () => {
    const seed = spyStore('newProgramSeed')
    const regen = spyStore('regenerateProgram')
    render(<Inspector />)
    const before = projectStore.getState().past.length
    fireEvent.click(screen.getByRole('button', { name: 'Autre variante' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Remplacer toute la programmation actuelle ?')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    expect(seed).not.toHaveBeenCalled()
    expect(regen).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Autre variante' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remplacer' }))
    expect(seed).toHaveBeenCalledTimes(1)
    expect(regen).toHaveBeenCalledTimes(1)
    expect(seed.mock.invocationCallOrder[0]).toBeLessThan(regen.mock.invocationCallOrder[0])
    expect(projectStore.getState().past.length).toBe(before + 1)
  })

  it('a member « Orientation (°) » shows rotationY in degrees; typing −90 stores −π/2 in one undo entry', () => {
    act(() => projectStore.getState().updateMember('M1', { rotationY: Math.PI / 2 }))
    uiStore.getState().select([{ kind: 'member', id: 'M1' }])
    render(<Inspector />)
    expect(screen.getByRole('heading', { name: 'Orientation' })).toBeTruthy()
    const field = screen.getByLabelText('Orientation (°)') as HTMLInputElement
    expect(field.value).toBe('90')
    const before = projectStore.getState().past.length
    fireEvent.change(field, { target: { value: '-90' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(projectStore.getState().project.members[0].rotationY).toBeCloseTo(-Math.PI / 2, 12)
    expect(projectStore.getState().past.length).toBe(before + 1)
    expect(field.value).toBe('-90')
  })

  it('« Orientation (°) »: re-typing the shown value (1 ulp off from a knob turn) adds no undo entry', () => {
    // 75° as the knob and the wheel produce it: 5 · (15π/180), a hair off 75π/180.
    act(() => projectStore.getState().updateMember('M1', { rotationY: 5 * ((15 * Math.PI) / 180) }))
    uiStore.getState().select([{ kind: 'member', id: 'M1' }])
    render(<Inspector />)
    const field = screen.getByLabelText('Orientation (°)') as HTMLInputElement
    expect(field.value).toBe('75')
    const before = projectStore.getState().past.length
    fireEvent.change(field, { target: { value: '75.0' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(projectStore.getState().past.length).toBe(before)
    // A real change still writes one entry.
    fireEvent.change(field, { target: { value: '45' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(projectStore.getState().past.length).toBe(before + 1)
  })

  it('a special effect has no « Orientation » fields', () => {
    const p = fullProject()
    p.fixtures.push({
      id: 'P1', typeId: 'co2', name: 'CO₂ 1', role: 'pyro', position: { x: 0, y: 0.2, z: 0.3 },
      aim: { pan: 0, tilt: 90 }, mount: 'sol', dmx: { universe: 1, address: 40, modeId: '1ch' }
    })
    projectStore.getState().loadFrom(p, null, null)
    uiStore.getState().select([{ kind: 'fixture', id: 'P1' }])
    render(<Inspector />)
    expect(screen.getByText('CO₂')).toBeTruthy()
    expect(screen.queryByText('Orientation')).toBeNull()
    expect(screen.queryByLabelText('Rotation (°)')).toBeNull()
    expect(screen.queryByLabelText('Inclinaison (°)')).toBeNull()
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

  it('Appareils: the special effects have their own « Effets spéciaux » list; « Flammes » goes on the floor', () => {
    render(<Library tab="appareils" onTabChange={noop} />)
    expect(screen.getByRole('heading', { name: 'Effets spéciaux' })).toBeTruthy()
    const pyro = screen.getByRole('list', { name: 'Effets spéciaux' })
    const labels = ['Flammes', 'Étincelles froides', 'CO₂', 'Canon à confettis']
    for (const label of labels) expect(within(pyro).getByRole('button', { name: new RegExp(`^${label}`) })).toBeTruthy()
    const plain = screen.getByRole('list', { name: 'Appareils' })
    for (const label of labels) expect(within(plain).queryByRole('button', { name: new RegExp(`^${label}`) })).toBeNull()
    expect(within(plain).getByRole('button', { name: /^Lyre spot/ })).toBeTruthy()

    fireEvent.click(within(pyro).getByRole('button', { name: /^Flammes/ }))
    const added = projectStore.getState().project.fixtures
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({ typeId: 'flammes', mount: 'sol', role: 'pyro' })
    expect(added[0].position.y).toBeLessThan(1)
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

describe('Fields follow the store (fix round 1)', () => {
  beforeEach(() => projectStore.getState().loadFrom(fullProject(), null, null))

  it('a text draft is dropped when the store value changes under it (undo); blur commits nothing', () => {
    uiStore.getState().select([{ kind: 'fixture', id: 'F1' }])
    render(<Inspector />)
    const name = screen.getByLabelText('Nom') as HTMLInputElement
    fireEvent.change(name, { target: { value: 'Lyre gauche' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(projectStore.getState().project.fixtures[0].name).toBe('Lyre gauche')

    fireEvent.change(name, { target: { value: 'Brouillon' } })
    act(() => projectStore.getState().undo())
    expect(name.value).toBe('Lyre F1')
    const spy = spyStore('updateFixture')
    fireEvent.blur(name)
    expect(spy).not.toHaveBeenCalled()
    expect(projectStore.getState().project.fixtures[0].name).toBe('Lyre F1')
  })

  it('a number draft is dropped when the store value changes under it', () => {
    uiStore.getState().select([{ kind: 'fixture', id: 'F1' }])
    render(<Inspector />)
    const x = screen.getByLabelText('Côté x (m)') as HTMLInputElement
    fireEvent.change(x, { target: { value: '3' } })
    act(() => projectStore.getState().updateFixture('F1', { position: { x: -1, y: 6, z: -2 } }))
    expect(x.value).toBe('-1')
    const spy = spyStore('updateFixture')
    fireEvent.blur(x)
    expect(spy).not.toHaveBeenCalled()
  })

  it('a slider draft is dropped when the store value changes (thumb not held); release commits nothing', () => {
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
    render(<Inspector />)
    const amplitude = screen.getAllByRole('slider')[1] as HTMLInputElement
    fireEvent.input(amplitude, { target: { value: '60' } })
    act(() => projectStore.getState().updateClip('C1', { params: { barsPerTurn: 1, amplitude: 10, spread: 0.25 } }))
    expect(amplitude.value).toBe('10')
    const spy = spyStore('updateClip')
    fireEvent.pointerUp(amplitude)
    expect(spy).not.toHaveBeenCalled()
  })

  it('a slider moved but not released commits once when the selection changes', () => {
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
    const spy = spyStore('updateClip')
    render(<Inspector />)
    const amplitude = screen.getAllByRole('slider')[1]
    fireEvent.pointerDown(amplitude)
    fireEvent.input(amplitude, { target: { value: '70' } })
    expect(spy).not.toHaveBeenCalled()
    act(() => uiStore.getState().clearSelection())
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('C1', { params: { barsPerTurn: 1, amplitude: 70, spread: 0.25 } })
  })

  it('no commit on unmount without a pending gesture', () => {
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
    const spy = spyStore('updateClip')
    render(<Inspector />)
    const amplitude = screen.getAllByRole('slider')[1]
    fireEvent.input(amplitude, { target: { value: '70' } })
    fireEvent.pointerUp(amplitude)
    expect(spy).toHaveBeenCalledTimes(1)
    act(() => uiStore.getState().clearSelection())
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('Delete or Backspace typed in an Inspector field does not delete the selection', () => {
    const p = fullProject()
    p.song!.sections = [
      { id: 'S1', name: 'Intro', start: 0, end: 16, free: false },
      { id: 'S2', name: 'Couplet', start: 16, end: 32, free: false }
    ]
    projectStore.getState().loadFrom(p, null, null)
    uiStore.getState().select([{ kind: 'section', id: 'S1' }])
    render(
      <>
        <Inspector />
        <Timeline />
      </>
    )
    const name = screen.getByLabelText('Nom')
    name.focus()
    fireEvent.keyDown(name, { key: 'Backspace' })
    fireEvent.keyDown(name, { key: 'Delete' })
    expect(projectStore.getState().project.song!.sections).toHaveLength(2)

    act(() => uiStore.getState().select([{ kind: 'clip', id: 'C1' }]))
    const slider = screen.getAllByRole('slider')[0]
    slider.focus()
    fireEvent.keyDown(slider, { key: 'Delete' })
    expect(projectStore.getState().project.program.tracks[0].lanes[0].clips).toHaveLength(1)
  })
})

describe('Inspector: section, unknown effect (fix round 1)', () => {
  beforeEach(() => projectStore.getState().loadFrom(fullProject(), null, null))

  it('section metre goes through setMeter at the section start', () => {
    uiStore.getState().select([{ kind: 'section', id: 'S1' }])
    const spy = spyStore('setMeter')
    render(<Inspector />)
    const beats = screen.getByLabelText('Temps par mesure')
    fireEvent.change(beats, { target: { value: '3' } })
    fireEvent.keyDown(beats, { key: 'Enter' })
    expect(spy).toHaveBeenLastCalledWith(0, 3, 4)
    expect(projectStore.getState().project.song!.grid.meters).toEqual([{ atBeat: 0, beatsPerBar: 3, denominator: 4 }])
    fireEvent.change(screen.getByLabelText('Unité de temps'), { target: { value: '8' } })
    expect(spy).toHaveBeenLastCalledWith(0, 3, 8)
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('a clip with an unknown effect shows « Effet inconnu »', () => {
    const p = fullProject()
    ;(p.program.tracks[0].lanes[0].clips[0] as { effectId: string }).effectId = 'disparu'
    projectStore.getState().loadFrom(p, null, null)
    uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
    render(<Inspector />)
    expect(screen.getByText('Effet inconnu')).toBeTruthy()
  })
})

describe('Library « Lieu » (fix round 1)', () => {
  it('choosing a venue applies its preset in one setStage', () => {
    const spy = spyStore('setStage')
    render(<Library tab="lieu" onTabChange={noop} />)
    fireEvent.change(screen.getByLabelText('Type de lieu'), { target: { value: 'club' } })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith({ venue: 'club', width: 6, depth: 4, trussHeight: 3.5 })
    expect((screen.getByLabelText('Largeur de scène (m)') as HTMLInputElement).value).toBe('6')
  })

  it('the haze slider commits once, on release, as 0..1', () => {
    const spy = spyStore('setStage')
    render(<Library tab="lieu" onTabChange={noop} />)
    const haze = screen.getByRole('slider')
    fireEvent.input(haze, { target: { value: '55' } })
    fireEvent.input(haze, { target: { value: '70' } })
    expect(spy).not.toHaveBeenCalled()
    fireEvent.pointerUp(haze)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith({ haze: 0.7 })
    expect(screen.getByText('70 %')).toBeTruthy()
  })
})

describe('StepRail « Morceau » with a song (fix round 1, changed by final review C1)', () => {
  it('starts the import directly: the app asks before replacing (tests/ui/importFlow.test.tsx)', () => {
    projectStore.getState().loadFrom(fullProject(), null, null)
    const onImportSong = vi.fn()
    render(<StepRail onOpenLibrary={noop} onImportSong={onImportSong} onShowProgram={noop} />)
    fireEvent.click(screen.getByRole('button', { name: /Morceau/ }))
    expect(onImportSong).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('PlanView (fix round 1)', () => {
  /** F1 alone, fading red → blue over beats 0..8 at full intensity. */
  function fadeProject(): Project {
    const p = fullProject()
    p.program.tracks[0].lanes = [
      { param: 'intensity', clips: [{ id: 'CI', effectId: 'niveau', start: 0, length: 8, params: { level: 1 } }], keyframes: [] },
      {
        param: 'color',
        clips: [{
          id: 'CC', effectId: 'fondu-couleur', start: 0, length: 8,
          params: { from: { r: 1, g: 0, b: 0 }, to: { r: 0, g: 0, b: 1 } }
        }],
        keyframes: []
      }
    ]
    p.groups[0].fixtureIds = ['F1']
    return p
  }
  const dotFill = (): string | null =>
    el('[data-fixture-id="F1"]').querySelectorAll('circle')[1].getAttribute('fill')

  it('refreshes the dot colours at most every 100 ms while playing, and stops its timer on unmount', () => {
    vi.useFakeTimers()
    projectStore.getState().loadFrom(fadeProject(), null, null)
    const view = render(<PlanView />)
    expect(dotFill()).toBe('rgb(255, 0, 0)')
    act(() => uiStore.getState().setPlaying(true))
    act(() => vi.advanceTimersByTime(200))
    act(() => uiStore.getState().setPlayhead(2))
    act(() => uiStore.getState().setPlayhead(4))
    // Within 100 ms of the last refresh: still showing beat 2 at most.
    const early = dotFill()
    act(() => vi.advanceTimersByTime(100))
    expect(dotFill()).toBe('rgb(128, 0, 128)')
    expect(early).not.toBe('rgb(128, 0, 128)')

    act(() => uiStore.getState().setPlayhead(6))
    act(() => uiStore.getState().setPlayhead(6.5))
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    view.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stopped: the colour follows the playhead immediately', () => {
    projectStore.getState().loadFrom(fadeProject(), null, null)
    render(<PlanView />)
    act(() => uiStore.getState().setPlayhead(4))
    expect(dotFill()).toBe('rgb(128, 0, 128)')
  })

  it('dragging keeps fixtures on the stage (front truss allowed) and members on the stage', () => {
    projectStore.getState().loadFrom(fullProject(), null, null)
    const spyF = spyStore('updateFixture')
    const spyM = spyStore('updateMember')
    render(<PlanView />)
    const f1 = el('[data-fixture-id="F1"]')
    fireEvent.pointerDown(f1, { clientX: 100, clientY: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(f1, { clientX: 2000, clientY: 2000, pointerId: 1 })
    fireEvent.pointerUp(f1, { clientX: 2000, clientY: 2000, pointerId: 1 })
    expect(spyF.mock.calls[0][1].position).toEqual({ x: 5, y: 6, z: 0.5 })

    const m1 = el('[data-member-id="M1"]')
    fireEvent.pointerDown(m1, { clientX: 100, clientY: 100, button: 0, pointerId: 1 })
    fireEvent.pointerMove(m1, { clientX: -2000, clientY: -2000, pointerId: 1 })
    fireEvent.pointerUp(m1, { clientX: -2000, clientY: -2000, pointerId: 1 })
    expect(spyM.mock.calls[0][1].position).toEqual({ x: -5, y: 0, z: -7 })
  })
})

describe('Inspector: keyframe « Couleur » (final review M5)', () => {
  /** A colour keyframe KC (red) on T1, selected, and a red « Couleur fixe » clip for the swatches. */
  function load(): void {
    const p = fullProject()
    p.program.tracks[0].lanes.push({
      param: 'color',
      clips: [{ id: 'P1', effectId: 'couleur-fixe', start: 0, length: 4, params: { color: { r: 0, g: 1, b: 0 } } }],
      keyframes: [{ id: 'KC', beat: 8, value: { r: 1, g: 0, b: 0 }, curve: 'linear' }]
    })
    projectStore.getState().loadFrom(p, null, null)
    uiStore.getState().select([{ kind: 'keyframe', id: 'KC' }])
  }
  const kc = (): Keyframe =>
    projectStore.getState().project.program.tracks[0].lanes.find((l) => l.param === 'color')!.keyframes[0]

  it('commits the picked colour on close, one undo step', () => {
    load()
    render(<Inspector />)
    const field = screen.getByLabelText('Couleur') as HTMLInputElement
    expect(field.value).toBe('#ff0000')
    fireEvent.change(field, { target: { value: '#0000ff' } })
    // A move in the picker is a draft: nothing is stored until it closes.
    expect(kc().value).toEqual({ r: 1, g: 0, b: 0 })
    fireEvent.blur(field)
    expect(kc()).toMatchObject({ id: 'KC', beat: 8, value: { r: 0, g: 0, b: 1 } })
    expect(projectStore.getState().past).toHaveLength(1)
    projectStore.getState().undo()
    expect(kc().value).toEqual({ r: 1, g: 0, b: 0 })
  })

  it('a song colour swatch is committed at once', () => {
    load()
    render(<Inspector />)
    const row = screen.getByRole('group', { name: 'Couleurs du morceau' })
    fireEvent.click(within(row).getByRole('button', { name: '#00ff00' }))
    expect(kc().value).toEqual({ r: 0, g: 1, b: 0 })
    expect(projectStore.getState().past).toHaveLength(1)
  })

  it('an intensity keyframe has no « Couleur » field', () => {
    const p = fullProject()
    p.program.tracks[0].lanes.push({
      param: 'intensity', clips: [], keyframes: [{ id: 'KI', beat: 8, value: 0.5, curve: 'linear' }]
    })
    projectStore.getState().loadFrom(p, null, null)
    uiStore.getState().select([{ kind: 'keyframe', id: 'KI' }])
    render(<Inspector />)
    expect(screen.getByText('Point de contrôle')).toBeTruthy()
    expect(screen.queryByLabelText('Couleur')).toBeNull()
  })
})
