import { describe, expect, it } from 'vitest'
import { buildKit } from '@core/fixtures/kits'
import type { Member, Project, Section, SectionKind, SectionPlace } from '@core/model/types'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { aimAt, memberTarget } from '@core/autoprog/aim'
import { sectionSpot } from '@core/autoprog/spots'
import { autoPlace, moveAt, placeAt, placesIn, type Move } from '@core/stage/moves'
import { showProject } from '../../helpers/shows'

const member = (id: string, instrument: Member['instrument'], x: number, z: number): Member =>
  ({
    id,
    name: id,
    instrument,
    sings: false,
    second: null,
    rotationY: 0,
    position: { x, y: 0, z },
    look: {}
  }) as unknown as Member

/** Sections of 8 s (16 beats at 120 BPM), with who goes where. */
function show(
  parts: [SectionKind, Record<string, SectionPlace>?][],
  level: 'debutant' | 'pro' = 'pro'
): Project {
  const p = showProject({ durationSec: parts.length * 8 })
  const kit = buildKit(level, p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  p.members = [
    member('Chant', 'chant', 0, -1.5),
    member('Guitare', 'guitare', -2.6, -2.4),
    member('Basse', 'basse', 2.6, -2.4),
    member('Batterie', 'batterie', 0, -4.8)
  ]
  p.song!.sections = parts.map(([kind, moves], i): Section => ({
    id: `S${i}`,
    name: kind,
    kind,
    start: i * 16,
    end: i * 16 + 16,
    free: false,
    ...(moves ? { moves } : {})
  }))
  return p
}
const at = (p: Project, id: string, sec: number): Move | null => moveAt(p, id, sec * 2)

describe('where LightJam sends the musicians', () => {
  it('the soloist comes to the front, then goes back to their place', () => {
    const p = show([['couplet'], ['solo'], ['refrain']])
    expect(at(p, 'Guitare', 7.9)).toBeNull()
    const there = at(p, 'Guitare', 15)!
    expect(there).toMatchObject({ away: 1, moving: 0, yaw: 0, hidden: false })
    expect(there.z).toBeGreaterThan(-1)
    expect(there.z).toBeLessThan(0)
    // Half way back, then home.
    expect(at(p, 'Guitare', 16.8)!.moving).toBe(1)
    expect(at(p, 'Guitare', 20)).toBeNull()
    for (const id of ['Chant', 'Basse', 'Batterie']) expect(at(p, id, 15), id).toBeNull()
  })

  it('nobody in an intro, unless the user put the spots on someone', () => {
    const p = show([['intro'], ['couplet']])
    const [intro] = p.song!.sections
    expect(p.members.map((m) => autoPlace(p, intro, m))).toEqual(Array(4).fill('place'))
    intro.spot = 'Basse'
    expect(autoPlace(p, intro, p.members[2])).toBe('devant')
  })

  it('stays put: a drummer, a short part, a stage whose lights cannot follow', () => {
    const p = show([['solo']])
    const [solo] = p.song!.sections
    const guitar = p.members[1]
    expect(autoPlace(p, solo, guitar)).toBe('devant')
    expect(autoPlace(p, { ...solo, end: 8 }, guitar)).toBe('place')
    expect(autoPlace(p, { ...solo, spot: 'Batterie' }, p.members[3])).toBe('place')
    expect(autoPlace(p, { ...solo, spot: 'personne' }, guitar)).toBe('place')
    expect(autoPlace(show([['solo']], 'debutant'), solo, guitar)).toBe('place')
  })

  it('keeps clear of the others and of the flames', () => {
    const p = show([['solo']])
    p.members[1].position = { x: 0.2, y: 0, z: -3 }
    p.members[0].position.z = -0.8
    const { x, z } = at(p, 'Guitare', 7)!
    expect(Math.hypot(x, z + 0.6)).toBeGreaterThan(0.9)
    const fires = p.fixtures.filter((f) => f.typeId === 'flammes')
    expect(fires.length).toBeGreaterThan(0)
    for (const f of fires)
      expect(Math.hypot(f.position.x - x, f.position.z - z)).toBeGreaterThan(0.99)
  })
})

describe('what the user chooses', () => {
  it('a point of the stage, and « Sa place » against the proposal', () => {
    const p = show([
      ['couplet', { Basse: { x: 1, z: -1 } }],
      ['solo', { Guitare: 'place' }]
    ])
    expect(at(p, 'Basse', 6)).toMatchObject({ x: 1, z: -1, away: 1 })
    expect(at(p, 'Guitare', 15)).toBeNull()
  })

  it('off the stage from the start, they come in when their part starts', () => {
    const p = show([['intro', { Basse: 'dehors' }], ['couplet'], ['outro', { Basse: 'dehors' }]])
    const out = at(p, 'Basse', 0)!
    expect(out).toMatchObject({ hidden: true, moving: 0 })
    expect(out.x).toBeGreaterThan(p.stage.width / 2)
    const coming = at(p, 'Basse', 9)!
    expect(coming).toMatchObject({ hidden: false, moving: 1 })
    expect(Math.sin(coming.yaw)).toBeLessThan(0)
    expect(at(p, 'Basse', 15)).toBeNull()
    expect(at(p, 'Basse', 23)!.hidden).toBe(true)
  })

  it('nobody jumps, whatever the parts, even too short ones', () => {
    const p = show([
      ['intro', { Batterie: 'dehors', Chant: 'dehors' }],
      ['couplet', { Batterie: 'devant' }],
      ['refrain', { Chant: 'devant', Basse: { x: -4, z: -5 } }],
      ['solo', { Batterie: 'dehors' }]
    ])
    p.song!.sections[2].end = 34
    p.song!.sections[3].start = 34
    for (const m of p.members) {
      let before: Move | null = null
      for (let t = 0; t < 32; t += 1 / 60) {
        const now = at(p, m.id, t)
        const a = before ?? m.position
        const b = now ?? m.position
        if (t > 0) expect(Math.hypot(a.x - b.x, a.z - b.z), `${m.id} ${t}`).toBeLessThan(0.11)
        before = now
      }
    }
  })

  it('goes round the drums, and round their own microphone stand', () => {
    const p = show([['couplet', { Batterie: 'devant', Chant: 'devant' }]])
    for (let t = 0; t < 8; t += 0.02) {
      const chant = at(p, 'Chant', t)
      if (chant) expect(Math.hypot(chant.x, chant.z + 1.08), `${t}`).toBeGreaterThan(0.25)
      const drums = at(p, 'Batterie', t)
      if (drums) expect(Math.abs(drums.x) < 0.5 && drums.z > -4.5 && drums.z < -3.7).toBe(false)
    }
  })

  it('a point of the plan beyond the sides is out of the stage', () => {
    const { stage } = show([['couplet']])
    expect(placeAt(stage.width / 2 + 1, -2, stage)).toBe('dehors')
    expect(placeAt(1.02, 3, stage)).toEqual({ x: 1, z: 0 })
  })

  it('tells where everyone stands in a part', () => {
    const p = show([['couplet'], ['solo']])
    const [verse, solo] = p.song!.sections
    expect(placesIn(p, verse).get('Guitare')).toEqual({ x: -2.6, z: -2.4, place: 'place' })
    expect(placesIn(p, solo).get('Guitare')).toMatchObject({ place: 'devant' })
    expect(placesIn(p, solo).get('Guitare')!.z).toBeGreaterThan(-1)
  })
})

describe('the light', () => {
  it('a spot follows whoever it is on, all the way', () => {
    const p = show([['solo'], ['couplet']])
    const spot = p.fixtures.find((f) => f.typeId === 'lyre-spot')!
    p.program.tracks = [
      {
        id: 't',
        target: { kind: 'fixture', id: spot.id },
        expanded: false,
        lanes: [
          {
            param: 'movement',
            keyframes: [],
            clips: [
              { id: 'c', effectId: 'viser', start: 0, length: 32, params: { membre: 'Guitare' } }
            ]
          }
        ]
      }
    ]
    for (const sec of [0.8, 6, 8.5]) {
      const there = at(p, 'Guitare', sec)!
      const { pan, tilt } = aimAt(spot, memberTarget(p.members[1], there))
      const state = evaluateFixtureState(p, spot.id, sec * 2)
      expect([state.pan, state.tilt]).toEqual([expect.closeTo(pan), expect.closeTo(tilt)])
    }
  })

  it('no spot on someone who is off the stage', () => {
    const p = show([['couplet', { Chant: 'dehors' }], ['couplet']])
    expect(p.song!.sections.map((s) => sectionSpot(s, p.members)?.id)).toEqual([undefined, 'Chant'])
  })
})
