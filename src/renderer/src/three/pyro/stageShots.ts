import type { Beat, Id, Project, RGB } from '@core/model/types'
import { pyroShotsAfter, pyroShotsAt, type PyroShot } from '@core/effects/pyro'
import { interludeNow, stageInterlude } from '../../setlist/stageInterlude'

/** The shots of a special effect to draw; the first `old` were fired by the song that ended. */
export interface StageShots {
  shots: PyroShot[]
  old: number
  /** Main colour of the song that ended. */
  oldMain: RGB | null
  /** Working lists of the core. */
  before: PyroShot[]
  own: PyroShot[]
}

export const createStageShots = (): StageShots => ({
  shots: [],
  old: 0,
  oldMain: null,
  before: [],
  own: []
})

/**
 * The shots of `fixtureId` now, into `out`: those of the song that plays, and in a setlist those
 * that the last song fired, until they end. Between two songs nothing else is fired.
 */
export function stageShots(
  project: Project,
  beat: Beat,
  fixtureId: Id,
  out: StageShots
): StageShots {
  const interlude = stageInterlude()
  const left = interlude?.left
  out.shots.length = 0
  if (left) {
    pyroShotsAfter(left.project, fixtureId, left.beat, interludeNow(), out.before)
    for (const s of out.before) out.shots.push(s)
  }
  out.old = out.shots.length
  out.oldMain = left?.project.song?.mainColor ?? null
  if (!interlude || interlude.start !== null) {
    pyroShotsAt(project, fixtureId, beat, out.own)
    for (const s of out.own) out.shots.push(s)
  }
  return out
}
