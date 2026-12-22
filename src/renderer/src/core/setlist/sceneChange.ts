import type { Project } from '../model/types'

type Scene = Pick<Project, 'stage' | 'fixtures' | 'members'>

/** What the audience sees of a scene, as text. */
function look({ stage, fixtures, members }: Scene): string {
  return JSON.stringify([
    [stage.venue, stage.width, stage.depth, stage.trussHeight],
    [stage.haze, stage.decor, stage.crowdEnabled],
    fixtures.map((f) => [
      f.typeId,
      f.mount,
      [f.position.x, f.position.y, f.position.z],
      [f.aim?.pan, f.aim?.tilt]
    ]),
    members.map((m) => [
      m.instrument,
      m.sings,
      [m.position.x, m.position.y, m.position.z, m.rotationY],
      m.second && [m.second.instrument, m.second.side],
      m.look
    ])
  ])
}

/** Whether going from a scene to the other shows: the light must be out for it. */
export function sceneChanges(a: Scene, b: Scene): boolean {
  return look(a) !== look(b)
}
