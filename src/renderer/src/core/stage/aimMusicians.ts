import { aimAt, DOUCHE_AIM_HEIGHT, memberTarget } from '../autoprog/aim'
import { FIXTURE_TYPES } from '../fixtures/library'
import { leadSinger } from '../model/memberLook'
import type { Fixture, Id, Member, PanTilt, Project, Vec3 } from '../model/types'
import { soloFixtures } from '../project/soloTracks'

type Rig = Pick<Project, 'fixtures' | 'members' | 'stage'>

/** Whether a light turns by itself: its movements are measured from its aim. */
const isMoving = (f: Fixture): boolean => FIXTURE_TYPES[f.typeId].params.includes('movement')

/** What a light that follows the musicians is on: one of them, or the place of a singer. */
interface Aimed {
  aim: PanTilt
  member: Id | null
}

/**
 * Aim of the lights that follow the musicians. Each type of light covers the band on its own: the
 * singer first (two lights of the first type, when it has two, one of the others), then the
 * musicians nobody lights yet, from the front of the stage to its back. Each goes to the light
 * nearest on its side; the lights left over go to whoever is nearest. Without musicians: the
 * place of a singer.
 */
function aims({ fixtures, members, stage }: Rig): Map<Id, Aimed> {
  const out = new Map<Id, Aimed>()
  const following = fixtures.filter((f) => f.follow)
  if (following.length === 0) return out
  const singer = leadSinger(members)
  const others = members
    .filter((m) => m !== singer)
    .sort((a, b) => b.position.z - a.position.z || Math.abs(a.position.x) - Math.abs(b.position.x))
  const middle: Vec3 = { x: 0, y: DOUCHE_AIM_HEIGHT, z: -stage.depth * 0.2 }
  const lit = new Set<Member>()

  for (const type of new Set(following.map((f) => f.typeId))) {
    const free = following.filter((f) => f.typeId === type)
    const give = (m: Member | null): void => {
      const target = m ? memberTarget(m) : middle
      const far = (f: Fixture): number => Math.abs(f.position.x - target.x)
      const f = free.reduce((a, b) => (far(b) < far(a) ? b : a))
      free.splice(free.indexOf(f), 1)
      out.set(f.id, { aim: aimAt(f, target), member: m?.id ?? null })
    }
    if (singer) {
      const count = lit.has(singer) ? 1 : 2
      for (let i = 0; i < count && free.length > 0; i++) give(singer)
      lit.add(singer)
    }
    for (const m of [...others.filter((o) => !lit.has(o)), ...others.filter((o) => lit.has(o))]) {
      if (free.length === 0) break
      give(m)
      lit.add(m)
    }
    while (free.length > 0) {
      const { x } = free[0].position
      const near = members.reduce<Member | null>(
        (a, b) => (a && Math.abs(a.position.x - x) <= Math.abs(b.position.x - x) ? a : b),
        null
      )
      give(near)
    }
  }
  return out
}

/** Who each light that follows the musicians is on. */
export function musiciansLit(rig: Rig): Map<Id, Id | null> {
  return new Map([...aims(rig)].map(([id, { member }]) => [id, member]))
}

/**
 * Turns the lights that follow the musicians toward them (changes `rig`): the fixed ones, and the
 * moving ones that `moving` accepts.
 */
export function aimAtMusicians(rig: Rig, moving: (f: Fixture) => boolean = () => false): void {
  const to = aims(rig)
  for (const f of rig.fixtures) {
    const aim = to.get(f.id)?.aim
    if (!aim || (isMoving(f) && !moving(f))) continue
    if (Math.abs(aim.pan - f.aim.pan) > 1e-6 || Math.abs(aim.tilt - f.aim.tilt) > 1e-6) f.aim = aim
  }
}

/** Aims the kits had up to 1.1: over the heads of the band, at the back of the stage. */
const OLD_KIT_AIMS: Partial<Record<Fixture['typeId'], number>> = {
  'par-led': -35,
  'lyre-spot': -45,
  'lyre-wash': -60
}

/** Aim of the wash lyres of the kits, on the back truss: at the band, from behind. */
export const BACK_WASH_AIM: PanTilt = { pan: 180, tilt: -60 }

/**
 * Before the whole lighting is made again (changes `project`): the lights of a kit that nobody
 * turned since are aimed at the band, and those that follow the musicians find them again. The
 * moving lights in solo keep their aim: the movements the user gave them start from it.
 */
export function refreshAims(project: Project): void {
  const solo = soloFixtures(project)
  for (const f of project.fixtures) {
    if (f.mount !== 'pont' || f.aim.pan !== 0 || f.aim.tilt !== OLD_KIT_AIMS[f.typeId]) continue
    if (isMoving(f) && solo.has(f.id)) continue
    if (f.typeId === 'lyre-wash') f.aim = { ...BACK_WASH_AIM }
    else f.follow = true
  }
  aimAtMusicians(project, (f) => !solo.has(f.id))
}
