import type { Beat, Id, Project, RGB } from '../model/types'
import type { TransitionKind } from './setlist'
import type { Walk } from './walk'

/** Seconds the light of a song takes to go out, or to become the waiting light. */
export const OUT_SEC = 0.8
/** Each way of the short black that hides a change of scene from a lit stage. */
export const DIP_SEC = 0.4
/** The next song's light takes over in this time, from its first beat. */
const IN_SEC = 0.25
/** The musicians are in their new place this long before the first beat. */
export const ARRIVE_SEC = 0.3
/** Light on the empty stage, the band walks on, then the first song starts. */
export const OPENING_SEC = 7
/** After the last song: the band walks off, then the light goes. */
export const CLOSING_SEC = 6
/** The band goes off between two songs: the least it needs to come back. */
export const COME_BACK_SEC = 3.5

/** When the band has left the stage, `sec` seconds before the next song. */
export const goneBy = (sec: number): number => Math.max(OUT_SEC, (sec - ARRIVE_SEC) / 2)

/** What happens on stage between two songs. Times are in seconds since the first one ended. */
export interface Interlude {
  kind: TransitionKind
  /** Main colour of the next song, null until it is known. */
  color: RGB | null
  /** When the picture starts going dark; null when it stays lit. */
  darkFrom: number | null
  /** When the next song's stage took the place of the other; null before. */
  changed: number | null
  /** When the next song starts; null until it does. */
  start: number | null
  /** Musicians of the next song on their way to their place. */
  walks: ReadonlyMap<Id, Walk>
  /**
   * The song that ended and where it stopped, while its special effects may still be seen: until
   * a black takes its stage away.
   */
  left: { project: Project; beat: Beat } | null
}

/** Shares, 0..1. */
export interface InterludeLight {
  /** Of black over the picture. */
  dark: number
  /** Of the waiting light, over the song's. */
  wait: number
  /** Of rest, over what the song has the band and the crowd do. */
  idle: number
}

const ramp = (from: number, sec: number, now: number): number =>
  Math.min(1, Math.max(0, (now - from) / sec))

/** When a short black asked for at `now` starts, `dark` being its share already: no flash. */
export const dipFrom = (now: number, dark: number): number => now - dark * DIP_SEC

/** The light at `now`, into `out`. */
export function interludeLight(
  i: Interlude | null,
  now: number,
  out: InterludeLight = { dark: 0, wait: 0, idle: 0 }
): InterludeLight {
  out.dark = out.wait = out.idle = 0
  if (!i) return out
  const left = i.start === null ? 1 : 1 - ramp(i.start, IN_SEC, now)
  const noir = i.kind === 'noir'
  out.idle = ramp(0, OUT_SEC, now) * left
  if (!noir) out.wait = out.idle
  if (i.darkFrom === null) return out
  out.dark = ramp(i.darkFrom, noir ? OUT_SEC : DIP_SEC, now) * left
  if (!noir && i.changed !== null) out.dark *= 1 - ramp(i.changed, DIP_SEC, now)
  return out
}
