// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AutoEffects } from '../../src/renderer/src/ui/panels/AutoEffects'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { createEmptyProject } from '@core/model/defaults'
import { buildKit } from '@core/fixtures/kits'
import { constantGrid } from '@core/time/beatGrid'
import type { Project, Song } from '@core/model/types'

function withSong(): Project {
  const p = createEmptyProject('Test')
  const kit = buildKit('pro', p.stage)
  p.fixtures = kit.fixtures.filter((f) => f.typeId !== 'flammes' && f.typeId !== 'co2')
  p.groups = kit.groups
  p.song = {
    kind: 'compo', title: 'T', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: 32,
    grid: constantGrid(120, 32), sections: [{ id: 's', name: 'Refrain', kind: 'refrain', start: 0, end: 64, free: false }],
    energyPerBeat: [], kicks: [], mode: 'mineur', genre: 'metal', mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
  return p
}
const song = (): Song => projectStore.getState().project.song!
const box = (name: string): HTMLInputElement => screen.getByRole('checkbox', { name, hidden: true }) as HTMLInputElement
function Panel(): React.JSX.Element {
  return <AutoEffects />
}

beforeEach(() => {
  projectStore.getState().loadFrom(withSong(), null, null)
  render(<Panel />)
})
afterEach(cleanup)

describe('« Effets automatiques »', () => {
  it('starts folded with everything allowed, and offers the special effects of the stage only', () => {
    expect(screen.getByText('Effets automatiques : tous')).toBeTruthy()
    expect(document.querySelector('details')!.open).toBe(false)
    expect(box('Strobe sur les kicks').checked).toBe(true)
    expect(box('Confettis').checked).toBe(true)
    expect(screen.queryByRole('checkbox', { name: 'Flammes', hidden: true })).toBeNull()
  })

  it('unticking refuses the effect, leaves the lights alone, and can be undone', () => {
    const program = projectStore.getState().project.program
    fireEvent.click(box('Ballyhoo'))
    fireEvent.click(box('Flash'))
    expect(song().autoExcluded).toEqual(['ballyhoo', 'flash'])
    expect(projectStore.getState().project.program).toEqual(program)
    expect(screen.getByText('Effets automatiques : 2 écartés')).toBeTruthy()
    act(() => projectStore.getState().undo())
    expect([box('Ballyhoo').checked, box('Flash').checked]).toEqual([false, true])
    expect(screen.getByText('Effets automatiques : 1 écarté')).toBeTruthy()
    fireEvent.click(box('Ballyhoo'))
    expect('autoExcluded' in song()).toBe(false)
  })

  it('a whole family at once, and everything back at once, each in one undo entry', () => {
    const past = (): number => projectStore.getState().past.length
    const before = past()
    const family = box('Mouvement')
    fireEvent.click(family)
    expect(box('Huit').checked).toBe(false)
    expect(past()).toBe(before + 1)
    fireEvent.click(box('Huit'))
    expect(family.indeterminate).toBe(true)
    // A family partly allowed: ticking it allows it all.
    fireEvent.click(family)
    expect([family.checked, family.indeterminate, box('Cercle').checked]).toEqual([true, false, true])
    fireEvent.click(box('Couleur'))
    const n = past()
    fireEvent.click(screen.getByRole('button', { name: 'Tout cocher', hidden: true }))
    expect('autoExcluded' in song()).toBe(false)
    expect(past()).toBe(n + 1)
    expect(screen.queryByRole('button', { name: 'Tout cocher', hidden: true })).toBeNull()
  })

  it('a click leaves the keyboard to the app, the keyboard keeps its place', () => {
    const wave = box('Vague')
    fireEvent.pointerDown(wave)
    wave.focus()
    fireEvent.click(wave)
    expect(document.activeElement).toBe(document.body)
    // Reached with Tab: Space unticks it and may go on from there.
    wave.focus()
    fireEvent.keyDown(wave, { key: ' ' })
    fireEvent.click(wave)
    expect(document.activeElement).toBe(wave)
    fireEvent.click(box('Huit'))
    const all = screen.getByRole('button', { name: 'Tout cocher', hidden: true })
    all.focus()
    fireEvent.click(all)
    expect(document.activeElement).toBe(document.querySelector('summary'))
  })

  it('Space on the title opens the list instead of starting the song', () => {
    const heard: string[] = []
    const listen = (e: KeyboardEvent): void => void heard.push(e.key)
    window.addEventListener('keydown', listen)
    fireEvent.keyDown(document.querySelector('summary')!, { key: ' ' })
    fireEvent.keyDown(document.querySelector('summary')!, { key: 'a' })
    window.removeEventListener('keydown', listen)
    expect(heard).toEqual(['a'])
  })

  it('a refused special effect stays listed when it is no longer on stage', () => {
    act(() => projectStore.getState().setAutoEffects(['flammes'], false))
    expect(box('Flammes').checked).toBe(false)
  })
})
