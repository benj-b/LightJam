import { describe, expect, it } from 'vitest'
import { createConcertSound } from '../../src/renderer/src/export/concertSound'

/** A buffer whose sample `i` is `base + i` on the left and its opposite on the right. */
function buffer(length: number, base = 0, fill = false): AudioBuffer {
  const data = [0, 1].map((c) => Float32Array.from({ length }, (_, i) => (fill ? (c ? -1 : 1) * (base + i) : 0)))
  return {
    length, numberOfChannels: 2, sampleRate: 10,
    getChannelData: (c: number) => data[c],
    copyToChannel: (s: Float32Array, c: number, at = 0) => data[c].set(s, at)
  } as unknown as AudioBuffer
}
const sound = (): ReturnType<typeof createConcertSound> => createConcertSound((n) => buffer(n))
const left = (b: AudioBuffer): number[] => [...b.getChannelData(0)]

describe('the sound of a concert', () => {
  it('is the songs at their time, with silence between them', () => {
    const s = sound()
    s.put(0, buffer(3, 1, true))
    s.extend(5)
    s.put(5, buffer(2, 10, true))
    s.extend(7)
    expect(s.frames()).toBe(7)
    const all = s.read(0, 7)
    expect(left(all)).toEqual([1, 2, 3, 0, 0, 10, 11])
    expect(all.getChannelData(1)[5]).toBe(-10)
  })

  it('is read across the limits, block after block; a song ends at the end given', () => {
    const s = sound()
    s.put(0, buffer(9, 1, true))
    s.extend(4)
    expect(s.frames()).toBe(4)
    expect(left(s.read(0, 2))).toEqual([1, 2])
    expect(left(s.read(2, 2))).toEqual([3, 4])
    s.put(6, buffer(2, 50, true))
    s.extend(8)
    // The first song was longer than its frames: it goes on until it ends, under the rest.
    expect(left(s.read(6, 2))).toEqual([57, 59])
  })

  it('lets go of the songs already read', () => {
    const s = sound()
    s.put(0, buffer(3, 1, true))
    s.extend(10)
    s.read(0, 2)
    expect(s.held()).toBe(1)
    s.read(2, 1)
    expect(s.held()).toBe(0)
  })
})
