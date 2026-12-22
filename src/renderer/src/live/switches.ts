/** What a footswitch can do in live. */
export type LiveAction = 'depart' | 'recaler'
export interface Switch {
  key: string
  label: string
  /** It sends a zero when it comes back up, seen when learning it. */
  momentary: boolean
}
export type Switches = Record<LiveAction, Switch | null>

const STORAGE_KEY = 'lightjam.liveSwitches'

function readSwitch(v: unknown): Switch | null {
  if (typeof v !== 'object' || v === null) return null
  const { key, label, momentary } = v as Record<string, unknown>
  return typeof key === 'string' && typeof label === 'string'
    ? { key, label, momentary: momentary === true }
    : null
}

/** The footswitches learned on this computer: they belong to the rig, not to a song. */
export function readSwitches(): Switches {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    const saved = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>
    return { depart: readSwitch(saved.depart), recaler: readSwitch(saved.recaler) }
  } catch {
    return { depart: null, recaler: null }
  }
}

export function writeSwitches(s: Switches): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch {
    // Storage unavailable: they are learned again next time.
  }
}
