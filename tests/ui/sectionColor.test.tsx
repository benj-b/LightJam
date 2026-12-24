// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Timeline } from '../../src/renderer/src/ui/timeline/Timeline'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { migrate } from '@core/project/fileFormat'
import { constantGrid } from '@core/time/beatGrid'
import type { Project, SectionKind } from '@core/model/types'

const KINDS: SectionKind[] = ['intro', 'couplet', 'refrain', 'couplet', 'refrain']

function project(): Project {
  const p = createEmptyProject('Test')
  p.song = {
    kind: 'compo',
    title: 't',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec: 10,
    grid: constantGrid(120, 10),
    sections: KINDS.map((kind, i) => ({
      id: `S${i}`,
      name: `${kind} ${i}`,
      kind,
      start: i * 4,
      end: i * 4 + 4,
      free: false
    })),
    energyPerBeat: [],
    kicks: [],
    mode: 'majeur',
    genre: 'rock',
    mainColor: { r: 1, g: 0.5, b: 0 },
    mainColorCustom: false,
    programSeed: 5,
    baseBpm: 120
  }
  return p
}

const block = (id: string): HTMLElement =>
  document.querySelector<HTMLElement>(`[data-section-id="${id}"]`)!
const colors = (): string[] => KINDS.map((_, i) => block(`S${i}`).style.backgroundColor)
const LIST = [
  'rgb(59, 91, 140)',
  'rgb(106, 76, 140)',
  'rgb(47, 122, 106)',
  'rgb(140, 90, 59)',
  'rgb(79, 111, 47)'
]
const RED = 'rgb(192, 57, 43)'
const red = (): HTMLElement =>
  within(screen.getByRole('group', { name: 'Couleur de la section' })).getByRole('menuitemradio', {
    name: '#c0392b'
  })
const item = (name: string): HTMLElement => screen.getByRole('menuitem', { name })

beforeEach(() => {
  projectStore.getState().loadFrom(project(), null, null)
  uiStore.getState().clearSelection()
})
afterEach(cleanup)

describe('the colour of a section', () => {
  it('follows the list, until one is chosen in its menu; the same for its type; and back', () => {
    render(<Timeline />)
    expect(colors()).toEqual(LIST)
    fireEvent.contextMenu(block('S2'))
    fireEvent.click(red())
    expect(screen.queryByRole('menu')).toBeNull()
    expect(colors()).toEqual([LIST[0], LIST[1], RED, LIST[3], LIST[4]])

    fireEvent.contextMenu(block('S2'))
    expect(red().getAttribute('aria-checked')).toBe('true')
    fireEvent.click(item('Même couleur pour les autres « Refrain »'))
    expect(colors()).toEqual([LIST[0], LIST[1], RED, LIST[3], RED])
    act(() => projectStore.getState().undo())
    expect(colors()[4]).toBe(LIST[4])

    fireEvent.contextMenu(block('S2'))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Couleur automatique' }))
    expect(colors()).toEqual(LIST)
    expect(projectStore.getState().project.song!.sections[2]).not.toHaveProperty('color')
  })

  it('any colour from its settings; the name stays readable on a light one', () => {
    render(
      <>
        <Timeline />
        <Inspector />
      </>
    )
    act(() => uiStore.getState().select([{ kind: 'section', id: 'S1' }]))
    const input = screen.getByLabelText('Couleur dans la timeline')
    expect((input as HTMLInputElement).value).toBe('#6a4c8c')
    fireEvent.change(input, { target: { value: '#ffee88' } })
    fireEvent.blur(input)
    expect(colors()[1]).toBe('rgb(255, 238, 136)')
    expect(block('S1').style.color).toBe('rgb(20, 22, 27)')
    fireEvent.click(
      screen.getByRole('button', { name: 'Même couleur pour les autres « Couplet »' })
    )
    expect(colors()[3]).toBe('rgb(255, 238, 136)')
    fireEvent.click(screen.getByRole('button', { name: 'Revenir à la couleur automatique' }))
    expect(colors()[1]).toBe(LIST[1])
  })

  it('goes with a section cut in two, and is saved', () => {
    const st = projectStore.getState()
    st.setSectionColor(['S2'], { r: 1, g: 0, b: 0 })
    st.splitSection(10)
    const raw = JSON.parse(JSON.stringify(projectStore.getState().project))
    raw.song.sections[0].color = { r: 'red' }
    const { sections } = migrate(raw).song!
    expect(sections.map((s) => s.color)).toEqual([
      undefined,
      undefined,
      { r: 1, g: 0, b: 0 },
      { r: 1, g: 0, b: 0 },
      undefined,
      undefined
    ])
  })
})
