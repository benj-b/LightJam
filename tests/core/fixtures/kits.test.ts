import { describe, expect, test } from 'vitest'
import { buildKit, suggestKitLevel } from '@core/fixtures/kits'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { VENUE_PRESETS } from '@core/model/defaults'
import type { Fixture, Stage } from '@core/model/types'

const salle: Stage = { venue: 'salle', ...VENUE_PRESETS.salle, haze: 0.4, decor: 'noir', crowdEnabled: true }

describe('buildKit', () => {
  test('nombre d\'appareils par niveau', () => {
    expect(buildKit('debutant', salle).fixtures.length).toBe(6)
    expect(buildKit('intermediaire', salle).fixtures.length).toBe(18)
    expect(buildKit('pro', salle).fixtures.length).toBe(33)
  })

  test('un groupe par lot et chaque appareil dans exactement un groupe', () => {
    const { fixtures, groups } = buildKit('pro', salle)
    expect(groups.length).toBe(12)
    for (const f of fixtures) {
      expect(groups.filter((g) => g.fixtureIds.includes(f.id)).length).toBe(1)
    }
    expect(groups.flatMap((g) => g.fixtureIds).length).toBe(fixtures.length)
  })

  test('nomme les groupes avec libellé, emplacement et effectif', () => {
    const names = buildKit('intermediaire', salle).groups.map((g) => g.name)
    expect(names).toContain('Lyres wash fond (×4)')
    expect(names).toContain('PAR LED face (×4)')
  })

  test('tous les appareils tiennent dans la largeur de scène', () => {
    for (const level of ['debutant', 'intermediaire', 'pro'] as const) {
      for (const f of buildKit(level, salle).fixtures) {
        expect(Math.abs(f.position.x)).toBeLessThanOrEqual(salle.width / 2)
      }
    }
  })

  test('les plages DMX ne se chevauchent pas', () => {
    const { fixtures } = buildKit('pro', salle)
    const ranges = fixtures
      .map((f) => {
        const mode = FIXTURE_TYPES[f.typeId].dmxModes.find((m) => m.id === f.dmx.modeId)!
        return [f.dmx.address, f.dmx.address + mode.channels.length - 1]
      })
      .sort((a, b) => a[0] - b[0])
    expect(ranges[0][0]).toBe(1)
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i][0]).toBeGreaterThan(ranges[i - 1][1])
    }
    expect(fixtures.every((f) => f.dmx.universe === 1)).toBe(true)
  })

  test('positions : pont avant, pont arrière, sol', () => {
    const { fixtures } = buildKit('pro', salle)
    const par = fixtures.find((f) => f.typeId === 'par-led')!
    expect(par.position).toMatchObject({ y: salle.trussHeight, z: 0.5 })
    expect(par.mount).toBe('pont')
    const lyre = fixtures.find((f) => f.typeId === 'lyre-wash')!
    expect(lyre.position.z).toBeCloseTo(-salle.depth * 0.6)
    const wash = fixtures.find((f) => f.typeId === 'wash-led')!
    expect(wash.mount).toBe('sol')
    expect(wash.position.z).toBeCloseTo(-salle.depth + 0.5)
    const blinder = fixtures.find((f) => f.typeId === 'blinder')!
    expect(blinder.position.z).toBeGreaterThan(0)
  })

  test('aucun appareil empilé : au moins 0,3 m entre deux appareils, pour chaque lieu (revue finale I1)', () => {
    for (const venue of Object.keys(VENUE_PRESETS) as (keyof typeof VENUE_PRESETS)[]) {
      const stage: Stage = { venue, ...VENUE_PRESETS[venue], haze: 0.4, decor: 'noir', crowdEnabled: true }
      for (const level of ['debutant', 'intermediaire', 'pro'] as const) {
        const { fixtures } = buildKit(level, stage)
        for (let i = 0; i < fixtures.length; i++) {
          for (let j = i + 1; j < fixtures.length; j++) {
            const a = fixtures[i].position
            const b = fixtures[j].position
            const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
            expect(d, `${venue} ${level}: ${fixtures[i].name} / ${fixtures[j].name}`).toBeGreaterThanOrEqual(0.3)
          }
        }
      }
    }
  })

  test('ids uniques', () => {
    const { fixtures } = buildKit('pro', salle)
    expect(new Set(fixtures.map((f) => f.id)).size).toBe(fixtures.length)
  })
})

describe('buildKit : effets spéciaux', () => {
  const club: Stage = { venue: 'club', ...VENUE_PRESETS.club, haze: 0.4, decor: 'noir', crowdEnabled: true }
  const PYRO = ['flammes', 'etincelles', 'co2', 'confettis']
  const count = (fixtures: Fixture[], typeId: string): number => fixtures.filter((f) => f.typeId === typeId).length

  test('débutant : aucun', () => {
    for (const stage of [salle, club]) {
      expect(buildKit('debutant', stage).fixtures.some((f) => PYRO.includes(f.typeId))).toBe(false)
    }
  })

  test('intermédiaire : 2 étincelles froides au nez de scène, au sol', () => {
    const { fixtures } = buildKit('intermediaire', salle)
    const pyro = fixtures.filter((f) => PYRO.includes(f.typeId))
    expect(pyro).toHaveLength(2)
    for (const f of pyro) {
      expect(f.typeId).toBe('etincelles')
      expect(f.position).toMatchObject({ y: 0.2, z: 0.3 })
      expect(f.mount).toBe('sol')
      expect(f.role).toBe('pyro')
    }
  })

  test('pro en salle : 2 étincelles, 2 CO₂, 1 canon à confettis au centre, 2 flammes', () => {
    const { fixtures } = buildKit('pro', salle)
    expect(count(fixtures, 'etincelles')).toBe(2)
    expect(count(fixtures, 'co2')).toBe(2)
    expect(count(fixtures, 'confettis')).toBe(1)
    expect(count(fixtures, 'flammes')).toBe(2)
    expect(fixtures.find((f) => f.typeId === 'confettis')!.position.x).toBeCloseTo(0)
    for (const f of fixtures.filter((x) => PYRO.includes(x.typeId))) {
      expect(f.position).toMatchObject({ y: 0.2, z: 0.3 })
      expect(f.mount).toBe('sol')
    }
  })

  test('pro en club : pas de flammes, le reste oui', () => {
    const { fixtures, groups } = buildKit('pro', club)
    expect(count(fixtures, 'flammes')).toBe(0)
    expect(count(fixtures, 'etincelles')).toBe(2)
    expect(count(fixtures, 'co2')).toBe(2)
    expect(count(fixtures, 'confettis')).toBe(1)
    expect(fixtures.length).toBe(31)
    expect(groups.length).toBe(11)
  })

  test('un groupe par type d\'effet spécial, nommé comme les autres lots', () => {
    const { fixtures, groups } = buildKit('pro', salle)
    for (const typeId of PYRO) {
      const ids = fixtures.filter((f) => f.typeId === typeId).map((f) => f.id)
      const owners = groups.filter((g) => g.fixtureIds.some((id) => ids.includes(id)))
      expect(owners, typeId).toHaveLength(1)
      expect([...owners[0].fixtureIds].sort()).toEqual([...ids].sort())
    }
    const names = groups.map((g) => g.name)
    expect(names).toContain('Étincelles froides nez de scène (×2)')
    expect(names).toContain('Flammes nez de scène (×2)')
  })

  test('adresses DMX contiguës et sans chevauchement, flammes comprises ou non', () => {
    for (const stage of [salle, club]) {
      const { fixtures } = buildKit('pro', stage)
      let next = 1
      for (const f of fixtures) {
        const mode = FIXTURE_TYPES[f.typeId].dmxModes.find((m) => m.id === f.dmx.modeId)!
        expect(f.dmx.address, f.name).toBe(next)
        next += mode.channels.length
      }
    }
  })

  test('les appareils des kits existants restent à leur adresse', () => {
    const { fixtures } = buildKit('pro', salle)
    const blinders = fixtures.filter((f) => f.typeId === 'blinder')
    expect(blinders.map((f) => f.dmx.address)).toEqual([233, 235])
  })
})

describe('suggestKitLevel', () => {
  test('selon le lieu', () => {
    expect(suggestKitLevel('club')).toBe('debutant')
    expect(suggestKitLevel('salle')).toBe('intermediaire')
    expect(suggestKitLevel('plein-air')).toBe('pro')
  })
})
