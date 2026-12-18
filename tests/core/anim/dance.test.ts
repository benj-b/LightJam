import { describe, expect, it } from 'vitest'
import {
  CROWD_FRONT_Z,
  CROWD_SPACING,
  DanceContextTracker,
  crowdCount,
  crowdLayout,
  crowdPose,
  hashSeed,
  musicianPose,
  type Pose
} from '@core/anim/dance'
import type { EnergyClass } from '@core/autoprog/energy'
import { MOODS } from '@core/analysis/mood'
import { createEmptyProject, VENUE_PRESETS } from '@core/model/defaults'
import { beatToSeconds, constantGrid } from '@core/time/beatGrid'
import type { Song, Vec3 } from '@core/model/types'

const guitar = (beat: number, energy: EnergyClass, free = false, sec?: number): Pose =>
  musicianPose({ beat, energy, free, instrument: 'guitare', seed: 7, sec })

/** Largest lift over one beat, sampled every 1/100 beat. */
function maxCrowdLift(energy: EnergyClass, moodEnergy: number, seed = 3): number {
  let max = 0
  for (let i = 0; i <= 100; i++) {
    const p = crowdPose({ beat: 8 + i / 100, energy, free: false, moodEnergy, seed })
    max = Math.max(max, p.lift)
  }
  return max
}

function minDistance(points: Vec3[]): number {
  let min = Infinity
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      min = Math.min(min, Math.hypot(points[i].x - points[j].x, points[i].z - points[j].z))
  return min
}

describe('musicianPose', () => {
  it('a guitarist lands on the beat and peaks at the half beat in a high section', () => {
    expect(guitar(4, 'haute').lift).toBe(0)
    expect(guitar(4.5, 'haute').lift).toBeCloseTo(0.15, 6)
    expect(guitar(4.5, 'moyenne').lift).toBeCloseTo(0.06, 6)
    expect(guitar(4.5, 'basse').lift).toBeCloseTo(0.02, 6)
  })

  it('nods the head on every beat', () => {
    expect(guitar(4, 'haute').headBob).toBeCloseTo(1, 6)
    expect(guitar(4.5, 'haute').headBob).toBeCloseTo(0, 6)
    expect(guitar(5, 'haute').headBob).toBeCloseTo(1, 6)
  })

  it('the drummer never lifts, but sways and nods', () => {
    let swayed = false
    for (let b = 0; b < 8; b += 0.125) {
      for (const energy of ['basse', 'moyenne', 'haute'] as const) {
        const p = musicianPose({ beat: b, energy, free: false, instrument: 'batterie', seed: 1 })
        expect(p.lift).toBe(0)
        if (p.sway !== 0) swayed = true
      }
    }
    expect(swayed).toBe(true)
    expect(
      musicianPose({ beat: 2, energy: 'haute', free: false, instrument: 'batterie', seed: 1 })
        .headBob
    ).toBeGreaterThan(0.5)
  })

  it('does not lift in a free section, and sways slowly over 4 s of song time', () => {
    for (let b = 0; b < 8; b += 0.125) expect(guitar(b, 'haute', true).lift).toBe(0)
    // Period of 4 s on `sec`, whatever the beat.
    const a = guitar(3, 'haute', true, 10)
    const b = guitar(17, 'haute', true, 14)
    expect(b.sway).toBeCloseTo(a.sway, 9)
    expect(guitar(3, 'haute', true, 11).sway).not.toBeCloseTo(a.sway, 3)
    // Without `sec`, beat × 0.5 stands for the seconds.
    expect(guitar(20, 'haute', true).sway).toBeCloseTo(guitar(0, 'haute', true, 10).sway, 9)
  })

  it('different member seeds sway differently', () => {
    const a = musicianPose({
      beat: 3.25,
      energy: 'haute',
      free: false,
      instrument: 'chant',
      seed: 1
    })
    const b = musicianPose({
      beat: 3.25,
      energy: 'haute',
      free: false,
      instrument: 'chant',
      seed: 2
    })
    expect(a.sway).not.toBe(b.sway)
  })

  it('fills the given output object', () => {
    const out: Pose = { lift: -1, sway: -1, armsUp: -1, headBob: -1 }
    const r = musicianPose(
      { beat: 4.5, energy: 'haute', free: false, instrument: 'basse', seed: 1 },
      out
    )
    expect(r).toBe(out)
    expect(out.lift).toBeCloseTo(0.15, 6)
    expect(out.armsUp).toBe(0)
  })
})

describe('crowdPose', () => {
  it('raises arms with mood energy 1 in a high section', () => {
    const p = crowdPose({ beat: 8.3, energy: 'haute', free: false, moodEnergy: 1, seed: 5 })
    expect(p.armsUp).toBe(1)
    expect(
      crowdPose({ beat: 8.3, energy: 'moyenne', free: false, moodEnergy: 1, seed: 5 }).armsUp
    ).toBe(0)
  })

  it('barely lifts with mood energy 0.3', () => {
    expect(maxCrowdLift('haute', 0.3)).toBeLessThan(0.01)
  })

  it('jumps higher on an aggressive mood than on a dreamy one (high section)', () => {
    const agressif = maxCrowdLift('haute', MOODS.agressif.crowdEnergy)
    const planant = maxCrowdLift('haute', MOODS.planant.crowdEnergy)
    expect(agressif).toBeGreaterThan(planant)
    // A = 0.25 × e with e = clamp(1 × 1.2) = 1, times the ×0.8–1.2 personal amplitude.
    expect(agressif).toBeGreaterThanOrEqual(0.25 * 0.8 - 1e-3)
    expect(agressif).toBeLessThanOrEqual(0.25 * 1.2 + 1e-9)
  })

  it('two different seeds give different poses at the same beat', () => {
    const a = crowdPose({ beat: 8.3, energy: 'haute', free: false, moodEnergy: 1, seed: 1 })
    const b = crowdPose({ beat: 8.3, energy: 'haute', free: false, moodEnergy: 1, seed: 2 })
    expect(a).not.toEqual(b)
  })

  it('is deterministic', () => {
    const o = { beat: 12.7, energy: 'haute' as const, free: false, moodEnergy: 0.8, seed: 42 }
    expect(crowdPose(o)).toEqual(crowdPose({ ...o }))
  })

  it('does not lift nor raise arms in a free section', () => {
    for (let b = 0; b < 4; b += 0.1) {
      const p = crowdPose({ beat: b, energy: 'haute', free: true, moodEnergy: 1, seed: 9, sec: b })
      expect(p.lift).toBe(0)
      expect(p.armsUp).toBe(0)
    }
  })
})

describe('crowdCount', () => {
  it('scales the venue crowd by quality', () => {
    expect(crowdCount('salle', 'moyenne')).toBe(90)
    expect(crowdCount('salle', 'haute')).toBe(150)
    expect(crowdCount('club', 'basse')).toBe(10)
    expect(crowdCount('plein-air', 'haute')).toBe(400)
  })
})

describe('crowdLayout', () => {
  const stage = createEmptyProject('t', 'salle').stage
  const depth = VENUE_PRESETS.salle.audienceDepth

  it('places everyone in front of the stage, at least 0.45 m apart', () => {
    const pts = crowdLayout(150, stage, depth, 1)
    expect(pts).toHaveLength(150)
    for (const p of pts) {
      expect(p.z).toBeGreaterThan(0.5)
      expect(p.z).toBeLessThanOrEqual(depth)
      expect(p.y).toBe(0)
    }
    expect(minDistance(pts)).toBeGreaterThanOrEqual(CROWD_SPACING)
    expect(CROWD_SPACING).toBe(0.45)
    expect(CROWD_FRONT_Z).toBeGreaterThan(0.5)
  })

  it('is denser near the stage', () => {
    const pts = crowdLayout(150, stage, depth, 2)
    const mid = (CROWD_FRONT_Z + depth) / 2
    const front = pts.filter((p) => p.z < mid).length
    expect(front).toBeGreaterThan(pts.length - front)
  })

  it('is deterministic for a seed', () => {
    expect(crowdLayout(60, stage, depth, 3)).toEqual(crowdLayout(60, stage, depth, 3))
    expect(crowdLayout(60, stage, depth, 3)).not.toEqual(crowdLayout(60, stage, depth, 4))
  })

  it('returns fewer people rather than break the spacing when over-full', () => {
    const club = createEmptyProject('t', 'club').stage
    const pts = crowdLayout(5000, club, VENUE_PRESETS.club.audienceDepth, 1)
    expect(pts.length).toBeGreaterThan(50)
    expect(pts.length).toBeLessThan(5000)
    for (const p of pts) expect(p.z).toBeGreaterThan(0.5)
    expect(minDistance(pts)).toBeGreaterThanOrEqual(CROWD_SPACING)
  })

  it('returns nothing for a zero count', () => {
    expect(crowdLayout(0, stage, depth, 1)).toEqual([])
  })
})

describe('hashSeed', () => {
  it('mixes a base seed and an index into distinct seeds', () => {
    const seeds = new Set(Array.from({ length: 100 }, (_, i) => hashSeed(17, i)))
    expect(seeds.size).toBe(100)
    expect(hashSeed(17, 3)).toBe(hashSeed(17, 3))
  })
})

describe('DanceContextTracker', () => {
  function makeSong(): Song {
    return {
      kind: 'compo',
      title: 't',
      artist: null,
      mood: 'agressif',
      audioFileName: 'a.wav',
      durationSec: 40,
      grid: constantGrid(120, 40),
      sections: [
        { id: 's1', name: 'Intro', start: 0, end: 16, free: false },
        { id: 's2', name: 'Couplet', start: 16, end: 32, free: true },
        { id: 's3', name: 'Refrain', start: 32, end: 48, free: false },
        { id: 's4', name: 'Pont', start: 56, end: 64, free: false }
      ],
      energyPerBeat: [
        ...Array(16).fill(0.1),
        ...Array(16).fill(0.4),
        ...Array(16).fill(0.9),
        ...Array(8).fill(0.5),
        ...Array(8).fill(0.3)
      ],
      kicks: [],
      mode: 'majeur'
    }
  }

  it('without a song: medium energy, not free, mood energy 0.5', () => {
    const t = new DanceContextTracker()
    const c = t.at(null, 3)
    expect(c.energy).toBe('moyenne')
    expect(c.free).toBe(false)
    expect(c.moodEnergy).toBe(0.5)
    expect(c.sec).toBeUndefined()
  })

  it('finds the section at the playhead, forward and backward', () => {
    const song = makeSong()
    const t = new DanceContextTracker()
    expect(t.at(song, 2).energy).toBe('basse')
    expect(t.at(song, 20)).toMatchObject({ free: true })
    expect(t.at(song, 40)).toMatchObject({ energy: 'haute', free: false })
    expect(t.at(song, 10).energy).toBe('basse')
    expect(t.at(song, 60).free).toBe(false)
    expect(t.at(song, 40).moodEnergy).toBe(MOODS.agressif.crowdEnergy)
    expect(t.at(song, 40).sec).toBeCloseTo(beatToSeconds(song.grid, 40), 9)
  })

  it('outside every section: medium energy, not free', () => {
    const song = makeSong()
    const t = new DanceContextTracker()
    expect(t.at(song, 50)).toMatchObject({ energy: 'moyenne', free: false })
    expect(t.at(song, -2)).toMatchObject({ energy: 'moyenne', free: false })
    expect(t.at(song, 70)).toMatchObject({ energy: 'moyenne', free: false })
  })

  it('recomputes the energy classes when the song object changes', () => {
    const song = makeSong()
    const t = new DanceContextTracker()
    expect(t.at(song, 40).energy).toBe('haute')
    const quiet = {
      ...song,
      energyPerBeat: song.energyPerBeat.map((e, i) => (i >= 32 && i < 48 ? 0 : e))
    }
    expect(t.at(quiet, 40).energy).not.toBe('haute')
  })
})
