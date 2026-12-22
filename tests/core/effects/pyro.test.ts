import { describe, expect, it } from 'vitest'
import { isPyro, pyroClipSettings, PYRO_TAIL_SEC, pyroShotsAfter, pyroShotsAt, type PyroShot } from '@core/effects/pyro'
import { createEmptyProject } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { Clip, Fixture, FixtureTypeId, Project, Song, TempoMarker } from '@core/model/types'

function song(markers: TempoMarker[] = []): Song {
  return {
    kind: 'compo', title: 's', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: 60,
    grid: { ...constantGrid(120, 60), tempoMarkers: markers },
    sections: [], energyPerBeat: [], kicks: [], mode: 'majeur',
    genre: 'rock', mainColor: { r: 1, g: 0, b: 0 }, mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
}

function fixture(id: string, typeId: FixtureTypeId, x = 0): Fixture {
  return {
    id, typeId, name: id, role: 'pyro', position: { x, y: 0.2, z: 0.3 }, aim: { pan: 0, tilt: 90 },
    mount: 'sol', dmx: { universe: 1, address: 1, modeId: '1ch' }
  }
}

function tir(id: string, start: number, length: number, params: Clip['params'] = {}): Clip {
  return { id, effectId: 'tir', start, length, params }
}

/** One pyro fixture `F` with its own track holding `clips` on a `tir` lane. */
function single(typeId: FixtureTypeId, clips: Clip[], markers: TempoMarker[] = []): Project {
  const p = createEmptyProject('t')
  p.song = song(markers)
  p.fixtures = [fixture('F', typeId)]
  p.program.tracks = [
    { id: 'T', target: { kind: 'fixture', id: 'F' }, expanded: true, lanes: [{ param: 'tir', clips, keyframes: [] }] }
  ]
  return p
}

/** `n` pyro fixtures `F0…` in group `G`, whose track holds `clips`. */
function grouped(typeId: FixtureTypeId, n: number, clips: Clip[], markers: TempoMarker[] = []): Project {
  const p = createEmptyProject('t')
  p.song = song(markers)
  p.fixtures = Array.from({ length: n }, (_, i) => fixture(`F${i}`, typeId, i))
  p.groups = [{ id: 'G', name: 'G', fixtureIds: p.fixtures.map((f) => f.id) }]
  p.program.tracks = [
    { id: 'T', target: { kind: 'group', id: 'G' }, expanded: true, lanes: [{ param: 'tir', clips, keyframes: [] }] }
  ]
  return p
}

const shots = (p: Project, id: string, beat: number): PyroShot[] => pyroShotsAt(p, id, beat, [])

describe('isPyro / PYRO_TAIL_SEC', () => {
  it('knows the four special effects', () => {
    expect((['flammes', 'etincelles', 'co2', 'confettis'] as FixtureTypeId[]).every(isPyro)).toBe(true)
    expect(isPyro('par-led')).toBe(false)
    expect(isPyro('blinder')).toBe(false)
    expect(PYRO_TAIL_SEC).toEqual({ flammes: 0.2, etincelles: 1.5, co2: 2, confettis: 8 })
  })
})

describe('pyroShotsAt', () => {
  it('CO₂ from beat 8 to 10 at 120 bpm: firing, then its 2 s tail, then nothing', () => {
    const p = single('co2', [tir('C', 8, 2)])
    expect(shots(p, 'F', 7.9)).toEqual([])
    const at9 = shots(p, 'F', 9)
    expect(at9).toHaveLength(1)
    expect(at9[0].since).toBeCloseTo(0.5)
    expect(at9[0].length).toBeCloseTo(1)
    const at13 = shots(p, 'F', 13) // 2.5 s after the start, 1.5 s after the end
    expect(at13).toHaveLength(1)
    expect(at13[0].since).toBeCloseTo(2.5)
    expect(shots(p, 'F', 15)).toEqual([])
  })

  it('flames stop within 0.2 s of the clip end', () => {
    const p = single('flammes', [tir('C', 8, 2)])
    expect(shots(p, 'F', 10.3)).toHaveLength(1) // 0.15 s after the end
    expect(shots(p, 'F', 10.5)).toEqual([]) // 0.25 s after the end
  })

  it('confettis: one salvo at the clip start, listed for 8 s whatever the clip length', () => {
    const p = single('confettis', [tir('C', 4, 1)])
    expect(shots(p, 'F', 3.9)).toEqual([])
    expect(shots(p, 'F', 4)[0].since).toBeCloseTo(0)
    expect(shots(p, 'F', 6)[0].since).toBeCloseTo(1)
    expect(shots(p, 'F', 12)[0].since).toBeCloseTo(4)
    expect(shots(p, 'F', 19.9)).toHaveLength(1)
    expect(shots(p, 'F', 19.9)[0].since).toBeCloseTo(7.95)
    expect(shots(p, 'F', 20)).toEqual([])
    // A long clip does not lengthen the fall.
    const long = single('confettis', [tir('C', 4, 32)])
    expect(shots(long, 'F', 19.9)).toHaveLength(1)
    expect(shots(long, 'F', 20)).toEqual([])
  })

  it('height comes from `hauteur` (default 3 m); colours from `couleurs` (default morceau)', () => {
    expect(shots(single('flammes', [tir('C', 0, 4, { hauteur: 3.5 })]), 'F', 1)[0].height).toBe(3.5)
    expect(shots(single('flammes', [tir('C', 0, 4)]), 'F', 1)[0].height).toBe(3)
    expect(shots(single('etincelles', [tir('C', 0, 4, { hauteur: 1.5 })]), 'F', 1)[0].height).toBe(1.5)
    expect(shots(single('confettis', [tir('C', 0, 1)]), 'F', 0.5)[0].colors).toBe('morceau')
    expect(shots(single('confettis', [tir('C', 0, 1, { couleurs: 'multi' })]), 'F', 0.5)[0].colors).toBe('multi')
  })

  it('clamps `hauteur` to the range of the kind (flammes 2–4 m, étincelles 1–4 m)', () => {
    const height = (typeId: FixtureTypeId, hauteur: number): number =>
      shots(single(typeId, [tir('C', 0, 4, { hauteur })]), 'F', 1)[0].height
    expect(height('flammes', 1)).toBe(2)
    expect(height('flammes', 1.5)).toBe(2)
    expect(height('flammes', 9)).toBe(4)
    expect(height('etincelles', 0.5)).toBe(1)
    expect(height('etincelles', 1.5)).toBe(1.5)
    expect(height('etincelles', 9)).toBe(4)
  })

  it('confettis « En alternance »: one salvo per cannon, at its first slot, never a second one', () => {
    const p = grouped('confettis', 3, [tir('C', 0, 12, { mode: 'alternance' })])
    expect(shots(p, 'F1', 0.5)).toEqual([])
    const first = shots(p, 'F1', 1.5)
    expect(first).toHaveLength(1)
    expect(first[0].since).toBeCloseTo(0.25)
    expect(first[0].length).toBe(0)
    // Its next slot (felt beat 4) brings no second salvo: still the first one, falling.
    const later = shots(p, 'F1', 4.5)
    expect(later).toHaveLength(1)
    expect(later[0].since).toBeCloseTo(1.75)
    expect(later[0].seed).toBe(first[0].seed)
    expect(shots(p, 'F0', 0.25)).toHaveLength(1)
    expect(shots(p, 'F2', 2.25)[0].since).toBeCloseTo(0.125)
    // 8 s after its salvo the cannon shows nothing, though the clip still has slots for it.
    expect(shots(p, 'F1', 16.9)).toHaveLength(1)
    expect(shots(p, 'F1', 17)).toEqual([])
  })

  it('is deterministic and reuses `out` (same array, cleared first)', () => {
    const p = single('co2', [tir('C', 8, 2)])
    expect(shots(p, 'F', 9)).toEqual(shots(p, 'F', 9))
    const out: PyroShot[] = [{ since: 99, length: 99, height: 99, colors: 'multi', seed: 99 }]
    out.push({ ...out[0] })
    const r = pyroShotsAt(p, 'F', 9, out)
    expect(r).toBe(out)
    expect(out).toHaveLength(1)
    expect(out[0].since).toBeCloseTo(0.5)
    pyroShotsAt(p, 'F', 30, out)
    expect(out).toHaveLength(0)
  })

  it('a group track fires every member, each with its own seed', () => {
    const p = grouped('co2', 2, [tir('C', 8, 2)])
    const a = shots(p, 'F0', 9)
    const b = shots(p, 'F1', 9)
    expect(a).toHaveLength(1)
    expect(b).toHaveLength(1)
    expect(a[0].seed).not.toBe(b[0].seed)
  })

  it('lists overlapping shots oldest first (a fixture track and a group track)', () => {
    const p = grouped('etincelles', 2, [tir('C1', 8, 2)])
    p.program.tracks.push({
      id: 'T2', target: { kind: 'fixture', id: 'F0' }, expanded: true,
      lanes: [{ param: 'tir', clips: [tir('C2', 10, 2)], keyframes: [] }]
    })
    const s = shots(p, 'F0', 10.5)
    expect(s.map((x) => x.since)).toEqual([expect.closeTo(1.25), expect.closeTo(0.25)])
  })

  it('alternance on a group of 3: fixture 1 fires on felt beats 1 and 4 of the clip, first half only', () => {
    const p = grouped('flammes', 3, [tir('C', 2, 8, { mode: 'alternance' })])
    expect(shots(p, 'F1', 2.5)).toEqual([])
    const s = shots(p, 'F1', 3.25)
    expect(s).toHaveLength(1)
    expect(s[0].since).toBeCloseTo(0.125)
    expect(s[0].length).toBeCloseTo(0.25)
    expect(shots(p, 'F1', 3.95)).toEqual([]) // past half a beat + 0.2 s: over
    expect(shots(p, 'F1', 6.25)).toHaveLength(1)
    expect(shots(p, 'F0', 2.25)).toHaveLength(1)
    expect(shots(p, 'F2', 4.25)).toHaveLength(1)
  })

  it('alternance late in a long clip: the slots still in their tail, oldest first', () => {
    // 2 sparks, 120 bpm: F1 fires on beats 1, 3, 5… of the clip for 0.25 s, then 1.5 s of tail.
    const p = grouped('etincelles', 2, [tir('C', 0, 400, { mode: 'alternance' })])
    const s = shots(p, 'F1', 301.1)
    // Slots starting at beats 299 and 301 (since 1.05 s and 0.05 s); 297 ended 2 s ago.
    expect(s.map((x) => x.since)).toEqual([expect.closeTo(1.05), expect.closeTo(0.05)])
    expect(s.every((x) => Math.abs(x.length - 0.25) < 1e-9)).toBe(true)
    // Under a ×½ feel marker from beat 200: felt beats last 1 s, slots every 2 grid beats… felt.
    const half: TempoMarker[] = [{ id: 'h', atBeat: 200, ratio: 0.5, kind: 'feel' }]
    const q = grouped('etincelles', 2, [tir('C', 0, 400, { mode: 'alternance' })], half)
    // Felt beat at grid 300 is 250; F1 owns odd felt beats: 249 → grid 298, 251 → grid 302.
    const t = shots(q, 'F1', 299.5)
    expect(t).toHaveLength(1)
    expect(t[0].since).toBeCloseTo(0.75)
    expect(t[0].length).toBeCloseTo(0.5)
  })

  it('under a ×½ feel marker `since` and `length` are song seconds', () => {
    const half: TempoMarker[] = [{ id: 'h', atBeat: 0, ratio: 0.5, kind: 'feel' }]
    const s = shots(single('co2', [tir('C', 8, 2)], half), 'F', 9)
    expect(s[0].since).toBeCloseTo(0.5)
    expect(s[0].length).toBeCloseTo(1)
    // Alternance counts felt beats: a felt beat is 2 grid beats, its first half 1 grid beat (0.5 s).
    const p = grouped('flammes', 2, [tir('C', 8, 8, { mode: 'alternance' })], half)
    expect(shots(p, 'F1', 9)).toEqual([])
    const a = shots(p, 'F1', 10.5)
    expect(a).toHaveLength(1)
    expect(a[0].since).toBeCloseTo(0.25)
    expect(a[0].length).toBeCloseTo(0.5)
  })

  it('ignores non-pyro fixtures, unknown effects, other lanes and missing fixtures', () => {
    const p = single('co2', [{ ...tir('C', 8, 2), effectId: 'inconnu' as never }])
    expect(shots(p, 'F', 9)).toEqual([])
    const q = single('co2', [tir('C', 8, 2)])
    q.fixtures[0].typeId = 'par-led'
    expect(shots(q, 'F', 9)).toEqual([])
    expect(shots(q, 'absent', 9)).toEqual([])
  })
})

describe('pyroClipSettings', () => {
  it('per kind: flammes Hauteur 2–4 m, étincelles Hauteur 1–4 m, CO₂ the mode only, confettis Couleurs', () => {
    expect(pyroClipSettings(['flammes'])).toEqual({ keys: ['hauteur', 'mode'], height: { min: 2, max: 4 } })
    expect(pyroClipSettings(['etincelles'])).toEqual({ keys: ['hauteur', 'mode'], height: { min: 1, max: 4 } })
    expect(pyroClipSettings(['co2'])).toEqual({ keys: ['mode'], height: null })
    expect(pyroClipSettings(['confettis'])).toEqual({ keys: ['couleurs', 'mode'], height: null })
  })

  it('a group of several kinds gets the union, with a Hauteur range covering them all', () => {
    expect(pyroClipSettings(['flammes', 'etincelles', 'flammes'])).toEqual({
      keys: ['hauteur', 'mode'], height: { min: 1, max: 4 }
    })
    expect(pyroClipSettings(['co2', 'confettis', 'flammes'])).toEqual({
      keys: ['hauteur', 'couleurs', 'mode'], height: { min: 2, max: 4 }
    })
  })

  it('without any special effect on the track, every setting is shown', () => {
    expect(pyroClipSettings([])).toEqual({ keys: ['hauteur', 'couleurs', 'mode'], height: { min: 1, max: 4 } })
  })
})

describe('pyroShotsAfter: once the song has stopped', () => {
  const after = (p: Project, beat: number, sec: number): PyroShot[] => pyroShotsAfter(p, 'F', beat, sec, []).map((s) => ({ ...s }))

  it('a shot ends its course, and no other one starts', () => {
    const p = single('flammes', [tir('a', 4, 1), tir('b', 6, 1)])
    const at = shots(p, 'F', 4.5)[0]
    expect(after(p, 4.5, 0)).toEqual([at])
    expect(after(p, 4.5, 0.3)[0].since).toBeCloseTo(at.since + 0.3)
    // Beat 6 passes: « b » was still to come.
    expect(after(p, 4.5, 0.8)).toEqual([])
    expect(after(p, 4.5, 60)).toEqual([])
  })
})
