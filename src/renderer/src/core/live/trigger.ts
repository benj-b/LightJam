import type { MidiMessage } from '../midi/messages'

/** A message a footswitch may send. */
export interface Trigger {
  /** Same key, same footswitch. */
  key: string
  /** In words, for the user. */
  label: string
  /** The message may be a pedal coming back up. */
  low: boolean
}

/** The same message again this soon is the same press. */
const REPEAT_MS = 150
/** A zero this soon after the press is the pedal coming back up. */
const RELEASE_MS = 600

/** What a message triggers; null for those no footswitch sends on a press. */
export function triggerOf(m: MidiMessage): Trigger | null {
  switch (m.kind) {
    case 'program':
      return {
        key: `pc/${m.channel}/${m.program}`,
        label: `Preset ${m.program}, canal ${m.channel}`,
        low: false
      }
    case 'control': {
      const key = `cc/${m.channel}/${m.controller}`
      // Off and on belong to one switch; other values may tell several switches apart.
      if (m.value === 0 || m.value === 127) {
        return { key, label: `Commande ${m.controller}, canal ${m.channel}`, low: m.value === 0 }
      }
      return {
        key: `${key}/${m.value}`,
        label: `Commande ${m.controller} = ${m.value}, canal ${m.channel}`,
        low: false
      }
    }
    case 'note':
      if (!m.on) return null
      return {
        key: `note/${m.channel}/${m.note}`,
        label: `Note ${m.note}, canal ${m.channel}`,
        low: false
      }
    default:
      return null
  }
}

/**
 * Tells presses from the messages around them. Some pedals send 127 then 0 at each press, others
 * 127 at one press and 0 at the next one: only the time between them tells.
 */
export function createTriggerFilter(): (t: Trigger, ms: number) => boolean {
  const pressed = new Map<string, number>()
  return (t, ms) => {
    const last = pressed.get(t.key)
    if (last !== undefined && ms - last < (t.low ? RELEASE_MS : REPEAT_MS)) return false
    pressed.set(t.key, ms)
    return true
  }
}
