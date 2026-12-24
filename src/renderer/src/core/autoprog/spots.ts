import { leadGuitarist, leadSinger } from '../model/memberLook'
import type { Fixture, Id, Member, Section } from '../model/types'

/** What a section says when its spots follow nobody. */
export const NOBODY = 'personne'

/** Who the spots of a section are on, as long as the user says nothing. */
export function autoSpot({ kind }: Pick<Section, 'kind'>, members: Member[]): Member | undefined {
  if (kind === 'intro' || kind === 'outro') return undefined
  return kind === 'solo' ? leadGuitarist(members) : leadSinger(members)
}

/** Who the spots of a section are on; undefined for nobody, and for someone who is off the stage. */
export function sectionSpot(section: Section, members: Member[]): Member | undefined {
  if (section.spot === NOBODY) return undefined
  // Someone who left the band since: as if nothing was said.
  const on = members.find((m) => m.id === section.spot) ?? autoSpot(section, members)
  return on && section.moves?.[on.id] === 'dehors' ? undefined : on
}

/** The `count` lights nearest to a musician, from side to side (the first ones when equal). */
function nearest(lights: Fixture[], { position }: Member, count: number): Fixture[] {
  const far = (f: Fixture): number => Math.abs(f.position.x - position.x)
  return [...lights].sort((a, b) => far(a) - far(b)).slice(0, count)
}

/**
 * The lights put on a musician in a section. A silence: one moving head, alone. A solo: all the
 * spots. Elsewhere: half of them, the others go on moving. Without spots: one of the front lights
 * already on this musician (`lighting`: who each is on; the others keep the colours of the song),
 * else one moving wash. `away`: not at their own place, where only moving lights reach them.
 */
export function spotLights(
  { kind }: Pick<Section, 'kind'>,
  member: Member,
  lights: Fixture[],
  lighting: ReadonlyMap<Id, Id | null>,
  away = false
): Fixture[] {
  const spots = lights.filter((f) => f.role === 'mobile-spot')
  const washes = lights.filter((f) => f.role === 'mobile-wash')
  if (kind === 'silence') return nearest(spots.length > 0 ? spots : washes, member, 1)
  if (spots.length > 0)
    return kind === 'solo' ? spots : nearest(spots, member, Math.ceil(spots.length / 2))
  const front = lights.filter((f) => f.role === 'face' && lighting.get(f.id) === member.id)
  if (away && washes.length > 0) return nearest(washes, member, 2)
  return nearest(front.length > 0 ? front : washes, member, 1)
}
