import { describe, expect, it } from 'vitest'
import { aimAt, memberTarget } from '@core/autoprog/aim'
import { createEmptyProject } from '@core/model/defaults'
import { lookFromId } from '@core/model/memberLook'
import type { Fixture, Instrument, Member } from '@core/model/types'
import { musiciansLit } from '@core/stage/aimMusicians'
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

function band(): ProjectStore {
  const p = createEmptyProject('t')
  p.members = [
    member('Batterie', 'batterie', 0, -5),
    member('Guitare', 'guitare', -2.5, -2),
    member('Basse', 'basse', 2.5, -2),
    member('Chant', 'chant', 0, -1.5)
  ]
  return createProjectStore(p)
}
const lights = (st: ProjectStore, type: Fixture['typeId']): Fixture[] =>
  st.getState().project.fixtures.filter((f) => f.typeId === type)
/** Who each light of a type is on, sorted. */
const who = (st: ProjectStore, type: Fixture['typeId']): unknown[] => {
  const lit = musiciansLit(st.getState().project)
  return lights(st, type)
    .map((f) => lit.get(f.id))
    .sort()
}

describe('lights aimed at the musicians', () => {
  it('a kit: two front lights on the singer, one on each side; the spots light the others', () => {
    const st = band()
    st.getState().applyKit('pro')
    expect(who(st, 'par-led')).toEqual(['Basse', 'Chant', 'Chant', 'Guitare'])
    expect(who(st, 'lyre-spot')).toContain('Batterie')
    expect(who(st, 'lyre-spot')).toContain('Chant')
    const { members, fixtures } = st.getState().project
    const lit = musiciansLit(st.getState().project)
    for (const f of fixtures.filter((x) => x.follow)) {
      const at = aimAt(f, memberTarget(members.find((m) => m.id === lit.get(f.id))!))
      expect(f.aim.pan).toBeCloseTo(at.pan)
      expect(f.aim.tilt).toBeCloseTo(at.tilt)
    }
  })

  it('the fixed ones follow a musician who moves, in the same undo step', () => {
    const st = band()
    st.getState().applyKit('debutant')
    const before = lights(st, 'par-led').map((f) => f.aim)
    st.getState().updateMember('Chant', { position: { x: 2, y: 0, z: -3 } })
    expect(lights(st, 'par-led').map((f) => f.aim)).not.toEqual(before)
    st.getState().undo()
    expect(lights(st, 'par-led').map((f) => f.aim)).toEqual(before)
  })

  it('a light turned by hand stays as it is, until it is asked to follow again', () => {
    const st = band()
    st.getState().applyKit('debutant')
    const [{ id }] = lights(st, 'par-led')
    const own = (): Fixture => st.getState().project.fixtures.find((f) => f.id === id)!
    const { aim } = own()
    st.getState().updateFixture(id, { aim: { pan: 12, tilt: -30 } })
    st.getState().updateMember('Chant', { position: { x: 2, y: 0, z: -3 } })
    expect(own()).toMatchObject({ aim: { pan: 12, tilt: -30 } })
    expect(own()).not.toHaveProperty('follow')
    st.getState().updateMember('Chant', { position: { x: 0, y: 0, z: -1.5 } })
    st.getState().followMusicians([id], true)
    expect(own().aim.pan).toBeCloseTo(aim.pan)
    expect(own().aim.tilt).toBeCloseTo(aim.tilt)
  })

  it('without musicians: the place of a singer', () => {
    const st = createProjectStore(createEmptyProject('t'))
    st.getState().applyKit('debutant')
    for (const { aim } of lights(st, 'par-led')) expect(aim.tilt).toBeLessThan(-30)
    expect(who(st, 'par-led')).toEqual([null, null, null, null])
  })

  it('making the lights again turns those of an older kit, not those turned by hand', () => {
    const st = band()
    st.getState().applyKit('pro')
    const p = structuredClone(st.getState().project)
    // As the kits were up to 1.1.
    const old = { 'par-led': -35, 'lyre-spot': -45, 'lyre-wash': -60 } as const
    for (const f of p.fixtures) {
      if (!(f.typeId in old)) continue
      f.aim = { pan: 0, tilt: old[f.typeId as keyof typeof old] }
      delete f.follow
    }
    const mine = p.fixtures.filter((f) => f.typeId === 'par-led')[1]
    mine.aim = { pan: 5, tilt: -35 }
    p.song = {
      kind: 'compo',
      title: 't',
      artist: null,
      mood: 'joyeux',
      audioFileName: 'a.wav',
      durationSec: 16,
      grid: constantGrid(120, 16),
      sections: [{ id: 's', name: 's', kind: 'refrain', start: 0, end: 32, free: false }],
      energyPerBeat: Array(32).fill(0.6),
      kicks: [],
      mode: 'majeur',
      genre: 'rock',
      mainColor: { r: 1, g: 0, b: 0 },
      mainColorCustom: true,
      programSeed: 1,
      baseBpm: 120
    }
    st.getState().loadFrom(p, null, null)
    expect(lights(st, 'par-led')[0].aim.tilt).toBe(-35)
    st.getState().regenerateProgram()
    expect(lights(st, 'par-led').filter((f) => f.follow)).toHaveLength(3)
    expect(lights(st, 'par-led').find((f) => f.id === mine.id)!.aim).toEqual({ pan: 5, tilt: -35 })
    expect(lights(st, 'lyre-spot').every((f) => f.follow)).toBe(true)
    expect(lights(st, 'lyre-wash').every((f) => f.aim.pan === 180)).toBe(true)
  })
})
