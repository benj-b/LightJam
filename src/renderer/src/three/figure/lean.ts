import type { V3 } from '@core/anim/playing'

/** Turn of the upper body at hip height: sway about z, then bend about x (cosines and sines). */
export interface Lean {
  hip: number
  cs: number
  ss: number
  cb: number
  sb: number
}

export function setLean(out: Lean, hip: number, sway: number, bend: number): Lean {
  out.hip = hip
  out.cs = Math.cos(sway)
  out.ss = Math.sin(sway)
  out.cb = Math.cos(bend)
  out.sb = Math.sin(bend)
  return out
}

/** Point (x, y, z) of the upper body turned by `l`, into `out`. */
export function leaned(out: V3, x: number, y: number, z: number, l: Lean): V3 {
  const dy = y - l.hip
  const swayY = x * l.ss + dy * l.cs
  out[0] = x * l.cs - dy * l.ss
  out[1] = l.hip + swayY * l.cb - z * l.sb
  out[2] = swayY * l.sb + z * l.cb
  return out
}
