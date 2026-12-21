import { describe, expect, it } from 'vitest'
import { evaluateFixtureState } from '@core/effects/evaluate'
import { EFFECTS } from '@core/effects/registry'
import { buildKit } from '@core/fixtures/kits'
import { constantGrid, setMeterFrom } from '@core/time/beatGrid'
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

describe('keyframe interpolation and precedence', () => {
  it('interpolates colors and pan/tilt, with ease on non-numbers', () => {
    const p = makeProject()
    const f = p.fixtures[0].id
    const red = { r: 1, g: 0, b: 0 }
    const blue = { r: 0, g: 0, b: 1 }
    p.program.tracks = [track('fixture', f, [
      lane('color', [], [kf(0, red), kf(4, blue)]),
      lane('movement', [], [kf(0, { pan: 0, tilt: -90 }), kf(4, { pan: 40, tilt: 0 })])
    ])]
    let s = evaluateFixtureState(p, f, 2)
    expect(s.color).toEqual({ r: 0.5, g: 0, b: 0.5 })
    expect(s.pan).toBeCloseTo(20)
    expect(s.tilt).toBeCloseTo(-45)
    p.program.tracks = [track('fixture', f, [
      lane('color', [], [kf(0, red, 'ease'), kf(4, blue)]),
      lane('movement', [], [kf(0, { pan: 0, tilt: -90 }, 'ease'), kf(4, { pan: 40, tilt: 0 })])
    ])]
    s = evaluateFixtureState(p, f, 1) // smoothstep(0.25) = 0.15625
    expect(s.color.r).toBeCloseTo(1 - 0.15625)
    expect(s.color.b).toBeCloseTo(0.15625)
    expect(s.pan).toBeCloseTo(40 * 0.15625)
    expect(s.tilt).toBeCloseTo(-90 + 90 * 0.15625)
  })

  it('resolves each parameter independently between fixture and group', () => {
    const p = makeProject()
    const g = p.groups[0]
    const f = g.fixtureIds[0]
    const green = { r: 0, g: 1, b: 0 }
    p.program.tracks = [
      track('group', g.id, [
        lane('intensity', [clip('niveau', 0, 8, { level: 0.5 })]),
        lane('color', [clip('couleur-fixe', 0, 8, { color: green })])
      ]),
      track('fixture', f, [lane('intensity', [clip('niveau', 0, 8, { level: 0.9 })])])
    ]
    const s = evaluateFixtureState(p, f, 1)
    expect(s.intensity).toBeCloseTo(0.9)
    expect(s.color).toEqual(green)
  })

  it('falls through to the group before the fixture keyframes start', () => {
    const p = makeProject()
    const g = p.groups[0]
    const f = g.fixtureIds[0]
    p.program.tracks = [
      track('group', g.id, [lane('intensity', [clip('niveau', 0, 16, { level: 0.4 })])]),
      track('fixture', f, [lane('intensity', [], [kf(8, 1)])])
    ]
    expect(evaluateFixtureState(p, f, 2).intensity).toBeCloseTo(0.4)
    expect(evaluateFixtureState(p, f, 9).intensity).toBe(1)
  })
})

describe('EFFECTS', () => {
  function ev(id: EffectId, over: Partial<Parameters<typeof EFFECTS.niveau.evaluate>[0]> = {}) {
    const def = EFFECTS[id]
    return def.evaluate({
      t: 0, length: 8, gridLength: over.length ?? 8, beatsPerBar: 4, index: 0, count: 4, kicksInClip: [],
      ...over, params: { ...def.defaults, ...(over.params ?? {}) }
    })
  }

  it('has a usable, NaN-free definition for every effect with defaults', () => {
    for (const [id, def] of Object.entries(EFFECTS)) {
      expect(def.id).toBe(id)
      for (const t of [0, 0.5, 3.3, 7.9]) {
        const v = ev(id as EffectId, { t, index: 1 })
        const nums = typeof v === 'number' ? [v] : Object.values(v)
        for (const x of nums) expect(Number.isFinite(x)).toBe(true)
      }
    }
  })

  it('montee ramps linearly over the clip', () => {
    expect(ev('montee', { t: 0 })).toBeCloseTo(0)
    expect(ev('montee', { t: 4, params: { from: 0.2, to: 1 } })).toBeCloseTo(0.6)
    expect(ev('montee', { t: 8 })).toBeCloseTo(1)
  })

  it('pulsation-temps peaks on each beat and decays toward 1 - depth', () => {
    expect(ev('pulsation-temps', { t: 0, params: { depth: 0.6 } })).toBeCloseTo(1)
    expect(ev('pulsation-temps', { t: 2, params: { depth: 0.6 } })).toBeCloseTo(1)
    const late = ev('pulsation-temps', { t: 2.99, params: { depth: 0.6 } }) as number
    expect(late).toBeGreaterThan(0.4)
    expect(late).toBeLessThan(0.5)
  })

  it('flash is 1 at the start and 0 after one beat', () => {
    expect(ev('flash', { t: 0 })).toBe(1)
    expect(ev('flash', { t: 0.5 })).toBeCloseTo(0.5)
    expect(ev('flash', { t: 1 })).toBe(0)
    expect(ev('flash', { t: 3 })).toBe(0)
  })

  it('a flash shorter than a beat decays over its own length', () => {
    expect(ev('flash', { t: 0, length: 0.25 })).toBe(1)
    expect(ev('flash', { t: 1 / 8, length: 0.25 })).toBeCloseTo(0.5)
    expect(ev('flash', { t: 0.25, length: 0.25 })).toBe(0)
  })

  it('a flash of 2 beats still decays over one beat', () => {
    expect(ev('flash', { t: 0.5, length: 2 })).toBeCloseTo(0.5)
    expect(ev('flash', { t: 1, length: 2 })).toBe(0)
  })

  it('a flash of at least 1 grid beat decays over 1 felt beat, whatever its felt length (M2)', () => {
    // Half-time: 1 grid beat is 0.5 felt beat; the flash still decays over 1 felt beat.
    expect(ev('flash', { t: 0.25, length: 0.5, gridLength: 1 })).toBeCloseTo(0.75)
    expect(ev('flash', { t: 0.49, length: 0.5, gridLength: 1 })).toBeCloseTo(0.51)
    // Shorter than 1 grid beat: decays over its own felt length.
    expect(ev('flash', { t: 0.125, length: 0.25, gridLength: 0.5 })).toBeCloseTo(0.5)
  })

  it('a flash of zero length stays at 1', () => {
    expect(ev('flash', { t: 0, length: 0 })).toBe(1)
  })

  it('cercle follows a circle with a per-index phase shift', () => {
    const a = ev('cercle', { t: 0, params: { amplitude: 20, barsPerTurn: 1, spread: 0.25 } }) as { pan: number; tilt: number }
    expect(a.pan).toBeCloseTo(20)
    expect(a.tilt).toBeCloseTo(0)
    const q = ev('cercle', { t: 1, params: { amplitude: 20, barsPerTurn: 1, spread: 0.25 } }) as { pan: number; tilt: number }
    expect(q.pan).toBeCloseTo(0)
    expect(q.tilt).toBeCloseTo(20)
    const shifted = ev('cercle', { t: 0, index: 1, params: { amplitude: 20, spread: 0.25 } }) as { pan: number; tilt: number }
    expect(shifted.pan).toBeCloseTo(0)
    expect(shifted.tilt).toBeCloseTo(20)
  })

  it('croises alternates sign by index parity and flips every `bars` bars', () => {
    const p = { amplitude: 25, bars: 1 }
    expect(ev('croises', { t: 0, index: 0, params: p })).toEqual({ pan: 25, tilt: 0 })
    expect(ev('croises', { t: 0, index: 1, params: p })).toEqual({ pan: -25, tilt: 0 })
    expect(ev('croises', { t: 3.9, index: 0, params: p })).toEqual({ pan: 25, tilt: 0 })
    expect(ev('croises', { t: 4, index: 0, params: p })).toEqual({ pan: -25, tilt: 0 })
  })

  it('balayage is a sinusoidal pan over barsPerSweep bars', () => {
    const p = { amplitude: 30, barsPerSweep: 1 }
    expect((ev('balayage', { t: 0, params: p }) as { pan: number }).pan).toBeCloseTo(0)
    expect((ev('balayage', { t: 1, params: p }) as { pan: number }).pan).toBeCloseTo(30)
    expect((ev('balayage', { t: 3, params: p }) as { pan: number }).pan).toBeCloseTo(-30)
    expect((ev('balayage', { t: 4, params: p }) as { pan: number }).pan).toBeCloseTo(0)
  })

  it('takes beatsPerBar from the song meter at the clip start (3/4)', () => {
    const p = makeProject()
    const f = p.fixtures[0].id
    p.song = {
      kind: 'compo', title: 's', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: 30,
      grid: setMeterFrom(constantGrid(120, 30), 0, 3, 4),
      sections: [], energyPerBeat: [], kicks: [], mode: 'majeur'
    }
    p.program.tracks = [track('fixture', f, [lane('movement', [clip('croises', 0, 16, { bars: 1, amplitude: 25 })])])]
    const aim = p.fixtures[0].aim
    expect(evaluateFixtureState(p, f, 2.9).pan).toBeCloseTo(aim.pan + 25)
    expect(evaluateFixtureState(p, f, 3).pan).toBeCloseTo(aim.pan - 25)
  })
})

describe('unknown ids (final review I5)', () => {
  it('skips a clip with an unknown effect instead of throwing', () => {
    const p = makeProject()
    const f = p.fixtures[0].id
    p.program.tracks = [
      track('fixture', f, [
        lane('intensity', [clip('niveau', 0, 8, { level: 0.4 }), clip('inconnu' as EffectId, 0, 8)])
      ])
    ]
    expect(() => evaluateFixtureState(p, f, 2)).not.toThrow()
    expect(evaluateFixtureState(p, f, 2).intensity).toBeCloseTo(0.4)
  })

  it('skips a fixture with an unknown type instead of throwing', () => {
    const p = makeProject()
    const f = p.fixtures[0]
    f.typeId = 'laser' as never
    p.program.tracks = [track('fixture', f.id, [lane('intensity', [clip('niveau', 0, 8, { level: 1 })])])]
    expect(() => evaluateFixtureState(p, f.id, 2)).not.toThrow()
    expect(evaluateFixtureState(p, f.id, 2).intensity).toBe(0)
  })
})

describe('felt tempo', () => {
  function felt(): { p: Project; f: string } {
    const p = makeProject()
    const f = p.fixtures[0].id
    p.song = {
      kind: 'compo', title: 's', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: 60,
      grid: { ...constantGrid(120, 60), tempoMarkers: [{ id: 'h', atBeat: 8, ratio: 0.5, kind: 'feel' }] },
      sections: [], energyPerBeat: [], kicks: [], mode: 'majeur'
    } as never
    return { p, f }
  }

  it('pulsation-temps in a half-time section pulses once every 2 grid beats', () => {
    const { p, f } = felt()
    p.program.tracks = [track('fixture', f, [lane('intensity', [clip('pulsation-temps', 8, 16, { depth: 0.6 })])])]
    const at = (b: number): number => evaluateFixtureState(p, f, b).intensity
    expect(at(8)).toBeCloseTo(1)
    expect(at(10)).toBeCloseTo(1)
    expect(at(12)).toBeCloseTo(1)
    expect(at(9.99)).toBeLessThan(0.5)
    expect(at(9)).toBeLessThan(at(8.5)) // decaying across the second grid beat, no pulse on it
  })

  it('a 1-grid-beat flash in a half-time section decays over 1 felt beat, as before (M2)', () => {
    const { p, f } = felt()
    p.program.tracks = [track('fixture', f, [lane('intensity', [clip('flash', 8, 1)])])]
    const at = (b: number): number => evaluateFixtureState(p, f, b).intensity
    // 1 grid beat = 0.5 felt beat: half of the decay is left when the clip ends.
    expect(at(8)).toBeCloseTo(1)
    expect(at(8.5)).toBeCloseTo(0.75)
    expect(at(8.99)).toBeCloseTo(0.505)
    expect(at(9)).toBe(0)
  })

  it('a flash shorter than 1 grid beat in a half-time section decays over its own felt length (M2)', () => {
    const { p, f } = felt()
    p.program.tracks = [track('fixture', f, [lane('intensity', [clip('flash', 8, 0.5)])])]
    const at = (b: number): number => evaluateFixtureState(p, f, b).intensity
    expect(at(8)).toBeCloseTo(1)
    expect(at(8.25)).toBeCloseTo(0.5)
  })

  it('a flash in normal time: 1 beat decays over it, ½ beat over its own length, 4 beats over one (M2)', () => {
    const p = makeProject()
    const f = p.fixtures[0].id
    p.song = {
      kind: 'compo', title: 's', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: 60,
      grid: constantGrid(120, 60), sections: [], energyPerBeat: [], kicks: [], mode: 'majeur'
    } as never
    const at = (length: number, b: number): number => {
      p.program.tracks = [track('fixture', f, [lane('intensity', [clip('flash', 4, length)])])]
      return evaluateFixtureState(p, f, b).intensity
    }
    expect(at(1, 4.5)).toBeCloseTo(0.5)
    expect(at(0.5, 4.25)).toBeCloseTo(0.5)
    expect(at(4, 4.5)).toBeCloseTo(0.5)
    expect(at(4, 5.5)).toBe(0)
  })

  it('a non rhythmic effect keeps the grid beat', () => {
    const { p, f } = felt()
    p.program.tracks = [track('fixture', f, [lane('intensity', [clip('montee', 8, 8, { from: 0, to: 1 })])])]
    expect(evaluateFixtureState(p, f, 12).intensity).toBeCloseTo(0.5)
  })
})

describe('tir (special effects)', () => {
  /** `n` flame units in group `G`; the first one also has its own track `own`. */
  function pyro(n: number): { p: Project; ids: string[] } {
    const p = createEmptyProject('t')
    p.fixtures = Array.from({ length: n }, (_, i) => ({
      id: `P${i}`, typeId: 'flammes' as const, name: `Flammes ${i}`, role: 'pyro' as const,
      position: { x: i, y: 0.2, z: 0.3 }, aim: { pan: 0, tilt: 90 }, mount: 'sol' as const,
      dmx: { universe: 1, address: 1 + 2 * i, modeId: '2ch' }
    }))
    p.groups = [{ id: 'G', name: 'Flammes', fixtureIds: p.fixtures.map((f) => f.id) }]
    return { p, ids: p.fixtures.map((f) => f.id) }
  }

  it('is in the registry, on the « Tir » lane, with its settings', () => {
    expect(EFFECTS.tir).toMatchObject({ id: 'tir', label: 'Tir', param: 'tir' })
    expect(EFFECTS.tir.defaults).toEqual({ hauteur: 3, couleurs: 'morceau', mode: 'ensemble' })
  })

  it('« Ensemble »: 1 inside the clip, 0 outside', () => {
    const { p, ids } = pyro(1)
    p.program.tracks = [track('fixture', ids[0], [lane('tir', [clip('tir', 4, 4, { mode: 'ensemble' })])])]
    expect(evaluateFixtureState(p, ids[0], 3.9).tir).toBe(0)
    expect(evaluateFixtureState(p, ids[0], 4).tir).toBe(1)
    expect(evaluateFixtureState(p, ids[0], 7.9).tir).toBe(1)
    expect(evaluateFixtureState(p, ids[0], 8).tir).toBe(0)
  })

  it('« En alternance » on a group of 3: fixture 1 fires on [1, 1.5) and [4, 4.5) felt beats from the clip start', () => {
    const { p, ids } = pyro(3)
    p.program.tracks = [track('group', 'G', [lane('tir', [clip('tir', 2, 8, { mode: 'alternance' })])])]
    const at = (id: string, t: number): number => evaluateFixtureState(p, id, 2 + t).tir
    expect(at(ids[1], 0)).toBe(0)
    expect(at(ids[1], 0.5)).toBe(0)
    expect(at(ids[1], 1)).toBe(1)
    expect(at(ids[1], 1.4)).toBe(1)
    expect(at(ids[1], 1.5)).toBe(0)
    expect(at(ids[1], 2.2)).toBe(0)
    expect(at(ids[1], 4.2)).toBe(1)
    expect(at(ids[1], 4.6)).toBe(0)
    expect(at(ids[0], 0.2)).toBe(1)
    expect(at(ids[2], 2.2)).toBe(1)
  })

  it('the other fixtures read 0 and a pyro fixture keeps no light', () => {
    const p = makeProject()
    expect(evaluateFixtureState(p, p.fixtures[0].id, 1).tir).toBe(0)
    const { p: q, ids } = pyro(1)
    q.program.tracks = [track('fixture', ids[0], [lane('tir', [clip('tir', 0, 4)])])]
    expect(evaluateFixtureState(q, ids[0], 1)).toMatchObject({ tir: 1, intensity: 0 })
  })
})
