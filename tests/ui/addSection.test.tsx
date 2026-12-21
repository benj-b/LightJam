// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Timeline } from '../../src/renderer/src/ui/timeline/Timeline'
import { Inspector } from '../../src/renderer/src/ui/panels/Inspector'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { uiStore } from '../../src/renderer/src/store/uiStore'
import { addSectionWithTempo } from '../../src/renderer/src/ui/timeline/sectionTempo'
import { generateProgram } from '@core/autoprog/generate'
import { isAutoSalvo } from '@core/autoprog/pyro'
import { buildKit } from '@core/fixtures/kits'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Program, Project, TempoMarker } from '@core/model/types'
import { lookFromId } from '@core/model/memberLook'

const retrackInWorker = vi.fn()
vi.mock('../../src/renderer/src/audio/analyzeInWorker', () => ({
  retrackInWorker: (...args: unknown[]) => retrackInWorker(...args),
  analyzeInWorker: vi.fn()
}))
vi.mock('../../src/renderer/src/audio/decode', async (orig) => ({
  ...(await orig<object>()),
  decodedMono: vi.fn(async () => ({ samples: new Float32Array(10), sampleRate: 100 }))
}))

const ZOOM = 24

/** 4/4 at 120 BPM, 98 beats: Intro, Couplet, Refrain, Outro (the song ends off a bar line). */
function testProject(): Project {
  const p = createEmptyProject('Test')
  const kit = buildKit('pro', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  p.members = [{ id: 'M1', name: 'Chant', instrument: 'chant', position: { x: 0, y: 0, z: -2 }, rotationY: 0, sings: false, second: null, look: lookFromId('x') }]
  p.song = {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 49, grid: constantGrid(120, 49),
    sections: [
      { id: 'S1', name: 'Intro', kind: 'intro', start: 0, end: 16, free: false },
      { id: 'S2', name: 'Couplet', kind: 'couplet', start: 16, end: 48, free: false },
      { id: 'S3', name: 'Refrain', kind: 'refrain', start: 48, end: 80, free: false },
      { id: 'S4', name: 'Outro', kind: 'outro', start: 80, end: 98, free: false }
    ],
    energyPerBeat: Array(98).fill(0.5), kicks: [], mode: 'majeur',
    genre: 'rock', mainColor: { r: 1, g: 0.5, b: 0 }, mainColorCustom: false, programSeed: 5, baseBpm: 120
  }
  p.program = generateProgram(p)
  return p
}

/** Clips of every lane overlapping [from, to), cut to it, ids removed, keyed by track target and lane. */
function clipsIn(prog: Program, from: number, to: number): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {}
  for (const t of prog.tracks) {
    for (const l of t.lanes) {
      const list = l.clips
        .filter((c) => c.start + c.length > from + 1e-9 && c.start < to - 1e-9)
        .map((c) => {
          const start = Math.max(c.start, from)
          const end = Math.min(c.start + c.length, to)
          return { effectId: c.effectId, start, length: end - start, params: c.params }
        })
        .sort((a, b) => a.start - b.start || a.effectId.localeCompare(b.effectId))
      if (list.length) out[`${t.target.kind}:${t.target.id}:${l.param}`] = list
    }
  }
  return out
}

/** The program without its generated confetti salvos. */
function withoutSalvos(prog: Program): Program {
  return {
    tracks: prog.tracks.map((t) => ({
      ...t,
      lanes: t.lanes.map((l) => ({ ...l, clips: l.clips.filter((c) => !isAutoSalvo(c)) }))
    }))
  }
}

/** Starts of the generated confetti salvos. */
const salvos = (prog: Program): number[] =>
  prog.tracks.flatMap((t) => t.lanes.flatMap((l) => l.clips.filter(isAutoSalvo).map((c) => c.start)))

const state = (): ReturnType<typeof projectStore.getState> => projectStore.getState()
const song = (): NonNullable<Project['song']> => state().project.song!

function lane(): Element {
  const el = document.querySelector('.tl-sections')
  if (!el) throw new Error('no sections lane')
  return el
}

/** « + Section », then the dialog filled with `kind`, `bpm` and `bars` (when given), then « Placer ». */
function openAndPlace(kind: string, opts: { bpm?: string; bars?: string } = {}): void {
  fireEvent.click(screen.getByRole('button', { name: '+ Section' }))
  const dialog = screen.getByRole('dialog', { name: 'Nouvelle section' })
  fireEvent.change(within(dialog).getByLabelText('Type de partie'), { target: { value: kind } })
  if (opts.bpm) fireEvent.change(within(dialog).getByLabelText('Tempo (BPM)'), { target: { value: opts.bpm } })
  if (opts.bars) fireEvent.change(within(dialog).getByLabelText('Longueur (mesures)'), { target: { value: opts.bars } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Placer' }))
}

function clickAt(beat: number): void {
  fireEvent.pointerMove(lane(), { clientX: beat * ZOOM, pointerId: 1 })
  fireEvent.pointerDown(lane(), { clientX: beat * ZOOM, button: 0, pointerId: 1 })
}

beforeEach(() => {
  projectStore.getState().loadFrom(testProject(), { name: 'a.wav', bytes: new Uint8Array(4) }, null)
  uiStore.setState({
    selection: [], playheadBeat: 0, playing: false, loop: null, snap: 'beat', timelineZoom: ZOOM,
    audioStatus: 'none', retracking: false
  })
  retrackInWorker.mockReset()
  // Beats every 60 / bpm seconds from the start of the range.
  retrackInWorker.mockImplementation(async (_a: unknown, bpm: number, startSec: number, endSec: number) => {
    const out: number[] = []
    for (let t = startSec; t < endSec - 1e-9; t += 60 / bpm) out.push(t)
    return out
  })
})
afterEach(cleanup)

describe('« + Section »', () => {
  it('the dialog proposes the song tempo and 8 bars, 4 for a pre-refrain or a silence', () => {
    render(<Timeline />)
    fireEvent.click(screen.getByRole('button', { name: '+ Section' }))
    const dialog = screen.getByRole('dialog', { name: 'Nouvelle section' })
    const bars = within(dialog).getByLabelText('Longueur (mesures)') as HTMLInputElement
    expect((within(dialog).getByLabelText('Tempo (BPM)') as HTMLInputElement).value).toBe('120')
    expect(bars.value).toBe('8')
    const kind = within(dialog).getByLabelText('Type de partie') as HTMLSelectElement
    expect(kind.options).toHaveLength(10)
    fireEvent.change(kind, { target: { value: 'pre-refrain' } })
    expect(bars.value).toBe('4')
    fireEvent.change(kind, { target: { value: 'silence' } })
    expect(bars.value).toBe('4')
    fireEvent.change(kind, { target: { value: 'refrain' } })
    expect(bars.value).toBe('8')
  })

  it('Refrain, 8 bars, click on the lane: a « Refrain n » with its lights, one undo restores all', async () => {
    render(<Timeline />)
    const before = state().project
    const past = state().past.length
    openAndPlace('refrain')
    // The ghost follows the pointer, aligned on bars.
    fireEvent.pointerMove(lane(), { clientX: 18.5 * ZOOM, pointerId: 1 })
    const ghost = document.querySelector('.tl-section-ghost') as HTMLElement
    expect(ghost).toBeTruthy()
    expect(ghost.style.left).toBe(`${16 * ZOOM}px`)
    expect(ghost.style.width).toBe(`${32 * ZOOM}px`)
    clickAt(18.5)
    await waitFor(() => expect(song().sections.some((s) => s.start === 16 && s.kind === 'refrain')).toBe(true))
    const added = song().sections.find((s) => s.start === 16)!
    expect(added.name).toMatch(/^Refrain \d+$/)
    expect(added).toMatchObject({ end: 48, free: false })
    expect(song().sections.map((s) => [s.start, s.end])).toEqual([[0, 16], [16, 48], [48, 80], [80, 98]])
    expect(screen.getByText(added.name)).toBeTruthy()
    expect(document.querySelector('.tl-section-ghost')).toBeNull()
    // Its lights are those of the full generation for this section; outside, nothing changed.
    const prog = state().project.program
    expect(clipsIn(prog, 16, 48)).toEqual(clipsIn(generateProgram(state().project), 16, 48))
    expect(clipsIn(prog, 16, 48)).not.toEqual(clipsIn(before.program, 16, 48))
    expect(clipsIn(prog, 0, 15)).toEqual(clipsIn(before.program, 0, 15))
    expect(clipsIn(withoutSalvos(prog), 48, 98)).toEqual(clipsIn(withoutSalvos(before.program), 48, 98))
    // The new refrain touches the next one: the song's one salvo moves to the start of their run.
    expect(salvos(before.program)).toEqual([48])
    expect(salvos(prog)).toEqual([16])
    expect(state().past.length).toBe(past + 1)
    state().undo()
    expect(JSON.stringify(state().project)).toBe(JSON.stringify(before))
  })

  it('a BPM of 60 in a 120 zone sets a felt x0.5 marker, without re-tracking', async () => {
    render(<Timeline />)
    const past = state().past.length
    openAndPlace('breakdown', { bpm: '60' })
    clickAt(17)
    await waitFor(() => expect(song().sections.some((s) => s.kind === 'breakdown')).toBe(true))
    expect(song().grid.tempoMarkers).toEqual([
      expect.objectContaining({ atBeat: 16, ratio: 0.5, kind: 'feel' }),
      expect.objectContaining({ atBeat: 48, ratio: 1, kind: 'feel' })
    ])
    expect(retrackInWorker).not.toHaveBeenCalled()
    expect(state().past.length).toBe(past + 1)
  })

  it('inside a felt x0.5 zone, the song tempo gives a x1 section and the zone after it stays x0.5', async () => {
    const p = structuredClone(state().project)
    p.song!.grid.tempoMarkers = [{ id: 'F', atBeat: 0, ratio: 0.5, kind: 'feel' }]
    projectStore.getState().loadFrom(p, state().audio, null)
    render(<Timeline />)
    openAndPlace('pont', { bars: '4' })
    clickAt(17)
    await waitFor(() => expect(song().sections.some((s) => s.kind === 'pont')).toBe(true))
    expect(song().grid.tempoMarkers.map((m) => [m.atBeat, m.ratio, m.kind])).toEqual([
      [0, 0.5, 'feel'],
      [16, 1, 'feel'],
      [32, 0.5, 'feel']
    ])
    expect(retrackInWorker).not.toHaveBeenCalled()
  })

  it('another BPM re-tracks the range first, then adds the section: one undo step', async () => {
    render(<Timeline />)
    const before = JSON.stringify(state().project)
    const past = state().past.length
    openAndPlace('pont', { bpm: '100', bars: '4' })
    clickAt(17)
    await waitFor(() => expect(song().sections.some((s) => s.kind === 'pont')).toBe(true))
    expect(retrackInWorker).toHaveBeenCalledTimes(1)
    const pont = song().sections.find((s) => s.kind === 'pont')!
    expect(pont.start).toBeCloseTo(16, 6)
    expect(song().grid.tempoMarkers.some((m) => m.kind === 'tempo' && Math.abs(m.ratio * 120 - 100) < 0.5)).toBe(true)
    expect(state().past.length).toBe(past + 1)
    state().undo()
    expect(JSON.stringify(state().project)).toBe(before)
  })

  it('a failed re-tracking adds nothing and shows the error', async () => {
    retrackInWorker.mockRejectedValueOnce(new Error('Aucun temps trouvé dans cette plage'))
    render(<Timeline />)
    const before = JSON.stringify(state().project)
    const past = state().past.length
    openAndPlace('pont', { bpm: '100' })
    clickAt(17)
    const dialog = await screen.findByRole('dialog', { name: 'Nouvelle section' })
    expect(within(dialog).getByRole('alert').textContent).toBe('Aucun temps trouvé dans cette plage')
    expect(JSON.stringify(state().project)).toBe(before)
    expect(state().past.length).toBe(past)
  })

  it('Escape during the placement adds nothing', () => {
    render(<Timeline />)
    const before = JSON.stringify(state().project)
    openAndPlace('refrain')
    fireEvent.pointerMove(lane(), { clientX: 17 * ZOOM, pointerId: 1 })
    expect(document.querySelector('.tl-section-ghost')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(document.querySelector('.tl-section-ghost')).toBeNull()
    fireEvent.pointerDown(lane(), { clientX: 17 * ZOOM, button: 0, pointerId: 1 })
    expect(JSON.stringify(state().project)).toBe(before)
  })

  it('refuses with a short message when less than one bar is left before the end', () => {
    render(<Timeline />)
    const before = JSON.stringify(state().project)
    openAndPlace('outro')
    clickAt(97)
    expect(screen.getByRole('status').textContent).toMatch(/mesure/)
    expect(JSON.stringify(state().project)).toBe(before)
  })
})

describe('« Régénérer cette section »', () => {
  function handEdited(): void {
    const p = structuredClone(state().project)
    const lane = p.program.tracks[0].lanes.find((l) => l.param === 'intensity')!
    lane.clips = lane.clips.filter((c) => c.start + c.length <= 16 || c.start >= 48)
    lane.clips.push({ id: 'mine-in', effectId: 'niveau', start: 20, length: 8, params: { level: 0.2 } })
    lane.keyframes.push({ id: 'kf-out', beat: 8, value: 0.4, curve: 'linear' })
    projectStore.getState().loadFrom(p, state().audio, null)
  }

  it('only touches the range of the section, in one undo step', () => {
    handEdited()
    uiStore.getState().select([{ kind: 'section', id: 'S2' }])
    render(<Inspector />)
    const before = state().project
    fireEvent.click(screen.getByRole('button', { name: 'Régénérer cette section' }))
    const prog = state().project.program
    expect(clipsIn(prog, 16, 48)).toEqual(clipsIn(generateProgram(state().project), 16, 48))
    expect(prog.tracks[0].lanes.flatMap((l) => l.clips).some((c) => c.id === 'mine-in')).toBe(false)
    expect(clipsIn(prog, 0, 16)).toEqual(clipsIn(before.program, 0, 16))
    expect(clipsIn(prog, 48, 98)).toEqual(clipsIn(before.program, 48, 98))
    expect(prog.tracks[0].lanes.find((l) => l.param === 'intensity')!.keyframes.map((k) => k.id)).toEqual(['kf-out'])
    state().undo()
    expect(JSON.stringify(state().project)).toBe(JSON.stringify(before))
  })

  it('« Foule » shows the automatic choice, and changes only the crowd of the section', () => {
    state().setSectionKind('S2', 'breakdown')
    uiStore.getState().select([{ kind: 'section', id: 'S2' }])
    render(<Inspector />)
    const field = screen.getByLabelText('Foule') as HTMLSelectElement
    expect(field.value).toBe('auto')
    expect([...field.options].map((o) => o.text)).toEqual([
      'Automatique (Mosh pit)', 'Danse', 'Headbang', 'Mosh pit', 'Circle pit', 'Wall of death', 'Lumières', 'Calme'
    ])
    const program = JSON.stringify(state().project.program)
    fireEvent.change(field, { target: { value: 'lumieres' } })
    expect(song().sections[1].crowd).toBe('lumieres')
    expect(field.options[0].text).toBe('Automatique (Mosh pit)')
    expect(JSON.stringify(state().project.program)).toBe(program)
    fireEvent.change(field, { target: { value: 'auto' } })
    expect(song().sections[1].crowd).toBeUndefined()
  })

  it('« Foule » says why a chosen wall of death becomes a mosh pit', () => {
    const hint = /ouvrir la foule/
    const [first, second] = song().sections
    uiStore.getState().select([{ kind: 'section', id: second.id }])
    const { unmount } = render(<Inspector />)
    fireEvent.change(screen.getByLabelText('Foule'), { target: { value: 'wall-of-death' } })
    expect(screen.queryByText(hint)).toBeNull()
    unmount()
    uiStore.getState().select([{ kind: 'section', id: first.id }])
    render(<Inspector />)
    fireEvent.change(screen.getByLabelText('Foule'), { target: { value: 'wall-of-death' } })
    expect(screen.getByText(hint)).toBeTruthy()
  })

  it('after a change of « Type de partie », proposes it without regenerating', () => {
    uiStore.getState().select([{ kind: 'section', id: 'S2' }])
    render(<Inspector />)
    const hint = "Type modifié : régénérer l'éclairage de cette section ?"
    expect(screen.queryByText(hint)).toBeNull()
    const program = JSON.stringify(state().project.program)
    fireEvent.change(screen.getByLabelText('Type de partie'), { target: { value: 'pont' } })
    expect(screen.getByText(hint)).toBeTruthy()
    expect(song().sections[1].kind).toBe('pont')
    expect(JSON.stringify(state().project.program)).toBe(program)
    fireEvent.click(screen.getByRole('button', { name: 'Régénérer cette section' }))
    expect(screen.queryByText(hint)).toBeNull()
  })

  it('the hint goes away when another section is selected', async () => {
    uiStore.getState().select([{ kind: 'section', id: 'S2' }])
    render(<Inspector />)
    const hint = "Type modifié : régénérer l'éclairage de cette section ?"
    fireEvent.change(screen.getByLabelText('Type de partie'), { target: { value: 'pont' } })
    expect(screen.getByText(hint)).toBeTruthy()
    act(() => uiStore.getState().select([{ kind: 'section', id: 'S3' }]))
    await waitFor(() => expect(screen.queryByText(hint)).toBeNull())
  })
})

describe('addSectionWithTempo', () => {
  const deps = (): Parameters<typeof addSectionWithTempo>[4] => ({ store: projectStore, retrack: retrackInWorker })
  const feel = (): [number, number][] =>
    song().grid.tempoMarkers.filter((m) => m.kind === 'feel').map((m) => [m.atBeat, m.ratio])

  function withMarkers(markers: TempoMarker[]): void {
    const p = structuredClone(state().project)
    p.song!.grid.tempoMarkers = markers
    projectStore.getState().loadFrom(p, state().audio, null)
  }

  it('x1 inside a felt x0.5 zone: the zone goes on at x0.5 after the new section', async () => {
    withMarkers([{ id: 'F', atBeat: 0, ratio: 0.5, kind: 'feel' }])
    await addSectionWithTempo(16, 32, 'pont', 120, deps())
    expect(feel()).toEqual([[0, 0.5], [16, 1], [32, 0.5]])
  })

  it('the same with a tempo marker exactly at the range end: it is kept, and x0.5 restored there', async () => {
    withMarkers([
      { id: 'F', atBeat: 0, ratio: 0.5, kind: 'feel' },
      { id: 'T', atBeat: 32, ratio: 1, kind: 'tempo' }
    ])
    await addSectionWithTempo(16, 32, 'pont', 120, deps())
    expect(feel()).toEqual([[0, 0.5], [16, 1], [32, 0.5]])
    expect(song().grid.tempoMarkers.filter((m) => m.kind === 'tempo')).toEqual([
      { id: 'T', atBeat: 32, ratio: 1, kind: 'tempo' }
    ])
  })

  it('a felt marker already at the range end is kept as it is', async () => {
    withMarkers([
      { id: 'F', atBeat: 0, ratio: 0.5, kind: 'feel' },
      { id: 'D', atBeat: 32, ratio: 2, kind: 'feel' }
    ])
    await addSectionWithTempo(16, 32, 'pont', 120, deps())
    expect(feel()).toEqual([[0, 0.5], [16, 1], [32, 2]])
    expect(song().grid.tempoMarkers.find((m) => m.atBeat === 32)!.id).toBe('D')
  })

  it('after a re-tracking whose beats fall off the old ones, the section bounds are whole beats', async () => {
    // The re-tracked beats start 0.2 s after the range start.
    retrackInWorker.mockImplementationOnce(async (_a: unknown, bpm: number, startSec: number, endSec: number) => {
      const out: number[] = []
      for (let t = startSec + 0.2; t < endSec - 1e-9; t += 60 / bpm) out.push(t)
      return out
    })
    const id = await addSectionWithTempo(16, 32, 'pont', 100, deps())
    const added = song().sections.find((x) => x.id === id)!
    expect(Number.isInteger(added.start)).toBe(true)
    expect(Number.isInteger(added.end)).toBe(true)
    expect(added.start).toBe(16)
    for (const x of song().sections) {
      expect(Number.isInteger(x.start), `${x.name} start ${x.start}`).toBe(true)
      expect(Number.isInteger(x.end), `${x.name} end ${x.end}`).toBe(true)
    }
    expect(state().past.length).toBe(1)
  })
})
