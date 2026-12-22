import { describe, expect, it } from 'vitest'
import { DanceContextTracker, crowdCount, crowdLayout, crowdPose, hashSeed } from '@core/anim/dance'
import {
  crowdField, crowdMove, newCrowdMove, newSurfer, surferAt, surferCount,
  type CrowdField, type CrowdMove, type Surfer
} from '@core/anim/crowdMoves'
import { createEmptyProject, VENUE_PRESETS } from '@core/model/defaults'
import { constantGrid } from '@core/time/beatGrid'
import type { CrowdMode, GenreId, Quality, SectionKind, Song, VenueKind } from '@core/model/types'

function field(venue: VenueKind = 'salle', quality: Quality = 'haute'): CrowdField {
  const stage = createEmptyProject('t', venue).stage
  const depth = VENUE_PRESETS[venue].audienceDepth
  const pos = crowdLayout(crowdCount(venue, quality), stage, depth, 5)
  return crowdField(
    stage, depth,
    Float32Array.from(pos, (p) => p.x), Float32Array.from(pos, (p) => p.z),
    new Float32Array(pos.length).fill(Math.PI), Uint32Array.from(pos, (_, i) => hashSeed(9, i))
  )
}

type Part = { kind?: SectionKind; crowd?: CrowdMode; beats?: number; energy?: number }
function song(parts: Part[], genre: GenreId = 'pop'): Song {
  let at = 0
  const energyPerBeat: number[] = []
  const sections = parts.map((p, i) => {
    const beats = p.beats ?? 32
    const s = { id: `s${i}`, name: 'x', kind: p.kind ?? 'couplet', start: at, end: at + beats, free: false, crowd: p.crowd }
    for (let b = 0; b < beats; b++) energyPerBeat.push(p.energy ?? 0.5)
    at += beats
    return s
  })
  return {
    kind: 'compo', title: 't', artist: null, mood: 'energique', audioFileName: 'a.wav', durationSec: at / 2,
    grid: constantGrid(120, at / 2), sections, energyPerBeat, kicks: [], mode: 'majeur', genre,
    mainColor: { r: 1, g: 0, b: 0 }, mainColorCustom: false, programSeed: 1, baseBpm: 120
  }
}

/** Everybody at a beat, each with its floor position. */
function crowd(f: CrowdField, s: Song, beat: number, t = new DanceContextTracker()): (CrowdMove & { x: number; z: number })[] {
  const ctx = t.at(s, beat)
  return Array.from({ length: f.n }, (_, i) => {
    const m = crowdMove(f, i, ctx, beat, [], newCrowdMove())
    return { ...m, x: f.x[i] + m.dx, z: f.z[i] + m.dz }
  })
}
const inPit = (f: CrowdField, i: number): boolean => f.inPit[i] === 1
const D: Part = { crowd: 'danse' }

describe('crowdMove', () => {
  it('« Danse » is exactly the previous dance, at the usual places', () => {
    const f = field()
    const s = song([D, { crowd: 'danse', energy: 0.9 }, { crowd: 'danse', energy: 0.1 }])
    const t = new DanceContextTracker()
    for (const beat of [3.3, 32, 32.7, 45.1, 64.2]) {
      const c = t.at(s, beat)
      crowd(f, s, beat).forEach((m, i) => {
        const p = crowdPose({ beat, energy: c.energy, free: c.free, moodEnergy: c.moodEnergy, sec: c.sec, seed: f.seed[i] })
        expect(m).toMatchObject({
          dx: 0, dz: 0, turn: 0, lift: p.lift, sway: p.sway, headBob: p.headBob, armL: p.armsUp, armR: p.armsUp,
          bend: 0, nod: 0, phone: 0
        })
      })
    }
  })

  it('circle pit: its people run in a ring around an empty middle, the others keep their place', () => {
    for (const venue of ['club', 'salle', 'plein-air'] as const) {
      const f = field(venue)
      expect(f.pit).toBe(true)
      const s = song([D, { crowd: 'circle-pit' }])
      const a = crowd(f, s, 45)
      const b = crowd(f, s, 46)
      a.forEach((m, i) => {
        const r = Math.hypot(m.x - f.cx, m.z - f.cz)
        if (!inPit(f, i)) {
          expect([m.dx, m.dz]).toEqual([0, 0])
          return
        }
        expect(r).toBeLessThan(f.radius)
        expect(r).toBeGreaterThan(0.3 * f.radius)
        const step = Math.hypot(b[i].x - m.x, b[i].z - m.z)
        expect(step).toBeGreaterThan(0.9)
        // Runs where it looks (+z turned by its yaw).
        const yaw = f.yaw[i] + m.turn
        expect(Math.sin(yaw) * (b[i].x - m.x) + Math.cos(yaw) * (b[i].z - m.z)).toBeGreaterThan(0.3)
      })
    }
  })

  it('mosh pit: its people move inside the circle, the others keep their place', () => {
    const f = field()
    const s = song([D, { crowd: 'mosh-pit' }])
    let moved = 0
    for (let beat = 40; beat < 48; beat += 0.25) {
      crowd(f, s, beat).forEach((m, i) => {
        if (!inPit(f, i)) return expect([m.dx, m.dz]).toEqual([0, 0])
        expect(Math.hypot(m.x - f.cx, m.z - f.cz)).toBeLessThan(f.radius)
        moved = Math.max(moved, Math.hypot(m.dx, m.dz))
      })
    }
    expect(moved).toBeGreaterThan(0.4)
  })

  it('wall of death: opens before the section, meets on its first beat, then moshes', () => {
    for (const venue of ['club', 'salle', 'plein-air'] as const) {
      const f = field(venue)
      const s = song([D, { crowd: 'wall-of-death' }])
      const gap = (beat: number): number => Math.min(...crowd(f, s, beat).map((m) => Math.abs(m.x)))
      expect(gap(23)).toBeLessThan(0.6)
      expect(gap(29.5)).toBeGreaterThan(1.5)
      expect(gap(32)).toBeLessThan(0.3)
      // Face to face while they wait.
      crowd(f, s, 29.5).forEach((m, i) => expect(Math.sin(f.yaw[i] + m.turn) * m.x).toBeLessThan(0))
      crowd(f, s, 40).forEach((m, i) => { if (!inPit(f, i)) expect(m.dx).toBeCloseTo(0, 6) })
    }
  })

  it('everyone is back in place 4 beats after a pit', () => {
    const f = field()
    for (const mode of ['circle-pit', 'mosh-pit', 'wall-of-death'] as const) {
      for (const m of crowd(f, song([D, { crowd: mode }, D]), 68.01)) {
        expect(Math.hypot(m.dx, m.dz)).toBeLessThan(1e-9)
        expect(m.turn).toBeCloseTo(0, 9)
      }
    }
  })

  it('never jumps nor leaves the room, through every pair of modes', () => {
    const f = field()
    const modes: CrowdMode[] = ['danse', 'headbang', 'mosh-pit', 'circle-pit', 'wall-of-death', 'lumieres', 'calme']
    const parts: Part[] = []
    for (const a of modes) for (const b of modes) parts.push({ crowd: a, beats: 12 }, { crowd: b, beats: 12 })
    const s = song(parts)
    const t = new DanceContextTracker()
    const people = Array.from({ length: 30 }, (_, k) => Math.floor((k * f.n) / 30))
    const prev = people.map(() => null as null | { x: number; z: number; bend: number; arm: number })
    let worst = 0
    let bad = 0
    for (let beat = 0; beat < parts.length * 12; beat += 0.05) {
      const c = t.at(s, beat)
      people.forEach((i, k) => {
        const m = crowdMove(f, i, c, beat, [], newCrowdMove())
        const now = { x: f.x[i] + m.dx, z: f.z[i] + m.dz, bend: m.bend, arm: m.armR }
        if (Math.abs(now.x) > f.halfW + 1e-6 || now.z < f.frontZ - 1e-6 || now.z > f.backZ + 1e-6) bad++
        const p = prev[k]
        if (p) worst = Math.max(worst, Math.hypot(now.x - p.x, now.z - p.z), Math.abs(now.bend - p.bend))
        prev[k] = now
      })
    }
    expect(bad).toBe(0)
    expect(worst).toBeLessThan(0.25)
  })

  it('stays continuous (place, heading, arms) around a very short section and through every pit', () => {
    for (const venue of ['club', 'salle', 'plein-air'] as const) {
      const f = field(venue)
      const modes: CrowdMode[] = ['circle-pit', 'mosh-pit', 'lumieres', 'headbang', 'wall-of-death']
      const parts: Part[] = []
      for (const m of modes) {
        for (const beats of [1, 2, 3, 5, 9]) parts.push({ crowd: m, beats: 16 }, { crowd: 'danse', beats })
        for (const n of modes) parts.push({ crowd: m, beats: 3 }, { crowd: n, beats: 16 })
      }
      const s = song(parts)
      const end = s.sections[s.sections.length - 1].end
      const t = new DanceContextTracker()
      const step = 0.04
      const people = Array.from({ length: 24 }, (_, k) => Math.floor((k * f.n) / 24))
      // The people of the pit first: they are the ones who move.
      for (let i = 0; i < f.n && people.length < 36; i++) if (f.inPit[i]) people.push(i)
      const prev = people.map(() => newCrowdMove())
      const worst = { place: 0, turn: 0, arm: 0, bend: 0 }
      for (let beat = 0; beat < end; beat += step) {
        const c = t.at(s, beat)
        people.forEach((i, k) => {
          const m = crowdMove(f, i, c, beat, [], newCrowdMove())
          const p = prev[k]
          if (beat > 0) {
            const d = m.turn - p.turn
            worst.place = Math.max(worst.place, Math.hypot(m.dx - p.dx, m.dz - p.dz))
            worst.turn = Math.max(worst.turn, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))))
            worst.arm = Math.max(worst.arm, Math.abs(m.armR - p.armR))
            worst.bend = Math.max(worst.bend, Math.abs(m.bend - p.bend))
          }
          prev[k] = m
        })
      }
      expect(worst.place, venue).toBeLessThan(0.55)
      expect(worst.turn, venue).toBeLessThan(0.5)
      expect(worst.arm, venue).toBeLessThan(0.25)
      expect(worst.bend, venue).toBeLessThan(0.12)
    }
  })

  it('headbang: most people bend on the beat; a pit too small for its people headbangs', () => {
    const f = field()
    const down = crowd(f, song([{ crowd: 'headbang' }]), 8)
    const share = down.filter((m) => m.bend > 0.2).length / f.n
    expect(share).toBeGreaterThan(0.6)
    expect(share).toBeLessThan(0.95)
    const tiny = field('club', 'basse')
    expect(tiny.pit).toBe(false)
    for (const mode of ['mosh-pit', 'circle-pit', 'wall-of-death'] as const) {
      const s = song([D, { crowd: mode }])
      expect(crowd(tiny, s, 29.5).every((m) => m.dx === 0)).toBe(true)
      expect(crowd(tiny, s, 40)).toEqual(crowd(tiny, song([D, { crowd: 'headbang' }]), 40))
    }
  })

  it('lights: about two thirds hold one up, only there; the wave crosses the room', () => {
    const f = field()
    const m = crowd(f, song([{ crowd: 'lumieres' }]), 8)
    const lit = m.filter((p) => p.phone > 0.99)
    expect(lit.length / f.n).toBeGreaterThan(0.5)
    expect(lit.length / f.n).toBeLessThan(0.8)
    expect(lit.every((p) => p.armR > 0.7 && p.armL < 0.2 && p.lift === 0)).toBe(true)
    expect(Math.max(...m.map((p) => p.sway))).toBeGreaterThan(0.05)
    expect(Math.min(...m.map((p) => p.sway))).toBeLessThan(-0.05)
    expect(crowd(f, song([{ crowd: 'danse' }]), 8).every((p) => p.phone === 0)).toBe(true)
  })

  it('is the same after a seek, and survives an empty crowd', () => {
    const f = field()
    const s = song([D, { crowd: 'circle-pit' }, { crowd: 'mosh-pit' }])
    const t = new DanceContextTracker()
    crowd(f, s, 90, t)
    crowd(f, s, 2, t)
    expect(crowd(f, s, 65.3, t)).toEqual(crowd(f, s, 65.3))
    const stage = createEmptyProject('t').stage
    const none = new Float32Array(0)
    expect(crowdField(stage, 12, none, none, none, new Uint32Array(0)).pit).toBe(false)
  })
})

describe('surfers', () => {
  const metal = song([{ energy: 0.1 }, { energy: 0.5 }, { kind: 'refrain', energy: 0.9, beats: 30 }, { energy: 0.2 }], 'metal')
  it('appear only with slams, are carried to the front and are gone at the section end', () => {
    for (const venue of ['club', 'salle', 'plein-air'] as const) {
      const f = field(venue)
      const t = new DanceContextTracker()
      const n = surferCount(venue)
      const seen: Surfer[] = []
      for (let beat = 0; beat < 126; beat += 0.1) {
        const c = t.at(metal, beat)
        for (let k = 0; k < n; k++) {
          const s = newSurfer()
          if (!surferAt(f, k, c, s)) continue
          expect(beat).toBeGreaterThanOrEqual(64)
          expect(beat).toBeLessThan(94)
          expect(Math.abs(s.x)).toBeLessThan(f.halfW)
          expect(s.y).toBeLessThan(2.2)
          seen.push(s)
        }
      }
      expect(seen.length).toBeGreaterThan(0)
      expect(Math.max(...seen.map((s) => s.y))).toBeGreaterThan(1.7)
      expect(Math.min(...seen.map((s) => s.z))).toBeLessThan(f.frontZ + 0.5)
    }
    expect(['club', 'salle', 'plein-air'].map((v) => surferCount(v as VenueKind))).toEqual([1, 2, 4])
  })

  it('are held by people underneath, and are down before a wall of death opens', () => {
    const chorus = song([{ energy: 0.1 }, { kind: 'refrain', energy: 0.9, beats: 64 }, { kind: 'breakdown', energy: 0.5 }], 'metal')
    for (const venue of ['club', 'salle', 'plein-air'] as const) {
      for (const quality of ['moyenne', 'haute'] as const) {
        const f = field(venue, quality)
        const t = new DanceContextTracker()
        let carried = 0
        let alone = 0
        for (let beat = 32; beat < 96; beat += 0.25) {
          const c = t.at(chorus, beat)
          for (let k = 0; k < surferCount(venue); k++) {
            const s = newSurfer()
            if (!surferAt(f, k, c, s)) continue
            expect(beat).toBeLessThan(88)
            carried++
            let near = Infinity
            for (let i = 0; i < f.n; i++) {
              const m = crowdMove(f, i, c, beat, [s], newCrowdMove())
              near = Math.min(near, Math.hypot(f.x[i] + m.dx - s.x, f.z[i] + m.dz - s.z))
            }
            if (near > 0.7) alone++
          }
        }
        expect(carried, `${venue} ${quality}`).toBeGreaterThan(0)
        expect(alone / carried, `${venue} ${quality}`).toBeLessThan(0.15)
      }
    }
  })

  it('people under a surfer raise both arms', () => {
    const f = field()
    const t = new DanceContextTracker()
    const c = t.at(metal, 72)
    const s: Surfer = { x: f.x[4], y: 1.95, z: f.z[4], tilt: 1, seed: 1 }
    expect(crowdMove(f, 4, c, 72, [s], newCrowdMove())).toMatchObject({ armL: 1, armR: 1 })
  })
})
