/**
 * Clock delta after a jump (first frame, seek): as if this long had passed since the previous
 * frame, so that every fade (house lights) has settled instead of carrying the previous frame.
 */
export const SETTLE_SEC = 60

/**
 * Clock deltas of the R3F ticks that render song time `t` when the previous frame was at
 * `previous` (null before the first): one tick of `1 / fps` for the next frame of a run, one of
 * 0 for the same time again (same image), and after any other jump a tick of 0 then one of
 * SETTLE_SEC. The house lights read the rig level of the previous tick: the first tick brings
 * the beams to `t`, the second settles the fade on them. So a frame depends only on `t` and on
 * the frames before it in its run, never on the wall clock.
 */
export function exportTicks(previous: number | null, t: number, fps: number): number[] {
  const dt = 1 / fps
  if (previous === t) return [0]
  if (previous !== null && Math.abs(t - previous - dt) < dt * 1e-3) return [dt]
  return [0, SETTLE_SEC]
}
