import { describe, expect, test } from 'vitest'
import { buildKit, suggestKitLevel } from '@core/fixtures/kits'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { VENUE_PRESETS } from '@core/model/defaults'
import type { Stage } from '@core/model/types'

const salle: Stage = { venue: 'salle', ...VENUE_PRESETS.salle, haze: 0.4, decor: 'noir', crowdEnabled: true }

describe('buildKit', () => {
  test('nombre d\'appareils par niveau', () => {
    expect(buildKit('debutant', salle).fixtures.length).toBe(6)
    expect(buildKit('intermediaire', salle).fixtures.length).toBe(16)
    expect(buildKit('pro', salle).fixtures.length).toBe(26)
  })

  test('un groupe par lot et chaque appareil dans exactement un groupe', () => {
    const { fixtures, groups } = buildKit('pro', salle)
    expect(groups.length).toBe(8)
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

describe('suggestKitLevel', () => {
  test('selon le lieu', () => {
    expect(suggestKitLevel('club')).toBe('debutant')
    expect(suggestKitLevel('salle')).toBe('intermediaire')
    expect(suggestKitLevel('plein-air')).toBe('pro')
  })
})
