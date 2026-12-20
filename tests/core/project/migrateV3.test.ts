import { describe, it, expect } from 'vitest'
import { serializeShow, parseShow, migrate } from '@core/project/fileFormat'
import { createEmptyProject } from '@core/model/defaults'
import { hashString } from '@core/anim/dance'
import { lookFromId, TOP_COLORS } from '@core/model/memberLook'

function v2(): Record<string, unknown> {
  const p = createEmptyProject('Ancien') as unknown as Record<string, unknown>
  return {
    ...p,
    schemaVersion: 2,
    members: [
      { id: 'a1', name: 'A', instrument: 'chant', position: { x: 0, y: 0, z: -1 }, rotationY: 0 },
      { id: 'b2', name: 'B', instrument: 'guitare', position: { x: 1, y: 0, z: -1 }, rotationY: 0.5 }
    ]
  }
}

describe('migration v2 -> v3', () => {
  it('adds sings, second and the look derived from the id (same clothes as before)', () => {
    const p = migrate(v2())
    expect(p.schemaVersion).toBe(3)
    for (const mem of p.members) {
      expect(mem.sings).toBe(false)
      expect(mem.second).toBeNull()
      expect(mem.look).toEqual(lookFromId(mem.id))
      expect(mem.look.top).toBe(TOP_COLORS[hashString(mem.id) % 6])
      expect(mem.look.bottom).toBe('#1b1e26')
    }
    expect(p.members[1].rotationY).toBe(0.5)
  })

  it('chains from v1', () => {
    const raw = v2()
    delete raw.schemaVersion
    expect(migrate(raw).members[0].look).toEqual(lookFromId('a1'))
  })

  it('invalid second (unknown instrument, or equal to the main one) loads as null', () => {
    const raw = { ...v2(), schemaVersion: 3 } as Record<string, unknown>
    const base = { sings: true, look: lookFromId('a1') }
    raw.members = [
      { id: 'a1', name: 'A', instrument: 'chant', position: { x: 0, y: 0, z: 0 }, rotationY: 0, ...base, second: { instrument: 'batterie', side: 'gauche' } },
      { id: 'b2', name: 'B', instrument: 'clavier', position: { x: 0, y: 0, z: 0 }, rotationY: 0, ...base, second: { instrument: 'clavier', side: 'gauche' } }
    ]
    const p = migrate(raw)
    expect(p.members[0].second).toBeNull()
    expect(p.members[1].second).toBeNull()
    expect(p.members[0].sings).toBe(true)
  })

  it('an invalid look field is replaced field by field, not rejected', () => {
    const raw = { ...v2(), schemaVersion: 3 } as Record<string, unknown>
    raw.members = [
      { id: 'a1', name: 'A', instrument: 'chant', position: { x: 0, y: 0, z: 0 }, rotationY: 0, sings: false, second: null, look: { hair: 'bouclé', beard: 'longue' } }
    ]
    const p = migrate(raw)
    expect(p.members[0].look.hair).toBe(lookFromId('a1').hair)
    expect(p.members[0].look.beard).toBe('longue')
  })

  it('round-trips look, sings and second', () => {
    const p = createEmptyProject('rt')
    p.members = [
      {
        id: 'k', name: 'K', instrument: 'guitare', position: { x: 0, y: 0, z: -1 }, rotationY: 0, sings: true,
        second: { instrument: 'clavier', side: 'droite', sections: ['s1', 's3'] },
        look: { ...lookFromId('k'), body: 'femme', hair: 'queue', skin: 5, guitar: { shape: 'explorer', finish: 'noir' } }
      }
    ]
    expect(parseShow(serializeShow(p, null)).project.members).toEqual(p.members)
  })

  it('a second instrument without sections plays the main one everywhere (sections: [])', () => {
    const raw = { ...v2(), schemaVersion: 3 } as Record<string, unknown>
    const base = { position: { x: 0, y: 0, z: 0 }, rotationY: 0, sings: false, look: lookFromId('a1') }
    raw.members = [
      { id: 'a1', name: 'A', instrument: 'guitare', ...base, second: { instrument: 'clavier', side: 'gauche' } },
      { id: 'b2', name: 'B', instrument: 'clavier', ...base, second: { instrument: 'basse', side: 'droite', sections: 's1' } },
      {
        id: 'c3', name: 'C', instrument: 'batterie', ...base,
        second: { instrument: 'guitare', side: 'droite', sections: ['s1', 3, null, 's2', { id: 's4' }, 's1'] }
      }
    ]
    const p = migrate(raw)
    expect(p.members[0].second).toEqual({ instrument: 'clavier', side: 'gauche', sections: [] })
    expect(p.members[1].second).toEqual({ instrument: 'basse', side: 'droite', sections: [] })
    expect(p.members[2].second?.sections).toEqual(['s1', 's2'])
  })
})
