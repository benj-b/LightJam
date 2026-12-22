import { interludeLight, type Interlude, type InterludeLight } from '@core/setlist/interlude'

/**
 * The interlude the 3D scene shows, read every frame like the playhead. Its clock is that of the
 * app while the setlist plays, and that of the video while the concert is exported.
 */
let current: Interlude | null = null
let clock = (): number => 0
const light: InterludeLight = { dark: 0, wait: 0, idle: 0 }

export function setInterlude(interlude: Interlude | null, now: () => number = clock): void {
  current = interlude
  clock = now
}

export const stageInterlude = (): Interlude | null => current

/** Seconds since the last song ended. */
export const interludeNow = (): number => clock()

/** The light now. The object is written again by the next call. */
export const stageLight = (): Readonly<InterludeLight> => interludeLight(current, clock(), light)
