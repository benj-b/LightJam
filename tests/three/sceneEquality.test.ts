import { describe, expect, it } from 'vitest'
import type { Fixture, Member } from '@core/model/types'
import { createEmptyProject } from '@core/model/defaults'
import { lookFromId } from '@core/model/memberLook'
import {
  sameFixtureLook,
  sameMemberLook,
  sameVenueInputs
} from '../../src/renderer/src/three/sceneEquality'

const fixture: Fixture = {
  id: 'f1',
  typeId: 'lyre-spot',
  name: 'Spot 1',
  role: 'mobile-spot',
  position: { x: 1, y: 6, z: 0.5 },
  aim: { pan: 0, tilt: -45 },
  mount: 'pont',
  dmx: { universe: 1, address: 1, modeId: '16ch' }
}
const member: Member = {
  id: 'm1',
  name: 'Ana',
  instrument: 'chant',
  position: { x: 0, y: 0, z: -1 },
  rotationY: 0,
  sings: false,
  second: null,
  look: lookFromId('m1')
}

describe('sameFixtureLook', () => {
  it('ignores clones and fields that are not drawn', () => {
    expect(sameFixtureLook(fixture, structuredClone(fixture))).toBe(true)
    expect(sameFixtureLook(fixture, { ...fixture, name: 'x', aim: { pan: 10, tilt: 0 } })).toBe(
      true
    )
  })

  it('detects drawn changes', () => {
    expect(sameFixtureLook(fixture, { ...fixture, position: { ...fixture.position, x: 2 } })).toBe(
      false
    )
    expect(sameFixtureLook(fixture, { ...fixture, typeId: 'lyre-wash' })).toBe(false)
    expect(sameFixtureLook(fixture, { ...fixture, mount: 'sol' })).toBe(false)
  })
})

describe('sameMemberLook', () => {
  it('ignores clones and the name', () => {
    expect(sameMemberLook(member, { ...structuredClone(member), name: 'Bo' })).toBe(true)
  })

  it('detects drawn changes', () => {
    expect(sameMemberLook(member, { ...member, rotationY: 1 })).toBe(false)
    expect(sameMemberLook(member, { ...member, instrument: 'basse' })).toBe(false)
    expect(sameMemberLook(member, { ...member, position: { x: 0, y: 0, z: -2 } })).toBe(false)
  })

  it('is true for a structurally equal copy of look, sings and second', () => {
    const withSecond: Member = {
      ...member,
      sings: true,
      second: { instrument: 'clavier', side: 'gauche', sections: ['s1', 's3'] }
    }
    expect(sameMemberLook(withSecond, structuredClone(withSecond))).toBe(true)
  })

  it('detects look, « chante aussi » and second-instrument changes', () => {
    const base: Member = {
      ...member,
      second: { instrument: 'clavier', side: 'gauche', sections: ['s1'] }
    }
    expect(sameMemberLook(base, { ...base, look: { ...base.look, hair: 'long' } })).toBe(false)
    expect(
      sameMemberLook(base, {
        ...base,
        look: { ...base.look, guitar: { ...base.look.guitar, finish: 'noir' } }
      })
    ).toBe(false)
    expect(sameMemberLook(base, { ...base, sings: true })).toBe(false)
    expect(sameMemberLook(base, { ...base, second: null })).toBe(false)
    expect(
      sameMemberLook(base, {
        ...base,
        second: { instrument: 'clavier', side: 'droite', sections: ['s1'] }
      })
    ).toBe(false)
    expect(
      sameMemberLook(base, {
        ...base,
        second: { instrument: 'basse', side: 'gauche', sections: ['s1'] }
      })
    ).toBe(false)
  })

  it('detects a change of the sections played on the second instrument (« Joue »)', () => {
    const base: Member = {
      ...member,
      second: { instrument: 'clavier', side: 'gauche', sections: ['s1'] }
    }
    const withSections = (sections: string[]): Member => ({
      ...base,
      second: { instrument: 'clavier', side: 'gauche', sections }
    })
    expect(sameMemberLook(base, withSections(['s1']))).toBe(true)
    expect(sameMemberLook(base, withSections([]))).toBe(false)
    expect(sameMemberLook(base, withSections(['s1', 's2']))).toBe(false)
    expect(sameMemberLook(base, withSections(['s2']))).toBe(false)
    // Older data without the list counts as « no section ».
    const legacy = {
      ...base,
      second: { instrument: 'clavier', side: 'gauche' }
    } as unknown as Member
    expect(sameMemberLook(legacy, withSections([]))).toBe(true)
  })
})

describe('sameVenueInputs', () => {
  const stage = createEmptyProject('t').stage

  it('ignores clones, haze and floor fixtures', () => {
    const floor: Fixture = { ...fixture, id: 'f2', mount: 'sol', position: { x: 0, y: 0.2, z: -6 } }
    expect(
      sameVenueInputs(stage, [fixture], { ...stage, haze: 0.9 }, [structuredClone(fixture)])
    ).toBe(true)
    expect(sameVenueInputs(stage, [fixture], stage, [fixture, floor])).toBe(true)
  })

  it('detects changes that move the venue or the trusses', () => {
    expect(sameVenueInputs(stage, [], { ...stage, decor: 'briques' }, [])).toBe(false)
    expect(sameVenueInputs(stage, [], { ...stage, width: stage.width + 1 }, [])).toBe(false)
    expect(
      sameVenueInputs(stage, [fixture], stage, [
        { ...fixture, position: { ...fixture.position, y: 5 } }
      ])
    ).toBe(false)
    expect(sameVenueInputs(stage, [fixture], stage, [])).toBe(false)
  })
})
