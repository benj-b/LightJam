import { describe, expect, it } from 'vitest'
import { insertSection } from '@core/model/insertSection'
import { beatsPerBarAt, constantGrid, setMeterFrom } from '@core/time/beatGrid'
import type { BeatGrid, CameraPose, Section } from '@core/model/types'

// 4/4 at 120 BPM, 96 beats (24 bars).
const GRID: BeatGrid = constantGrid(120, 48.25)

function base(): Section[] {
  return [
    { id: 'A', name: 'Couplet', kind: 'couplet', start: 0, end: 32, free: false },
    { id: 'B', name: 'Refrain', kind: 'refrain', start: 32, end: 64, free: true },
    { id: 'C', name: 'Outro', kind: 'outro', start: 64, end: 96, free: false }
  ]
}

/** Full coverage from 0 to `end`, no gap, no overlap, each section at least one bar long. */
function expectValid(sections: Section[], grid: BeatGrid = GRID, end = 96): void {
  expect(sections[0].start).toBe(0)
  expect(sections[sections.length - 1].end).toBe(end)
  sections.forEach((s, i) => {
    if (i > 0) expect(s.start).toBe(sections[i - 1].end)
    expect(s.end - s.start).toBeGreaterThanOrEqual(beatsPerBarAt(grid, s.start))
  })
  expect(new Set(sections.map((s) => s.id)).size).toBe(sections.length)
}

const spans = (sections: Section[]): [string, number, number][] =>
  sections.map((s) => [s.kind, s.start, s.end])

describe('insertSection', () => {
  it('a section cut in two keeps its shot before, and holds its last framing after', () => {
    const pose = (x: number): CameraPose => ({ position: { x, y: 2, z: 9 }, target: { x: 0, y: 1, z: 0 } })
    const sections = base()
    sections[0].shot = { from: pose(1), to: pose(2) }
    const out = insertSection(sections, 8, 24, 'pont', 'Pont', GRID)
    expect(out.map((s) => s.shot)).toEqual([{ from: pose(1), to: pose(2) }, undefined, { from: pose(2) }, undefined, undefined])
  })

  it('in the middle of a section: the section is cut in two around the new one', () => {
    const out = insertSection(base(), 8, 24, 'pont', 'Pont', GRID)
    expectValid(out)
    expect(spans(out)).toEqual([
      ['couplet', 0, 8], ['pont', 8, 24], ['couplet', 24, 32], ['refrain', 32, 64], ['outro', 64, 96]
    ])
    expect(out[0].id).toBe('A')
    expect(out[2].id).not.toBe('A')
    expect(out[2].name).toBe('Couplet (suite)')
  })

  it('straddling two sections: both neighbours are shortened', () => {
    const out = insertSection(base(), 24, 40, 'pont', 'Pont', GRID)
    expectValid(out)
    expect(spans(out)).toEqual([['couplet', 0, 24], ['pont', 24, 40], ['refrain', 40, 64], ['outro', 64, 96]])
    expect(out[2]).toMatchObject({ id: 'B', free: true })
  })

  it('covering a whole section: that section disappears', () => {
    const exact = insertSection(base(), 32, 64, 'solo', 'Solo', GRID)
    expectValid(exact)
    expect(spans(exact)).toEqual([['couplet', 0, 32], ['solo', 32, 64], ['outro', 64, 96]])
    const wider = insertSection(base(), 28, 68, 'solo', 'Solo', GRID)
    expectValid(wider)
    expect(spans(wider)).toEqual([['couplet', 0, 28], ['solo', 28, 68], ['outro', 68, 96]])
    expect(wider.some((s) => s.id === 'B')).toBe(false)
  })

  it('at the start and at the end of the song', () => {
    const first = insertSection(base(), 0, 16, 'intro', 'Intro', GRID)
    expectValid(first)
    expect(spans(first)[0]).toEqual(['intro', 0, 16])
    expect(spans(first)[1]).toEqual(['couplet', 16, 32])
    const last = insertSection(base(), 80, 96, 'outro', 'Outro 2', GRID)
    expectValid(last)
    expect(spans(last).slice(-2)).toEqual([['outro', 64, 80], ['outro', 80, 96]])
  })

  it('a neighbour left shorter than one bar is absorbed by the new section', () => {
    const left = insertSection(base(), 2, 16, 'intro', 'Intro', GRID)
    expectValid(left)
    expect(spans(left)[0]).toEqual(['intro', 0, 16])
    const right = insertSection(base(), 80, 94, 'outro', 'Fin', GRID)
    expectValid(right)
    expect(spans(right).slice(-1)).toEqual([['outro', 80, 96]])
  })

  it('measures bars with the grid meter (3/4)', () => {
    const grid = setMeterFrom(GRID, 0, 3, 4)
    const sections: Section[] = [{ id: 'A', name: 'Couplet', kind: 'couplet', start: 0, end: 96, free: false }]
    // 2 beats left before the new section: less than a 3/4 bar, absorbed.
    expect(spans(insertSection(sections, 2, 14, 'pont', 'Pont', grid))[0]).toEqual(['pont', 0, 14])
    // 3 beats left: a full bar, kept.
    expect(spans(insertSection(sections, 3, 15, 'pont', 'Pont', grid))[0]).toEqual(['couplet', 0, 3])
  })

  it('the new section is not free, has the given kind and name', () => {
    const out = insertSection(base(), 32, 64, 'breakdown', 'Mon break', GRID)
    expect(out[1]).toMatchObject({ kind: 'breakdown', name: 'Mon break', free: false })
  })

  it('a null name is numbered per kind, as the analysis names sections', () => {
    const second = insertSection(base(), 64, 80, 'refrain', null, GRID)
    expect(second.find((s) => s.start === 64)!.name).toBe('Refrain 2')
    const only = insertSection(base(), 32, 64, 'refrain', null, GRID)
    expect(only.find((s) => s.start === 32)!.name).toBe('Refrain')
    const pont = insertSection(base(), 8, 24, 'pont', null, GRID)
    expect(pont.find((s) => s.start === 8)!.name).toBe('Pont')
  })

  it('renumbers the automatic names of the kind in time order, and keeps the others', () => {
    const sections: Section[] = [
      { id: 'R1', name: 'Refrain 1', kind: 'refrain', start: 0, end: 16, free: false },
      { id: 'C', name: 'Couplet', kind: 'couplet', start: 16, end: 32, free: false },
      { id: 'R2', name: 'Refrain 2', kind: 'refrain', start: 32, end: 48, free: false },
      { id: 'G', name: 'Gros refrain', kind: 'refrain', start: 48, end: 80, free: false },
      { id: 'O', name: 'Outro', kind: 'outro', start: 80, end: 96, free: false }
    ]
    const out = insertSection(sections, 16, 32, 'refrain', null, GRID)
    expect(out.map((s) => s.name)).toEqual(['Refrain 1', 'Refrain 2', 'Refrain 3', 'Gros refrain', 'Outro'])
    expect(out[2].id).toBe('R2')
    expect(sections[2].name).toBe('Refrain 2')
    // A lone « Refrain » becomes « Refrain 1 » when a second one comes.
    expect(insertSection(base(), 64, 80, 'refrain', null, GRID).map((s) => s.name)).toEqual([
      'Couplet', 'Refrain 1', 'Refrain 2', 'Outro'
    ])
  })

  it('clamps to the song and refuses less than one bar', () => {
    const out = insertSection(base(), 88, 120, 'outro', 'Fin', GRID)
    expectValid(out)
    expect(spans(out).slice(-1)).toEqual([['outro', 88, 96]])
    expect(() => insertSection(base(), 94, 110, 'outro', 'Fin', GRID)).toThrow()
    expect(() => insertSection(base(), 8, 10, 'pont', 'Pont', GRID)).toThrow()
  })

  it('does not mutate its input', () => {
    const input = base()
    const before = JSON.stringify(input)
    insertSection(input, 8, 24, 'pont', 'Pont', GRID)
    expect(JSON.stringify(input)).toBe(before)
  })
})
