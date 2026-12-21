import type { Instrument } from '../model/types'
import type { DanceContext } from './dance'

/** Headbang, as pure functions of the felt beat. */

type SceneContext = Pick<DanceContext, 'felt' | 'sectionFeltStart' | 'sectionFeltEnd' | 'scene' | 'prevScene'>

/** Felt beats to go from the previous section's scene to the current one. */
const SCENE_FADE = 2

export function smooth(x: number): number {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** Head stroke: 1 at the lowest point, on the beat (every `nodBeats`), 0 halfway. */
export function headbangDrop(felt: number, nodBeats: 1 | 2): number {
  return Math.pow(0.5 + 0.5 * Math.cos((2 * Math.PI * felt) / nodBeats), 1.5)
}

/**
 * Share of the current scene, 0 at the section start to 1 after `fade` felt beats (always 1 without
 * a previous scene). A shorter section is done by its end: the next one fades from its full scene.
 */
export function sceneMix(c: SceneContext, fade = SCENE_FADE): number {
  if (!c.prevScene) return 1
  return smooth((c.felt - c.sectionFeltStart) / Math.min(fade, c.sectionFeltEnd - c.sectionFeltStart))
}

/** `pitch`: head nod at full nod, `bend`: upper body about the hips (radians); `lift`: bounce scale. */
export interface BandLean {
  pitch: number
  bend: number
  lift: number
}

/** Usual head nod on every beat, radians. */
const NOD = 0.28
const HEAD_PITCH = 0.9
const DRUM_PITCH = 0.45
const BEND = 0.35
/** The keyboardist's hands stay on the keys. */
const KEYS_BEND = 0.2
const LIFT_CUT = 0.6

/**
 * Head pitch and forward bend of a musician at `c.felt`; `nod` (0..1) is its usual nod
 * (`musicianPose`), which the headbang replaces as the scene asks for it. A drummer only moves the
 * head; the singer and anyone at a microphone keep the usual nod (the mouth stays at the mic).
 */
export function bandLean(
  c: SceneContext,
  instrument: Instrument,
  atMic: boolean,
  nod: number,
  out: BandLean = { pitch: 0, bend: 0, lift: 1 }
): BandLean {
  out.pitch = nod * NOD
  out.bend = 0
  out.lift = 1
  if (atMic || instrument === 'chant') return out
  const mix = sceneMix(c)
  const now = c.scene.band * mix
  const before = c.prevScene ? c.prevScene.band * (1 - mix) : 0
  const amount = now + before
  if (amount <= 0) return out
  const drop =
    now * headbangDrop(c.felt, c.scene.nodBeats) +
    (c.prevScene ? before * headbangDrop(c.felt, c.prevScene.nodBeats) : 0)
  const drums = instrument === 'batterie'
  out.pitch = out.pitch * (1 - amount) + drop * (drums ? DRUM_PITCH : HEAD_PITCH)
  out.bend = drums ? 0 : drop * (instrument === 'clavier' ? KEYS_BEND : BEND)
  out.lift = 1 - LIFT_CUT * amount
  return out
}
