import { describe, expect, it } from 'vitest'
import { createProjectStore } from '../../src/renderer/src/store/projectStore'
import { createEmptyProject } from '@core/model/defaults'
import { beatToSeconds, bpmAt, constantGrid, feltRatioAt } from '@core/time/beatGrid'
import type { CameraPose, Clip, Member, Song } from '@core/model/types'
import { lookFromId } from '@core/model/memberLook'
import { suggestedMainColor } from '@core/autoprog/genres'
import { generateProgram } from '@core/autoprog/generate'
import { buildKit } from '@core/fixtures/kits'
import type { Program, Project } from '@core/model/types'

function makeSong(): Song {
  return {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav',
    durationSec: 32, grid: constantGrid(120, 32),
    sections: [
      { id: 'A', name: 'A', kind: 'autre', start: 0, end: 16, free: false },
      { id: 'B', name: 'B', kind: 'autre', start: 16, end: 32, free: false },
      { id: 'C', name: 'C', kind: 'autre', start: 32, end: 48, free: true }
    ],
    energyPerBeat: Array(48).fill(0.5), kicks: [0, 1, 2], mode: 'majeur',
    genre: 'autre', mainColor: { r: 1, g: 0.5, b: 0 }, mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
}

function songStore() {
  const st = createProjectStore()
  st.getState().setSong(makeSong(), null)
  st.getState().markSaved(null)
  return st
}

const clip: Clip = { id: 'clip1', effectId: 'niveau', start: 0, length: 4, params: {} }

describe('projectStore fixtures and groups', () => {
  it('addFixture names, mounts and addresses the fixture', () => {
    const st = createProjectStore()
    const a = st.getState().addFixture('par-led', { x: 0, y: 3, z: 0 })
    const b = st.getState().addFixture('par-led', { x: 1, y: 0.5, z: 0 })
    const [fa, fb] = st.getState().project.fixtures
    expect(fa.id).toBe(a)
    expect(fa.name).toBe('PAR LED 1')
    expect(fa.mount).toBe('pont')
    expect(fa.aim).toEqual({ pan: 0, tilt: -90 })
    expect(fa.dmx.address).toBe(1)
    expect(fb.id).toBe(b)
    expect(fb.name).toBe('PAR LED 2')
    expect(fb.mount).toBe('sol')
    expect(fb.aim).toEqual({ pan: 0, tilt: -45 })
    expect(fb.dmx.address).toBe(8)
  })

  it('removeFixture removes it from groups and deletes its own track', () => {
    const st = createProjectStore()
    const f1 = st.getState().addFixture('par-led', { x: 0, y: 3, z: 0 })
    const f2 = st.getState().addFixture('par-led', { x: 1, y: 3, z: 0 })
    const g = st.getState().createGroup('G', [f1, f2])
    const t = st.getState().addTrackFor({ kind: 'fixture', id: f1 })
    st.getState().removeFixture(f1)
    const p = st.getState().project
    expect(p.groups.find((x) => x.id === g)!.fixtureIds).toEqual([f2])
    expect(p.program.tracks.find((x) => x.id === t)).toBeUndefined()
  })

  it('removeGroup deletes the group track but keeps fixtures', () => {
    const st = createProjectStore()
    const f1 = st.getState().addFixture('par-led', { x: 0, y: 3, z: 0 })
    const g = st.getState().createGroup('G', [f1])
    st.getState().addTrackFor({ kind: 'group', id: g })
    st.getState().removeGroup(g)
    const p = st.getState().project
    expect(p.program.tracks).toHaveLength(0)
    expect(p.fixtures).toHaveLength(1)
  })

  it('applyKit(pro) gives 33 fixtures and regenerateProgram creates tracks', () => {
    const st = createProjectStore()
    st.getState().applyKit('pro')
    expect(st.getState().project.fixtures).toHaveLength(33)
    st.getState().setSong(makeSong(), null)
    st.getState().regenerateProgram()
    expect(st.getState().project.program.tracks.length).toBeGreaterThan(0)
  })

  it('regenerateProgram is a no-op without a song', () => {
    const st = createProjectStore()
    st.getState().regenerateProgram()
    expect(st.getState().dirty).toBe(false)
    expect(st.getState().past).toHaveLength(0)
  })

  it('applyKit prunes orphan tracks', () => {
    const st = createProjectStore()
    const f = st.getState().addFixture('par-led', { x: 0, y: 3, z: 0 })
    st.getState().addTrackFor({ kind: 'fixture', id: f })
    st.getState().applyKit('debutant')
    expect(st.getState().project.program.tracks).toHaveLength(0)
  })

  it('addTrackFor reuses an existing track', () => {
    const st = createProjectStore()
    const a = st.getState().addTrackFor({ kind: 'fixture', id: 'x' })
    const b = st.getState().addTrackFor({ kind: 'fixture', id: 'x' })
    expect(a).toBe(b)
    expect(st.getState().project.program.tracks).toHaveLength(1)
  })
})

describe('projectStore sections', () => {
  it('removeSection(B) extends A to the end of B and leaves C unchanged', () => {
    const st = songStore()
    st.getState().removeSection('B')
    const s = st.getState().project.song!.sections
    expect(s.map((x) => [x.id, x.start, x.end])).toEqual([['A', 0, 32], ['C', 32, 48]])
  })

  it('removeSection(A) makes B start at 0', () => {
    const st = songStore()
    st.getState().removeSection('A')
    const s = st.getState().project.song!.sections
    expect(s.map((x) => [x.id, x.start, x.end])).toEqual([['B', 0, 32], ['C', 32, 48]])
  })

  it('moveSectionBoundary keeps both sections at least one beat long', () => {
    const st = songStore()
    st.getState().moveSectionBoundary('B', 100)
    let s = st.getState().project.song!.sections
    expect([s[0].end, s[1].start, s[1].end]).toEqual([31, 31, 32])
    st.getState().moveSectionBoundary('B', -50)
    s = st.getState().project.song!.sections
    expect([s[0].start, s[0].end, s[1].start]).toEqual([0, 1, 1])
    for (const x of s) expect(x.end - x.start).toBeGreaterThanOrEqual(1)
  })

  it('moveSectionBoundary is a no-op on the first section', () => {
    const st = songStore()
    st.getState().moveSectionBoundary('A', 5)
    expect(st.getState().dirty).toBe(false)
  })

  it('splitSection splits at the nearest integer beat with a new id', () => {
    const st = songStore()
    st.getState().splitSection(20.4)
    const s = st.getState().project.song!.sections
    expect(s).toHaveLength(4)
    expect([s[1].start, s[1].end, s[2].start, s[2].end]).toEqual([16, 20, 20, 32])
    expect(s[2].name).toBe('B (suite)')
    expect(s[2].id).not.toBe('B')
    st.getState().splitSection(16)
    expect(st.getState().project.song!.sections).toHaveLength(4)
  })

  it('setSectionFree and renameSection update the section', () => {
    const st = songStore()
    st.getState().setSectionFree('A', true)
    st.getState().renameSection('A', 'Intro')
    const a = st.getState().project.song!.sections[0]
    expect([a.free, a.name]).toEqual([true, 'Intro'])
  })

  it('setMeter and tempo markers update the grid', () => {
    const st = songStore()
    st.getState().setMeter(8, 7, 8)
    expect(st.getState().project.song!.grid.meters.at(-1)).toEqual({ atBeat: 8, beatsPerBar: 7, denominator: 8 })
    const id = st.getState().addTempoMarker(16, 0.9)
    expect(st.getState().project.song!.grid.tempoMarkers).toEqual([{ id, atBeat: 16, ratio: 0.9, kind: 'tempo' }])
    st.getState().removeTempoMarker(id)
    expect(st.getState().project.song!.grid.tempoMarkers).toEqual([])
  })
})

describe('projectStore clips, keyframes and history', () => {
  it('undo after addClip removes the clip and redo restores it', () => {
    const st = createProjectStore()
    const t = st.getState().addTrackFor({ kind: 'fixture', id: 'x' })
    st.getState().addClip(t, 'intensity', clip)
    const clips = () => st.getState().project.program.tracks[0].lanes.flatMap((l) => l.clips)
    expect(clips()).toHaveLength(1)
    st.getState().undo()
    expect(clips()).toHaveLength(0)
    st.getState().redo()
    expect(clips()).toHaveLength(1)
  })

  it('updates and removes clips and keyframes by id across tracks', () => {
    const st = createProjectStore()
    const t = st.getState().addTrackFor({ kind: 'fixture', id: 'x' })
    st.getState().addClip(t, 'intensity', clip)
    st.getState().addKeyframe(t, 'intensity', { id: 'k1', beat: 2, value: 0.5, curve: 'linear' })
    st.getState().updateClip('clip1', { length: 8 })
    st.getState().updateKeyframe('k1', { beat: 3 })
    const lane = st.getState().project.program.tracks[0].lanes[0]
    expect(lane.clips[0].length).toBe(8)
    expect(lane.keyframes[0].beat).toBe(3)
    st.getState().removeClip('clip1')
    st.getState().removeKeyframe('k1')
    const lane2 = st.getState().project.program.tracks[0].lanes[0]
    expect(lane2.clips).toHaveLength(0)
    expect(lane2.keyframes).toHaveLength(0)
  })

  it('unknown ids are no-ops and do not dirty the project', () => {
    const st = createProjectStore()
    st.getState().updateClip('nope', {})
    st.getState().removeFixture('nope')
    st.getState().addClip('nope', 'intensity', clip)
    st.getState().toggleTrackExpanded('nope')
    expect(st.getState().dirty).toBe(false)
    expect(st.getState().past).toHaveLength(0)
  })

  it('dirty is false after markSaved and true after any action', () => {
    const st = createProjectStore()
    st.getState().setStage({ haze: 0.9 })
    expect(st.getState().dirty).toBe(true)
    st.getState().markSaved('/x.lightjam')
    expect(st.getState().dirty).toBe(false)
    expect(st.getState().filePath).toBe('/x.lightjam')
    st.getState().setStage({ haze: 0.1 })
    expect(st.getState().dirty).toBe(true)
  })

  it('a new action clears the redo stack and history is capped at 200', () => {
    const st = createProjectStore()
    st.getState().setStage({ haze: 0.1 })
    st.getState().undo()
    expect(st.getState().future).toHaveLength(1)
    st.getState().setStage({ haze: 0.2 })
    expect(st.getState().future).toHaveLength(0)
    for (let i = 0; i < 250; i++) st.getState().setStage({ haze: i / 1000 })
    expect(st.getState().past).toHaveLength(200)
  })

  it('does not mutate previous snapshots', () => {
    const st = createProjectStore()
    const before = st.getState().project
    st.getState().setStage({ haze: 0.99 })
    expect(before.stage.haze).not.toBe(0.99)
  })

  it('loadFrom clears history and dirty', () => {
    const st = createProjectStore()
    st.getState().setStage({ haze: 0.5 })
    st.getState().loadFrom(createEmptyProject('n'), null, '/f')
    expect(st.getState().past).toHaveLength(0)
    expect(st.getState().dirty).toBe(false)
    expect(st.getState().project.name).toBe('n')
  })
})

describe('projectStore quality', () => {
  it('setQuality changes the quality, marks dirty and pushes no history', () => {
    const st = createProjectStore()
    st.getState().setQuality('haute')
    expect(st.getState().project.ui.quality).toBe('haute')
    expect(st.getState().dirty).toBe(true)
    expect(st.getState().past).toHaveLength(0)
  })

  it('setQuality with the current quality changes nothing', () => {
    const st = createProjectStore()
    const before = st.getState().project
    st.getState().setQuality(before.ui.quality)
    expect(st.getState().project).toBe(before)
    expect(st.getState().dirty).toBe(false)
  })

  it('undo and redo keep the current quality', () => {
    const st = createProjectStore()
    st.getState().setStage({ haze: 0.9 })
    st.getState().setQuality('basse')
    st.getState().undo()
    expect(st.getState().project.stage.haze).not.toBe(0.9)
    expect(st.getState().project.ui.quality).toBe('basse')
    st.getState().setQuality('haute')
    st.getState().redo()
    expect(st.getState().project.stage.haze).toBe(0.9)
    expect(st.getState().project.ui.quality).toBe('haute')
  })
})

describe('projectStore last tab', () => {
  it('setLastTab records the tab without dirtying the project or adding history', () => {
    const st = createProjectStore()
    st.getState().setLastTab('programmation')
    expect(st.getState().project.ui.lastTab).toBe('programmation')
    expect(st.getState().dirty).toBe(false)
    expect(st.getState().past).toHaveLength(0)
    const before = st.getState().project
    st.getState().setLastTab('programmation')
    expect(st.getState().project).toBe(before)
  })

  it('undo and redo keep the current tab', () => {
    const st = createProjectStore()
    st.getState().setStage({ haze: 0.9 })
    st.getState().setLastTab('studio')
    st.getState().undo()
    expect(st.getState().project.ui.lastTab).toBe('studio')
    st.getState().setLastTab('programmation')
    st.getState().redo()
    expect(st.getState().project.ui.lastTab).toBe('programmation')
  })

  it('each loadFrom starts a new load generation', () => {
    const st = createProjectStore()
    const g = st.getState().loadGeneration
    st.getState().loadFrom(createEmptyProject('n'), null, null)
    expect(st.getState().loadGeneration).toBe(g + 1)
  })
})

describe('projectStore song and audio history (final review C1)', () => {
  const audioA = { name: 'a.wav', bytes: new Uint8Array([1]) }
  const audioB = { name: 'b.wav', bytes: new Uint8Array([2]) }

  it('undo and redo after setSong never leave the song and the audio mismatched', () => {
    const st = createProjectStore()
    st.getState().setSong({ ...makeSong(), title: 'A', audioFileName: 'a.wav' }, audioA)
    st.getState().setSong({ ...makeSong(), title: 'B', audioFileName: 'b.wav' }, audioB)
    st.getState().undo()
    expect(st.getState().project.song!.title).toBe('A')
    expect(st.getState().audio).toBe(audioA)
    st.getState().undo()
    expect(st.getState().project.song).toBeNull()
    expect(st.getState().audio).toBeNull()
    st.getState().redo()
    st.getState().redo()
    expect(st.getState().project.song!.title).toBe('B')
    expect(st.getState().audio).toBe(audioB)
  })
})

describe('projectStore batch (final review I7)', () => {
  it('records a compound edit as one history entry', () => {
    const st = createProjectStore()
    const audio = { name: 'a.wav', bytes: new Uint8Array([1]) }
    st.getState().batch(() => {
      st.getState().setSong(makeSong(), audio)
      st.getState().applyKit('debutant')
      st.getState().regenerateProgram()
    })
    expect(st.getState().past).toHaveLength(1)
    expect(st.getState().dirty).toBe(true)
    expect(st.getState().project.program.tracks.length).toBeGreaterThan(0)
    st.getState().undo()
    expect(st.getState().project.song).toBeNull()
    expect(st.getState().project.fixtures).toHaveLength(0)
    expect(st.getState().audio).toBeNull()
    st.getState().redo()
    expect(st.getState().project.fixtures).toHaveLength(6)
    expect(st.getState().audio).toBe(audio)
  })

  it('a batch that changes nothing adds no entry and leaves the project clean', () => {
    const st = createProjectStore()
    st.getState().batch(() => {
      st.getState().removeFixture('nope')
      st.getState().regenerateProgram()
    })
    expect(st.getState().past).toHaveLength(0)
    expect(st.getState().dirty).toBe(false)
  })

  it('a throwing batch is rolled back and rethrows', () => {
    const st = createProjectStore()
    const before = st.getState().project
    expect(() =>
      st.getState().batch(() => {
        st.getState().setStage({ haze: 0.9 })
        throw new Error('boom')
      })
    ).toThrow('boom')
    expect(st.getState().project).toBe(before)
    expect(st.getState().past).toHaveLength(0)
    expect(st.getState().dirty).toBe(false)
  })

  it('nested batches still give one entry', () => {
    const st = createProjectStore()
    st.getState().batch(() => {
      st.getState().setStage({ haze: 0.1 })
      st.getState().batch(() => st.getState().setStage({ haze: 0.2 }))
    })
    expect(st.getState().past).toHaveLength(1)
  })
})

describe('projectStore track folding (final review I7)', () => {
  it('toggleTrackExpanded is display-only: not dirty, no history, kept through undo', () => {
    const st = createProjectStore()
    const t = st.getState().addTrackFor({ kind: 'fixture', id: 'x' })
    st.getState().markSaved(null)
    const past = st.getState().past.length
    st.getState().toggleTrackExpanded(t)
    expect(st.getState().project.program.tracks[0].expanded).toBe(false)
    expect(st.getState().dirty).toBe(false)
    expect(st.getState().past).toHaveLength(past)
    st.getState().setStage({ haze: 0.9 })
    st.getState().undo()
    expect(st.getState().project.program.tracks[0].expanded).toBe(false)
  })
})

describe('projectStore v2 song settings', () => {
  it('setSectionKind changes the kind in one undo step', () => {
    const st = songStore()
    st.getState().setSectionKind('A', 'refrain')
    expect(st.getState().project.song!.sections[0].kind).toBe('refrain')
    st.getState().undo()
    expect(st.getState().project.song!.sections[0].kind).toBe('autre')
  })

  it('setSectionKind names the section after its kind; a written name stays, until asked', () => {
    const st = songStore()
    const names = (): string[] => st.getState().project.song!.sections.map((s) => s.name)
    st.getState().renameSection('A', 'Couplet 1')
    const [, b, ...rest] = names()
    st.getState().setSectionKind('A', 'intro')
    st.getState().setSectionKind('B', 'refrain')
    expect(names()).toEqual(['Intro', b, ...rest])
    st.getState().undo()
    st.getState().undo()
    expect(names()[0]).toBe('Couplet 1')

    st.getState().nameSectionsFromKinds()
    expect(names()).toEqual(['Autre', b, ...rest])
    const steps = st.getState().past.length
    st.getState().nameSectionsFromKinds()
    expect(st.getState().past).toHaveLength(steps)
  })

  it('setSectionCrowd chooses and clears the crowd mode, one undo step each; a split keeps it', () => {
    const st = songStore()
    const crowd = (i: number): unknown => st.getState().project.song!.sections[i].crowd
    st.getState().setSectionCrowd('B', 'circle-pit')
    expect(crowd(1)).toBe('circle-pit')
    const steps = st.getState().past.length
    st.getState().setSectionCrowd('B', 'circle-pit')
    expect(st.getState().past).toHaveLength(steps)
    st.getState().splitSection(20)
    expect([crowd(1), crowd(2)]).toEqual(['circle-pit', 'circle-pit'])
    st.getState().undo()
    st.getState().setSectionCrowd('B', null)
    expect('crowd' in st.getState().project.song!.sections[1]).toBe(false)
    st.getState().undo()
    expect(crowd(1)).toBe('circle-pit')
    st.getState().undo()
    expect(crowd(1)).toBeUndefined()
  })

  it('setSectionShots frames parts, one undo step each; a cut part holds its last framing', () => {
    const st = songStore()
    const pose = (x: number): CameraPose => ({ position: { x, y: 2, z: 10 }, target: { x: 0, y: 1, z: 0 } })
    const shot = (i: number): unknown => st.getState().project.song!.sections[i].shot
    const own = { from: pose(1), to: pose(5) }
    st.getState().setSectionShots(['B'], own)
    expect([shot(0), shot(1)]).toEqual([undefined, own])
    expect(shot(1)).not.toBe(own)
    const steps = st.getState().past.length
    st.getState().setSectionShots(['B'], structuredClone(own))
    st.getState().setSectionShots(['A'], null)
    st.getState().setSectionShots(['inconnue'], own)
    expect(st.getState().past).toHaveLength(steps)
    st.getState().splitSection(20)
    expect([shot(1), shot(2)]).toEqual([own, { from: pose(5) }])
    st.getState().undo()
    st.getState().setSectionShots(['A', 'B'], { from: pose(3) })
    expect([shot(0), shot(1)]).toEqual([{ from: pose(3) }, { from: pose(3) }])
    st.getState().undo()
    expect([shot(0), shot(1)]).toEqual([undefined, own])
    st.getState().setSectionShots(['B'], null)
    expect('shot' in st.getState().project.song!.sections[1]).toBe(false)
  })

  it('updateSong follows genre and mood while the colour is not custom, in one undo step', () => {
    const st = songStore()
    st.getState().updateSong({ genre: 'metal' })
    expect(st.getState().project.song!.mainColor).toEqual(suggestedMainColor('metal', 'energique'))
    st.getState().updateSong({ mood: 'sombre' })
    expect(st.getState().project.song!.mainColor).toEqual(suggestedMainColor('metal', 'sombre'))
    st.getState().undo()
    expect(st.getState().project.song!.mood).toBe('energique')
    expect(st.getState().project.song!.mainColor).toEqual(suggestedMainColor('metal', 'energique'))
    st.getState().undo()
    expect(st.getState().project.song!.genre).toBe('autre')
    expect(st.getState().project.song!.mainColor).toEqual({ r: 1, g: 0.5, b: 0 })
  })

  it('updateSong leaves a custom colour alone', () => {
    const st = songStore()
    st.getState().setMainColor({ r: 0.5, g: 0, b: 1 })
    st.getState().updateSong({ genre: 'pop', mood: 'joyeux' })
    expect(st.getState().project.song!.mainColor).toEqual({ r: 0.5, g: 0, b: 1 })
    expect(st.getState().project.song!.mainColorCustom).toBe(true)
  })

  it('setMainColor sets a custom colour, null goes back to the proposed one; each is one undo', () => {
    const st = songStore()
    st.getState().updateSong({ genre: 'electro' })
    st.getState().setMainColor({ r: 0.1, g: 0.2, b: 0.3 })
    expect(st.getState().project.song!.mainColorCustom).toBe(true)
    st.getState().setMainColor(null)
    const song = st.getState().project.song!
    expect(song.mainColorCustom).toBe(false)
    expect(song.mainColor).toEqual(suggestedMainColor('electro', 'energique'))
    st.getState().undo()
    expect(st.getState().project.song!.mainColor).toEqual({ r: 0.1, g: 0.2, b: 0.3 })
    expect(st.getState().project.song!.mainColorCustom).toBe(true)
    st.getState().undo()
    expect(st.getState().project.song!.mainColorCustom).toBe(false)
  })

  it('newProgramSeed draws a new seed in one undo step', () => {
    const st = songStore()
    const before = st.getState().project.song!.programSeed
    st.getState().newProgramSeed()
    const seed = st.getState().project.song!.programSeed
    expect(Number.isInteger(seed) && seed >= 0).toBe(true)
    expect(seed).not.toBe(before)
    st.getState().undo()
    expect(st.getState().project.song!.programSeed).toBe(before)
  })

  it('addTempoMarker records ×½ and ×2 as felt tempo', () => {
    const st = songStore()
    st.getState().addTempoMarker(8, 0.5)
    st.getState().addTempoMarker(16, 2)
    st.getState().addTempoMarker(24, 1.1)
    expect(st.getState().project.song!.grid.tempoMarkers.map((m) => m.kind)).toEqual(['feel', 'feel', 'tempo'])
  })
})

describe('projectStore section tempo', () => {
  /** A 120 BPM grid; the range of section A re-tracked at 100 BPM (0.6 s per beat). */
  function retrackedStore() {
    const st = songStore()
    const grid = st.getState().project.song!.grid
    const endSec = grid.beatTimes[16]
    const range: number[] = []
    for (let t = 0; t < endSec - 1e-9; t += 0.6) range.push(t)
    return { st, range }
  }

  it('setSectionFeel puts a feel marker at the section start and a reset at its end, in one undo step', () => {
    const st = songStore()
    const before = st.getState().project
    st.getState().setSectionFeel('A', 0.5)
    expect(st.getState().project.song!.grid.tempoMarkers).toMatchObject([
      { atBeat: 0, ratio: 0.5, kind: 'feel' },
      { atBeat: 16, ratio: 1, kind: 'feel' }
    ])
    expect(bpmAt(st.getState().project.song!.grid, 4)).toBeCloseTo(60, 3)
    expect(bpmAt(st.getState().project.song!.grid, 20)).toBeCloseTo(120, 3)
    expect(st.getState().past).toHaveLength(2) // setSong + the feel
    st.getState().undo()
    expect(st.getState().project).toEqual(before)
  })

  it('setSectionFeel replaces, then removes the markers (ratio 1) and keeps a next section own marker', () => {
    const st = songStore()
    st.getState().setSectionFeel('B', 2)
    st.getState().setSectionFeel('A', 0.5)
    st.getState().setSectionFeel('A', 2)
    const markers = () => st.getState().project.song!.grid.tempoMarkers
    expect(markers()).toMatchObject([
      { atBeat: 0, ratio: 2 }, { atBeat: 16, ratio: 2 }, { atBeat: 32, ratio: 1 }
    ])
    st.getState().setSectionFeel('A', 1)
    expect(markers()).toMatchObject([{ atBeat: 16, ratio: 2 }, { atBeat: 32, ratio: 1 }])
    st.getState().setSectionFeel('B', 1)
    expect(markers()).toEqual([])
  })

  it('setSectionFeel is a no-op without change', () => {
    const st = songStore()
    const past = st.getState().past.length
    st.getState().setSectionFeel('A', 1)
    expect(st.getState().past).toHaveLength(past)
    expect(st.getState().dirty).toBe(false)
  })

  it('applySectionRetrack: bpmAt is the new tempo inside the section and the previous one right after', () => {
    const { st, range } = retrackedStore()
    st.getState().applySectionRetrack('A', range, 100)
    const song = st.getState().project.song!
    expect(song.grid.tempoMarkers).toHaveLength(2)
    expect(song.grid.tempoMarkers[0]).toMatchObject({ kind: 'tempo' })
    expect(song.grid.tempoMarkers[0].ratio).toBeCloseTo(100 / 120, 6)
    // Away from the end anchor: 8 s is not a whole number of 0.6 s beats, so the last beat is longer.
    expect(bpmAt(song.grid, 6)).toBeCloseTo(100, 1)
    const after = Math.round(song.sections[0].end) + 3
    expect(bpmAt(song.grid, after)).toBeCloseTo(120, 1)
  })

  it('applySectionRetrack keeps clips, keyframes and section ends at the same seconds; one undo restores all', () => {
    const { st, range } = retrackedStore()
    st.getState().addTrackFor({ kind: 'group', id: 'g' })
    const track = st.getState().project.program.tracks[0]
    st.getState().addClip(track.id, 'intensity', { ...clip, start: 8, length: 8 })
    st.getState().addKeyframe(track.id, 'intensity', { id: 'k1', beat: 20, value: 1, curve: 'linear' })
    const before = st.getState().project
    const past = st.getState().past.length
    const g0 = before.song!.grid
    const clipSec = beatToSeconds(g0, 8)
    const kfSec = beatToSeconds(g0, 20)
    st.getState().applySectionRetrack('A', range, 100)
    const after = st.getState().project
    const g1 = after.song!.grid
    const lane = after.program.tracks[0].lanes.find((l) => l.param === 'intensity')!
    expect(beatToSeconds(g1, lane.clips[0].start)).toBeCloseTo(clipSec, 6)
    expect(beatToSeconds(g1, lane.keyframes[0].beat)).toBeCloseTo(kfSec, 6)
    expect(beatToSeconds(g1, after.song!.sections[1].start)).toBeCloseTo(beatToSeconds(g0, 16), 6)
    expect(st.getState().past).toHaveLength(past + 1)
    st.getState().undo()
    expect(st.getState().project).toEqual(before)
  })

  it('applySectionRetrack removes the marker when the tempo is the song tempo', () => {
    const { st, range } = retrackedStore()
    st.getState().applySectionRetrack('A', range, 100)
    const grid = st.getState().project.song!.grid
    const base: number[] = []
    for (let t = 0; t < grid.beatTimes[Math.round(st.getState().project.song!.sections[0].end)] - 1e-9; t += 0.5) base.push(t)
    st.getState().applySectionRetrack('A', base, 120.2)
    // No tempo change left at the section start (the marker at its end belongs to the next span).
    expect(st.getState().project.song!.grid.tempoMarkers.filter((m) => m.atBeat < 1)).toEqual([])
  })
})

describe('projectStore section feel leaks', () => {
  it('resetting B to 1 after A=x2, B=x0.5 keeps the felt ratio 1 in B and after it', () => {
    const st = songStore()
    st.getState().setSectionFeel('A', 2)
    st.getState().setSectionFeel('B', 0.5)
    st.getState().setSectionFeel('B', 1)
    const grid = st.getState().project.song!.grid
    expect(feltRatioAt(grid, 8)).toBe(2)
    expect(feltRatioAt(grid, 20)).toBe(1)
    expect(feltRatioAt(grid, 36)).toBe(1)
  })
})

describe('projectStore tempo markers (move, felt ratio, range re-tracking)', () => {
  it('moveTempoMarker moves and re-sorts in one undo step, clamps at 0, ignores an unchanged position', () => {
    const st = songStore()
    const a = st.getState().addTempoMarker(8, 2)
    const b = st.getState().addTempoMarker(16, 0.5)
    const past = st.getState().past.length
    st.getState().moveTempoMarker(a, 20)
    expect(st.getState().project.song!.grid.tempoMarkers.map((m) => m.id)).toEqual([b, a])
    expect(st.getState().past).toHaveLength(past + 1)
    st.getState().moveTempoMarker(a, 20)
    expect(st.getState().past).toHaveLength(past + 1)
    st.getState().moveTempoMarker(b, -5)
    expect(st.getState().project.song!.grid.tempoMarkers.find((m) => m.id === b)!.atBeat).toBe(0)
    st.getState().undo()
    st.getState().undo()
    expect(st.getState().project.song!.grid.tempoMarkers.find((m) => m.id === a)!.atBeat).toBe(8)
  })

  it('setTempoMarkerFeel changes the ratio of a feel marker only', () => {
    const st = songStore()
    const a = st.getState().addTempoMarker(8, 2)
    const t = st.getState().addTempoMarker(24, 1.1)
    st.getState().setTempoMarkerFeel(a, 0.5)
    expect(feltRatioAt(st.getState().project.song!.grid, 10)).toBe(0.5)
    st.getState().setTempoMarkerFeel(a, 1)
    expect(feltRatioAt(st.getState().project.song!.grid, 10)).toBe(1)
    const past = st.getState().past.length
    st.getState().setTempoMarkerFeel(t, 2)
    expect(st.getState().past).toHaveLength(past)
    expect(st.getState().project.song!.grid.tempoMarkers.find((m) => m.id === t)!.ratio).toBe(1.1)
  })

  it('applyRangeRetrack re-tracks any beat range and keeps clips at their instant; one undo restores all', () => {
    const st = songStore()
    const before = st.getState().project
    const g0 = before.song!.grid
    const range: number[] = []
    for (let t = g0.beatTimes[8]; t < g0.beatTimes[24] - 1e-9; t += 0.6) range.push(t)
    st.getState().applyRangeRetrack(8, 24, range, 100)
    const song = st.getState().project.song!
    expect(bpmAt(song.grid, 12)).toBeCloseTo(100, 1)
    expect(song.grid.tempoMarkers.some((m) => m.kind === 'tempo' && Math.abs(m.atBeat - 8) < 0.01)).toBe(true)
    st.getState().undo()
    expect(st.getState().project).toEqual(before)
  })

  it('applyRangeRetrack keeps the old beats at both ends; tracked beats near them are dropped', () => {
    const st = songStore()
    const g0 = st.getState().project.song!.grid
    // Tracked beats a frame early, the last one 6 ms before the range end (beat 24 = 12 s).
    const range: number[] = []
    for (let t = g0.beatTimes[8] - 0.023; t < g0.beatTimes[24] - 1e-9; t += 0.6) range.push(t)
    range.push(g0.beatTimes[24] - 0.006)
    st.getState().applyRangeRetrack(8, 24, range, 100)
    const song = st.getState().project.song!
    const t = song.grid.beatTimes
    expect(t[8]).toBe(g0.beatTimes[8])
    const end = t.indexOf(g0.beatTimes[24])
    expect(end).toBeGreaterThan(8)
    for (let i = 8; i < end; i++) expect(t[i + 1] - t[i]).toBeGreaterThanOrEqual(0.3)
    expect(song.grid.tempoMarkers.map((m) => m.atBeat)).toEqual([8, end])
  })

  it('applyRangeRetrack with placeStartMarker: false leaves no tempo marker at the start', () => {
    const st = songStore()
    const g0 = st.getState().project.song!.grid
    const range: number[] = []
    for (let t = g0.beatTimes[8]; t < g0.beatTimes[24] - 1e-9; t += 0.6) range.push(t)
    st.getState().applyRangeRetrack(8, 24, range, 100, { placeStartMarker: false })
    expect(st.getState().project.song!.grid.tempoMarkers.filter((m) => m.atBeat < 9 && m.kind === 'tempo')).toEqual([])
  })
})

describe('member second instrument', () => {
  it('changing the main instrument to the second one drops the second, in one undo entry', () => {
    const st = createProjectStore()
    st.getState().addMember({
      id: 'm', name: 'M', instrument: 'guitare', position: { x: 0, y: 0, z: 0 }, rotationY: 0, sings: false,
      second: { instrument: 'clavier', side: 'gauche' }, look: lookFromId('m')
    })
    st.getState().markSaved(null)
    st.getState().updateMember('m', { instrument: 'clavier' })
    expect(st.getState().project.members[0].second).toBeNull()
    st.getState().undo()
    expect(st.getState().project.members[0].instrument).toBe('guitare')
    expect(st.getState().project.members[0].second?.instrument).toBe('clavier')
  })
})

describe('setMemberPlaysSecond (« Joue » per section)', () => {
  function bandStore(second: Member['second']) {
    const st = songStore()
    st.getState().addMember({
      id: 'm', name: 'M', instrument: 'guitare', position: { x: 0, y: 0, z: 0 }, rotationY: 0, sings: false,
      second, look: lookFromId('m')
    })
    st.getState().markSaved(null)
    return st
  }
  const sections = (st: ReturnType<typeof bandStore>): string[] | undefined =>
    st.getState().project.members[0].second?.sections

  it('true adds the section once (idempotent), false removes it; one undo entry each', () => {
    const st = bandStore({ instrument: 'clavier', side: 'gauche', sections: [] })
    const p0 = st.getState().past.length
    const past = (): number => st.getState().past.length - p0
    st.getState().setMemberPlaysSecond('m', 'B', true)
    expect(sections(st)).toEqual(['B'])
    expect(past()).toBe(1)
    expect(st.getState().dirty).toBe(true)
    st.getState().setMemberPlaysSecond('m', 'B', true)
    expect(sections(st)).toEqual(['B'])
    expect(past()).toBe(1)
    st.getState().setMemberPlaysSecond('m', 'A', true)
    expect(sections(st)).toEqual(['B', 'A'])
    expect(past()).toBe(2)
    st.getState().setMemberPlaysSecond('m', 'B', false)
    expect(sections(st)).toEqual(['A'])
    expect(past()).toBe(3)
    st.getState().setMemberPlaysSecond('m', 'B', false)
    expect(sections(st)).toEqual(['A'])
    expect(past()).toBe(3)
    st.getState().undo()
    expect(sections(st)).toEqual(['B', 'A'])
    st.getState().undo()
    expect(sections(st)).toEqual(['B'])
    st.getState().undo()
    expect(sections(st)).toEqual([])
  })

  it('is a no-op without a second instrument, for an unknown member or an unknown section', () => {
    const st = bandStore(null)
    const p0 = st.getState().past.length
    st.getState().setMemberPlaysSecond('m', 'B', true)
    expect(st.getState().project.members[0].second).toBeNull()
    st.getState().setMemberPlaysSecond('nobody', 'B', true)
    expect(st.getState().past.length).toBe(p0)
    expect(st.getState().dirty).toBe(false)
    const st2 = bandStore({ instrument: 'clavier', side: 'gauche', sections: [] })
    st2.getState().setMemberPlaysSecond('m', 'gone', true)
    expect(sections(st2)).toEqual([])
    expect(st2.getState().past.length).toBe(p0)
    expect(st2.getState().dirty).toBe(false)
  })

  it('false still removes a section id that no longer exists', () => {
    const st = bandStore({ instrument: 'clavier', side: 'gauche', sections: ['gone', 'B'] })
    st.getState().setMemberPlaysSecond('m', 'gone', false)
    expect(sections(st)).toEqual(['B'])
  })
})

describe('« Joue » choice kept when a section is cut (final review I1)', () => {
  /** Members: 'm' plays its second instrument in B, 'n' in A only, 'o' has no second instrument. */
  function cutStore(): ReturnType<typeof songStore> {
    const st = songStore()
    const base = { position: { x: 0, y: 0, z: 0 }, rotationY: 0, sings: false }
    st.getState().addMember({
      ...base, id: 'm', name: 'M', instrument: 'guitare',
      second: { instrument: 'clavier', side: 'gauche', sections: ['B'] }, look: lookFromId('m')
    })
    st.getState().addMember({
      ...base, id: 'n', name: 'N', instrument: 'basse',
      second: { instrument: 'guitare', side: 'droite', sections: ['A'] }, look: lookFromId('n')
    })
    st.getState().addMember({ ...base, id: 'o', name: 'O', instrument: 'chant', second: null, look: lookFromId('o') })
    st.getState().markSaved(null)
    return st
  }
  const plays = (st: ReturnType<typeof cutStore>, id: string): string[] | undefined =>
    st.getState().project.members.find((m) => m.id === id)!.second?.sections

  it('splitSection gives the new half to every member playing its second instrument in the cut section, in one undo step', () => {
    const st = cutStore()
    const before = st.getState().project
    const p0 = st.getState().past.length
    st.getState().splitSection(20)
    const right = st.getState().project.song!.sections[2]
    expect(right.name).toBe('B (suite)')
    expect(plays(st, 'm')).toEqual(['B', right.id])
    expect(plays(st, 'n')).toEqual(['A'])
    expect(st.getState().project.members[2].second).toBeNull()
    expect(st.getState().past.length - p0).toBe(1)
    st.getState().undo()
    expect(st.getState().project).toEqual(before)
    expect(plays(st, 'm')).toEqual(['B'])
  })

  it('addSectionWithLights gives the « (suite) » piece and the inserted section the cut section choice, in one undo step', () => {
    const st = cutStore()
    const before = st.getState().project
    const p0 = st.getState().past.length
    const fresh = st.getState().addSectionWithLights(20, 28, 'solo')
    expect(fresh).not.toBeNull()
    const s = st.getState().project.song!.sections
    expect(s.map((x) => [x.start, x.end])).toEqual([[0, 16], [16, 20], [20, 28], [28, 32], [32, 48]])
    expect(s[1].id).toBe('B')
    expect(s[2].id).toBe(fresh)
    expect(s[3].name).toBe('B (suite)')
    expect(plays(st, 'm')).toEqual(['B', s[3].id, fresh])
    expect(plays(st, 'n')).toEqual(['A'])
    expect(st.getState().past.length - p0).toBe(1)
    st.getState().undo()
    expect(st.getState().project).toEqual(before)
  })

  it('addSectionWithLights over two sections keeps the choice only where the whole range was played on the second instrument', () => {
    const st = cutStore()
    // [8, 24) covers the end of A and the start of B: 'm' played B only, 'n' A only.
    const fresh = st.getState().addSectionWithLights(8, 24, 'solo')!
    const s = st.getState().project.song!.sections
    expect(s.map((x) => x.id)).toEqual(['A', fresh, 'B', 'C'])
    expect(plays(st, 'm')).toEqual(['B'])
    expect(plays(st, 'n')).toEqual(['A'])
  })
})

describe('projectStore section lights keep one confetti salvo', () => {
  /** Pro kit; couplet 0-32, refrain 32-64, couplet 64-96, pont 96-128; rock; lights generated. */
  function pyroStore() {
    const p = createEmptyProject('t')
    const kit = buildKit('pro', p.stage)
    p.fixtures = kit.fixtures
    p.groups = kit.groups
    const kinds = ['couplet', 'refrain', 'couplet', 'pont'] as const
    p.song = {
      ...makeSong(),
      genre: 'rock',
      durationSec: 64,
      grid: constantGrid(120, 64),
      energyPerBeat: Array(128).fill(0.5),
      sections: kinds.map((kind, i) => ({ id: `s${i}`, name: kind, kind, start: i * 32, end: i * 32 + 32, free: false }))
    }
    p.program = generateProgram(p)
    return createProjectStore(p)
  }
  function salvoStarts(p: Project, prog: Program = p.program): number[] {
    const cannon = p.fixtures.find((f) => f.typeId === 'confettis')!.id
    return prog.tracks
      .filter((t) => (t.target.kind === 'fixture' ? t.target.id === cannon : p.groups.find((g) => g.id === t.target.id)!.fixtureIds.includes(cannon)))
      .flatMap((t) => t.lanes.filter((l) => l.param === 'tir').flatMap((l) => l.clips.map((c) => c.start)))
      .sort((a, b) => a - b)
  }

  it('addSectionWithLights: a new last refrain takes the salvo, in one undo step', () => {
    const st = pyroStore()
    expect(salvoStarts(st.getState().project)).toEqual([32])
    const p0 = st.getState().past.length
    expect(st.getState().addSectionWithLights(96, 128, 'refrain')).not.toBeNull()
    expect(salvoStarts(st.getState().project)).toEqual([96])
    expect(st.getState().past.length - p0).toBe(1)
    st.getState().undo()
    expect(salvoStarts(st.getState().project)).toEqual([32])
  })

  it('« Régénérer cette section » after a kind change: one salvo, the regeneration one undo step', () => {
    const st = pyroStore()
    st.getState().setSectionKind('s3', 'refrain')
    const p0 = st.getState().past.length
    st.getState().regenerateSection('s3')
    expect(salvoStarts(st.getState().project)).toEqual([96])
    expect(st.getState().past.length - p0).toBe(1)
    st.getState().undo()
    expect(salvoStarts(st.getState().project)).toEqual([32])
  })
})

describe('projectStore keeps special effects on the floor', () => {
  it('addFixture puts a special effect on the floor even when dropped high', () => {
    const st = createProjectStore(createEmptyProject('t'))
    const id = st.getState().addFixture('flammes', { x: 0, y: 6, z: 0 })
    expect(st.getState().project.fixtures.find((f) => f.id === id)!.mount).toBe('sol')
  })

  it('updateFixture ignores a mount change on a special effect, not on a light', () => {
    const st = createProjectStore(createEmptyProject('t'))
    const fx = st.getState().addFixture('co2', { x: 0, y: 0, z: 0 })
    const light = st.getState().addFixture('lyre-spot', { x: 0, y: 0, z: 0 })
    st.getState().updateFixture(fx, { mount: 'pont' })
    st.getState().updateFixture(light, { mount: 'pont' })
    const fixtures = st.getState().project.fixtures
    expect(fixtures.find((f) => f.id === fx)!.mount).toBe('sol')
    expect(fixtures.find((f) => f.id === light)!.mount).toBe('pont')
  })
})
