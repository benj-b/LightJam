// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { lookFromId } from '@core/model/memberLook'
import { constantGrid } from '@core/time/beatGrid'
import type { Clip, Instrument, Member, Project } from '@core/model/types'

const member = (id: string, name: string, instrument: Instrument, x: number): Member => ({
  id,
  name,
  instrument,
  position: { x, y: 0, z: -2 },
  rotationY: 0,
  sings: false,
  second: null,
  look: lookFromId(id)
})

beforeEach(() => {
  const p: Project = createEmptyProject('Test')
  p.members = [
    member('C', 'Alex', 'chant', 0),
    member('G', 'Sam', 'guitare', -2),
    member('B', 'Lou', 'basse', 2)
  ]
  p.song = {
    kind: 'compo',
    title: 't',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec: 32,
    grid: constantGrid(120, 32),
    sections: [
      { id: 'S0', name: 'Couplet', kind: 'couplet', start: 0, end: 32, free: false },
      { id: 'S1', name: 'Solo', kind: 'solo', start: 32, end: 64, free: false }
    ],
    energyPerBeat: Array(64).fill(0.6),
    kicks: [],
    mode: 'majeur',
    genre: 'rock',
    mainColor: { r: 1, g: 0.5, b: 0 },
    mainColorCustom: false,
    programSeed: 5,
    baseBpm: 120
  }
  projectStore.getState().loadFrom(p, null, null)
  projectStore.getState().applyKit('pro')
  projectStore.getState().regenerateProgram()
  uiStore.getState().clearSelection()
})
afterEach(cleanup)

const now = (): Project => projectStore.getState().project
const select = (kind: 'section' | 'fixture' | 'clip', ...ids: string[]): void =>
  act(() => uiStore.getState().select(ids.map((id) => ({ kind, id }))))
const spots = (from: number): Clip[] =>
  now()
    .program.tracks.flatMap((t) => t.lanes.flatMap((l) => l.clips))
    .filter((c) => c.effectId === 'viser' && c.start === from)

describe('spots on the musicians, in the settings', () => {
  it('a solo asks who plays it; the lights follow once made again', async () => {
    const user = userEvent.setup()
    render(<Inspector />)
    select('section', 'S1')
    const field = screen.getByLabelText<HTMLSelectElement>('Qui fait le solo ?')
    expect([...field.options].map((o) => o.text)).toEqual([
      'Automatique (Sam)',
      'Alex',
      'Sam',
      'Lou',
      'Personne'
    ])
    await user.selectOptions(field, 'Lou')
    screen.getByText(/Spots modifiés/)
    await user.click(screen.getByRole('button', { name: 'Régénérer cette section' }))
    expect(screen.queryByText(/Spots modifiés/)).toBeNull()
    expect(spots(32).map((c) => c.params.membre)).toEqual(['B', 'B', 'B', 'B'])
    expect(spots(0).map((c) => c.params.membre)).toEqual(['C', 'C'])

    select('section', 'S0')
    const sung = screen.getByLabelText<HTMLSelectElement>('Spots sur')
    expect(sung.selectedOptions[0].text).toBe('Automatique (Alex)')
  })

  it('their colour and effect, for each section', async () => {
    const user = userEvent.setup()
    render(<Inspector />)
    select('section', 'S0')
    await user.selectOptions(screen.getByLabelText('Effet des spots'), 'Clignotement')
    screen.getByText(/Spots modifiés/)
    expect(screen.queryByLabelText('Couleur choisie')).toBeNull()
    await user.selectOptions(screen.getByLabelText('Couleur des spots'), 'Une autre couleur')
    fireEvent.change(screen.getByLabelText('Couleur choisie'), { target: { value: '#0000ff' } })
    fireEvent.blur(screen.getByLabelText('Couleur choisie'))
    expect(now().song!.sections[0]).toMatchObject({
      spotColor: { r: 0, g: 0, b: 1 },
      spotEffect: 'clignotement'
    })
    // Nobody in the light: nothing to set.
    await user.selectOptions(screen.getByLabelText('Spots sur'), 'Personne')
    expect(screen.queryByLabelText('Couleur des spots')).toBeNull()
  })

  it('the effect itself: the musician is chosen in its settings', async () => {
    const user = userEvent.setup()
    render(<Inspector />)
    const [clip] = spots(0)
    select('clip', clip.id)
    const field = screen.getByLabelText<HTMLSelectElement>('Musicien')
    expect(field.selectedOptions[0].text).toBe('Alex')
    await user.selectOptions(field, 'Sam')
    expect(spots(0).find((c) => c.id === clip.id)!.params.membre).toBe('G')
  })

  it('« Vise les musiciens »: off when a light is turned by hand, half when some follow', () => {
    render(<Inspector />)
    const pars = now().fixtures.filter((f) => f.typeId === 'par-led')
    const box = (): HTMLInputElement => screen.getByLabelText('Vise les musiciens')
    select('fixture', pars[0].id)
    expect(box().checked).toBe(true)
    act(() => projectStore.getState().updateFixture(pars[0].id, { aim: { pan: 0, tilt: -20 } }))
    expect(box().checked).toBe(false)
    select('fixture', pars[0].id, pars[1].id)
    expect(box().indeterminate).toBe(true)
    fireEvent.click(box())
    expect(now().fixtures.filter((f) => f.typeId === 'par-led' && f.follow)).toHaveLength(4)
  })
})
