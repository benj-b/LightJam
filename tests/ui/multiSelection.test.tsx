// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { PlanView } from '../../src/renderer/src/ui/panels/PlanView'
import { Timeline } from '../../src/renderer/src/ui/timeline/Timeline'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { constantGrid } from '@core/time/beatGrid'
import type { Clip, Fixture, Project } from '@core/model/types'

const fixture = (id: string, x: number, z = -2): Fixture => ({
  id,
  typeId: 'lyre-wash',
  name: `Lyre ${id.slice(1)}`,
  role: 'mobile-wash',
  position: { x, y: 6, z },
  aim: { pan: 0, tilt: -90 },
  mount: 'pont',
  dmx: { universe: 1, address: 1, modeId: '14ch' }
})
const clip = (id: string, effectId: Clip['effectId'], start: number, params: Clip['params']): Clip => ({
  id,
  effectId,
  start,
  length: 4,
  params
})

/** Two lights in a group with three clips, a third light with a line of its own. */
function project(): Project {
  const p = createEmptyProject('Test')
  p.fixtures = [fixture('F1', -3), fixture('F2', -2, -3), fixture('F3', 3, -4)]
  p.groups = [{ id: 'G1', name: 'Lyres (×2)', fixtureIds: ['F1', 'F2'] }]
  p.song = {
    kind: 'compo', title: 'Mon morceau', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 60, grid: constantGrid(120, 60),
    sections: [{ id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 32, free: false }],
    energyPerBeat: [], kicks: [], mode: 'majeur', genre: 'metal',
    mainColor: { r: 1, g: 0, b: 0 }, mainColorCustom: false, programSeed: 7, baseBpm: 120
  }
  p.program.tracks = [
    {
      id: 'T1', target: { kind: 'group', id: 'G1' }, expanded: true,
      lanes: [{
        param: 'intensity', keyframes: [],
        clips: [
          clip('C1', 'niveau', 0, { level: 0.2 }),
          clip('C2', 'niveau', 4, { level: 0.8 }),
          clip('C3', 'pulsation-temps', 8, { depth: 0.5 })
        ]
      }]
    },
    {
      id: 'T3', target: { kind: 'fixture', id: 'F3' }, expanded: false,
      lanes: [{ param: 'intensity', keyframes: [], clips: [clip('C4', 'niveau', 0, { level: 0.6 })] }]
    }
  ]
  return p
}

const now = (): Project => projectStore.getState().project
const lights = (...ids: string[]): void =>
  act(() => uiStore.getState().select(ids.map((id) => ({ kind: 'fixture', id }))))
const clips = (...ids: string[]): void =>
  act(() => uiStore.getState().select(ids.map((id) => ({ kind: 'clip', id }))))
const level = (id: string): unknown =>
  now().program.tracks.flatMap((t) => t.lanes).flatMap((l) => l.clips).find((c) => c.id === id)!.params.level
const type = (label: string, value: string): void => {
  const input = screen.getByLabelText(label)
  fireEvent.change(input, { target: { value } })
  fireEvent.blur(input)
}
const click = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const drag = (selector: string, dx: number, dy: number, shiftKey = false): void => {
  const node = document.querySelector(selector)!
  fireEvent.pointerDown(node, { clientX: 100, clientY: 100, button: 0, pointerId: 1, shiftKey })
  fireEvent.pointerMove(node, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1 })
  fireEvent.pointerUp(node, { clientX: 100 + dx, clientY: 100 + dy, pointerId: 1 })
}

beforeEach(() => {
  projectStore.getState().loadFrom(project(), null, null)
  uiStore.getState().clearSelection()
})
afterEach(cleanup)

describe('several clips', () => {
  it('« Différents », then one value for all, undone at once', () => {
    clips('C1', 'C2')
    render(<Inspector />)
    expect(screen.getByRole('heading', { name: /^2 blocs : / })).toBeTruthy()
    expect(screen.getByText('Différents')).toBeTruthy()
    const slider = screen.getByRole('slider')
    fireEvent.input(slider, { target: { value: '0.5' } })
    fireEvent.pointerUp(slider)
    expect([level('C1'), level('C2'), level('C4')]).toEqual([0.5, 0.5, 0.6])
    expect(screen.queryByText('Différents')).toBeNull()
    act(() => projectStore.getState().undo())
    expect([level('C1'), level('C2')]).toEqual([0.2, 0.8])
  })

  it('the value of the first one can be given to the others', () => {
    clips('C1', 'C2')
    render(<Inspector />)
    const slider = screen.getByRole('slider')
    fireEvent.input(slider, { target: { value: '0.3' } })
    fireEvent.input(slider, { target: { value: '0.2' } })
    fireEvent.pointerUp(slider)
    expect([level('C1'), level('C2')]).toEqual([0.2, 0.2])
  })

  it('different effects: only what they share, and it says so when they share nothing', () => {
    clips('C1', 'C3')
    render(<Inspector />)
    expect(screen.getByRole('heading', { name: '2 blocs' })).toBeTruthy()
    expect(screen.queryAllByRole('slider')).toHaveLength(0)
    expect(screen.getByText("Ces effets n'ont aucun réglage en commun.")).toBeTruthy()
  })

  it('Maj+clic takes a clip out; the menu selects the same effects of the row', () => {
    render(<Timeline />)
    drag('[data-clip-id="C1"]', 0, 0)
    drag('[data-clip-id="C2"]', 0, 0, true)
    expect(uiStore.getState().selection.map((s) => s.id)).toEqual(['C1', 'C2'])
    drag('[data-clip-id="C1"]', 0, 0, true)
    expect(uiStore.getState().selection.map((s) => s.id)).toEqual(['C2'])
    fireEvent.contextMenu(document.querySelector('[data-clip-id="C2"]')!)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sélectionner les mêmes effets de la rangée' }))
    expect(uiStore.getState().selection.map((s) => s.id)).toEqual(['C1', 'C2'])
  })
})

describe('several lights', () => {
  it('an angle, a height: for all, in one undo step', () => {
    lights('F1', 'F2')
    render(<Inspector />)
    expect(screen.getByRole('heading', { name: '2 appareils' })).toBeTruthy()
    type('Inclinaison (°)', '-40')
    expect(now().fixtures.map((f) => f.aim.tilt)).toEqual([-40, -40, -90])
    expect((screen.getByLabelText('Profondeur z (m)') as HTMLInputElement).placeholder).toBe('Différents')
    // Left empty: nothing changes.
    fireEvent.blur(screen.getByLabelText('Profondeur z (m)'))
    expect(now().fixtures.map((f) => f.position.z)).toEqual([-2, -3, -4])
    act(() => projectStore.getState().undo())
    expect(now().fixtures.map((f) => f.aim.tilt)).toEqual([-90, -90, -90])
  })

  it('aligns on the first chosen, spaces evenly', () => {
    lights('F2', 'F1', 'F3')
    render(<Inspector />)
    click('Aligner sur le premier choisi')
    expect(now().fixtures.map((f) => f.position.z)).toEqual([-3, -3, -3])
    click('Espacer régulièrement')
    expect(now().fixtures.map((f) => f.position.x)).toEqual([-3, 0, 3])
  })

  it('duplicates: same groups and own lines, so the copies light like their originals', () => {
    lights('F1', 'F3')
    render(<Inspector />)
    click('Dupliquer les 2 appareils')
    const p = now()
    expect(p.fixtures.map((f) => f.name)).toEqual(['Lyre 1', 'Lyre 2', 'Lyre 3', 'Lyre 4', 'Lyre 5'])
    const [copy1, copy3] = p.fixtures.slice(3).map((f) => f.id)
    expect(uiStore.getState().selection.map((s) => s.id)).toEqual([copy1, copy3])
    expect(p.groups[0]).toMatchObject({ name: 'Lyres (×3)', fixtureIds: ['F1', copy1, 'F2'] })
    for (const beat of [1, 5, 9]) {
      expect(evaluateFixtureState(p, copy1, beat).intensity).toBe(evaluateFixtureState(p, 'F1', beat).intensity)
      expect(evaluateFixtureState(p, copy3, beat).intensity).toBe(evaluateFixtureState(p, 'F3', beat).intensity)
    }
    const ids = p.program.tracks.flatMap((t) => [t.id, ...t.lanes.flatMap((l) => l.clips.map((c) => c.id))])
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(p.fixtures.slice(3).map((f) => f.dmx.address)).size).toBe(2)
    // One undo; the panel does not keep lights that are gone.
    act(() => projectStore.getState().undo())
    expect(now().fixtures).toHaveLength(3)
    expect(screen.getByRole('heading', { name: 'Morceau' })).toBeTruthy()
  })

  it('duplicates across the stage: turned the other way, own lines included', () => {
    act(() => {
      const p = structuredClone(now())
      p.fixtures[2].aim = { pan: 30, tilt: -40 }
      p.program.tracks[1].lanes.push({
        param: 'movement',
        clips: [clip('C5', 'position-fixe', 0, { pan: 10, tilt: 5 })],
        keyframes: []
      })
      projectStore.getState().loadFrom(p, null, null)
    })
    lights('F2', 'F3')
    render(<Inspector />)
    click('Dupliquer en miroir')
    const p = now()
    const [copy2, copy3] = p.fixtures.slice(3)
    expect(copy2).toMatchObject({ position: { x: 2, y: 6, z: -3 }, aim: { pan: 0, tilt: -90 } })
    expect(copy3).toMatchObject({ position: { x: -3, y: 6, z: -4 }, aim: { pan: -30, tilt: -40 } })
    expect(uiStore.getState().selection.map((s) => s.id)).toEqual([copy2.id, copy3.id])
    expect(p.groups[0]).toMatchObject({ name: 'Lyres (×3)', fixtureIds: ['F1', 'F2', copy2.id] })
    expect(evaluateFixtureState(p, 'F3', 1)).toMatchObject({ pan: 40, tilt: -35 })
    expect(evaluateFixtureState(p, copy3.id, 1)).toMatchObject({ pan: -40, tilt: -35, intensity: 0.6 })
    // Both sides are there: nothing more to add.
    const button = screen.getByRole('button', { name: 'Dupliquer en miroir' })
    expect(button).toHaveProperty('disabled', true)
    act(() => projectStore.getState().undo())
    expect(now().fixtures).toHaveLength(3)
  })

  it('says how many will be copied when some have their pair', () => {
    act(() => projectStore.getState().updateFixture('F3', { position: { x: 3, y: 6, z: -2 } }))
    lights('F1', 'F2')
    render(<Inspector />)
    click('Dupliquer en miroir (1 sur 2)')
    expect(now().fixtures[3].position.x).toBe(2)
  })

  it('deletes them all at once, with their own lines', () => {
    lights('F1', 'F3')
    render(<Inspector />)
    click('Supprimer les 2 appareils')
    expect(now().fixtures.map((f) => f.id)).toEqual(['F2'])
    expect(now().groups[0]).toMatchObject({ name: 'Lyres (×1)', fixtureIds: ['F2'] })
    expect(now().program.tracks.map((t) => t.id)).toEqual(['T1'])
    act(() => projectStore.getState().undo())
    expect(now().fixtures).toEqual(project().fixtures)
  })

  it('a group selects its lights', () => {
    act(() => uiStore.getState().select([{ kind: 'group', id: 'G1' }]))
    render(<Inspector />)
    click('Sélectionner ses appareils')
    expect(screen.getByRole('heading', { name: '2 appareils' })).toBeTruthy()
  })

  it('lights and clips together: says what can be set together', () => {
    act(() => uiStore.getState().select([{ kind: 'fixture', id: 'F1' }, { kind: 'clip', id: 'C1' }]))
    render(<Inspector />)
    expect(screen.getByText('2 éléments sélectionnés.')).toBeTruthy()
  })
})

describe('on the plan', () => {
  it('dragging one of the selection moves them all, in one undo step', () => {
    lights('F1', 'F2')
    render(<PlanView />)
    drag('[data-fixture-id="F1"]', 40, 0)
    const x = now().fixtures.map((f) => f.position.x)
    expect(x[0]).toBeGreaterThan(-3)
    expect(x[1] - x[0]).toBeCloseTo(1, 6)
    expect(x[2]).toBe(3)
    expect(uiStore.getState().selection).toHaveLength(2)
    act(() => projectStore.getState().undo())
    expect(now().fixtures.map((f) => f.position.x)).toEqual([-3, -2, 3])
  })

  it('dragging a light out of the selection moves it alone; Maj+clic takes one out', () => {
    lights('F1', 'F2')
    render(<PlanView />)
    drag('[data-fixture-id="F3"]', -40, 0)
    expect(now().fixtures.slice(0, 2).map((f) => f.position.x)).toEqual([-3, -2])
    expect(now().fixtures[2].position.x).toBeLessThan(3)
    lights('F1', 'F2')
    drag('[data-fixture-id="F1"]', 0, 0, true)
    expect(uiStore.getState().selection.map((s) => s.id)).toEqual(['F2'])
  })
})
