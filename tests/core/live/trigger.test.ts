import { describe, expect, it } from 'vitest'
import { createTriggerFilter, triggerOf } from '@core/live/trigger'
import { parseMidi } from '@core/midi/messages'

const of = (...bytes: number[]): ReturnType<typeof triggerOf> =>
  triggerOf(parseMidi(Uint8Array.from(bytes))!)

describe('footswitch triggers', () => {
  it('names the message, and tells presets, commands and notes apart', () => {
    expect(of(0xc0, 12)).toMatchObject({ key: 'pc/1/12', label: 'Preset 12, canal 1' })
    expect(of(0xb0, 43, 127)).toMatchObject({ key: 'cc/1/43', label: 'Commande 43, canal 1' })
    expect(of(0xb0, 43, 0)).toMatchObject({ key: 'cc/1/43' })
    // Two switches may share a command with two values.
    expect(of(0xb0, 43, 5)).toMatchObject({ key: 'cc/1/43/5', label: 'Commande 43 = 5, canal 1' })
    expect(of(0x91, 60, 90)).toMatchObject({ key: 'note/2/60', label: 'Note 60, canal 2' })
    for (const m of [[0x80, 60, 0], [0xf8], [0xfa], [0xe0, 0, 64]]) expect(of(...m)).toBeNull()
  })

  it('a momentary pedal counts once per press, a toggling one at each press', () => {
    const on = of(0xb0, 43, 127)!
    const off = of(0xb0, 43, 0)!
    const momentary = createTriggerFilter()
    expect([momentary(on, 0), momentary(off, 200), momentary(on, 3000), momentary(off, 3400)]).toEqual([
      true, false, true, false
    ])
    const toggle = createTriggerFilter()
    expect([toggle(on, 0), toggle(off, 8000), toggle(on, 20000)]).toEqual([true, true, true])
  })

  it('a pedal known to come back up never counts for its release, however long it is held', () => {
    const on = of(0xb0, 43, 127)!
    const off = of(0xb0, 43, 0)!
    const accept = createTriggerFilter()
    expect([accept(on, 0, true), accept(off, 5000, true), accept(on, 9000, true)]).toEqual([true, false, true])
  })

  it('a message sent twice at once counts once; two pedals do not hide each other', () => {
    const accept = createTriggerFilter()
    const a = of(0xc0, 1)!
    expect([accept(a, 0), accept(a, 20), accept(of(0xc0, 2)!, 30), accept(a, 1000)]).toEqual([
      true, false, true, true
    ])
  })
})
