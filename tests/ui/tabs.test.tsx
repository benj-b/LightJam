// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode, useEffect, useRef } from 'react'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { createEmptyProject } from '@core/model/defaults'
import { clipboardText } from '@core/project/timelineClipboard'
import { constantGrid } from '@core/time/beatGrid'
import type { Project } from '@core/model/types'

/**
 * Instances of the mocked 3D view (one WebGL context for the whole app): `created` counts
 * distinct component instances (StrictMode's simulated remount keeps the same one), `live`
 * the mounted ones.
 */
const stageMounts = vi.hoisted(() => ({ created: 0, live: 0 }))

vi.mock('../../src/renderer/src/three/StageView', () => ({
  StageView: ({ compact = false, editable = false }: { compact?: boolean; editable?: boolean }) => {
    const instance = useRef<number | null>(null)
    useEffect(() => {
      instance.current ??= ++stageMounts.created
      stageMounts.live++
      return () => {
        stageMounts.live--
      }
    }, [])
    return (
      <div
        data-testid="stage-view"
        data-compact={String(compact)}
        data-editable={String(editable)}
      />
    )
  }
}))

import App from '../../src/renderer/src/App'

const api = {
  openShow: vi.fn(),
  saveShow: vi.fn(),
  pickAudio: vi.fn(),
  setDirty: vi.fn(),
  keepCopy: vi.fn(async () => {}),
  dropCopy: vi.fn(),
  findCopy: vi.fn(async () => null),
  recentShows: vi.fn(async () => []), takeAskedShow: vi.fn(async () => null), onShowAsked: vi.fn(() => () => {}),
  takeCopy: vi.fn(),
  forgetCopy: vi.fn(async () => {}),
  setExporting: vi.fn(),
  writeTimelineClipboard: vi.fn(async () => {}),
  readTimelineClipboard: vi.fn(async () => null),
  onAbortExport: vi.fn(() => () => {}),
  onCloseRequested: vi.fn(() => () => {}),
  confirmClose: vi.fn(),
  askSaveChanges: vi.fn()
}

/** Project with a group, its track, a song and one clip. */
function fullProject(lastTab: Project['ui']['lastTab'] = 'scene'): Project {
  const p = createEmptyProject('Test')
  p.fixtures = [
    {
      id: 'F1',
      typeId: 'lyre-wash',
      name: 'Lyre 1',
      role: 'mobile-wash',
      position: { x: 0, y: 6, z: -2 },
      aim: { pan: 0, tilt: -90 },
      mount: 'pont',
      dmx: { universe: 1, address: 1, modeId: '14ch' }
    }
  ]
  p.groups = [{ id: 'G1', name: 'Lyres fond', fixtureIds: ['F1'] }]
  p.song = {
    kind: 'compo',
    title: 'Mon morceau',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec: 60,
    grid: constantGrid(120, 60),
    sections: [{ id: 'S1', name: 'Intro', start: 0, end: 32, free: false }],
    energyPerBeat: [],
    kicks: [],
    mode: 'majeur',
    genre: 'autre',
    mainColor: { r: 1, g: 1, b: 1 },
    mainColorCustom: false,
    programSeed: 1,
    baseBpm: 120
  }
  p.program = {
    tracks: [
      {
        id: 'T1',
        target: { kind: 'group', id: 'G1' },
        expanded: false,
        lanes: [
          {
            param: 'intensity',
            clips: [{ id: 'C1', effectId: 'niveau', start: 0, length: 4, params: { level: 1 } }],
            keyframes: []
          }
        ]
      }
    ]
  }
  p.ui = { lastTab, quality: 'moyenne' }
  return p
}

function tabBar(): HTMLElement {
  return screen.getByRole('tablist', { name: 'Espaces de travail' })
}

function tab(name: string): HTMLButtonElement {
  return within(tabBar()).getByRole('tab', { name }) as HTMLButtonElement
}

/** The workspace panel (the library has tab panels of its own). */
function workspace(): HTMLElement {
  return el('main[role="tabpanel"]') as HTMLElement
}

function activePanel(): string | null {
  return workspace().getAttribute('data-tab')
}

function el(selector: string): Element {
  const found = document.querySelector(selector)
  if (!found) throw new Error(`missing ${selector}`)
  return found
}

beforeEach(() => {
  ;(window as unknown as { api: typeof api }).api = api
  Object.values(api).forEach((f) => f.mockClear())
  api.onCloseRequested.mockImplementation(() => () => {})
  stageMounts.created = 0
  stageMounts.live = 0
  projectStore.getState().loadFrom(createEmptyProject('Sans titre'), null, null)
  uiStore.setState({
    activeTab: 'scene',
    selection: [],
    playheadBeat: 0,
    playing: false,
    loop: null,
    snap: 'beat',
    timelineZoom: 24,
    audioStatus: 'none',
    timelineClipboard: null
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('tabs', () => {
  it('a new project shows the Scène tab', () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject('programmation'), null, null))
    fireEvent.click(tab('Studio'))
    expect(activePanel()).toBe('studio')
    act(() => projectStore.getState().loadFrom(createEmptyProject('Sans titre'), null, null))
    expect(activePanel()).toBe('scene')
    expect(tab('Scène').getAttribute('aria-selected')).toBe('true')
    expect(tab('Studio').getAttribute('aria-selected')).toBe('false')
  })

  it("loading a project whose lastTab is 'programmation' shows the Programmation tab", () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject('programmation'), null, null))
    expect(activePanel()).toBe('programmation')
    expect(tab('Programmation').getAttribute('aria-selected')).toBe('true')
  })

  it('a group selected in Studio is highlighted in the Programmation timeline', () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    fireEvent.click(tab('Studio'))
    expect(activePanel()).toBe('studio')
    fireEvent.click(within(el('[data-track-id="T1"]') as HTMLElement).getByText('Lyres fond'))
    fireEvent.click(tab('Programmation'))
    expect(activePanel()).toBe('programmation')
    expect(el('[data-track-id="T1"]').getAttribute('data-selected')).toBe('true')
  })

  it('without a song the Live tab opens, the Rendu tab is disabled', () => {
    render(<App />)
    fireEvent.click(tab('Live'))
    expect(activePanel()).toBe('live')
    // It would keep Espace for itself.
    expect((screen.getByLabelText('Qualité') as HTMLSelectElement).disabled).toBe(true)
    expect(tab('Rendu').disabled).toBe(true)
  })

  it('switching tabs records lastTab without dirtying the project or adding history', () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    fireEvent.click(tab('Studio'))
    const st = projectStore.getState()
    expect(st.project.ui.lastTab).toBe('studio')
    expect(st.dirty).toBe(false)
    expect(st.past).toHaveLength(0)
  })

  it('keeps a single 3D view, moved into the active tab', () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    for (const name of ['Studio', 'Programmation', 'Scène', 'Studio']) {
      fireEvent.click(tab(name))
      const views = screen.getAllByTestId('stage-view')
      expect(views).toHaveLength(1)
      expect(workspace().contains(views[0])).toBe(true)
    }
    fireEvent.click(tab('Programmation'))
    expect(screen.getByTestId('stage-view').getAttribute('data-compact')).toBe('true')
    expect(stageMounts).toEqual({ created: 1, live: 1 })
  })

  it('the 3D view is editable (mouse placement) only in the Scène tab', () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    const editable = (): string | null =>
      screen.getByTestId('stage-view').getAttribute('data-editable')
    expect(activePanel()).toBe('scene')
    expect(editable()).toBe('true')
    fireEvent.click(tab('Studio'))
    expect(editable()).toBe('false')
    fireEvent.click(tab('Programmation'))
    expect(editable()).toBe('false')
    fireEvent.click(tab('Scène'))
    expect(editable()).toBe('true')
  })

  it('keeps a single 3D view through quick A→B→A switches under StrictMode', () => {
    render(
      <StrictMode>
        <App />
      </StrictMode>
    )
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    act(() => {
      uiStore.getState().setTab('studio')
      uiStore.getState().setTab('scene')
      uiStore.getState().setTab('studio')
    })
    expect(activePanel()).toBe('studio')
    for (const name of ['Scène', 'Studio', 'Scène']) fireEvent.click(tab(name))
    const views = screen.getAllByTestId('stage-view')
    expect(views).toHaveLength(1)
    expect(workspace().contains(views[0])).toBe(true)
    expect(stageMounts).toEqual({ created: 1, live: 1 })
  })

  it('the hidden Scène drawer keeps a sane timeline and lays it out again when shown', () => {
    // Layout stand-ins: jsdom has no layout and no ResizeObserver.
    let layoutWidth = 0
    const observers: (() => void)[] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private cb: () => void) {}
        observe(): void {
          observers.push(this.cb)
        }
        unobserve(): void {}
        disconnect(): void {}
      }
    )
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => layoutWidth)
    const relayout = (): void => act(() => observers.forEach((cb) => cb()))
    try {
      render(<App />)
      act(() => projectStore.getState().loadFrom(fullProject(), null, null))
      layoutWidth = 600
      relayout()
      const gridWidth = (): string | null => el('.scene-drawer .tl-grid').getAttribute('width')
      expect(gridWidth()).toBe('600')

      fireEvent.click(screen.getByRole('button', { name: /Masquer la timeline/ }))
      expect((el('.scene-drawer-body') as HTMLElement).hidden).toBe(true)
      layoutWidth = 0 // display: none
      relayout()
      expect(gridWidth()).toBe('600')
      expect(document.querySelectorAll('[style*="NaN"], [width="NaN"], [d*="NaN"]')).toHaveLength(0)

      fireEvent.click(screen.getByRole('button', { name: /Afficher la timeline/ }))
      expect((el('.scene-drawer-body') as HTMLElement).hidden).toBe(false)
      layoutWidth = 900
      relayout()
      expect(gridWidth()).toBe('900')
      expect(document.querySelectorAll('[data-bar]').length).toBeGreaterThan(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('« Plein écran » in Programmation switches to the Scène tab', () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject('programmation'), null, null))
    fireEvent.click(screen.getByRole('button', { name: /Plein écran/ }))
    expect(activePanel()).toBe('scene')
  })

  it('loading a project clears the selection', () => {
    render(<App />)
    act(() => uiStore.getState().select([{ kind: 'group', id: 'G1' }]))
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    expect(uiStore.getState().selection).toEqual([])
  })
})

describe('top bar', () => {
  it('« Aide » and F1 show the help beside the tab, and hide it', () => {
    render(<App />)
    const help = (): HTMLElement | null => screen.queryByRole('complementary', { name: 'Aide' })
    expect(help()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Aide' }))
    expect(help()).not.toBeNull()
    // The app stays in use.
    fireEvent.click(screen.getByRole('tab', { name: 'Studio' }))
    expect(help()).not.toBeNull()
    fireEvent.keyDown(window, { key: 'F1' })
    expect(help()).toBeNull()
  })

  it('Ctrl+Z gives exactly one undo with the timeline mounted, and works without a song', () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    expect(document.querySelector('.tl-toolbar')).not.toBeNull()
    act(() => {
      projectStore.getState().setStage({ haze: 0.2 })
      projectStore.getState().setStage({ haze: 0.4 })
    })
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(projectStore.getState().past).toHaveLength(1)
    expect(projectStore.getState().project.stage.haze).toBe(0.2)
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true })
    expect(projectStore.getState().project.stage.haze).toBe(0.4)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'Z', ctrlKey: true, shiftKey: true })
    expect(projectStore.getState().project.stage.haze).toBe(0.4)

    act(() => projectStore.getState().loadFrom(createEmptyProject('Sans titre'), null, null))
    expect(document.querySelector('.tl-toolbar')).toBeNull()
    act(() => projectStore.getState().setStage({ haze: 0.7 }))
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(projectStore.getState().past).toHaveLength(0)
    expect(projectStore.getState().project.stage.haze).not.toBe(0.7)
  })

  it('Ctrl+C / Ctrl+V / Ctrl+D copy, paste at the snapped playhead and duplicate clips', async () => {
    render(<App />)
    await act(async () => {}) // the system clipboard has been read
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    const starts = (): number[] =>
      projectStore.getState().project.program.tracks[0].lanes[0].clips.map((c) => c.start)
    // Nothing selected: the keys are left to the page (not prevented).
    expect(fireEvent.keyDown(window, { key: 'c', ctrlKey: true })).toBe(true)
    expect(fireEvent.keyDown(window, { key: 'v', ctrlKey: true })).toBe(true)
    expect(fireEvent.keyDown(window, { key: 'd', ctrlKey: true })).toBe(true)
    expect(projectStore.getState().past).toHaveLength(0)

    act(() => uiStore.getState().select([{ kind: 'clip', id: 'C1' }]))
    expect(fireEvent.keyDown(window, { key: 'c', ctrlKey: true })).toBe(false)
    act(() => uiStore.getState().setPlayhead(9.4))
    expect(fireEvent.keyDown(window, { key: 'v', ctrlKey: true })).toBe(false)
    expect(starts()).toEqual([0, 9])
    expect(fireEvent.keyDown(window, { key: 'd', ctrlKey: true })).toBe(false)
    expect(starts()).toEqual([0, 9, 13])
    expect(projectStore.getState().past).toHaveLength(2)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(starts()).toEqual([0])
  })

  it('Ctrl+V pastes what another window copied', async () => {
    const p = fullProject()
    act(() => projectStore.getState().loadFrom(p, null, null))
    const copied = {
      projectId: p.id,
      tracks: [{ id: 'T1', target: p.program.tracks[0].target, name: '', role: null, typeId: null }],
      clips: [{ trackId: 'T1', param: 'intensity' as const, clip: { id: 'X', effectId: 'flash' as const, start: 2, length: 1, params: {} } }],
      keyframes: []
    }
    api.readTimelineClipboard.mockResolvedValue(clipboardText(copied) as never)
    render(<App />)
    // Pressed before the copy is read: the paste waits for it.
    act(() => uiStore.getState().setPlayhead(5))
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true })
    const clips = (): string[] => projectStore.getState().project.program.tracks[0].lanes[0].clips.map((c) => `${c.effectId} ${c.start}`)
    await waitFor(() => expect(clips()).toContain('flash 5'))
    api.readTimelineClipboard.mockResolvedValue(null)
  })

  it('a paste that leaves something out says so until it is closed', () => {
    render(<App />)
    act(() => uiStore.getState().setNotice("Rien n'a été collé"))
    expect(screen.getByRole('status').textContent).toBe("Rien n'a été collé")
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le message' }))
    expect(screen.queryByText("Rien n'a été collé")).toBeNull()
  })

  it('Ctrl+C / Ctrl+V / Ctrl+D in a field act on the text, not on the clips', () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    fireEvent.click(tab('Studio'))
    act(() => {
      uiStore.getState().select([{ kind: 'clip', id: 'C1' }])
      uiStore.getState().setTimelineClipboard({
        projectId: 'p', tracks: [], keyframes: [],
        clips: [{ trackId: 'T1', param: 'intensity', clip: { id: 'X', effectId: 'flash', start: 2, length: 1, params: {} } }]
      })
    })
    const input = document.querySelector('.studio-library input') as HTMLInputElement
    for (const key of ['c', 'v', 'd']) {
      expect(fireEvent.keyDown(input, { key, ctrlKey: true })).toBe(true)
    }
    expect(uiStore.getState().timelineClipboard!.clips.map((c) => c.clip.id)).toEqual(['X'])
    expect(projectStore.getState().project.program.tracks[0].lanes[0].clips).toHaveLength(1)
    expect(projectStore.getState().past).toHaveLength(0)
  })

  it('history shortcuts are ignored while typing in a field', () => {
    render(<App />)
    act(() => projectStore.getState().setStage({ haze: 0.7 }))
    fireEvent.click(tab('Studio'))
    const input = document.querySelector('.studio-library input') as HTMLInputElement
    fireEvent.keyDown(input, { key: 'z', ctrlKey: true })
    expect(projectStore.getState().project.stage.haze).toBe(0.7)
  })

  it('Annuler / Rétablir are disabled while their stacks are empty', () => {
    render(<App />)
    const undo = screen.getByRole('button', { name: 'Annuler' }) as HTMLButtonElement
    const redo = screen.getByRole('button', { name: 'Rétablir' }) as HTMLButtonElement
    expect(undo.title).toBe('Annuler (Ctrl+Z)')
    expect(redo.title).toBe('Rétablir (Ctrl+Y)')
    expect(undo.disabled).toBe(true)
    expect(redo.disabled).toBe(true)
    act(() => projectStore.getState().setStage({ haze: 0.9 }))
    expect(undo.disabled).toBe(false)
    fireEvent.click(undo)
    expect(projectStore.getState().project.stage.haze).not.toBe(0.9)
    expect(redo.disabled).toBe(false)
  })

  it('shows the position as mesure.temps, the local BPM and the metre', () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject(), null, null))
    act(() => uiStore.getState().setPlayhead(5))
    expect(screen.getByTitle('Position (mesure.temps)').textContent).toBe('2.2')
    expect(screen.getByTitle('Tempo local').textContent).toBe('120 BPM')
    expect(screen.getByTitle('Mesure').textContent).toBe('4/4')
    // Play is only available once the audio is decoded.
    expect(
      (
        within(screen.getByRole('banner')).getByRole('button', {
          name: 'Lecture'
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
  })

  it('the quality select sets the project quality', () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText('Qualité'), { target: { value: 'haute' } })
    expect(projectStore.getState().project.ui.quality).toBe('haute')
  })

  it('Fichier → Enregistrer sous… opens the save dialog even for a saved project', async () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject(), null, 'C:/shows/a.show'))
    api.saveShow.mockResolvedValue('C:/shows/b.show')
    fireEvent.click(screen.getByRole('button', { name: 'Fichier' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /Enregistrer sous/ }))
    })
    expect(api.saveShow).toHaveBeenCalledWith(expect.any(Uint8Array), null, 'Mon morceau')
    expect(projectStore.getState().filePath).toBe('C:/shows/b.show')
  })

  it('Ctrl+S saves to the current path', async () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject(), null, 'C:/shows/a.show'))
    api.saveShow.mockResolvedValue('C:/shows/a.show')
    await act(async () => {
      fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    })
    expect(api.saveShow).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      'C:/shows/a.show',
      'Mon morceau'
    )
  })

  it('Fichier → Nouveau asks about unsaved changes, then opens an empty project on Scène', async () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject('studio'), null, null))
    act(() => projectStore.getState().setStage({ haze: 0.9 }))
    api.askSaveChanges.mockResolvedValue('ignorer')
    fireEvent.click(screen.getByRole('button', { name: 'Fichier' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /^Nouveau$/ }))
    })
    expect(api.askSaveChanges).toHaveBeenCalledTimes(1)
    expect(projectStore.getState().project.song).toBeNull()
    expect(projectStore.getState().project.fixtures).toHaveLength(0)
    expect(activePanel()).toBe('scene')
  })

  it('« Nouveau morceau avec la même scène… » keeps the rig and starts the import', async () => {
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject('studio'), null, null))
    api.pickAudio.mockResolvedValue(null)
    fireEvent.click(screen.getByRole('button', { name: 'Fichier' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /même scène/ }))
    })
    const p = projectStore.getState().project
    expect(p.song).toBeNull()
    expect(p.fixtures.map((f) => f.id)).toEqual(['F1'])
    expect(p.groups.map((g) => g.id)).toEqual(['G1'])
    expect(api.pickAudio).toHaveBeenCalledTimes(1)
    expect(activePanel()).toBe('scene')
  })

  it('Programmation has a « Redimensionner la timeline » handle: ↑ enlarges the timeline, ↓ shrinks it', () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800)
    uiStore.getState().setProgrammingTimelineShare(0.5)
    render(<App />)
    act(() => projectStore.getState().loadFrom(fullProject('programmation'), null, null))
    const handle = within(workspace()).getByRole('separator', { name: 'Redimensionner la timeline' })
    fireEvent.keyDown(handle, { key: 'ArrowUp' })
    expect(uiStore.getState().programmingTimelineShare).toBeCloseTo(0.52, 5)
    fireEvent.keyDown(handle, { key: 'ArrowDown' })
    fireEvent.keyDown(handle, { key: 'ArrowDown' })
    expect(uiStore.getState().programmingTimelineShare).toBeCloseTo(0.48, 5)
    expect((el('.prog-tab') as HTMLElement).style.gridTemplateRows).toContain('48%')
  })
})
