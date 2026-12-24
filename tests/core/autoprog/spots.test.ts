import { describe, expect, it } from 'vitest'
import { memberTarget } from '@core/autoprog/aim'
import { autoSpotLook } from '@core/autoprog/spotLook'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { buildKit, type KitLevel } from '@core/fixtures/kits'
import { createEmptyProject } from '@core/model/defaults'
import { lookFromId } from '@core/model/memberLook'
import type {
  Fixture,
  FixtureRole,
  Instrument,
  Member,
  Project,
  SectionKind
} from '@core/model/types'
import { moveAt } from '@core/stage/moves'
import { migrate } from '@core/project/fileFormat'
import { copiedParams } from '@core/project/timelineClipboard'
import { constantGrid } from '@core/time/beatGrid'
import { createProjectStore, type ProjectStore } from '../../../src/renderer/src/store/projectStore'

const member = (id: string, instrument: Instrument, x: number, z: number): Member => ({
  id,
  name: id,
  instrument,
  position: { x, y: 0, z },
  rotationY: 0,
  sings: false,
  second: null,
  look: lookFromId(id)
})
const KINDS: SectionKind[] = ['couplet', 'solo', 'silence', 'intro', 'refrain', 'breakdown']

/** A lit song on a kit; one section of 32 beats per kind. */
function lit(level: KitLevel, kinds: SectionKind[] = KINDS): ProjectStore {
  const p = createEmptyProject('t')
  const kit = buildKit(level, p.stage)
  Object.assign(p, kit)
  p.members = [
    member('Chant', 'chant', 0.3, -1.5),
    member('Guitare', 'guitare', -2.5, -2),
    member('Basse', 'basse', 2.5, -2),
    member('Batterie', 'batterie', 0, -5)
  ]
  const beats = kinds.length * 32
  p.song = {
    kind: 'compo',
    title: 't',
    artist: null,
    mood: 'agressif',
    audioFileName: 'a.wav',
    durationSec: beats / 2,
    grid: constantGrid(120, beats / 2),
    sections: kinds.map((kind, i) => ({
      id: kind,
      name: kind,
      kind,
      start: i * 32,
      end: i * 32 + 32,
      free: false
    })),
    energyPerBeat: Array(beats).fill(0.6),
    kicks: [],
    mode: 'mineur',
    genre: 'metal',
    mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: true,
    programSeed: 7,
    baseBpm: 120
  }
  const st = createProjectStore(p)
  st.getState().regenerateProgram()
  return st
}
const now = (st: ProjectStore): Project => st.getState().project

/** The lights of a role that are lit and aimed at a musician, 12 beats into a section. */
function on(st: ProjectStore, name: string, kind: SectionKind, role: FixtureRole): Fixture[] {
  const p = now(st)
  const beat = p.song!.sections.find((s) => s.id === kind)!.start + 12
  const to = memberTarget(
    p.members.find((m) => m.id === name)!,
    moveAt(p, name, beat) ?? undefined
  )
  return p.fixtures.filter((f) => {
    if (f.role !== role) return false
    const s = evaluateFixtureState(p, f.id, beat)
    const [pan, tilt] = [(s.pan * Math.PI) / 180, (s.tilt * Math.PI) / 180]
    const d = [to.x - f.position.x, to.y - f.position.y, to.z - f.position.z]
    const dir = [Math.sin(pan) * Math.cos(tilt), Math.sin(tilt), -Math.cos(pan) * Math.cos(tilt)]
    const cos = d.reduce((sum, v, i) => sum + v * dir[i], 0) / Math.hypot(...d)
    return s.intensity > 0.5 && cos > Math.cos(Math.PI / 180)
  })
}

describe('spots on the musicians', () => {
  it('the singer where it is sung, all the spots on the guitarist for a solo', () => {
    const st = lit('pro')
    for (const kind of ['couplet', 'refrain', 'breakdown'] as const)
      expect(on(st, 'Chant', kind, 'mobile-spot'), kind).toHaveLength(2)
    expect(on(st, 'Guitare', 'solo', 'mobile-spot')).toHaveLength(4)
    expect(on(st, 'Chant', 'silence', 'mobile-spot')).toHaveLength(1)
    expect(on(st, 'Chant', 'intro', 'mobile-spot')).toHaveLength(0)
  })

  it('the soloist the user names; nobody when they say so', () => {
    const st = lit('pro')
    st.getState().setSectionSpot('solo', 'Batterie')
    st.getState().setSectionSpot('couplet', 'personne')
    st.getState().regenerateProgram()
    expect(on(st, 'Batterie', 'solo', 'mobile-spot')).toHaveLength(4)
    expect(on(st, 'Guitare', 'solo', 'mobile-spot')).toHaveLength(0)
    expect(on(st, 'Chant', 'couplet', 'mobile-spot')).toHaveLength(0)
    expect(on(st, 'Chant', 'refrain', 'mobile-spot')).toHaveLength(2)
  })

  it('they follow a musician who is moved, without making the lights again', () => {
    const st = lit('pro')
    const { program } = now(st)
    st.getState().updateMember('Chant', { position: { x: 3, y: 0, z: -3 } })
    expect(now(st).program).toEqual(program)
    expect(on(st, 'Chant', 'refrain', 'mobile-spot')).toHaveLength(2)
  })

  it('a small kit: one front light on the singer, or on the soloist it lights', () => {
    const st = lit('debutant')
    for (const { id } of now(st).song!.sections)
      st.getState().setSectionSpotLook(id, { color: 'blanc', effect: 'fixe' })
    st.getState().regenerateProgram()
    const white = (kind: SectionKind): Fixture[] => {
      const p = now(st)
      const beat = p.song!.sections.find((s) => s.id === kind)!.start + 12
      return p.fixtures.filter(
        (f) => f.role === 'face' && evaluateFixtureState(p, f.id, beat).color.g === 1
      )
    }
    expect(white('couplet')).toEqual([expect.objectContaining({ follow: true })])
    expect(on(st, 'Chant', 'couplet', 'face')).toContainEqual(white('couplet')[0])
    expect(on(st, 'Guitare', 'solo', 'face')).toEqual(white('solo'))
    expect(white('intro')).toEqual([])
  })

  it('without a spot nor a front light on them, a moving wash does it', () => {
    const st = lit('intermediaire')
    // By themselves they stay in the light of the front; sent forward, two washes follow.
    expect(on(st, 'Guitare', 'solo', 'face')).toHaveLength(1)
    st.getState().setSectionMove('solo', 'Guitare', 'devant')
    st.getState().regenerateSection('solo')
    expect(on(st, 'Guitare', 'solo', 'mobile-wash')).toHaveLength(2)
    st.getState().setSectionSpot('solo', 'Batterie')
    st.getState().regenerateSection('solo')
    expect(on(st, 'Batterie', 'solo', 'mobile-wash')).toHaveLength(1)
  })

  /** Colour and level of the first spot on the singer, over 8 beats of a section. */
  const seen = (st: ProjectStore, kind: SectionKind): { colors: Set<string>; levels: number[] } => {
    const p = now(st)
    const [f] = on(st, kind === 'solo' ? 'Guitare' : 'Chant', kind, 'mobile-spot')
    const start = p.song!.sections.find((s) => s.id === kind)!.start
    const states = Array.from({ length: 64 }, (_, i) =>
      evaluateFixtureState(p, f.id, start + i / 8)
    )
    return {
      colors: new Set(states.map((s) => JSON.stringify(s.color))),
      levels: states.map((s) => s.intensity)
    }
  }
  const WHITE = JSON.stringify({ r: 1, g: 1, b: 1 })

  it('by itself: not always white, not always still, never in the dark', () => {
    const colours = new Set<string>()
    let moving = 0
    for (let seed = 1; seed <= 12; seed++) {
      const st = lit('pro')
      st.getState().loadFrom(
        { ...now(st), song: { ...now(st).song!, programSeed: seed } },
        null,
        null
      )
      st.getState().regenerateProgram()
      for (const kind of ['couplet', 'refrain', 'breakdown', 'solo'] as const) {
        const { colors, levels } = seen(st, kind)
        colors.forEach((c) => colours.add(c))
        expect(Math.min(...levels)).toBeGreaterThanOrEqual(0.1)
        if (Math.min(...levels) < 0.9) moving++
      }
      expect([...seen(st, 'silence').colors]).toEqual([WHITE])
    }
    expect(colours).toContain(WHITE)
    expect(colours.size).toBeGreaterThan(1)
    expect(moving).toBeGreaterThan(5)
  })

  it('all the choruses are alike', () => {
    const st = lit('pro', ['refrain', 'couplet'])
    const song = now(st).song!
    const [a, b] = [song.sections[0], { ...song.sections[1], kind: 'refrain' as const }]
    expect(autoSpotLook(song, a)).toEqual(autoSpotLook(song, b))
  })

  it('still in a calm mood, and without the effects refused for the song', () => {
    const st = lit('pro')
    const song = now(st).song!
    const effects = (patch: object): Set<string> =>
      new Set(song.sections.map((s) => autoSpotLook({ ...song, ...patch }, s).effect))
    expect(effects({ mood: 'planant' })).toEqual(new Set(['fixe']))
    const autoExcluded = ['pulsation-temps', 'pair-impair', 'strobe-kicks']
    expect(effects({ autoExcluded })).toEqual(new Set(['fixe']))
  })

  it('the colour and the effect the user chooses', () => {
    const st = lit('pro')
    const blue = { r: 0, g: 0.2, b: 1 }
    st.getState().setSectionSpotLook('couplet', { color: blue, effect: 'clignotement' })
    st.getState().regenerateSection('couplet')
    const { colors, levels } = seen(st, 'couplet')
    expect([...colors]).toEqual([JSON.stringify(blue)])
    expect([Math.min(...levels), Math.max(...levels)]).toEqual([0.15, 1])

    const read = migrate(JSON.parse(JSON.stringify(now(st)))).song!.sections[0]
    expect(read).toMatchObject({ spotColor: blue, spotEffect: 'clignotement' })
    st.getState().setSectionSpotLook('couplet', { color: null, effect: null })
    expect(now(st).song!.sections[0]).not.toHaveProperty('spotColor')
    expect(now(st).song!.sections[0]).not.toHaveProperty('spotEffect')
  })

  it('without tempo: chosen or not, nothing follows the beats', () => {
    const st = lit('pro')
    st.getState().setSectionFree('refrain', true)
    st.getState().setSectionSpotLook('refrain', { color: 'deux', effect: 'pulsation' })
    st.getState().regenerateProgram()
    const { colors, levels } = seen(st, 'refrain')
    expect(colors.size).toBe(1)
    expect(new Set(levels)).toEqual(new Set([1]))
  })

  it('a damaged choice in a file: automatic', () => {
    const p = JSON.parse(JSON.stringify(now(lit('pro'))))
    Object.assign(p.song.sections[0], { spotColor: 'fuchsia', spotEffect: 3 })
    const [s] = migrate(p).song!.sections
    expect(s).not.toHaveProperty('spotColor')
    expect(s).not.toHaveProperty('spotEffect')
  })

  it('the blackout before a breakdown puts them out too', () => {
    const st = lit('pro', ['refrain', 'breakdown'])
    const p = now(st)
    expect(p.fixtures.filter((f) => evaluateFixtureState(p, f.id, 31.5).intensity > 0)).toEqual([])
  })

  it('a file keeps the choice; the two halves of a cut section too; a new kind forgets it', () => {
    const st = lit('pro')
    st.getState().setSectionSpot('solo', 'Basse')
    st.getState().splitSection(48)
    const read = migrate(JSON.parse(JSON.stringify(now(st))))
    expect(read.song!.sections.slice(0, 4).map((s) => s.spot)).toEqual([
      undefined,
      'Basse',
      'Basse',
      undefined
    ])
    st.getState().setSectionKind('solo', 'pont')
    expect(now(st).song!.sections[1]).not.toHaveProperty('spot')
  })

  it('someone who left the band: the light goes back to what its group does', () => {
    const st = lit('pro')
    st.getState().removeMember('Chant')
    const p = now(st)
    for (const f of p.fixtures)
      expect(Number.isFinite(evaluateFixtureState(p, f.id, 12).pan)).toBe(true)
  })

  it('pasted for another band: on whoever the spots are on there', () => {
    const p = now(lit('pro'))
    const clip = (start: number, membre: string): Parameters<typeof copiedParams>[0] => ({
      id: 'c',
      effectId: 'viser',
      start,
      length: 8,
      params: { membre }
    })
    expect(copiedParams(clip(32, 'ailleurs'), p)).toEqual({ membre: 'Guitare' })
    expect(copiedParams(clip(0, 'ailleurs'), p)).toEqual({ membre: 'Chant' })
    expect(copiedParams(clip(96, 'ailleurs'), p)).toEqual({ membre: '' })
    expect(copiedParams(clip(32, 'Basse'), p)).toEqual({ membre: 'Basse' })
  })
})
