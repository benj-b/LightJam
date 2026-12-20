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
import { beatToSeconds, constantGrid, feltBeat } from '@core/time/beatGrid'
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

  describe('playing context (felt beat, section, bar, kick)', () => {
    function feelSong(): Song {
      const grid = constantGrid(120, 40)
      return {
        kind: 'compo',
        title: 't',
        artist: null,
        mood: 'agressif',
        audioFileName: 'a.wav',
        durationSec: 40,
        grid: {
          ...grid,
          meters: [
            { atBeat: 0, beatsPerBar: 4, denominator: 4 },
            { atBeat: 48, beatsPerBar: 3, denominator: 4 }
          ],
          // ×½ from beat 16 to 32, back to ×1 after.
          tempoMarkers: [
            { id: 'f2', atBeat: 32, ratio: 1, kind: 'feel' },
            { id: 'f1', atBeat: 16, ratio: 0.5, kind: 'feel' },
            { id: 't', atBeat: 8, ratio: 2, kind: 'tempo' }
          ]
        },
        sections: [
          { id: 's2', name: 'Breakdown', kind: 'breakdown', start: 16, end: 32, free: false },
          { id: 's1', name: 'Couplet', kind: 'couplet', start: 0, end: 16, free: false },
          { id: 's3', name: 'Refrain', kind: 'refrain', start: 32, end: 56, free: false },
          { id: 's4', name: 'Outro', kind: 'outro', start: 60, end: 70, free: true }
        ],
        energyPerBeat: Array(80).fill(0.5),
        kicks: [1, 4, 17, 18.5, 40, 61],
        mode: 'majeur',
        genre: 'rock',
        mainColor: { r: 1, g: 0, b: 0 },
        mainColorCustom: false,
        programSeed: 1,
        baseBpm: 120
      }
    }

    it('felt beat equals feltBeat, forward, backward and after jumps', () => {
      const song = feelSong()
      const t = new DanceContextTracker()
      for (const b of [-3, 0, 5, 16, 17.5, 24, 31.99, 32, 40, 70, 12, 3, 66, -1, 25]) {
        expect(t.at(song, b).felt).toBeCloseTo(feltBeat(song.grid, b), 12)
      }
    })

    it('section id, kind, felt start and end, previous contiguous section', () => {
      const song = feelSong()
      const t = new DanceContextTracker()
      expect(t.at(song, 20)).toMatchObject({
        sectionId: 's2',
        sectionKind: 'breakdown',
        sectionFeltStart: 16,
        sectionFeltEnd: 24,
        prevSectionId: 's1',
        felt: 18
      })
      expect(t.at(song, 40)).toMatchObject({ sectionId: 's3', sectionFeltStart: 24, sectionFeltEnd: 48, prevSectionId: 's2' })
      expect(t.at(song, 2)).toMatchObject({ sectionId: 's1', sectionFeltStart: 0, prevSectionId: null })
      // s4 starts after a gap: no previous section.
      expect(t.at(song, 62)).toMatchObject({ sectionId: 's4', prevSectionId: null })
      expect(t.at(song, 58)).toMatchObject({ sectionId: null, sectionKind: null, prevSectionId: null })
    })

    it('neighbour sections: kind, energy, free, felt start and bar of the previous one; the next contiguous one', () => {
      const song = feelSong()
      const t = new DanceContextTracker()
      expect(t.at(song, 20)).toMatchObject({
        prevSectionKind: 'couplet',
        prevEnergy: 'moyenne',
        prevFree: false,
        prevSectionFeltStart: 0,
        prevBeatsPerBar: 4,
        nextSectionId: 's3',
        nextSectionKind: 'refrain',
        nextEnergy: 'moyenne',
        nextFree: false
      })
      expect(t.at(song, 40)).toMatchObject({ prevSectionKind: 'breakdown', prevSectionFeltStart: 16 })
      const none = {
        prevSectionKind: null,
        prevEnergy: 'moyenne',
        prevFree: false,
        prevSectionFeltStart: 0,
        prevBeatsPerBar: 4
      }
      expect(t.at(song, 2)).toMatchObject({ ...none, nextSectionId: 's2' })
      // s3 ends before a gap: no next section.
      expect(t.at(song, 40)).toMatchObject({ nextSectionId: null, nextSectionKind: null, nextFree: false })
      const noNext = { nextSectionId: null, nextSectionKind: null, nextEnergy: 'moyenne', nextFree: false }
      expect(t.at(song, 62)).toMatchObject({ ...none, ...noNext })
      expect(t.at(song, 58)).toMatchObject({ ...none, ...noNext })
      expect(new DanceContextTracker().at(null, 3)).toMatchObject({ ...none, ...noNext })
      // s3 stretched to s4 (free outro, forced low), its last bars in 3/4.
      const joined = feelSong()
      joined.sections[2].end = 60
      const u = new DanceContextTracker()
      expect(u.at(joined, 40)).toMatchObject({ nextSectionId: 's4', nextSectionKind: 'outro', nextEnergy: 'basse', nextFree: true })
      expect(u.at(joined, 62)).toMatchObject({
        prevSectionId: 's3',
        prevSectionKind: 'refrain',
        prevSectionFeltStart: 24,
        prevBeatsPerBar: 3,
        nextSectionId: null
      })
    })

    it('beats per bar of the meter in force', () => {
      const song = feelSong()
      const t = new DanceContextTracker()
      expect(t.at(song, 10).beatsPerBar).toBe(4)
      expect(t.at(song, 50).beatsPerBar).toBe(3)
      expect(t.at(song, 47.9).beatsPerBar).toBe(4)
    })

    it('felt beats since the last kick, Infinity before the first one', () => {
      const song = feelSong()
      const t = new DanceContextTracker()
      expect(t.at(song, 0.5).sinceKick).toBe(Infinity)
      expect(t.at(song, 1).sinceKick).toBe(0)
      expect(t.at(song, 3)).toMatchObject({ sinceKick: 2 })
      // Half-time: 3 song beats after the kick at 17 are 1.5 felt beats.
      expect(t.at(song, 20).sinceKick).toBeCloseTo(feltBeat(song.grid, 20) - feltBeat(song.grid, 18.5), 12)
      expect(t.at(song, 18).sinceKick).toBeCloseTo(0.5, 12)
      // Jumps both ways.
      expect(t.at(song, 65).sinceKick).toBeCloseTo(4, 12)
      expect(t.at(song, 4.1).sinceKick).toBeCloseTo(0.1, 12)
      expect(t.at(song, 0).sinceKick).toBe(Infinity)
      expect(t.at(song, 45).sinceKick).toBeCloseTo(5, 12)
      expect(t.at(song, 45.05).sinceKick).toBeCloseTo(5.05, 12)
    })

    it('without a song: felt = beat, no section, no kick, 4 beats per bar', () => {
      const t = new DanceContextTracker()
      expect(t.at(null, 7.5)).toMatchObject({
        felt: 7.5,
        sectionId: null,
        sectionKind: null,
        prevSectionId: null,
        beatsPerBar: 4,
        sinceKick: Infinity
      })
    })
  })
})
