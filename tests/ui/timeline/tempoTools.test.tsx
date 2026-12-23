// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Timeline } from '../../../src/renderer/src/ui/timeline/Timeline'
import { projectStore } from '../../../src/renderer/src/store/projectStore'
import { uiStore } from '../../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { beatToSeconds, constantGrid } from '@core/time/beatGrid'
import type { Song } from '@core/model/types'

const song = (): Song => projectStore.getState().project.song!
const button = (name: string | RegExp): HTMLElement => screen.getByRole('button', { name })

beforeEach(() => {
  const p = createEmptyProject('Test')
  p.song = {
    kind: 'compo',
    title: 'x',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec: 30,
    grid: constantGrid(120, 30),
    sections: [{ id: 'S', name: 'Intro', kind: 'intro', start: 0, end: 60, free: false }],
    energyPerBeat: [],
    kicks: [],
    mode: 'majeur',
    genre: 'metal',
    mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false,
    programSeed: 1,
    baseBpm: 120
  }
  projectStore.getState().loadFrom(p, null, null)
  uiStore.setState({ selection: [], playheadBeat: 0, loop: null })
  render(<Timeline />)
})
afterEach(cleanup)

describe('« Décaler la grille »', () => {
  const open = (): HTMLElement => {
    fireEvent.contextMenu(document.querySelector('[data-tempo-lane]')!, { clientX: 300 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Décaler la grille…' }))
    return screen.getByRole('dialog', { name: 'Décaler la grille' })
  }

  it('each click is one undo step, and the playhead stays on the same sound', () => {
    act(() => {
      uiStore.getState().setPlayhead(20)
      uiStore.getState().setLoop({ start: 8, end: 16 })
    })
    const panel = open()
    const before = song().grid
    fireEvent.click(within(panel).getByRole('button', { name: '1 temps plus tard' }))
    const { playheadBeat, loop } = uiStore.getState()
    expect(song().grid).not.toEqual(before)
    expect(beatToSeconds(song().grid, playheadBeat)).toBeCloseTo(10, 6)
    expect(beatToSeconds(song().grid, loop!.start)).toBeCloseTo(4, 6)
    fireEvent.click(within(panel).getByRole('button', { name: '10 ms plus tôt' }))
    expect(projectStore.getState().past).toHaveLength(2)
    act(() => {
      projectStore.getState().undo()
      projectStore.getState().undo()
    })
    expect(song().grid).toEqual(before)
  })

  it('leaves the timeline and its shortcuts usable, until it is closed', () => {
    const panel = open()
    expect(panel.getAttribute('aria-modal')).toBeNull()
    fireEvent.click(within(panel).getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is also offered where the tempo is corrected', () => {
    fireEvent.click(button(/120 BPM/))
    fireEvent.click(button('Décaler la grille…'))
    expect(screen.getByRole('dialog', { name: 'Décaler la grille' })).toBeTruthy()
  })
})

describe('« Taper le tempo »', () => {
  const tapAt = (ms: number): void => {
    const e = new MouseEvent('pointerdown', { bubbles: true, button: 0 })
    Object.defineProperty(e, 'timeStamp', { value: ms })
    fireEvent(button('Taper le tempo'), e)
  }

  it('writes the tempo from the fourth tap on', () => {
    fireEvent.click(button(/120 BPM/))
    const field = screen.getByLabelText<HTMLInputElement>('Tempo (BPM)')
    for (const ms of [1000, 1400, 1800]) tapAt(ms)
    expect(field.value).toBe('120')
    expect(screen.getByRole('status').textContent).toContain('encore 1')
    tapAt(2200)
    expect(field.value).toBe('150')
  })

  it('is there for a tempo change too', () => {
    fireEvent.click(button('+ Changement de tempo'))
    for (const ms of [1000, 1600, 2200, 2800]) tapAt(ms)
    expect(screen.getByLabelText<HTMLInputElement>('Tempo (BPM)').value).toBe('100')
  })
})
