import * as THREE from 'three'

/**
 * Look of the crowd: a concert audience seen from behind, in dark desaturated clothes, that
 * picks up the stage light rather than glowing under the (strong) house light. Colours are
 * written in sRGB and converted to linear by `Color.set`; the resulting albedos stay around
 * 0.02–0.06 linear.
 */

/** Top of the head of the modelled person at scale 1, metres. */
export const MODEL_HEIGHT = 1.78
export const MIN_HEIGHT = 1.6
export const MAX_HEIGHT = 1.9

/** Instance scale for a height drawn uniformly in [MIN_HEIGHT, MAX_HEIGHT] (u in [0, 1]). */
export function personScale(u: number): number {
  return (MIN_HEIGHT + (MAX_HEIGHT - MIN_HEIGHT) * u) / MODEL_HEIGHT
}

/** Near-black, charcoal, dark denim, dark olive and brown (sRGB). */
const CLOTHING = ['#28282b', '#2b2b2f', '#333338', '#2a3344', '#2c3646', '#34372b', '#3a3029']
/** Occasional muted colours: burgundy, teal, mustard, plum (sRGB). */
const MUTED = ['#462a2e', '#2a4242', '#48402c', '#3e2e44']
const MUTED_SHARE = 0.15
/** Trousers, darker than the tops (sRGB). */
const LEGS = ['#202228', '#232a36', '#1f1f21', '#262420']
/** Seen from behind, heads are hair (sRGB). */
const HAIR = ['#1e1813', '#2a1f17', '#1a1818', '#3a2c20', '#4a3a2a']

function pick(list: string[], rand: () => number): string {
  return list[Math.floor(rand() * list.length)]
}

/** Top colour (linear), with a slight per-person brightness variation. */
export function pickClothing(rand: () => number, out: THREE.Color): THREE.Color {
  const list = rand() < MUTED_SHARE ? MUTED : CLOTHING
  return out.set(pick(list, rand)).multiplyScalar(0.85 + 0.25 * rand())
}

export function pickLegs(rand: () => number, out: THREE.Color): THREE.Color {
  return out.set(pick(LEGS, rand))
}

export function pickHair(rand: () => number, out: THREE.Color): THREE.Color {
  return out.set(pick(HAIR, rand))
}
