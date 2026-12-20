import type { Instrument, Member } from '@core/model/types'

/** Floor ring of a member, in its own frame (+z = the way it faces). */
export interface RingShape {
  inner: number
  outer: number
  /** Forward offset of the ring's centre from the member's position, m. */
  forward: number
}

/** Ring handle of a member, world x/z. */
export interface HandleLayout {
  center: { x: number; z: number }
  radius: number
  /** Knob: on the ring, in the facing direction. */
  knob: { x: number; z: number }
}

/** The ring handle lies this far outside the selection ring, m. */
const HANDLE_GAP = 0.15

/** Selection ring under a member: wider, and in front of the drummer (around the kit). */
export function selectionRing(instrument: Instrument): RingShape {
  return instrument === 'batterie'
    ? { inner: 0.85, outer: 0.92, forward: 0.3 }
    : { inner: 0.45, outer: 0.52, forward: 0 }
}

/**
 * Ring handle used to turn a member: same centre as its selection ring, 0.15 m outside it, so
 * that the knob stays clear of the figure and its instrument.
 */
export function rotationHandleLayout(
  member: Pick<Member, 'instrument' | 'position' | 'rotationY'>
): HandleLayout {
  const ring = selectionRing(member.instrument)
  const radius = ring.outer + HANDLE_GAP
  const sin = Math.sin(member.rotationY)
  const cos = Math.cos(member.rotationY)
  const { x, z } = member.position
  const knob = ring.forward + radius
  return {
    center: { x: x + sin * ring.forward, z: z + cos * ring.forward },
    radius,
    knob: { x: x + sin * knob, z: z + cos * knob }
  }
}
