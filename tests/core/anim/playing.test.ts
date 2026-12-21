import { describe, expect, it } from 'vitest'
import {
  newPlayingPose,
  playedInstrument,
  playingPose,
  type PlayingInput,
  type PlayingPose
} from '@core/anim/playing'
import { DanceContextTracker, type DanceContext } from '@core/anim/dance'
import { secondInstrumentPlacement } from '@core/stage/memberSpots'
import { clampToStage } from '@core/stage/placement'
import { constantGrid } from '@core/time/beatGrid'
import type { Instrument, Member, Song } from '@core/model/types'

type M = PlayingInput['member']

const stage = { width: 10, depth: 6 }

function ctx(o: Partial<DanceContext> = {}): DanceContext {
  return {
    energy: 'moyenne',
    free: false,
    moodEnergy: 0.5,
    sec: undefined,
    felt: 0,
    sectionId: 's1',
    sectionKind: 'couplet',
    sectionFeltStart: 0,
    sectionFeltEnd: 1000,
    prevSectionId: null,
    prevSectionKind: null,
    prevEnergy: 'moyenne',
    prevFree: false,
    prevSectionFeltStart: 0,
    prevBeatsPerBar: 4,
    nextSectionId: null,
    nextSectionKind: null,
    nextEnergy: 'moyenne',
    nextFree: false,
    beatsPerBar: 4,
    sinceKick: Infinity,
    ...o
  }
}

function member(instrument: Instrument, extra: Partial<Member> = {}): M {
  return {
    id: 'm',
    instrument,
    second: null,
    sings: false,
    position: { x: 0, y: 0, z: -2 },
    rotationY: 0,
    ...extra
  }
}

const at = (m: M, felt: number, o: Partial<DanceContext> = {}): PlayingPose =>
  playingPose({ member: m, ctx: ctx({ felt, ...o }), stage, seed: 7 }, newPlayingPose())

/** Local minima of `y` sampled every 0.01 over [from, to). */
function minima(from: number, to: number, y: (t: number) => number): number {
  const n = Math.round((to - from) / 0.01)
  let count = 0
  let prev = y(from - 0.01)
  let cur = y(from)
  for (let i = 0; i < n; i++) {
    const next = y(from + (i + 1) * 0.01)
    if (cur < prev && cur <= next) count++
    prev = cur
    cur = next
  }
  return count
}

function range(from: number, to: number, y: (t: number) => number): number {
  let lo = Infinity
  let hi = -Infinity
  for (let t = from; t <= to + 1e-9; t += 0.01) {
    const v = y(t)
    lo = Math.min(lo, v)
    hi = Math.max(hi, v)
  }
  return hi - lo
}

function song(): Song {
  return {
    kind: 'compo',
    title: 't',
    artist: null,
    mood: 'energique',
    audioFileName: 'a.wav',
    durationSec: 40,
    grid: {
      ...constantGrid(120, 40),
      tempoMarkers: [{ id: 'f', atBeat: 16, ratio: 0.5, kind: 'feel' }]
    },
    sections: [
      { id: 's1', name: 'Couplet', kind: 'couplet', start: 0, end: 16, free: false },
      { id: 's2', name: 'Breakdown', kind: 'breakdown', start: 16, end: 48, free: false },
      { id: 's3', name: 'Refrain', kind: 'refrain', start: 48, end: 80, free: false }
    ],
    energyPerBeat: Array(80).fill(0.5),
    kicks: Array.from({ length: 40 }, (_, i) => i * 2),
    mode: 'majeur',
    genre: 'rock',
    mainColor: { r: 1, g: 0, b: 0 },
    mainColorCustom: false,
    programSeed: 1,
    baseBpm: 120
  }
}

describe('playingPose — drummer', () => {
  const d = member('batterie')

  it('right hand: lowest on every eighth, at least 5 cm higher between', () => {
    for (let k = 2; k < 16; k++) {
      const t = k * 0.5
      const y = at(d, t).right[1]
      expect(at(d, t - 0.05).right[1]).toBeGreaterThan(y)
      expect(at(d, t + 0.05).right[1]).toBeGreaterThan(y)
      expect(at(d, t + 0.25).right[1] - y).toBeGreaterThanOrEqual(0.05)
    }
  })

  it('left hand: snare on bar beats 1 and 3 (0-based), not on 0 and 2', () => {
    for (const bar of [1, 2]) {
      const b = bar * 4
      const y1 = at(d, b + 1).left[1]
      const y3 = at(d, b + 3).left[1]
      expect(at(d, b + 0.95).left[1]).toBeGreaterThan(y1)
      expect(at(d, b + 1.05).left[1]).toBeGreaterThan(y1)
      expect(at(d, b + 2.95).left[1]).toBeGreaterThan(y3)
      expect(at(d, b + 3.05).left[1]).toBeGreaterThan(y3)
      expect(at(d, b).left[1] - y1).toBeGreaterThanOrEqual(0.05)
      expect(at(d, b + 2).left[1] - y1).toBeGreaterThanOrEqual(0.05)
    }
  })

  it('kick pedal down right after a kick only', () => {
    expect(at(d, 5, { sinceKick: 0.05 }).footDown).toBe(1)
    expect(at(d, 5, { sinceKick: 0.5 }).footDown).toBe(0)
    expect(at(d, 5, { sinceKick: Infinity }).footDown).toBe(0)
  })

  it('first beat of a section: the right hand strikes the crash, not the hi-hat', () => {
    const crash = at(d, 0).right
    const hihat = at(d, 1).right
    expect(Math.hypot(crash[0] - hihat[0], crash[2] - hihat[2])).toBeGreaterThan(0.05)
    // A hit: lowest point of the crash stroke.
    expect(at(d, 0.05).right[1]).toBeGreaterThan(crash[1])
  })

  it('crash strokes keep the strike rule: lowest at the hit, ≥ 5 cm above both hits halfway', () => {
    // Section start: crash at 0, hi-hat at 0.5.
    const crash = at(d, 0).right[1]
    const hihat = at(d, 0.5).right[1]
    const mid = at(d, 0.25).right[1]
    expect(mid - crash).toBeGreaterThanOrEqual(0.05)
    expect(mid - hihat).toBeGreaterThanOrEqual(0.05)
    for (const t of [0.01, 0.05, 0.1]) expect(at(d, t).right[1]).toBeGreaterThan(crash)
    for (const t of [0.4, 0.45, 0.49]) expect(at(d, t).right[1]).toBeGreaterThan(hihat)
    // Section end (felt 16): hi-hat at 15.5, then the next section's crash at 16.
    const end = { sectionFeltEnd: 16, nextSectionId: 's2', nextSectionKind: 'couplet' as const }
    const lastHihat = at(d, 15.5, end).right[1]
    const nextCrash = at(d, 0).right[1]
    const endMid = at(d, 15.75, end).right[1]
    expect(endMid - lastHihat).toBeGreaterThanOrEqual(0.05)
    expect(endMid - nextCrash).toBeGreaterThanOrEqual(0.05)
    for (const t of [15.9, 15.95, 15.99]) expect(at(d, t, end).right[1]).toBeGreaterThan(nextCrash)
    for (const t of [15.51, 15.55, 15.6]) expect(at(d, t, end).right[1]).toBeGreaterThan(lastHihat)
  })

  it('the last eighth heads for the crash only when the next section starts with one (final review m4)', () => {
    const xz = (a: readonly number[], b: readonly number[]): number =>
      Math.hypot(a[0] - b[0], a[2] - b[2])
    const crash = at(d, 0).right
    const hihat = at(d, 1).right
    const ride = at(d, 0, { free: true }).right
    const last = (o: Partial<DanceContext>): readonly number[] =>
      at(d, 15.99, { sectionFeltEnd: 16, ...o }).right
    const next = { nextSectionId: 's2', nextSectionKind: 'couplet' as const }
    expect(xz(last(next), crash)).toBeLessThan(0.01)
    // Song end or gap: a plain hi-hat eighth.
    expect(xz(last({}), hihat)).toBeLessThan(0.01)
    // Free next section: toward the ride, where its slow swell starts.
    expect(xz(last({ ...next, nextFree: true }), ride)).toBeLessThan(0.01)
    // Next section played on the second instrument: no crash to reach.
    const dk = member('batterie', {
      second: { instrument: 'clavier', side: 'gauche', sections: ['s2'] }
    })
    const away = at(dk, 15.99, { sectionFeltEnd: 16, ...next }).right
    expect(xz(away, hihat)).toBeLessThan(0.01)
    // Strike rule toward the ride: lowest on the arrival, at least 5 cm above both hits halfway.
    const mid = at(d, 15.75, { sectionFeltEnd: 16, ...next, nextFree: true }).right[1]
    expect(mid - hihat[1]).toBeGreaterThanOrEqual(0.05)
    expect(mid - ride[1]).toBeGreaterThanOrEqual(0.05)
  })

  it('a drummer back from his second instrument is seated at the kit for the opening crash (final review m3)', () => {
    const dk = member('batterie', {
      second: { instrument: 'clavier', side: 'gauche', sections: ['s2'] }
    })
    const inS2 = {
      sectionId: 's2',
      prevSectionId: 's1',
      sectionFeltEnd: 16,
      nextSectionId: 's3',
      nextSectionKind: 'couplet' as const
    }
    // Leaves the second instrument over the last felt beat of the section before.
    expect(at(dk, 0.5, inS2).atSecond).toBeCloseTo(0.5, 9)
    expect(at(dk, 10, inS2).atSecond).toBe(1)
    expect(at(dk, 15.5, inS2).atSecond).toBeCloseTo(0.5, 9)
    const end = at(dk, 15.9999, inS2)
    expect(end.atSecond).toBeLessThan(1e-6)
    expect(Math.hypot(end.offset.x, end.offset.z)).toBeLessThan(1e-5)
    // At the kit (seated: atSecond < 0.5) from the first instant of the section, crash struck.
    const inS3 = { sectionId: 's3', prevSectionId: 's2' }
    for (const t of [0, 0.25, 0.5, 1, 2]) {
      const p = at(dk, t, inS3)
      expect(p.atSecond).toBe(0)
      expect(p.offset).toEqual({ x: 0, z: 0 })
    }
    expect(at(dk, 0, inS3).right).toEqual(at(d, 0).right)
    // Staying on the second instrument (next one too), or a song end: no early return.
    const both = member('batterie', {
      second: { instrument: 'clavier', side: 'gauche', sections: ['s2', 's3'] }
    })
    expect(at(both, 15.9999, inS2).atSecond).toBe(1)
    expect(at(dk, 15.9999, { ...inS2, nextSectionId: null, nextSectionKind: null }).atSecond).toBe(
      1
    )
  })

  it('free section: no strike, hands stay near their rest spots', () => {
    const y = (t: number): number => at(d, t, { free: true }).left[1]
    expect(range(4, 8, y)).toBeLessThan(0.005)
  })

  it('half-time: the strokes halve exactly where the ×½ feel marker starts', () => {
    const s = song()
    const t = new DanceContextTracker()
    const out = newPlayingPose()
    const y = (b: number): number =>
      playingPose({ member: d, ctx: t.at(s, b), stage, seed: 7 }, out).right[1]
    expect(minima(8.1, 12.1, y)).toBe(8)
    expect(minima(20.1, 24.1, y)).toBe(4)
  })
})

describe('playingPose — guitar, bass, keyboard', () => {
  const g = member('guitare')

  it('strumming hand: one stroke per felt beat at basse, two at haute', () => {
    expect(minima(4.1, 8.1, (t) => at(g, t, { energy: 'basse' }).right[1])).toBe(4)
    expect(minima(4.1, 8.1, (t) => at(g, t, { energy: 'haute' }).right[1])).toBe(8)
    expect(minima(4.1, 8.1, (t) => at(g, t, { energy: 'moyenne' }).right[1])).toBe(8)
  })

  it('strum amplitude between 6 and 8 cm', () => {
    for (const energy of ['basse', 'moyenne', 'haute'] as const) {
      const a = range(4, 6, (t) => at(g, t, { energy }).right[1])
      expect(a).toBeGreaterThanOrEqual(0.06)
      expect(a).toBeLessThanOrEqual(0.08)
    }
  })

  it('fret hand: moves between bars, still within a bar', () => {
    for (let bar = 0; bar < 8; bar++) {
      const b = bar * 4
      const x = at(g, b + 0.1).left[0]
      expect(at(g, b + 1.5).left[0]).toBe(x)
      expect(at(g, b + 3.5).left[0]).toBe(x)
      expect(Math.abs(at(g, b + 4.1).left[0] - x)).toBeGreaterThan(0.01)
    }
  })

  it('free section: at most one stroke per bar', () => {
    expect(minima(4.1, 8.1, (t) => at(g, t, { free: true }).right[1])).toBeLessThanOrEqual(1)
    expect(
      minima(4.1, 8.1, (t) => at(g, t, { free: true, energy: 'haute' }).right[1])
    ).toBeLessThanOrEqual(1)
  })

  it('bass pluck: small gesture (≤ 3.5 cm)', () => {
    const b = member('basse')
    const a = range(4, 6, (t) => at(b, t).right[1])
    expect(a).toBeGreaterThan(0.01)
    expect(a).toBeLessThanOrEqual(0.035)
  })

  it('keyboard: hands press in turn (left on even beats, right on odd), 2–3 cm deep', () => {
    const k = member('clavier')
    for (const b of [4, 6, 8]) {
      expect(at(k, b).left[1]).toBeLessThan(at(k, b + 1).left[1])
      expect(at(k, b + 1).right[1]).toBeLessThan(at(k, b).right[1])
    }
    for (const side of ['left', 'right'] as const) {
      const depth = range(4, 5.9, (t) => at(k, t)[side][1])
      expect(depth).toBeGreaterThanOrEqual(0.02)
      expect(depth).toBeLessThanOrEqual(0.03)
    }
  })
})

describe('playingPose — singer', () => {
  const s = member('chant')

  it('medium energy: mic in hand, roams within 0.5 m', () => {
    let moved = false
    for (let t = 0; t < 200; t += 0.5) {
      const p = at(s, t)
      expect(p.micInHand).toBe(true)
      expect(Math.hypot(p.offset.x, p.offset.z)).toBeLessThanOrEqual(0.5 + 1e-9)
      if (Math.hypot(p.offset.x, p.offset.z) > 0.05) moved = true
    }
    expect(moved).toBe(true)
  })

  it('one target per 4-bar block, reached after a 1-beat glide', () => {
    const targets: string[] = []
    for (let block = 0; block < 6; block++) {
      const b0 = block * 16
      const ref = at(s, b0 + 1).offset
      for (let b = b0 + 1; b < b0 + 16; b += 0.5) {
        const o = at(s, b).offset
        expect(o.x).toBeCloseTo(ref.x, 9)
        expect(o.z).toBeCloseTo(ref.z, 9)
      }
      targets.push(`${ref.x.toFixed(4)}:${ref.z.toFixed(4)}`)
    }
    expect(new Set(targets).size).toBeGreaterThan(1)
    // Gliding during the first beat of a block.
    const mid = at(s, 16.5).offset
    const a = at(s, 15.9).offset
    const b = at(s, 17).offset
    expect(Math.hypot(mid.x - a.x, mid.z - a.z)).toBeGreaterThan(0)
    expect(Math.hypot(mid.x - b.x, mid.z - b.z)).toBeGreaterThan(0)
  })

  it('back to the stand in silence, free or low sections', () => {
    for (const o of [
      { sectionKind: 'silence' as const },
      { free: true },
      { energy: 'basse' as const }
    ]) {
      for (let t = 0; t < 40; t += 1.5) {
        const p = at(s, t, o)
        expect(p.micInHand).toBe(false)
        expect(p.offset.x).toBe(0)
        expect(p.offset.z).toBe(0)
      }
    }
  })

  it('never leaves the stage near its edge', () => {
    const edge = member('chant', { position: { x: stage.width / 2 - 0.1, y: 0, z: -0.1 } })
    let clamped = false
    for (let t = 0; t < 400; t += 0.5) {
      const p = at(edge, t, { energy: 'haute' })
      expect(edge.position.x + p.offset.x).toBeLessThanOrEqual(stage.width / 2 + 1e-9)
      expect(edge.position.z + p.offset.z).toBeLessThanOrEqual(1e-9)
      if (edge.position.x + p.offset.x > stage.width / 2 - 1e-6) clamped = true
    }
    expect(clamped).toBe(true)
  })

  it('a turned singer is clamped in stage coordinates', () => {
    const r = Math.PI / 2
    const edge = member('chant', {
      position: { x: stage.width / 2 - 0.1, y: 0, z: -1 },
      rotationY: r
    })
    for (let t = 0; t < 400; t += 0.5) {
      const { x, z } = at(edge, t).offset
      // three.js rotation about y: local (x, z) → world (x cos + z sin, −x sin + z cos).
      const wx = edge.position.x + x * Math.cos(r) + z * Math.sin(r)
      const wz = edge.position.z - x * Math.sin(r) + z * Math.cos(r)
      const c = clampToStage('member', wx, wz, stage)
      expect(wx).toBeCloseTo(c.x, 9)
      expect(wz).toBeCloseTo(c.z, 9)
    }
  })

  it('high chorus: right arm up on bar beats 0 and 2, down between', () => {
    const o = { energy: 'haute' as const, sectionKind: 'refrain' as const }
    expect(at(s, 4, o).rightArmUp).toBeCloseTo(1, 9)
    expect(at(s, 6, o).rightArmUp).toBeCloseTo(1, 9)
    expect(at(s, 5, o).rightArmUp).toBeCloseTo(0, 9)
    expect(at(s, 4, { energy: 'haute', sectionKind: 'couplet' }).rightArmUp).toBe(0)
    expect(at(s, 4, { energy: 'moyenne', sectionKind: 'refrain' }).rightArmUp).toBe(0)
  })

  it('high chorus: the right arm fades in over the first felt beat and out over the last (final review m1)', () => {
    const o = { energy: 'haute' as const, sectionKind: 'refrain' as const, sectionFeltEnd: 32 }
    expect(at(s, 0, o).rightArmUp).toBe(0)
    expect(at(s, 31.9999, o).rightArmUp).toBeLessThan(1e-6)
    expect(at(s, 4, o).rightArmUp).toBeCloseTo(1, 9)
    let prevArm = at(s, 0, o).rightArmUp
    let prevHand = at(s, 0, o).right
    for (let t = 0.01; t < 32; t += 0.01) {
      const p = at(s, t, o)
      expect(Math.abs(p.rightArmUp - prevArm)).toBeLessThan(0.05)
      expect(Math.hypot(...p.right.map((v, k) => v - prevHand[k]))).toBeLessThan(0.05)
      prevArm = p.rightArmUp
      prevHand = p.right
    }
  })

  it('keeps roaming from one roaming section to the next, without going back to the stand (final review m2)', () => {
    // A (felt 0–32, two 4-bar blocks) then B (felt 32–64), both roaming.
    const a = {
      sectionId: 'A',
      sectionFeltEnd: 32,
      nextSectionId: 'B',
      nextSectionKind: 'refrain' as const,
      nextEnergy: 'haute' as const
    }
    const b = {
      sectionId: 'B',
      sectionKind: 'refrain' as const,
      energy: 'haute' as const,
      sectionFeltStart: 32,
      sectionFeltEnd: 64,
      prevSectionId: 'A',
      prevSectionKind: 'couplet' as const,
      prevEnergy: 'moyenne' as const,
      prevSectionFeltStart: 0,
      prevBeatsPerBar: 4
    }
    const held = at(s, 20, a).offset
    expect(Math.hypot(held.x, held.z)).toBeGreaterThan(0.05)
    const end = at(s, 31.9999, a).offset
    expect(end.x).toBeCloseTo(held.x, 6)
    expect(end.z).toBeCloseTo(held.z, 6)
    // B starts where A ended, then glides to its first block's target in 1 felt beat.
    const start = at(s, 32, b).offset
    expect(start.x).toBeCloseTo(held.x, 9)
    expect(start.z).toBeCloseTo(held.z, 9)
    const target = at(s, 40, b).offset
    expect(at(s, 33, b).offset).toEqual(target)
    const mid = at(s, 32.5, b).offset
    expect(mid.x).toBeCloseTo((held.x + target.x) / 2, 9)
    expect(mid.z).toBeCloseTo((held.z + target.z) / 2, 9)
    // Back to the stand when the next section does not roam (low, free, silence, none).
    for (const n of [
      { nextEnergy: 'basse' as const },
      { nextFree: true },
      { nextSectionKind: 'silence' as const },
      { nextSectionId: null, nextSectionKind: null }
    ]) {
      const o = at(s, 31.9999, { ...a, ...n }).offset
      expect(Math.hypot(o.x, o.z)).toBeLessThan(1e-5)
    }
    // From a section that did not roam: from the stand.
    const fromStand = at(s, 32, { ...b, prevEnergy: 'basse' }).offset
    expect(fromStand).toEqual({ x: 0, z: 0 })
  })

  it('roams continuously through a real song (tracker), never jumping', () => {
    const sg = song()
    const t = new DanceContextTracker()
    const out = newPlayingPose()
    let prev: { x: number; z: number } | null = null
    let away = 0
    for (let b = 0; b < 80; b += 0.01) {
      const p = playingPose({ member: s, ctx: t.at(sg, b), stage, seed: 7 }, out)
      if (prev) expect(Math.hypot(p.offset.x - prev.x, p.offset.z - prev.z)).toBeLessThan(0.02)
      prev = { x: p.offset.x, z: p.offset.z }
      // Section boundaries (beats 16 and 48): still away from the stand.
      if (Math.abs(b - 16) < 0.005 || Math.abs(b - 48) < 0.005)
        away += Math.hypot(p.offset.x, p.offset.z) > 0.01 ? 1 : 0
    }
    expect(away).toBe(2)
  })

  it('a non-singer never takes the mic; a guitarist who also sings stays at his stand', () => {
    const p = at(member('guitare', { sings: true }), 9, { energy: 'haute' })
    expect(p.micInHand).toBe(false)
    expect(p.offset).toEqual({ x: 0, z: 0 })
  })
})

describe('playingPose — guitarists and bassists move a little', () => {
  for (const inst of ['guitare', 'basse'] as const) {
    it(`${inst}: medium and high sections, within 0.25 m, mostly sideways`, () => {
      const g = member(inst)
      let moved = false
      for (const energy of ['moyenne', 'haute'] as const) {
        for (let t = 0; t < 200; t += 0.5) {
          const p = at(g, t, { energy })
          expect(p.micInHand).toBe(false)
          expect(Math.hypot(p.offset.x, p.offset.z)).toBeLessThanOrEqual(0.25 + 1e-9)
          expect(Math.abs(p.offset.z)).toBeLessThanOrEqual(0.1 + 1e-9)
          if (Math.hypot(p.offset.x, p.offset.z) > 0.03) moved = true
        }
      }
      expect(moved).toBe(true)
    })
  }

  it('one spot per 4-bar block after a 1-beat glide', () => {
    const g = member('guitare')
    const spots = new Set<string>()
    for (let block = 0; block < 6; block++) {
      const ref = at(g, block * 16 + 1).offset
      for (let b = block * 16 + 1; b < block * 16 + 16; b += 0.5) {
        expect(at(g, b).offset).toEqual(ref)
      }
      spots.add(`${ref.x.toFixed(4)}:${ref.z.toFixed(4)}`)
    }
    expect(spots.size).toBeGreaterThan(1)
  })

  it('stays in place in silence, free or low sections', () => {
    const g = member('basse')
    for (const o of [
      { sectionKind: 'silence' as const },
      { free: true },
      { energy: 'basse' as const }
    ]) {
      for (let t = 0; t < 40; t += 1.5) expect(at(g, t, o).offset).toEqual({ x: 0, z: 0 })
    }
  })

  it('does not move while playing a second keyboard', () => {
    const second = { instrument: 'clavier' as const, side: 'gauche' as const, sections: ['s1'] }
    for (const t of [3, 20, 37.5]) {
      const roams = at(member('guitare', { second }), t, { energy: 'haute' }).offset
      const still = at(member('guitare', { second, sings: true }), t, { energy: 'haute' }).offset
      expect(roams).toEqual(still)
    }
  })

  it('moves smoothly through a real song (tracker), never jumping', () => {
    const sg = song()
    const tr = new DanceContextTracker()
    const out = newPlayingPose()
    const g = member('guitare')
    let prev: { x: number; z: number } | null = null
    let moved = false
    for (let b = 0; b < 80; b += 0.01) {
      const p = playingPose({ member: g, ctx: tr.at(sg, b), stage, seed: 3 }, out)
      if (prev) expect(Math.hypot(p.offset.x - prev.x, p.offset.z - prev.z)).toBeLessThan(0.02)
      prev = { x: p.offset.x, z: p.offset.z }
      if (Math.hypot(p.offset.x, p.offset.z) > 0.03) moved = true
    }
    expect(moved).toBe(true)
  })

  it('never leaves the stage', () => {
    const g = member('guitare', { position: { x: 4.95, y: 0, z: -2 } })
    for (let t = 0; t < 200; t += 0.5) {
      expect(g.position.x + at(g, t, { energy: 'haute' }).offset.x).toBeLessThanOrEqual(
        stage.width / 2
      )
    }
  })
})

describe('playingPose — second instrument per section', () => {
  const second = { instrument: 'clavier' as const, side: 'gauche' as const, sections: ['s2'] }
  // These guitarists also sing, so they stay at their spot (no roam): only the glide is measured.
  const g = member('guitare', { second, sings: true })
  const spot = secondInstrumentPlacement('gauche', 'guitare')
  const inS2 = { sectionId: 's2', prevSectionId: 's1' }

  it('glides to the keyboard in 1 felt beat at the start of a section where it is played', () => {
    const p0 = at(g, 0, inS2)
    const p05 = at(g, 0.5, inS2)
    const p1 = at(g, 1, inS2)
    const p3 = at(g, 3, inS2)
    expect(p1.instrument).toBe('clavier')
    expect(p0.instrument).toBe('clavier')
    expect(p0.offset.x).toBeCloseTo(0, 9)
    expect(p0.offset.z).toBeCloseTo(0, 9)
    // Behind the keyboard, facing the audience.
    expect(p1.offset.x).toBeCloseTo(spot.x, 6)
    expect(p1.offset.z).toBeLessThan(spot.z)
    expect(p3.offset).toEqual(p1.offset)
    expect(p05.offset.x).toBeCloseTo(p1.offset.x / 2, 9)
    expect(p05.offset.z).toBeCloseTo(p1.offset.z / 2, 9)
  })

  it('no glide when the previous section also plays the second instrument', () => {
    const both = member('guitare', { second: { ...second, sections: ['s2', 's3'] }, sings: true })
    const p0 = at(both, 0, { sectionId: 's3', prevSectionId: 's2' })
    const p1 = at(both, 1, inS2)
    expect(p0.offset.x).toBeCloseTo(p1.offset.x, 9)
    expect(p0.offset.z).toBeCloseTo(p1.offset.z, 9)
  })

  it('glides back to its place at the start of a section played on the main instrument', () => {
    const back = at(g, 0, { sectionId: 's3', prevSectionId: 's2' })
    expect(back.instrument).toBe('guitare')
    expect(back.offset.x).toBeCloseTo(at(g, 1, inS2).offset.x, 9)
    const done = at(g, 1, { sectionId: 's3', prevSectionId: 's2' })
    expect(done.offset).toEqual({ x: 0, z: 0 })
  })

  it('atSecond: 0 at the main spot, 1 at the second instrument, the glide fraction between', () => {
    expect(at(g, 3, { sectionId: 's1' }).atSecond).toBe(0)
    expect(at(g, 0, inS2).atSecond).toBeCloseTo(0, 9)
    expect(at(g, 0.5, inS2).atSecond).toBeCloseTo(0.5, 9)
    expect(at(g, 1, inS2).atSecond).toBe(1)
    expect(at(g, 0.5, { sectionId: 's3', prevSectionId: 's2' }).atSecond).toBeCloseTo(0.5, 9)
    expect(at(g, 1, { sectionId: 's3', prevSectionId: 's2' }).atSecond).toBe(0)
    // Not reduced by the stage clamp (the body may stop short, the hand-over still completes).
    const edge = member('guitare', { second, sings: true, position: { x: 4.9, y: 0, z: -2 } })
    expect(at(edge, 2, inS2).atSecond).toBe(1)
    expect(at(member('guitare'), 3, { sectionId: null }).atSecond).toBe(0)
  })

  it('main instrument in the other sections, offset 0', () => {
    const p = at(g, 3, { sectionId: 's1' })
    expect(p.instrument).toBe('guitare')
    expect(p.offset).toEqual({ x: 0, z: 0 })
  })

  it('a deleted section or a removed second instrument plays the main instrument', () => {
    const ghost = member('guitare', { second: { ...second, sections: ['deleted'] }, sings: true })
    expect(at(ghost, 3, inS2).instrument).toBe('guitare')
    expect(at(ghost, 3, inS2).offset).toEqual({ x: 0, z: 0 })
    const none = member('guitare', { second: null, sings: true })
    expect(at(none, 3, inS2).instrument).toBe('guitare')
  })

  it('playedInstrument', () => {
    expect(playedInstrument({ instrument: 'guitare', second }, 's2')).toBe('clavier')
    expect(playedInstrument({ instrument: 'guitare', second }, 's1')).toBe('guitare')
    expect(playedInstrument({ instrument: 'guitare', second }, null)).toBe('guitare')
    expect(playedInstrument({ instrument: 'guitare', second: null }, 's2')).toBe('guitare')
  })
})

describe('playingPose — common', () => {
  it('outside every section (or without a song): rest pose, hands on the instrument', () => {
    for (const i of ['batterie', 'guitare', 'basse', 'clavier', 'chant', 'autre'] as const) {
      const a = at(member(i), 3.3, { sectionId: null, sectionKind: null })
      const b = at(member(i), 7.9, { sectionId: null, sectionKind: null })
      expect(a).toEqual(b)
      expect(a.micInHand).toBe(false)
      expect(a.footDown).toBe(0)
      expect(a.offset).toEqual({ x: 0, z: 0 })
    }
  })

  it('an unknown instrument (unvalidated file) rests like « autre », in and out of a section (final review m5)', () => {
    const odd = member('xylophone' as Instrument)
    const autre = member('autre')
    for (const o of [{ sectionId: null, sectionKind: null }, {}]) {
      const p = at(odd, 3, o)
      expect(p.left).toEqual(at(autre, 3, o).left)
      expect(p.right).toEqual(at(autre, 3, o).right)
    }
  })

  it('deterministic: a fresh pose equals the pose reached by playing through', () => {
    const s = song()
    const band: M[] = [
      member('batterie'),
      member('guitare', { second: { instrument: 'clavier', side: 'gauche', sections: ['s2'] } }),
      member('basse'),
      member('clavier', { second: { instrument: 'guitare', side: 'droite', sections: ['s3'] } }),
      member('chant')
    ]
    for (const m of band) {
      const swept = new DanceContextTracker()
      const out = newPlayingPose()
      for (let i = 0; i <= 600; i++)
        playingPose({ member: m, ctx: swept.at(s, i / 10), stage, seed: 3 }, out)
      // Scrub backwards, then jump.
      playingPose({ member: m, ctx: swept.at(s, 70), stage, seed: 3 }, out)
      const after = structuredClone(
        playingPose({ member: m, ctx: swept.at(s, 37.3), stage, seed: 3 }, out)
      )
      const fresh = playingPose(
        { member: m, ctx: new DanceContextTracker().at(s, 37.3), stage, seed: 3 },
        newPlayingPose()
      )
      expect(after).toEqual(fresh)
    }
  })

  it('fills and returns `out` without replacing its arrays', () => {
    const out = newPlayingPose()
    const { left, right, offset } = out
    const r = playingPose(
      { member: member('batterie'), ctx: ctx({ felt: 3 }), stage, seed: 1 },
      out
    )
    expect(r).toBe(out)
    expect(r.left).toBe(left)
    expect(r.right).toBe(right)
    expect(r.offset).toBe(offset)
  })
})
