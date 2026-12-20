import type { Fixture, Member, MemberLook, Stage, Vec3 } from '@core/model/types'

/** Field comparisons used to skip re-rendering scene objects after unrelated project edits. */

function sameVec(a: Vec3, b: Vec3): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z
}

/** Fields of a fixture that its 3D model draws (state comes from the store every frame). */
export function sameFixtureLook(a: Fixture, b: Fixture): boolean {
  return (
    a.id === b.id && a.typeId === b.typeId && a.mount === b.mount && sameVec(a.position, b.position)
  )
}

function sameAppearance(a: MemberLook, b: MemberLook): boolean {
  return (
    a.body === b.body &&
    a.hair === b.hair &&
    a.hairColor === b.hairColor &&
    a.beard === b.beard &&
    a.skin === b.skin &&
    a.top === b.top &&
    a.bottom === b.bottom &&
    a.guitar.shape === b.guitar.shape &&
    a.guitar.finish === b.guitar.finish &&
    a.bass.shape === b.bass.shape &&
    a.bass.finish === b.bass.finish
  )
}

function sameSecond(a: Member['second'], b: Member['second']): boolean {
  if (a === null || b === null) return a === b
  if (a.instrument !== b.instrument || a.side !== b.side) return false
  // The figure plays the second instrument in these sections (older data may lack the list).
  const sa = a.sections ?? []
  const sb = b.sections ?? []
  return sa.length === sb.length && sa.every((id, i) => id === sb[i])
}

/** Fields of a member that its figure draws. */
export function sameMemberLook(a: Member, b: Member): boolean {
  return (
    a.id === b.id &&
    a.instrument === b.instrument &&
    a.rotationY === b.rotationY &&
    sameVec(a.position, b.position) &&
    a.sings === b.sings &&
    sameSecond(a.second, b.second) &&
    sameAppearance(a.look, b.look)
  )
}

/** Venue inputs: stage geometry and decor, plus the hung fixtures that place the trusses. */
export function sameVenueInputs(sa: Stage, fa: Fixture[], sb: Stage, fb: Fixture[]): boolean {
  if (
    sa.width !== sb.width ||
    sa.depth !== sb.depth ||
    sa.trussHeight !== sb.trussHeight ||
    sa.venue !== sb.venue ||
    sa.decor !== sb.decor
  ) {
    return false
  }
  let i = 0
  let j = 0
  for (;;) {
    while (i < fa.length && fa[i].mount === 'sol') i++
    while (j < fb.length && fb[j].mount === 'sol') j++
    if (i >= fa.length || j >= fb.length) return i >= fa.length && j >= fb.length
    if (fa[i].mount !== fb[j].mount || !sameVec(fa[i].position, fb[j].position)) return false
    i++
    j++
  }
}
