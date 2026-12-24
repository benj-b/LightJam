// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { PlanView } from '../../src/renderer/src/ui/panels/PlanView'
import { Timeline } from '../../src/renderer/src/ui/timeline/Timeline'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Fixture, Project, Track } from '@core/model/types'

vi.mock('../../src/renderer/src/audio/transport', () => ({
  getTransport: () => ({ toggle: vi.fn(), seek: vi.fn(), currentBeat: () => 0 })
}))

const fixture = (id: string, x: number): Fixture => ({
  id, typeId: 'lyre-wash', name: `Lyre ${id}`, role: 'mobile-wash', position: { x, y: 6, z: -2 },
  aim: { pan: 0, tilt: -90 }, mount: 'pont', dmx: { universe: 1, address: 1, modeId: '14ch' }
})

function project(): Project {
  const p = createEmptyProject('Test')
  p.fixtures = [fixture('F1', 0), fixture('F2', 2), fixture('F3', 4)]
  p.groups = [{ id: 'G1', name: 'Lyres', fixtureIds: ['F1', 'F2'] }]
  p.song = {
    kind: 'compo', title: 'M', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 60, grid: constantGrid(120, 60),
    sections: [{ id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 32, free: false }],
    energyPerBeat: [], kicks: [], mode: 'majeur', genre: 'metal', mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false, programSeed: 7, baseBpm: 120
  }
  p.program = { tracks: [{ id: 'T1', target: { kind: 'group', id: 'G1' }, expanded: false, lanes: [] }] }
  return p
}

const dot = (id: string): Element => document.querySelector(`[data-fixture-id="${id}"]`)!
const trackOf = (id: string): Track | undefined =>
  projectStore.getState().project.program.tracks.find((t) => t.target.id === id)
const head = (id: string): HTMLElement =>
  document.querySelector<HTMLElement>(`[data-track-id="${trackOf(id)!.id}"] .tl-track-head`)!
const item = (name: string, role = 'menuitem'): HTMLElement => screen.getByRole(role, { name })
function program(id: string): void {
  fireEvent.contextMenu(dot(id))
  fireEvent.click(item('Programmer'))
}

beforeEach(() => {
  projectStore.getState().loadFrom(project(), null, null)
  uiStore.getState().clearSelection()
})
afterEach(cleanup)

describe('« Programmer » a single light', () => {
  it('a right-click on the plan adds its line, unfolded, following the group', () => {
    render(<><PlanView /><Timeline /></>)
    program('F2')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(uiStore.getState().selection).toEqual([{ kind: 'fixture', id: 'F2' }])
    expect(trackOf('F2')).toMatchObject({ target: { kind: 'fixture', id: 'F2' }, expanded: true })
    expect(trackOf('F2')!.solo).toBeUndefined()
    expect(within(head('F2')).getByText('Lyre F2')).toBeTruthy()
    expect(within(head('F2')).getByRole('button', { name: 'Groupe' })).toBeTruthy()
  })

  it('done twice, shows the same line again', () => {
    render(<><PlanView /><Timeline /></>)
    program('F2')
    projectStore.getState().toggleTrackExpanded(trackOf('F2')!.id)
    program('F2')
    expect(projectStore.getState().project.program.tracks).toHaveLength(2)
    expect(trackOf('F2')!.expanded).toBe(true)
  })

  it('the button of the line goes from the group to solo and back, without folding or selecting', () => {
    render(<><PlanView /><Timeline /></>)
    program('F2')
    uiStore.getState().clearSelection()
    fireEvent.click(within(head('F2')).getByRole('button', { name: 'Groupe' }))
    expect(trackOf('F2')!.solo).toBe(true)
    fireEvent.click(within(head('F2')).getByRole('button', { name: 'Solo' }))
    expect(trackOf('F2')!.solo).toBeUndefined()
    expect(uiStore.getState().selection).toEqual([])
  })

  it('a right-click on the line, or on the light, sets the mode and removes the line', () => {
    render(<><PlanView /><Timeline /></>)
    program('F2')
    fireEvent.contextMenu(head('F2'))
    expect(item('Suivre le groupe', 'menuitemcheckbox').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(item('Solo', 'menuitemcheckbox'))
    expect(trackOf('F2')!.solo).toBe(true)
    fireEvent.contextMenu(dot('F2'))
    expect(item('Solo', 'menuitemcheckbox').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(item('Retirer la ligne'))
    expect(trackOf('F2')).toBeUndefined()
  })

  it('a light outside any group has no mode to choose, only its automatic lighting', () => {
    render(<><PlanView /><Timeline /></>)
    program('F3')
    expect(within(head('F3')).queryByRole('button', { name: 'Groupe' })).toBeNull()
    fireEvent.contextMenu(head('F3'))
    expect(screen.queryByRole('menuitemcheckbox')).toBeNull()
    fireEvent.click(item('Retirer la ligne'))
  })

  it('the line of a group is lit again on its own; a new group gets its line from its settings', () => {
    render(<><Timeline /><Inspector /></>)
    fireEvent.contextMenu(head('G1'))
    expect(screen.getAllByRole('menuitem')).toHaveLength(1)
    fireEvent.click(item('Régénérer cette ligne'))
    const lit = (id: string): number =>
      (trackOf(id)?.lanes ?? []).reduce((n, l) => n + l.clips.length, 0)
    expect(lit('G1')).toBeGreaterThan(0)
    const before = trackOf('G1')

    let id = ''
    act(() => {
      id = projectStore.getState().createGroup('Neuf', ['F3'])
      uiStore.getState().select([{ kind: 'group', id }])
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une ligne vide' }))
    expect(trackOf(id)!.lanes).toEqual([])
    act(() => projectStore.getState().undo())
    expect(trackOf(id)).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter sa ligne éclairée' }))
    expect(lit(id)).toBeGreaterThan(0)
    expect(trackOf('G1')).toEqual(before)
    expect(screen.queryByRole('button', { name: 'Ajouter une ligne vide' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Régénérer cette ligne' })).toBeTruthy()
  })

  it('several lights: Ctrl+click, then a right-click on one of them', () => {
    render(<><PlanView /><Timeline /></>)
    const click = (id: string, ctrlKey = false): void => {
      fireEvent.pointerDown(dot(id), { clientX: 9, clientY: 9, button: 0, ctrlKey })
      fireEvent.pointerUp(dot(id), { clientX: 9, clientY: 9 })
    }
    click('F3')
    click('F1', true)
    fireEvent.contextMenu(dot('F1'))
    fireEvent.click(item('Programmer ces 2 lumières ensemble'))
    const { groups, program: { tracks } } = projectStore.getState().project
    // From left to right, whatever the order they were chosen in: the way of the chases.
    expect(groups[1]).toMatchObject({ name: 'Groupe 2', fixtureIds: ['F1', 'F3'] })
    expect(tracks).toHaveLength(2)
    expect(trackOf(groups[1].id)).toMatchObject({ expanded: true, lanes: [] })
    expect(uiStore.getState().selection).toEqual([{ kind: 'group', id: groups[1].id }])
    expect(document.querySelectorAll('.pn-plan-fixture .pn-plan-ring')).toHaveLength(2)
    // Solo or not, like a single light.
    fireEvent.click(within(head(groups[1].id)).getByRole('button', { name: 'Groupe' }))
    expect(trackOf(groups[1].id)!.solo).toBe(true)
    // The same lights again: the same line.
    click('F1')
    click('F3', true)
    fireEvent.click(screen.getByRole('button', { name: 'Programmer ensemble' }))
    expect(projectStore.getState().project.groups).toHaveLength(2)
    expect(projectStore.getState().project.program.tracks).toHaveLength(2)
    // The group and its line came in one step.
    act(() => projectStore.getState().undo())
    act(() => projectStore.getState().undo())
    expect(projectStore.getState().project.groups).toHaveLength(1)
    expect(projectStore.getState().project.program.tracks).toHaveLength(1)
  })

  it('a right-click on another light, or « seulement celle-ci », programs it alone', () => {
    render(<><PlanView /><Timeline /></>)
    act(() => uiStore.getState().select([{ kind: 'fixture', id: 'F1' }, { kind: 'fixture', id: 'F2' }]))
    fireEvent.contextMenu(dot('F1'))
    fireEvent.click(item('Programmer seulement celle-ci'))
    expect(trackOf('F1')).toBeTruthy()
    act(() => uiStore.getState().select([{ kind: 'fixture', id: 'F1' }, { kind: 'fixture', id: 'F2' }]))
    program('F3')
    expect(trackOf('F3')).toBeTruthy()
    expect(uiStore.getState().selection).toEqual([{ kind: 'fixture', id: 'F3' }])
    expect(projectStore.getState().project.groups).toHaveLength(1)
  })

  it('lights of other groups have no automatic line of their own to offer', () => {
    render(<><PlanView /><Timeline /><Inspector /></>)
    let id = ''
    act(() => {
      id = projectStore.getState().createGroup('Une', ['F1'])
      uiStore.getState().select([{ kind: 'group', id }])
    })
    expect(screen.queryByRole('button', { name: 'Ajouter sa ligne éclairée' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une ligne vide' }))
    expect(screen.queryByRole('button', { name: 'Régénérer cette ligne' })).toBeNull()
    fireEvent.contextMenu(head(id))
    expect(screen.queryByRole('menuitem', { name: 'Régénérer cette ligne' })).toBeNull()
    fireEvent.click(item('Retirer la ligne'))
    expect(trackOf(id)).toBeUndefined()
  })

  it('a rectangle on the plan takes the lights it touches; with Maj, it adds them', () => {
    render(<PlanView />)
    const svg = document.querySelector('.pn-plan-svg')!
    const { width, depth } = projectStore.getState().project.stage
    // As big as the drawing: 40 px per metre.
    const size = { w: (width + 3) * 40, h: (depth + 3.6) * 40 }
    svg.getBoundingClientRect = () => new DOMRect(0, 0, size.w, size.h)
    const px = (x: number, z: number): { clientX: number; clientY: number } => ({
      clientX: (x + width / 2 + 1.5) * 40,
      clientY: (z + depth + 1) * 40
    })
    const draw = (from: [number, number], to: [number, number], shiftKey = false): void => {
      fireEvent.pointerDown(svg, { ...px(...from), button: 0, shiftKey })
      fireEvent.pointerMove(window, px(...to))
      expect(document.querySelector('.pn-plan-marquee')).toBeTruthy()
      fireEvent.pointerUp(window, px(...to))
      expect(document.querySelector('.pn-plan-marquee')).toBeNull()
    }
    const chosen = (): string[] => uiStore.getState().selection.map((s) => s.id)
    draw([2.5, -1], [1.5, -3])
    expect(chosen()).toEqual(['F2'])
    draw([-1, -3], [1, -1], true)
    expect(chosen()).toEqual(['F2', 'F1'])
    draw([-1, -3], [5, -1])
    expect(chosen()).toEqual(['F1', 'F2', 'F3'])
    // A click in empty space.
    fireEvent.pointerDown(svg, { ...px(1, -4), button: 0 })
    fireEvent.pointerUp(window, px(1, -4))
    expect(chosen()).toEqual([])
  })

  it('without a song there is no timeline to add it to', () => {
    projectStore.getState().loadFrom({ ...project(), song: null }, null, null)
    render(<PlanView />)
    fireEvent.contextMenu(dot('F1'))
    expect((item("Programmer (importe d'abord un morceau)") as HTMLButtonElement).disabled).toBe(true)
  })
})
