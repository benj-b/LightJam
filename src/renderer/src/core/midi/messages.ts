export type MidiMessage =
  | { kind: 'clock' | 'start' | 'continue' | 'stop' }
  /** Song position, in beats from the start. */
  | { kind: 'position'; beat: number }
  | { kind: 'program'; channel: number; program: number }
  | { kind: 'control'; channel: number; controller: number; value: number }
  | { kind: 'note'; channel: number; note: number; velocity: number; on: boolean }
  | { kind: 'other' }

const OTHER: MidiMessage = { kind: 'other' }

/**
 * One message as Web MIDI delivers it (always whole, status byte first). Channels are counted
 * from 1. Null for what says nothing: an empty message, or active sensing.
 */
export function parseMidi(data: Uint8Array): MidiMessage | null {
  if (data.length === 0) return null
  const [status, a, b] = data
  switch (status) {
    case 0xfe:
      return null
    case 0xf8:
      return { kind: 'clock' }
    case 0xfa:
      return { kind: 'start' }
    case 0xfb:
      return { kind: 'continue' }
    case 0xfc:
      return { kind: 'stop' }
    case 0xf2:
      // Counted in sixteenth notes on the wire.
      return data.length < 3 ? OTHER : { kind: 'position', beat: (a + b * 128) / 4 }
  }
  const channel = (status & 0x0f) + 1
  const type = status & 0xf0
  if (type === 0xc0 && data.length >= 2) return { kind: 'program', channel, program: a }
  if (data.length < 3) return OTHER
  if (type === 0xb0) return { kind: 'control', channel, controller: a, value: b }
  // A note sent with no velocity is a release.
  if (type === 0x90) return { kind: 'note', channel, note: a, velocity: b, on: b > 0 }
  if (type === 0x80) return { kind: 'note', channel, note: a, velocity: b, on: false }
  return OTHER
}

/** The message in words, for the user. */
export function describeMidi(m: MidiMessage): string {
  switch (m.kind) {
    case 'clock':
      return 'Horloge'
    case 'start':
      return 'Départ'
    case 'continue':
      return 'Reprise'
    case 'stop':
      return 'Arrêt'
    case 'position':
      return `Position : temps ${Math.floor(m.beat) + 1}`
    case 'program':
      return `Changement de preset ${m.program}, canal ${m.channel}`
    case 'control': {
      const bank = m.controller === 0 || m.controller === 32 ? ' (banque)' : ''
      return `Commande ${m.controller} = ${m.value}, canal ${m.channel}${bank}`
    }
    case 'note':
      return m.on
        ? `Note ${m.note} appuyée (force ${m.velocity}), canal ${m.channel}`
        : `Note ${m.note} relâchée, canal ${m.channel}`
    case 'other':
      return 'Autre message'
  }
}

export function toHex(data: Uint8Array): string {
  return [...data].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')
}
