import { describe, expect, it } from 'vitest'
import type { Section, SectionKind } from '@core/model/types'
import { changeKind, namesFromKinds } from '@core/model/sectionNames'

const parts = (...list: [string, SectionKind][]): Section[] =>
  list.map(([name, kind], i) => ({
    id: `s${i}`,
    name,
    kind,
    start: i * 16,
    end: (i + 1) * 16,
    free: false
  }))
const names = (s: Section[]): string[] => s.map((x) => x.name)

describe('changeKind', () => {
  it('names the section after its new kind, and numbers both kinds again', () => {
    const s = parts(
      ['Couplet 1', 'couplet'],
      ['Refrain 1', 'refrain'],
      ['Couplet 2', 'couplet'],
      ['Refrain 2', 'refrain'],
      ['Couplet 3', 'couplet']
    )
    changeKind(s, 's2', 'refrain')
    expect(s[2].kind).toBe('refrain')
    expect(names(s)).toEqual(['Couplet 1', 'Refrain 1', 'Refrain 2', 'Refrain 3', 'Couplet 2'])
  })

  it('drops the number of the only one left', () => {
    const s = parts(['Couplet 1', 'couplet'], ['Couplet 2', 'couplet'])
    changeKind(s, 's0', 'intro')
    expect(names(s)).toEqual(['Intro', 'Couplet'])
  })

  it('keeps a name the user wrote, on the section and on the others', () => {
    const s = parts(['transi', 'couplet'], ['Refrain du public', 'refrain'], ['Refrain', 'refrain'])
    changeKind(s, 's0', 'refrain')
    expect(s[0]).toMatchObject({ name: 'transi', kind: 'refrain' })
    changeKind(s, 's2', 'solo')
    expect(names(s)).toEqual(['transi', 'Refrain du public', 'Solo'])
  })

  it('renames the right part of a split, and a name left behind by an older version', () => {
    const s = parts(
      ['Couplet 1', 'couplet'],
      ['Couplet 1 (suite)', 'couplet'],
      ['Couplet 4', 'pont']
    )
    changeKind(s, 's1', 'solo')
    changeKind(s, 's2', 'outro')
    expect(names(s)).toEqual(['Couplet', 'Solo', 'Outro'])
  })

  it('does nothing for the same kind or an unknown section', () => {
    const s = parts(['Couplet 7', 'couplet'])
    changeKind(s, 's0', 'couplet')
    changeKind(s, 'nope', 'refrain')
    expect(names(s)).toEqual(['Couplet 7'])
  })
})

describe('namesFromKinds', () => {
  it('puts right the names of a song whose kinds were changed, without touching the others', () => {
    const s = parts(
      ['Couplet 1', 'intro'],
      ['Couplet 1', 'couplet'],
      ['Couplet 1 (suite)', 'couplet'],
      ['transi', 'pont'],
      ['Breakdown 2', 'refrain'],
      ['Couplet 4', 'pont']
    )
    expect(namesFromKinds(s)).toEqual([
      'Intro',
      'Couplet 1',
      'Couplet 2',
      'transi',
      'Refrain',
      'Pont'
    ])
    expect(s[0].name).toBe('Couplet 1')
  })
})
