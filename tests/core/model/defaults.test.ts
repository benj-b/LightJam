import { describe, expect, test } from 'vitest'
import { createEmptyProject } from '@core/model/defaults'

describe('createEmptyProject', () => {
  test('crée un projet vide au schéma v1 avec les valeurs par défaut', () => {
    const p = createEmptyProject('Test')
    expect(p.schemaVersion).toBe(1)
    expect(p.name).toBe('Test')
    expect(p.stage.width).toBe(10)
    expect(p.stage.haze).toBe(0.4)
    expect(p.stage.decor).toBe('noir')
    expect(p.stage.crowdEnabled).toBe(true)
    expect(p.song).toBeNull()
    expect(p.program.tracks).toEqual([])
    expect(p.members).toEqual([])
    expect(p.fixtures).toEqual([])
    expect(p.groups).toEqual([])
    expect(p.ui.lastTab).toBe('scene')
    expect(p.ui.quality).toBe('moyenne')
  })

  test('deux appels donnent des id différents', () => {
    expect(createEmptyProject('A').id).not.toBe(createEmptyProject('B').id)
  })

  test('applique la salle de référence du lieu choisi', () => {
    const club = createEmptyProject('X', 'club')
    expect(club.stage.trussHeight).toBe(3.5)
    expect(club.stage.width).toBe(6)
    expect(club.stage.depth).toBe(4)
    expect(club.stage.venue).toBe('club')
  })
})
