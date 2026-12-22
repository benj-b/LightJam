import { describe, expect, it } from 'vitest'
import { describeMidi, parseMidi, toHex } from '@core/midi/messages'

const text = (...bytes: number[]): string | null => {
  const m = parseMidi(Uint8Array.from(bytes))
  return m && describeMidi(m)
}

describe('MIDI messages', () => {
  it('reads what a floor unit sends, channels counted from 1', () => {
    expect(parseMidi(Uint8Array.of(0xc0, 12))).toEqual({ kind: 'program', channel: 1, program: 12 })
    expect(parseMidi(Uint8Array.of(0xbf, 43, 127))).toEqual({
      kind: 'control', channel: 16, controller: 43, value: 127
    })
    expect(text(0xc0, 12)).toBe('Changement de preset 12, canal 1')
    expect(text(0xbf, 43, 127)).toBe('Commande 43 = 127, canal 16')
    expect(text(0xb0, 0, 1)).toBe('Commande 0 = 1, canal 1 (banque)')
    expect(text(0xb0, 32, 1)).toBe('Commande 32 = 1, canal 1 (banque)')
    expect(text(0x90, 60, 100)).toBe('Note 60 appuyée (force 100), canal 1')
    expect(text(0x80, 60, 0)).toBe('Note 60 relâchée, canal 1')
    expect(text(0x90, 60, 0)).toBe('Note 60 relâchée, canal 1')
  })

  it('reads the transport messages', () => {
    expect(text(0xf8)).toBe('Horloge')
    expect(text(0xfa)).toBe('Départ')
    expect(text(0xfb)).toBe('Reprise')
    expect(text(0xfc)).toBe('Arrêt')
    // 0x10 + 2 × 128 = 272 sixteenths = 68 beats.
    expect(text(0xf2, 0x10, 0x02)).toBe('Position : temps 69')
  })

  it('names anything else without failing, and skips empty messages and active sensing', () => {
    expect(text(0xe0, 0, 64)).toBe('Autre message')
    expect(text(0xf0, 1, 2, 0xf7)).toBe('Autre message')
    expect(text(0xc0)).toBe('Autre message')
    expect(text(0x12)).toBe('Autre message')
    expect(text()).toBeNull()
    expect(text(0xfe)).toBeNull()
    expect(toHex(Uint8Array.of(0xb0, 7, 127))).toBe('B0 07 7F')
  })
})
