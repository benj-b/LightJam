import type { Fixture, Member, Stage, Vec3 } from '@core/model/types'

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

/** Fields of a member that its figure draws. */
export function sameMemberLook(a: Member, b: Member): boolean {
  return (
    a.id === b.id &&
    a.instrument === b.instrument &&
    a.rotationY === b.rotationY &&
    sameVec(a.position, b.position)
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
