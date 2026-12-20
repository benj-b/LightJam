// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import { lookFromId } from '@core/model/memberLook'
import type { Instrument, Member, Project } from '@core/model/types'

function member(
  id: string,
  name: string,
  instrument: Instrument,
  second: Member['second']
): Member {
  return {
    id,
    name,
    instrument,
    position: { x: 0, y: 0, z: -1 },
    rotationY: 0,
    sings: false,
    second,
    look: lookFromId(id)
  }
}

function project(members: Member[]): Project {
  const p = createEmptyProject('Test')
  p.members = members
  p.song = {
    kind: 'compo',
    title: 't',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec: 32,
    grid: constantGrid(120, 32),
    sections: [
      { id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 16, free: false },
      { id: 'S2', name: 'Refrain', kind: 'refrain', start: 16, end: 64, free: false }
    ],
    energyPerBeat: [],
    kicks: [],
    mode: 'majeur',
    genre: 'rock',
    mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false,
    programSeed: 1,
    baseBpm: 120
  }
  return p
}

function show(members: Member[], sectionId: string): void {
  projectStore.getState().loadFrom(project(members), null, null)
  uiStore.setState({ selection: [{ kind: 'section', id: sectionId }] })
  render(<Inspector />)
}

const gui = (): Member => projectStore.getState().project.members.find((m) => m.id === 'G')!
const past = (): number => projectStore.getState().past.length

beforeEach(() => {
  projectStore.getState().loadFrom(createEmptyProject('Vide'), null, null)
  uiStore.setState({ selection: [] })
})
afterEach(cleanup)

describe('Section inspector: « Joue » per member with a second instrument', () => {
  it('one row per member with a second instrument, main instrument first; choosing stores the section', () => {
    show(
      [
        member('B', 'Bob', 'basse', null),
        member('G', 'Gui', 'guitare', { instrument: 'clavier', side: 'gauche', sections: [] })
      ],
      'S2'
    )
    const rows = screen.getAllByLabelText('Joue')
    expect(rows).toHaveLength(1)
    const row = screen.getByRole('group', { name: 'Gui' })
    expect(screen.queryByRole('group', { name: 'Bob' })).toBeNull()
    const select = within(row).getByRole('combobox', { name: 'Joue' }) as HTMLSelectElement
    expect([...select.options].map((o) => o.text)).toEqual(['Guitare', 'Clavier'])
    expect(select.value).toBe('guitare')

    const before = past()
    fireEvent.change(select, { target: { value: 'clavier' } })
    expect(gui().second?.sections).toEqual(['S2'])
    expect(past()).toBe(before + 1)
    expect(select.value).toBe('clavier')

    fireEvent.change(select, { target: { value: 'guitare' } })
    expect(gui().second?.sections).toEqual([])
    expect(past()).toBe(before + 2)
  })

  it('shows the instrument played in this section only', () => {
    show(
      [member('G', 'Gui', 'guitare', { instrument: 'clavier', side: 'gauche', sections: ['S2'] })],
      'S1'
    )
    expect((screen.getByRole('combobox', { name: 'Joue' }) as HTMLSelectElement).value).toBe(
      'guitare'
    )
    cleanup()
    show(
      [member('G', 'Gui', 'guitare', { instrument: 'clavier', side: 'gauche', sections: ['S2'] })],
      'S2'
    )
    expect((screen.getByRole('combobox', { name: 'Joue' }) as HTMLSelectElement).value).toBe(
      'clavier'
    )
  })

  it('a section where nobody has a second instrument shows no « Joue » row', () => {
    show([member('B', 'Bob', 'basse', null), member('C', 'Cléo', 'chant', null)], 'S1')
    expect(screen.getByText('Section')).toBeTruthy()
    expect(screen.queryByLabelText('Joue')).toBeNull()
  })
})
