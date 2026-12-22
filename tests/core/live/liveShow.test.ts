import { describe, expect, it } from 'vitest'
import { createLiveShow, matchTempo, type LiveShow } from '@core/live/liveShow'
import { constantGrid } from '@core/time/beatGrid'
import type { BeatGrid, Section, SectionKind, Song } from '@core/model/types'

/** Sections of `beats` beats each: « intro », « couplet* » (free), … */
function song(spec: [string, number][], grid: BeatGrid = constantGrid(120, 600)): Song {
  let at = 0
  const sections: Section[] = spec.map(([k, beats], i) => {
    const kind = k.replace('*', '') as SectionKind
    const s = { id: `s${i}`, name: `${kind} ${i}`, kind, start: at, end: at + beats, free: k.endsWith('*') }
    at += beats
    return s
  })
  return { grid, sections, durationSec: 600 } as unknown as Song
}
const SONG: [string, number][] = [['intro', 16], ['couplet', 32], ['refrain', 32], ['outro', 16]]

/** Runs frames of `frame` ms from `from` during `ms`. */
function run(show: LiveShow, from: number, ms: number, bpm: number | null, frame = 16): number {
  for (let t = from + frame; t < from + ms; t += frame) show.advance(t, bpm)
  show.advance(from + ms, bpm)
  return from + ms
}

describe('tempo guard', () => {
  it('takes a tempo near the planned one, brings double and half back, refuses the others', () => {
    expect(matchTempo(123, 120)).toBe(123)
    expect(matchTempo(240, 120)).toBe(120)
    expect(matchTempo(231, 120)).toBe(115.5)
    expect(matchTempo(61, 120)).toBe(122)
    for (const bad of [93, 162.2, 30, 480, 0, NaN, -5]) expect(matchTempo(bad, 120), `${bad}`).toBeNull()
  })
})

describe('live show', () => {
  it('waits, then follows the received tempo from the press', () => {
    const show = createLiveShow(song(SONG))
    show.advance(5000, 126)
    expect(show.state()).toMatchObject({ phase: 'pret', beat: 0 })
    show.start(10000)
    run(show, 10000, 20000, 126)
    // 20 s at 126 BPM.
    expect(show.state().beat).toBeCloseTo(42, 6)
    expect(show.state()).toMatchObject({ phase: 'joue', section: 1, bpm: 126, source: 'recu' })
  })

  it('without any tempo runs at that of the timeline', () => {
    const show = createLiveShow(song(SONG))
    show.start(0)
    run(show, 0, 10000, null)
    expect(show.state().beat).toBeCloseTo(20, 6)
    expect(show.state().source).toBe('timeline')
  })

  it('a bad tap changes nothing: doubled comes back, absurd keeps the last good tempo', () => {
    const show = createLiveShow(song(SONG))
    show.start(0)
    let t = run(show, 0, 10000, 123)
    t = run(show, t, 5000, 246)
    expect(show.state().bpm).toBeCloseTo(123, 6)
    expect(show.state().source).toBe('recu')
    t = run(show, t, 5000, 93)
    expect(show.state().bpm).toBeCloseTo(123, 6)
    expect(show.state()).toMatchObject({ source: 'ignore', planned: 120 })
    run(show, t, 5000, null)
    expect(show.state().source).toBe('garde')
    expect(show.state().beat).toBeCloseTo((25 * 123) / 60, 6)
  })

  it('follows the tempo changes of the timeline, keeping how much faster the band plays', () => {
    // 120 BPM for 32 beats, then 80.
    const beatTimes = Array.from({ length: 200 }, (_, i) => (i <= 32 ? i * 0.5 : 16 + (i - 32) * 0.75))
    const grid: BeatGrid = {
      beatTimes,
      meters: [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }],
      tempoMarkers: [{ id: 'm', atBeat: 32, ratio: 80 / 120, kind: 'tempo' }]
    }
    const show = createLiveShow(song([['couplet', 32], ['refrain', 64]], grid))
    show.start(0)
    run(show, 0, 20000, 126)
    expect(show.state()).toMatchObject({ section: 1, source: 'ignore' })
    expect(show.state().bpm).toBeCloseTo(84, 6)
  })

  it('a half-time section is still counted in beats of the timeline', () => {
    const grid = constantGrid(120, 600)
    grid.tempoMarkers.push({ id: 'm', atBeat: 0, ratio: 0.5, kind: 'feel' })
    const show = createLiveShow(song(SONG, grid))
    show.start(0)
    run(show, 0, 10000, 120)
    expect(show.state().beat).toBeCloseTo(20, 6)
  })

  it('a long pause of the frames, or a late time, neither loses time nor goes back', () => {
    const a = createLiveShow(song(SONG))
    a.start(0)
    a.advance(16, 126)
    a.advance(20000, 126)
    expect(a.state().beat).toBeCloseTo(42, 6)
    a.advance(19990, 126)
    expect(a.state().beat).toBeCloseTo(42, 6)
    a.advance(20000, 126)
    expect(a.state().beat).toBeCloseTo(42, 6)
  })

  it('realigns on the nearest section start, announced beforehand', () => {
    const show = createLiveShow(song(SONG))
    show.start(0)
    let t = run(show, 0, 12000, null) // Beat 24: 8 after the verse, 24 before the chorus.
    expect(show.state().target).toBe(1)
    show.realign(t)
    expect(show.state().beat).toBe(16)
    t = run(show, t, 14000, null) // Beat 44.
    expect(show.state().target).toBe(2)
    show.realign(t)
    expect(show.state()).toMatchObject({ beat: 48, section: 2 })
    run(show, t, 1000, null)
    expect(show.state().beat).toBeCloseTo(50, 6)
  })

  it('a free section waits at its end for the press, which may come before', () => {
    const show = createLiveShow(song([['intro*', 16], ['couplet', 32], ['silence*', 8], ['refrain', 16]]))
    show.start(0)
    let t = run(show, 0, 30000, null)
    expect(show.state()).toMatchObject({ phase: 'attend', section: 0, target: 1 })
    expect(show.state().beat).toBeLessThan(16)
    show.start(t)
    expect(show.state()).toMatchObject({ phase: 'joue', beat: 16, section: 1 })
    t = run(show, t, 17000, null) // Beat 50, in the second free section.
    expect(show.state()).toMatchObject({ section: 2, target: 3 })
    show.realign(t)
    expect(show.state()).toMatchObject({ beat: 56, section: 3 })
  })

  it('a bounce of the start press does not leave a free intro', () => {
    const show = createLiveShow(song([['intro*', 16], ['couplet', 32]]))
    show.start(0)
    show.start(400)
    expect(show.state().section).toBe(0)
    show.start(1500)
    expect(show.state().section).toBe(1)
  })

  it('start does nothing in the middle of a song; realign and stop nothing before it', () => {
    const show = createLiveShow(song(SONG))
    show.realign(0)
    expect(show.state()).toMatchObject({ phase: 'pret', beat: 0 })
    show.start(0)
    const t = run(show, 0, 10000, null)
    show.start(t)
    expect(show.state().beat).toBeCloseTo(20, 6)
    show.stop()
    expect(show.state()).toMatchObject({ phase: 'pret', beat: 0 })
  })

  it('a tempo only passed through does not become the one that is kept', () => {
    for (const passing of [114.3, 100]) {
      const show = createLiveShow(song([['couplet', 400]]))
      show.start(0)
      let t = run(show, 0, 60000, 120)
      t = run(show, t, 1500, passing)
      run(show, t, 60000, 93)
      // 120 BPM but for those 1.5 s.
      expect(Math.abs(show.state().beat - 243), `${passing}`).toBeLessThan(0.7)
    }
  })

  it('on a grid that wobbles, what is kept is the tempo of the band, not of one moment', () => {
    // An imported song: up to 4 % off, back and forth over four bars.
    const beatTimes = [0]
    for (let i = 0; i < 700; i++) beatTimes.push(beatTimes[i] + 0.5 * (1 + 0.04 * Math.sin(i * 0.4)))
    const grid: BeatGrid = { beatTimes, meters: [{ atBeat: 0, beatsPerBar: 4, denominator: 4 }], tempoMarkers: [] }
    for (let cut = 40000; cut < 48000; cut += 170) {
      const show = createLiveShow(song([['couplet', 600]], grid))
      show.start(0)
      run(show, run(show, 0, cut, 126), 60000, null)
      expect(Math.abs(show.state().beat - ((cut + 60000) * 126) / 60000), `${cut}`).toBeLessThan(1.3)
    }
  })

  it('the tempo heard before the start is kept, as shown, if nothing usable follows', () => {
    const show = createLiveShow(song(SONG))
    run(show, 0, 10000, 126)
    run(show, 10000, 1000, 93)
    expect(show.state().bpm).toBeCloseTo(126, 6)
    show.start(11000)
    run(show, 11000, 20000, 93)
    expect(show.state().beat).toBeCloseTo(42, 6)
  })

  it('a second press at once does not restart the part', () => {
    const show = createLiveShow(song(SONG))
    show.start(0)
    const t = run(show, 0, 12000, null)
    show.realign(t)
    run(show, t, 400, null)
    show.realign(t + 400)
    expect(show.state().beat).toBeCloseTo(16.8, 6)
  })

  it('ends on the last beat, and starts again from the beginning', () => {
    const show = createLiveShow(song(SONG))
    show.start(0)
    const t = run(show, 0, 60000, null)
    expect(show.state()).toMatchObject({ phase: 'fini', beat: 96, section: 3 })
    show.realign(t)
    expect(show.state().phase).toBe('fini')
    show.start(t + 5000)
    expect(show.state()).toMatchObject({ phase: 'joue', beat: 0 })
  })

  it('skips a leading silence; copes with one section, a last free one, and none', () => {
    const quiet = createLiveShow(song([['silence', 8], ['intro', 16]]))
    quiet.start(0)
    expect(quiet.state()).toMatchObject({ beat: 8, section: 1 })
    const one = createLiveShow(song([['autre', 16]]))
    one.start(0)
    const t = run(one, 0, 1000, null)
    one.realign(t)
    expect(one.state()).toMatchObject({ beat: 0, target: 0 })
    const last = createLiveShow(song([['couplet', 8], ['outro*', 8]]))
    last.start(0)
    run(last, 0, 20000, null)
    expect(last.state().phase).toBe('fini')
    const none = createLiveShow({ ...song([]), grid: constantGrid(120, 10), durationSec: 10 })
    none.start(0)
    expect(none.state()).toMatchObject({ phase: 'joue', section: -1, target: null })
    none.realign(100)
    run(none, 0, 11000, null)
    expect(none.state()).toMatchObject({ phase: 'fini', beat: 20 })
  })

  it('only silences: starts at the first one', () => {
    const show = createLiveShow(song([['silence', 8], ['silence', 8]]))
    show.start(0)
    expect(show.state()).toMatchObject({ phase: 'joue', beat: 0 })
  })
})
