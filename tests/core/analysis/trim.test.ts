import { describe, expect, it } from 'vitest'
import { cutMono, findBlanks, trimOf } from '@core/analysis/trim'

const RATE = 8000
/** `[seconds, level]` parts of a 200 Hz tone, one after the other. */
function sound(...parts: [number, number][]): { samples: Float32Array; sampleRate: number } {
  const samples = parts.flatMap(([sec, level]) =>
    Array.from(
      { length: Math.round(sec * RATE) },
      (_, i) => level * Math.sin((i / RATE) * 400 * Math.PI)
    )
  )
  return { samples: new Float32Array(samples), sampleRate: RATE }
}

describe('findBlanks', () => {
  it('leaves a little air around the music', () => {
    const trim = findBlanks(sound([3, 0], [10, 0.5], [6, 0]))!
    expect(trim.start).toBeCloseTo(2.8, 1)
    expect(trim.end).toBeCloseTo(13.5, 1)
  })

  it('a faint hiss is a blank; a soft intro is music', () => {
    expect(findBlanks(sound([3, 0.0005], [10, 0.5]))!.start).toBeCloseTo(2.8, 1)
    expect(findBlanks(sound([3, 0.01], [10, 0.5]))).toBeNull()
  })

  it('a click in the blank does not hide it', () => {
    const s = sound([3, 0], [10, 0.5])
    s.samples[RATE] = 0.05
    expect(findBlanks(s)!.start).toBeCloseTo(2.8, 1)
  })

  it('cuts only the side that has a blank, and nothing for a short one', () => {
    expect(findBlanks(sound([10, 0.5], [4, 0]))).toMatchObject({ start: 0 })
    expect(findBlanks(sound([4, 0], [10, 0.5]))!.end).toBe(14)
    expect(findBlanks(sound([0.3, 0], [10, 0.5], [0.8, 0]))).toBeNull()
  })

  it('silence has nothing to keep: left whole', () => {
    expect(findBlanks(sound([10, 0]))).toBeNull()
    expect(findBlanks({ samples: new Float32Array(0), sampleRate: RATE })).toBeNull()
  })
})

describe('cutMono', () => {
  it('keeps the samples between the two points, as its own copy', () => {
    const audio = { samples: new Float32Array([0, 1, 2, 3, 4, 5]), sampleRate: 2 }
    expect([...cutMono(audio, { start: 1, end: 2.5 }).samples]).toEqual([2, 3, 4])
    const whole = cutMono(audio)
    expect(whole.samples).toEqual(audio.samples)
    expect(whole.samples).not.toBe(audio.samples)
  })
})

describe('trimOf', () => {
  it('the whole song is no cut', () => {
    expect(trimOf(0, 10, 10)).toBeNull()
    expect(trimOf(1, 10, 10)).toEqual({ start: 1, end: 10 })
  })
})
