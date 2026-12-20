// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { Library } from '../../src/renderer/src/ui/panels/Library'
import { PlanView } from '../../src/renderer/src/ui/panels/PlanView'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { BOTTOM_COLORS, TOP_COLORS, lookFromId } from '@core/model/memberLook'
import type { Instrument, Member } from '@core/model/types'

function member(instrument: Instrument, patch: Partial<Member> = {}): Member {
  return {
    id: 'M1', name: 'Léa', instrument, position: { x: 0, y: 0, z: -1 }, rotationY: 0,
    sings: false, second: null, look: lookFromId('M1'), ...patch
  }
}

function setup(m: Member): void {
  const p = createEmptyProject('Test')
  p.members = [m]
  projectStore.getState().loadFrom(p, null, null)
  uiStore.setState({ selection: [{ kind: 'member', id: m.id }] })
}

const current = (): Member => projectStore.getState().project.members[0]
const past = (): number => projectStore.getState().past.length

beforeEach(() => {
  projectStore.getState().loadFrom(createEmptyProject('Vide'), null, null)
  uiStore.setState({ selection: [] })
})
afterEach(cleanup)

describe('Inspector: chante aussi and second instrument', () => {
  it('« Chante aussi » is absent for a singer, present otherwise, and stores sings in one undo entry', () => {
    setup(member('chant'))
    const { unmount } = render(<Inspector />)
    expect(screen.queryByLabelText('Chante aussi')).toBeNull()
    unmount()
    act(() => projectStore.getState().updateMember('M1', { instrument: 'guitare' }))
    render(<Inspector />)
    const box = screen.getByLabelText('Chante aussi') as HTMLInputElement
    const before = past()
    fireEvent.click(box)
    expect(current().sings).toBe(true)
    expect(past()).toBe(before + 1)
  })

  it('« Second instrument » excludes the main one; Clavier shows « Côté » (Gauche); Aucun hides it', () => {
    setup(member('guitare'))
    render(<Inspector />)
    const sel = screen.getByLabelText('Second instrument') as HTMLSelectElement
    expect([...sel.options].map((o) => o.text)).toEqual(['Aucun', 'Basse', 'Clavier'])
    expect(screen.queryByLabelText('Côté')).toBeNull()
    const before = past()
    fireEvent.change(sel, { target: { value: 'clavier' } })
    expect(current().second).toEqual({ instrument: 'clavier', side: 'gauche', sections: [] })
    expect(past()).toBe(before + 1)
    expect((screen.getByLabelText('Côté') as HTMLSelectElement).value).toBe('gauche')
    fireEvent.change(screen.getByLabelText('Côté'), { target: { value: 'droite' } })
    expect(current().second).toEqual({ instrument: 'clavier', side: 'droite', sections: [] })
    fireEvent.change(sel, { target: { value: 'aucun' } })
    expect(current().second).toBeNull()
    expect(screen.queryByLabelText('Côté')).toBeNull()
  })

  it('changing the side or the second instrument keeps its sections; removing it clears them', () => {
    setup(member('guitare', { second: { instrument: 'clavier', side: 'gauche', sections: ['s2'] } }))
    render(<Inspector />)
    const sel = screen.getByLabelText('Second instrument') as HTMLSelectElement
    fireEvent.change(screen.getByLabelText('Côté'), { target: { value: 'droite' } })
    expect(current().second).toEqual({ instrument: 'clavier', side: 'droite', sections: ['s2'] })
    fireEvent.change(sel, { target: { value: 'basse' } })
    expect(current().second).toEqual({ instrument: 'basse', side: 'droite', sections: ['s2'] })
    fireEvent.change(sel, { target: { value: 'aucun' } })
    expect(current().second).toBeNull()
    fireEvent.change(screen.getByLabelText('Second instrument'), { target: { value: 'clavier' } })
    expect(current().second).toEqual({ instrument: 'clavier', side: 'gauche', sections: [] })
  })
})

describe('Inspector: Apparence', () => {
  it('changing « Cheveux » stores look.hair in one undo entry', () => {
    setup(member('chant'))
    render(<Inspector />)
    expect(screen.getByRole('heading', { name: 'Apparence' })).toBeTruthy()
    const before = past()
    fireEvent.change(screen.getByLabelText('Cheveux'), { target: { value: 'long' } })
    expect(current().look.hair).toBe('long')
    expect(past()).toBe(before + 1)
  })

  it('swatches are named, pressed on the current one, and a click stores the colour', () => {
    setup(member('chant'))
    render(<Inspector />)
    const top = screen.getByRole('group', { name: 'Haut' })
    expect(within(top).getAllByRole('button')).toHaveLength(8)
    const cur = TOP_COLORS.indexOf(current().look.top)
    expect(within(top).getByRole('button', { name: `Couleur ${cur + 1}` }).getAttribute('aria-pressed')).toBe('true')
    const other = cur === 7 ? 0 : 7
    const before = past()
    fireEvent.click(within(top).getByRole('button', { name: `Couleur ${other + 1}` }))
    expect(current().look.top).toBe(TOP_COLORS[other])
    expect(past()).toBe(before + 1)
    expect(within(top).getByRole('button', { name: `Couleur ${other + 1}` }).getAttribute('aria-pressed')).toBe('true')
    expect(within(screen.getByRole('group', { name: 'Bas' })).getAllByRole('button')).toHaveLength(BOTTOM_COLORS.length)
    const hair = screen.getByRole('group', { name: 'Couleur des cheveux' })
    fireEvent.click(within(hair).getByRole('button', { name: 'Blond' }))
    expect(current().look.hairColor).toBe('blond')
    expect(within(screen.getByRole('group', { name: 'Peau' })).getAllByRole('button')).toHaveLength(5)
  })

  it('guitar fields only with a guitar (main or second), bass fields only with a bass', () => {
    setup(member('chant'))
    const { unmount } = render(<Inspector />)
    expect(screen.queryByRole('group', { name: 'Guitare' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Basse' })).toBeNull()
    unmount()
    act(() => projectStore.getState().updateMember('M1', { instrument: 'guitare' }))
    const r2 = render(<Inspector />)
    expect(screen.getByRole('group', { name: 'Guitare' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Basse' })).toBeNull()
    r2.unmount()
    act(() => projectStore.getState().updateMember('M1', { instrument: 'clavier', second: { instrument: 'basse', side: 'droite' } }))
    render(<Inspector />)
    expect(screen.queryByRole('group', { name: 'Guitare' })).toBeNull()
    const bass = screen.getByRole('group', { name: 'Basse' })
    fireEvent.change(within(bass).getByLabelText('Modèle'), { target: { value: 'thunderbird' } })
    expect(current().look.bass.shape).toBe('thunderbird')
    fireEvent.click(within(within(bass).getByRole('group', { name: 'Finition' })).getByRole('button', { name: 'Bleu' }))
    expect(current().look.bass.finish).toBe('bleu')
  })

  it('« Tirer au hasard » changes the look in one undo entry', () => {
    setup(member('guitare'))
    render(<Inspector />)
    const old = current().look
    const before = past()
    // Different draws can coincide by chance: retry a few times, each is one entry.
    let tries = 0
    do {
      fireEvent.click(screen.getByRole('button', { name: 'Tirer au hasard' }))
      tries++
    } while (JSON.stringify(current().look) === JSON.stringify(old) && tries < 5)
    expect(JSON.stringify(current().look)).not.toBe(JSON.stringify(old))
    expect(past()).toBe(before + tries)
  })
})

describe('Inspector: no empty undo entry', () => {
  it('re-picking the selected swatch or the current select value changes nothing', () => {
    setup(member('guitare', { second: { instrument: 'clavier', side: 'gauche' } }))
    render(<Inspector />)
    const top = screen.getByRole('group', { name: 'Haut' })
    const cur = TOP_COLORS.indexOf(current().look.top)
    const before = past()
    fireEvent.click(within(top).getByRole('button', { name: `Couleur ${cur + 1}` }))
    fireEvent.change(screen.getByLabelText('Cheveux'), { target: { value: current().look.hair } })
    fireEvent.change(screen.getByLabelText('Côté'), { target: { value: 'gauche' } })
    expect(past()).toBe(before)
    expect(projectStore.getState().dirty).toBe(false)
  })
})

describe('♪ mark on a « Chant » member', () => {
  it('is hidden in the band list and on the plan, even with a stale sings flag', () => {
    setup(member('chant', { sings: true }))
    const lib = render(<Library tab="groupe" onTabChange={() => {}} />)
    expect(screen.queryByLabelText('chante')).toBeNull()
    lib.unmount()
    render(<PlanView />)
    expect(document.querySelector('[data-member-id="M1"] .pn-plan-sing')).toBeNull()
    expect(document.querySelector('[data-member-id="M1"] title')!.textContent).not.toContain('chante')
  })
})

describe('tags of two instruments', () => {
  it('the band list and the plan read « Gt+Cl » and mark a singer', () => {
    setup(member('guitare', { second: { instrument: 'clavier', side: 'gauche' }, sings: true }))
    const lib = render(<Library tab="groupe" onTabChange={() => {}} />)
    expect(screen.getByText('Gt+Cl')).toBeTruthy()
    expect(screen.getByLabelText('chante')).toBeTruthy()
    lib.unmount()
    render(<PlanView />)
    expect(screen.getByText('Gt+Cl')).toBeTruthy()
    expect(document.querySelector('[data-member-id="M1"] .pn-plan-sing')).not.toBeNull()
  })
})
