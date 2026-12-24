import { describe, expect, it } from 'vitest'
import { autoMoods, sectionMoods, songMoods } from '@core/autoprog/moods'
import { generateProgram } from '@core/autoprog/generate'
import { suggestedMainColor } from '@core/autoprog/genres'
import { pyroClips } from '@core/autoprog/pyro'
import { sectionScenes } from '@core/anim/crowdScenes'
import { DanceContextTracker } from '@core/anim/dance'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { buildKit } from '@core/fixtures/kits'
import { createEmptyProject } from '@core/model/defaults'
import type { MoodId, Project, RGB, SectionKind, Song } from '@core/model/types'
import { migrate } from '@core/project/fileFormat'
import { constantGrid } from '@core/time/beatGrid'
import { createProjectStore } from '../../../src/renderer/src/store/projectStore'

const KINDS: SectionKind[] = ['intro', 'couplet', 'pre-refrain', 'refrain', 'pont', 'breakdown']

function project(moods: MoodId[], energies = [0.1, 0.2, 0.9, 0.8, 0.3, 0.95]): Project {
  const p = createEmptyProject('t')
  const kit = buildKit('pro', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  const beats = KINDS.length * 32
  const [mood, ...moreMoods] = moods
  p.song = {
    kind: 'compo',
    title: 't',
    artist: null,
    mood,
    ...(moreMoods.length > 0 ? { moreMoods } : {}),
    audioFileName: 'a.wav',
    durationSec: beats / 2,
    grid: constantGrid(120, beats / 2),
    sections: KINDS.map((kind, i) => ({
      id: kind,
      name: kind,
      kind,
      start: i * 32,
      end: i * 32 + 32,
      free: false
    })),
    energyPerBeat: Array.from({ length: beats }, (_, b) => energies[Math.floor(b / 32)]),
    kicks: [],
    mode: 'mineur',
    genre: 'metal',
    mainColor: suggestedMainColor('metal', mood),
    mainColorCustom: false,
    programSeed: 1234,
    baseBpm: 120
  }
  return p
}
const song = (...moods: MoodId[]): Song => project(moods).song!
/** Colour of the front lights in a section. */
function face(p: Project, kind: SectionKind): RGB {
  const front = p.fixtures.find((f) => f.role === 'face')!
  const at = p.song!.sections.find((s) => s.id === kind)!.start + 8
  return evaluateFixtureState(p, front.id, at).color
}

describe('moods mixed in a song', () => {
  it('two: the gentlest for the verses, the strongest for the choruses, the energy in between', () => {
    for (const s of [song('melancolique', 'agressif'), song('agressif', 'melancolique')])
      expect(autoMoods(s)).toEqual({
        intro: 'melancolique',
        couplet: 'melancolique',
        'pre-refrain': 'agressif',
        refrain: 'agressif',
        pont: 'melancolique',
        breakdown: 'agressif'
      })
  })

  it('three: the middle one goes in between; one: everywhere', () => {
    expect(autoMoods(song('agressif', 'melancolique', 'sombre'))).toMatchObject({
      couplet: 'melancolique',
      'pre-refrain': 'sombre',
      pont: 'sombre',
      refrain: 'agressif'
    })
    expect(new Set(Object.values(autoMoods(song('joyeux'))))).toEqual(new Set(['joyeux']))
  })

  it('each part has the colours of its mood; the main one keeps a colour chosen by hand', () => {
    const p = project(['agressif', 'melancolique'])
    p.program = generateProgram(p)
    expect(face(p, 'refrain')).toEqual(suggestedMainColor('metal', 'agressif'))
    const verse = face(p, 'couplet')
    expect(verse.b).toBeGreaterThan(verse.r)

    const green = { r: 0, g: 1, b: 0 }
    Object.assign(p.song!, { mainColor: green, mainColorCustom: true })
    p.program = generateProgram(p)
    expect(face(p, 'refrain')).toEqual(green)
    expect(face(p, 'couplet')).toEqual(verse)
  })

  it('a mood chosen for a section wins: lights, crowd and special effects', () => {
    const p = project(['agressif'], [0.1, 0.2, 0.5, 0.9, 0.3, 0.95])
    const s = p.song!
    const flames = (): number[] =>
      pyroClips(s)
        .filter((c) => c.kind === 'flammes')
        .map((c) => c.start)
    expect(flames()).toContain(96)
    s.sections[3].mood = 'planant'
    s.sections[1].mood = 'romantique'
    expect(sectionMoods(s)).toMatchObject({
      refrain: 'planant',
      couplet: 'romantique',
      pont: 'agressif'
    })
    expect(flames()).toEqual([])
    expect(sectionScenes(s).couplet.auto).toBe('lumieres')
    const dance = new DanceContextTracker()
    expect(dance.at(s, 40).moodEnergy).toBe(0.4)
    expect(dance.at(s, 130).moodEnergy).toBe(1)
    p.program = generateProgram(p)
    expect(face(p, 'refrain')).toEqual(suggestedMainColor('metal', 'planant'))
  })

  it('the store sets them, with the colour that follows the main one; a file keeps them', () => {
    const st = createProjectStore(project(['agressif']))
    st.getState().setMoods(['sombre', 'joyeux'])
    expect(st.getState().project.song).toMatchObject({
      mood: 'sombre',
      moreMoods: ['joyeux'],
      mainColor: suggestedMainColor('metal', 'sombre')
    })
    st.getState().setSectionMood('pont', 'planant')
    st.getState().splitSection(140)
    const raw = JSON.parse(JSON.stringify(st.getState().project))
    raw.song.moreMoods = ['sombre', 'rien', 'joyeux', 'joyeux', 'planant', 'agressif']
    raw.song.sections[0].mood = 'rien'
    const read = migrate(raw).song!
    expect(songMoods(read)).toEqual(['sombre', 'joyeux', 'planant'])
    expect(read.sections.map((s) => s.mood)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      'planant',
      'planant',
      undefined
    ])
    st.getState().setSectionMood('pont', null)
    st.getState().setMoods(['sombre'])
    expect(st.getState().project.song).not.toHaveProperty('moreMoods')
    expect(st.getState().project.song!.sections[4]).not.toHaveProperty('mood')
  })
})
