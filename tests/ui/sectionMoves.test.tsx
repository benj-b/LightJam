// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildKit } from '@core/fixtures/kits'
import type { Member, Section } from '@core/model/types'
import { lookFromId } from '@core/model/memberLook'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { showProject } from '../helpers/shows'

const member = (id: string, instrument: Member['instrument'], x: number): Member => ({
  id,
  name: id,
  instrument,
  position: { x, y: 0, z: -3 },
  rotationY: 0,
  sings: false,
  second: null,
  look: lookFromId(id)
})
const st = (): ReturnType<typeof projectStore.getState> => projectStore.getState()
const section = (): Section => st().project.song!.sections[0]
const list = (name: string): HTMLSelectElement =>
  within(screen.getByRole('group', { name: 'Déplacements' })).getByLabelText(name)
const dot = (id: string): Element => document.querySelector(`[data-move-id="${id}"]`)!
/** 20 px per metre in the tests. */
const drag = (id: string, dx: number, dz: number): void => {
  const to = { clientX: 100 + dx * 20, clientY: 100 + dz * 20, pointerId: 1 }
  fireEvent.pointerDown(dot(id), { button: 0, clientX: 100, clientY: 100, pointerId: 1 })
  fireEvent.pointerMove(window, to)
  fireEvent.pointerUp(window, to)
}

beforeEach(() => {
  const p = showProject({ durationSec: 16 })
  Object.assign(p, buildKit('pro', p.stage))
  p.members = [member('Max', 'chant', 0), member('Léa', 'guitare', -3)]
  p.song!.sections[0].kind = 'solo'
  st().loadFrom(p, null, null)
  uiStore.getState().select([{ kind: 'section', id: section().id }])
  render(<Inspector />)
})
afterEach(cleanup)

describe('« Déplacements » of a section', () => {
  it('says what LightJam proposes, and lets the user change it', () => {
    expect(list('Léa').selectedOptions[0].textContent).toBe('Automatique (Devant de la scène)')
    expect(list('Max').selectedOptions[0].textContent).toBe('Automatique (Sa place)')
    fireEvent.change(list('Léa'), { target: { value: 'place' } })
    expect(section().moves).toEqual({ Léa: 'place' })
    fireEvent.change(list('Max'), { target: { value: 'dehors' } })
    expect(section().moves).toEqual({ Léa: 'place', Max: 'dehors' })
    fireEvent.change(list('Léa'), { target: { value: 'auto' } })
    fireEvent.change(list('Max'), { target: { value: 'auto' } })
    expect(section().moves).toBeUndefined()
  })

  it('dragging sends to a point, off the stage, or back; the place of the song stays', () => {
    drag('Max', 2, 1)
    expect(section().moves).toEqual({ Max: { x: 2, z: -2 } })
    expect(list('Max').selectedOptions[0].textContent).toBe('Endroit précis')
    drag('Max', 20, 0)
    expect(section().moves).toEqual({ Max: 'dehors' })
    fireEvent.change(list('Max'), { target: { value: 'auto' } })
    drag('Max', 2, 0)
    drag('Max', -1.9, 0)
    expect(section().moves).toEqual({ Max: 'place' })
    expect(st().project.members[0].position).toEqual({ x: 0, y: 0, z: -3 })
  })

  it('offers to make the lights again when the spots lose their musician', () => {
    fireEvent.change(list('Max'), { target: { value: 'devant' } })
    expect(screen.queryByText(/Déplacement modifié/)).toBeNull()
    fireEvent.change(list('Léa'), { target: { value: 'dehors' } })
    expect(screen.getByText(/Déplacement modifié/)).toBeTruthy()
  })
})
