import { describe, expect, it } from 'vitest'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { EFFECTS } from '@core/effects/registry'
import { buildKit } from '@core/fixtures/kits'
import { createEmptyProject } from '@core/model/defaults'
import type { Clip, EffectId, Keyframe, Lane, ParamId, Project, Track } from '@core/model/types'

function makeProject(): Project {
  const p = createEmptyProject('t')
  const kit = buildKit('debutant', p.stage)
  p.fixtures = kit.fixtures
  p.groups = kit.groups
  return p
}

let n = 0
function clip(effectId: EffectId, start: number, length: number, params: Clip['params'] = {}): Clip {
  return { id: `c${n++}`, effectId, start, length, params }
}
function lane(param: ParamId, clips: Clip[] = [], keyframes: Keyframe[] = []): Lane {
  return { param, clips, keyframes }
}
function track(kind: 'fixture' | 'group', id: string, lanes: Lane[]): Track {
  return { id: `t${n++}`, target: { kind, id }, lanes, expanded: true }
}
function kf(beat: number, value: Keyframe['value'], curve: Keyframe['curve'] = 'linear'): Keyframe {
  return { id: `k${n++}`, beat, value, curve }
}

describe('evaluateFixtureState', () => {
  it('lets a fixture clip override its group clip', () => {
    const p = makeProject()
    const group = p.groups[0]
    expect(group.fixtureIds).toHaveLength(4)
    const [f0, f1, f2] = group.fixtureIds
    p.program.tracks = [
      track('group', group.id, [lane('intensity', [clip('niveau', 0, 16, { level: 0.8 })])]),
      track('fixture', f2, [lane('intensity', [clip('niveau', 4, 4, { level: 0.2 })])])
    ]
    expect(evaluateFixtureState(p, f2, 5).intensity).toBeCloseTo(0.2)
    expect(evaluateFixtureState(p, f2, 9).intensity).toBeCloseTo(0.8)
    expect(evaluateFixtureState(p, f1, 5).intensity).toBeCloseTo(0.8)
    expect(evaluateFixtureState(p, f0, 16).intensity).toBe(0)
  })

  it('interpolates keyframes and holds the last value', () => {
    const p = makeProject()
    const f = p.fixtures[0].id
    p.program.tracks = [track('fixture', f, [lane('intensity', [], [kf(0, 0), kf(4, 1)])])]
    expect(evaluateFixtureState(p, f, 2).intensity).toBeCloseTo(0.5)
    expect(evaluateFixtureState(p, f, 10).intensity).toBe(1)
    p.program.tracks = [track('fixture', f, [lane('intensity', [], [kf(0, 0, 'step'), kf(4, 1)])])]
    expect(evaluateFixtureState(p, f, 3.9).intensity).toBe(0)
    p.program.tracks = [track('fixture', f, [lane('intensity', [], [kf(0, 0, 'ease'), kf(4, 1)])])]
    expect(evaluateFixtureState(p, f, 1).intensity).toBeCloseTo(0.15625)
  })

  it('prefers a clip over keyframes and ignores beats before the first keyframe', () => {
    const p = makeProject()
    const f = p.fixtures[0].id
    p.program.tracks = [
      track('fixture', f, [lane('intensity', [clip('niveau', 0, 2, { level: 0.3 })], [kf(1, 1), kf(3, 1)])])
    ]
    expect(evaluateFixtureState(p, f, 1.5).intensity).toBeCloseTo(0.3)
    expect(evaluateFixtureState(p, f, 2.5).intensity).toBe(1)
    p.program.tracks = [track('fixture', f, [lane('intensity', [], [kf(4, 1)])])]
    expect(evaluateFixtureState(p, f, 2).intensity).toBe(0)
  })

  it('runs a chaser across the targeted group', () => {
    const p = makeProject()
    const group = p.groups[0]
    p.program.tracks = [track('group', group.id, [lane('intensity', [clip('chenillard', 0, 16, { beatsPerStep: 1 })])])]
    const vals = group.fixtureIds.map((id) => evaluateFixtureState(p, id, 2.5).intensity)
    expect(vals).toEqual([0, 0, 1, 0])
    p.program.tracks = [
      track('group', group.id, [lane('intensity', [clip('chenillard', 0, 16, { beatsPerStep: 1, direction: 'd-g' })])])
    ]
    expect(group.fixtureIds.map((id) => evaluateFixtureState(p, id, 2.5).intensity)).toEqual([0, 1, 0, 0])
  })

  it('strobes after each kick', () => {
    const p = makeProject()
    const f = p.fixtures[0].id
    const base = makeProject()
    p.song = {
      kind: 'compo', title: 's', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: 10,
      grid: { beatTimes: Array.from({ length: 21 }, (_, i) => i * 0.5), meters: [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }], tempoMarkers: [] },
      sections: [], energyPerBeat: [], kicks: [3], mode: 'majeur'
    }
    expect(base.song).toBeNull()
    p.program.tracks = [track('fixture', f, [lane('strobe', [clip('strobe-kicks', 0, 8)])])]
    expect(evaluateFixtureState(p, f, 3.05).strobeHz).toBe(15)
    expect(evaluateFixtureState(p, f, 3.5).strobeHz).toBe(0)
    expect(evaluateFixtureState(p, f, 2.9).strobeHz).toBe(0)
    // no song: no kicks, no throw
    p.song = null
    expect(evaluateFixtureState(p, f, 3.05).strobeHz).toBe(0)
  })

  it('returns defaults for a fixture without track', () => {
    const p = makeProject()
    const f = p.fixtures[0]
    const s = evaluateFixtureState(p, f.id, 5)
    expect(s.intensity).toBe(0)
    expect(s.color).toEqual({ r: 1, g: 1, b: 1 })
    expect(s.colorTemp).toBeNull()
    expect(s.pan).toBe(f.aim.pan)
    expect(s.tilt).toBe(f.aim.tilt)
    expect(s.zoom).toBe(25)
    expect(s.strobeHz).toBe(0)
  })

  it('fades a color over the clip', () => {
    const p = makeProject()
    const f = p.fixtures[0].id
    p.program.tracks = [
      track('fixture', f, [
        lane('color', [clip('fondu-couleur', 0, 8, { from: { r: 1, g: 0, b: 0 }, to: { r: 0, g: 0, b: 1 } })])
      ])
    ]
    const c = evaluateFixtureState(p, f, 4).color
    expect(c.r).toBeCloseTo(0.5)
    expect(c.b).toBeCloseTo(0.5)
  })

  it('adds movement offsets to the rest aim, but keyframes are absolute', () => {
    const p = makeProject()
    const fx = p.fixtures[0]
    p.program.tracks = [track('fixture', fx.id, [lane('movement', [clip('position-fixe', 0, 8, { pan: 10, tilt: -5 })])])]
    let s = evaluateFixtureState(p, fx.id, 1)
    expect(s.pan).toBe(fx.aim.pan + 10)
    expect(s.tilt).toBe(fx.aim.tilt - 5)
    p.program.tracks = [track('fixture', fx.id, [lane('movement', [], [kf(0, { pan: 20, tilt: 30 })])])]
    s = evaluateFixtureState(p, fx.id, 1)
    expect(s.pan).toBe(20)
    expect(s.tilt).toBe(30)
  })

  it('lets the last group track win and the last clip in a lane win', () => {
    const p = makeProject()
    const f = p.fixtures[0].id
    const g = p.groups[0]
    const other = { id: 'g2', name: 'g2', fixtureIds: [f] }
    p.groups.push(other)
    p.program.tracks = [
      track('group', g.id, [lane('intensity', [clip('niveau', 0, 8, { level: 0.1 })])]),
      track('group', other.id, [lane('intensity', [clip('niveau', 0, 8, { level: 0.9 })])])
    ]
    expect(evaluateFixtureState(p, f, 1).intensity).toBeCloseTo(0.9)
    p.program.tracks = [
      track('fixture', f, [lane('intensity', [clip('niveau', 0, 8, { level: 0.1 }), clip('niveau', 0, 8, { level: 0.6 })])])
    ]
    expect(evaluateFixtureState(p, f, 1).intensity).toBeCloseTo(0.6)
  })

  it('ignores unknown targets and unknown fixtures', () => {
    const p = makeProject()
    p.program.tracks = [track('group', 'nope', [lane('intensity', [clip('niveau', 0, 8)])]), track('fixture', 'nope', [])]
    expect(evaluateFixtureState(p, p.fixtures[0].id, 1).intensity).toBe(0)
    expect(() => evaluateFixtureState(p, 'missing', 1)).not.toThrow()
  })
})

describe('EFFECTS', () => {
  it('has a usable definition for every effect with defaults', () => {
    for (const [id, def] of Object.entries(EFFECTS)) {
      expect(def.id).toBe(id)
      const v = def.evaluate({ t: 1, length: 8, beatsPerBar: 4, index: 1, count: 4, kicksInClip: [], params: { ...def.defaults } })
      expect(v).toBeDefined()
    }
  })
})
