import type { EnergyClass } from '../autoprog/energy'
import type { Id, Instrument, Member, SectionKind, Stage } from '../model/types'
import { handTargets, secondInstrumentPlacement, type Side } from '../stage/memberSpots'
import { stageFront } from '../stage/placement'
import { seededUnit, type DanceContext } from './dance'

/**
 * Playing gestures of the musicians, as a pure function of the dance context: drum strokes and
 * kick pedal, strumming / plucking and fret hand, keyboard presses, the lead singer roaming with
 * the mic, and the glide to the second instrument chosen for the section. Everything rhythmic
 * runs on the felt beat, counted from the section's felt start, so a paused playhead holds its
 * pose and scrubbing gives the same pose as playing through. The per-frame call allocates
 * nothing: it writes into a pose made once by `newPlayingPose`.
 *
 * Figure frame: facing +z, the musician's left toward +x, metres, floor at y = 0. Hand targets
 * are relative to the body, which Task 2 moves by `offset` (in the member's own frame).
 */

export type V3 = [number, number, number]

export interface PlayingPose {
  /** Hand targets. */
  left: V3
  right: V3
  /** Drummer right pedal 0..1. */
  footDown: number
  micInHand: boolean
  /** Roam or move-to-second, in the member's frame. */
  offset: { x: number; z: number }
  /** The instrument actually played now. */
  instrument: Instrument
  /** 0..1 (singer). */
  rightArmUp: number
  /**
   * 0..1: how far the member has moved from its main spot to its second instrument (the glide
   * fraction, before the stage clamp of `offset`); 1 while it plays the second one.
   */
  atSecond: number
}

export function newPlayingPose(): PlayingPose {
  return {
    left: [0, 0, 0],
    right: [0, 0, 0],
    footDown: 0,
    micInHand: false,
    offset: { x: 0, z: 0 },
    instrument: 'autre',
    rightArmUp: 0,
    atSecond: 0
  }
}

/**
 * Share `k` of the hands of someone walking, `leg` being the swing of the left leg: each arm goes
 * with the other leg. A strapped instrument keeps both hands, a microphone keeps its own.
 */
export function walkingHands(p: PlayingPose, k: number, leg: number): PlayingPose {
  if (p.instrument === 'guitare' || p.instrument === 'basse') return p
  const swing = 0.6 * Math.sin(leg)
  for (let a = 0; a < 3; a++) {
    const s = a === 2 ? swing : 0
    if (!p.micInHand) p.left[a] = p.left[a] * (1 - k) + (REST.autre.left[a] - s) * k
    p.right[a] = p.right[a] * (1 - k) + (REST.autre.right[a] + s) * k
  }
  return p
}

/**
 * Share `k` of rest in a pose: hands back on the instrument, foot off the pedal. A microphone in
 * the hand stays there, and hands on a keyboard stay on the keys (they hardly move).
 */
export function relaxHands(p: PlayingPose, k: number): PlayingPose {
  if (k <= 0) return p
  p.footDown *= 1 - k
  if (p.instrument === 'clavier') return p
  const rest = restOf(p.instrument)
  for (let a = 0; a < 3; a++) {
    if (!p.micInHand) p.left[a] = p.left[a] * (1 - k) + rest.left[a] * k
    p.right[a] = p.right[a] * (1 - k) + rest.right[a] * k
  }
  return p
}

export interface PlayingInput {
  member: Pick<Member, 'id' | 'instrument' | 'second' | 'sings' | 'position' | 'rotationY'>
  ctx: Readonly<DanceContext>
  stage: Pick<Stage, 'width' | 'depth'>
  seed: number
  /** 0 at their own place, 1 elsewhere on the stage (see stage/moves.ts). */
  away?: number
}

// ---------------------------------------------------------------------------------------------
// Constants (metres, felt beats)

/**
 * Whether each instrument is played seated (the drummer) or standing. Typed as a full record, so
 * that its keys are exactly the `Instrument` union: an instrument added to (or removed from) the
 * union fails to compile here instead of drifting from a hand-copied list.
 */
const SEATED: Record<Instrument, boolean> = {
  chant: false,
  guitare: false,
  basse: false,
  batterie: true,
  clavier: false,
  autre: false
}
/** Rest hands on each instrument (the drummer is seated, everyone else stands). */
const REST = Object.fromEntries(
  (Object.keys(SEATED) as Instrument[]).map((i) => [i, handTargets(i, SEATED[i])])
) as Record<Instrument, { left: V3; right: V3 }>
/** Rest hands of an instrument; « autre » for a value outside the union (unvalidated file). */
const restOf = (i: Instrument): { left: V3; right: V3 } => REST[i] ?? REST.autre

/**
 * Drum grips at the stroke instant (the sticks reach the drum / cymbal from there), all within
 * about 0.53 m of the seated shoulders (snare for the left hand, the others for the right one).
 */
const SNARE: V3 = [0.2, 0.78, 0.36]
const HIHAT: V3 = [0.16, 0.96, 0.34]
const CRASH: V3 = [0.04, 1.18, 0.42]
const RIDE: V3 = [-0.42, 1.1, 0.44]
/** Stroke grips, for the 3D sticks (which reach the drum / cymbal from them). Read-only. */
export const DRUM_GRIPS: Readonly<Record<'snare' | 'hihat' | 'crash' | 'ride', Readonly<V3>>> = {
  snare: SNARE,
  hihat: HIHAT,
  crash: CRASH,
  ride: RIDE
}
/** Stick lift halfway between two strokes. */
const HIHAT_LIFT = 0.08
const SNARE_LIFT = 0.1
/** Slow ride swell of a free section (once per bar). */
const RIDE_SWELL = 0.05
/** Raised sticks also pull back toward the body (fraction of the lift). */
const STICK_PULL = 0.3
/** Kick pedal held down this long after a kick. */
const KICK_HOLD = 0.15

/** Strum (guitar), pluck (bass) and keyboard press amplitudes. */
const STRUM = 0.07
const PLUCK = 0.03
/** Index / middle finger alternation of the bass plucking hand (± x). */
const PLUCK_FINGERS = 0.01
const PRESS = 0.025
/** Neck direction of a strapped guitar / bass (rotation-z 0.45 of its group). */
const NECK_X = Math.cos(0.45)
const NECK_Y = Math.sin(0.45)
/** Per-bar slide along the neck and along the keyboard: |shift| in [lo, hi], alternating sides. */
const FRET_SHIFT = [0.02, 0.07] as const
const KEYS_SHIFT = [0.02, 0.07] as const
/** The hands glide to the next bar's position over its last quarter felt beat. */
const BAR_GLIDE = 0.25

/** Singer: left hand holding the mic near the mouth, right hand raised. */
const MIC_HAND: V3 = [0.06, 1.44, 0.24]
const ARM_UP: V3 = [-0.3, 1.9, 0.28]
/** Roam targets: mostly sideways, a little forward or back; never past `radius`. */
interface RoamShape {
  x: number
  z: number
  radius: number
}
/** The lead singer, mic in hand. */
const SINGER_ROAM: RoamShape = { x: 0.45, z: 0.2, radius: 0.5 }
/** Guitarists and bassists who do not sing: a little movement only. */
const STRINGS_ROAM: RoamShape = { x: 0.22, z: 0.1, radius: 0.25 }
const ROAM_BLOCK_BARS = 4
/** Glide to a new spot (roam target, second instrument), felt beats. */
const GLIDE = 1

/** The player stands this far behind its second instrument (as behind a main keyboard). */
const SECOND_KEYBOARD_REACH = 0.45
const SECOND_STAND_REACH = 0.35
/** Keyboard centre in front of its player (`<group position={[0, 0, 0.45]}>` of the figure). */
const KEYBOARD_Z = 0.45

/** Second instrument placements, made once: [side][main is the drum kit]. */
const SECOND_SPOTS: Record<
  Side,
  [ReturnType<typeof secondInstrumentPlacement>, ReturnType<typeof secondInstrumentPlacement>]
> = {
  gauche: [secondInstrumentPlacement('gauche'), secondInstrumentPlacement('gauche', 'batterie')],
  droite: [secondInstrumentPlacement('droite'), secondInstrumentPlacement('droite', 'batterie')]
}

/** Seed channels of the per-bar / per-block draws. */
const CH_FRET = 0
const CH_KEYS = 1
const CH_ROAM_X = 2
const CH_ROAM_Z = 3

// ---------------------------------------------------------------------------------------------
// Helpers (no allocation)

const clamp01 = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t)
/** Smoothstep: eased 0..1, half at 0.5. */
const smooth = (t: number): number => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const frac = (x: number): number => x - Math.floor(x)

function setV(out: V3, x: number, y: number, z: number): void {
  out[0] = x
  out[1] = y
  out[2] = z
}

function copyV(out: V3, v: V3): void {
  setV(out, v[0], v[1], v[2])
}

/**
 * Stick stroke between two hits: `phase` 0 at the hit on `from`, 1 at the hit on `to`; the stick
 * travels from one to the other and rises (`lift` + |Δy| / 2) × sin(π phase) above that path
 * (lowest at each hit, at least `lift` above both hits halfway).
 */
function stroke(out: V3, from: V3, to: V3, phase: number, lift: number): void {
  const t = smooth(phase)
  // Halfway the path is at the hits' mean height: add half their gap so that it clears the
  // higher hit (crash ↔ hi-hat) by `lift`, not only their mean.
  const h = (lift + Math.abs(to[1] - from[1]) / 2) * Math.sin(Math.PI * phase)
  setV(
    out,
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t + h,
    from[2] + (to[2] - from[2]) * t - STICK_PULL * h
  )
}

/** Uniform draw in [0, 1) for a felt position (bar or block start) and a channel. */
function draw(seed: number, felt: number, channel: number): number {
  return seededUnit(seed, Math.round(felt * 4) * 4 + channel)
}

/** Signed shift of the bar starting at felt beat `barFelt`: alternates sides from bar to bar. */
function barShiftAt(
  seed: number,
  barFelt: number,
  bpb: number,
  channel: number,
  lo: number,
  hi: number
): number {
  const sign = Math.round(barFelt / bpb) & 1 ? 1 : -1
  return sign * (lo + (hi - lo) * draw(seed, barFelt, channel))
}

/**
 * Per-bar hand shift (fret hand, keyboard hands): constant within a bar, gliding to the next
 * bar's over its last BAR_GLIDE felt beat (the next section's first bar at the section's end).
 */
function barShift(
  c: Readonly<DanceContext>,
  u: number,
  uEnd: number,
  bpb: number,
  seed: number,
  channel: number,
  lo: number,
  hi: number
): number {
  const barStart = Math.floor(u / bpb) * bpb
  const barEnd = Math.min(barStart + bpb, uEnd)
  const cur = barShiftAt(seed, c.sectionFeltStart + barStart, bpb, channel, lo, hi)
  const left = barEnd - u
  if (left >= BAR_GLIDE) return cur
  const next = barShiftAt(seed, c.sectionFeltStart + barEnd, bpb, channel, lo, hi)
  return cur + (next - cur) * smooth(1 - left / BAR_GLIDE)
}

/**
 * Phase (0 at a hit, 1 at the next) between snare hits on the even beats of the bar (2 and 4
 * counted from 1, i.e. 0-based 1, 3…); every beat in a 1-beat bar.
 */
function snarePhase(u: number, bpb: number): number {
  if (bpb < 2) return frac(u)
  const bib = u - Math.floor(u / bpb) * bpb
  let prev: number
  let next: number
  if (bib < 1) {
    prev = -bpb + (bpb % 2 === 0 ? bpb - 1 : bpb - 2)
    next = 1
  } else {
    prev = Math.floor((bib - 1) / 2) * 2 + 1
    next = prev + 2
    if (next >= bpb) next = bpb + 1
  }
  return (bib - prev) / (next - prev)
}

/** True when the member plays its second instrument in `sectionId`. */
function playsSecond(m: Pick<Member, 'second'>, sectionId: Id | null): boolean {
  return m.second !== null && sectionId !== null && m.second.sections.includes(sectionId)
}

/** The instrument a member plays in a section: the second one in its `sections`, else the main one. */
export function playedInstrument(
  m: Pick<Member, 'instrument' | 'second'>,
  sectionId: Id | null
): Instrument {
  return m.second !== null && playsSecond(m, sectionId) ? m.second.instrument : m.instrument
}

// ---------------------------------------------------------------------------------------------
// Gestures

/**
 * Drums. `last`: where the last eighth of the section travels to — the crash when the next
 * section opens with one, the ride when it is a free one (its slow swell starts there), else the
 * hi-hat (song end, gap, or the drummer leaving for his second instrument).
 */
function drums(
  c: Readonly<DanceContext>,
  u: number,
  uEnd: number,
  bpb: number,
  last: V3,
  out: PlayingPose
): void {
  out.footDown = c.sinceKick >= 0 && c.sinceKick < KICK_HOLD ? 1 : 0
  if (c.free) {
    // Hands down, one slow swell on the ride per bar.
    copyV(out.left, SNARE)
    const swell = (RIDE_SWELL * (1 - Math.cos(2 * Math.PI * frac(u / bpb)))) / 2
    setV(out.right, RIDE[0], RIDE[1] + swell, RIDE[2] - STICK_PULL * swell)
    return
  }
  // Right hand: eighths on the hi-hat; the section's first stroke is on the crash, and the last
  // eighth travels to where the next section starts (`last`).
  const prev = Math.floor(u * 2) / 2
  const next = Math.min(prev + 0.5, uEnd)
  stroke(
    out.right,
    prev === 0 ? CRASH : HIHAT,
    next === uEnd ? last : HIHAT,
    (u - prev) / (next - prev),
    HIHAT_LIFT
  )
  // Left hand: snare on the even beats of the bar.
  stroke(out.left, SNARE, SNARE, snarePhase(u, bpb), SNARE_LIFT)
}

function strings(
  played: 'guitare' | 'basse',
  c: Readonly<DanceContext>,
  u: number,
  uEnd: number,
  bpb: number,
  seed: number,
  out: PlayingPose
): void {
  const rest = REST[played]
  const d = barShift(c, u, uEnd, bpb, seed, CH_FRET, FRET_SHIFT[0], FRET_SHIFT[1])
  setV(out.left, rest.left[0] + NECK_X * d, rest.left[1] + NECK_Y * d, rest.left[2])
  const amp = played === 'basse' ? PLUCK : STRUM
  if (c.free) {
    // One slow stroke per bar (held chord).
    const h = (amp * (1 - Math.cos(2 * Math.PI * frac(u / bpb)))) / 2
    setV(out.right, rest.right[0], rest.right[1] + h, rest.right[2])
    return
  }
  // Bass: alternating plucks in eighths. Guitar: down on the beat, plus up on the off-beat
  // (eighths) unless the section is low.
  const period = played === 'basse' || c.energy !== 'basse' ? 0.5 : 1
  const h = amp * Math.sin(Math.PI * frac(u / period))
  const fingers = played === 'basse' ? PLUCK_FINGERS * Math.cos(2 * Math.PI * u) : 0
  setV(out.right, rest.right[0] + fingers, rest.right[1] + h, rest.right[2])
}

function keys(
  c: Readonly<DanceContext>,
  u: number,
  uEnd: number,
  bpb: number,
  seed: number,
  out: PlayingPose
): void {
  const rest = REST.clavier
  const shift = barShift(c, u, uEnd, bpb, seed, CH_KEYS, KEYS_SHIFT[0], KEYS_SHIFT[1])
  // Free: chord held, both hands down. Otherwise in turn: left on even beats, right on odd ones.
  const w = c.free ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * u)
  const wr = c.free ? 1 : 1 - w
  setV(out.left, rest.left[0] + shift, rest.left[1] - PRESS * w, rest.left[2])
  setV(out.right, rest.right[0] + shift, rest.right[1] - PRESS * wr, rest.right[2])
}

function roamTarget(seed: number, blockFelt: number, channel: number, span: number): number {
  return (2 * draw(seed, blockFelt, channel) - 1) * span
}

/** Roaming happens in medium or high sections, not free, not silence. */
function roamsIn(energy: EnergyClass, free: boolean, kind: SectionKind | null): boolean {
  return (
    (energy === 'moyenne' || energy === 'haute') && !free && kind !== null && kind !== 'silence'
  )
}

/**
 * How `m` roams in a section, or null: the lead singer (instrument « Chant ») roams wide; a
 * guitarist or bassist who does not also sing moves a little; nobody else moves (a member who
 * sings stays at his mic stand, the keyboard and the drums stay put).
 */
function roamShape(
  m: Pick<Member, 'instrument' | 'second' | 'sings'>,
  sectionId: Id | null,
  energy: EnergyClass,
  free: boolean,
  kind: SectionKind | null
): RoamShape | null {
  if (sectionId === null || !roamsIn(energy, free, kind)) return null
  const played = playedInstrument(m, sectionId)
  if (played === 'chant') return SINGER_ROAM
  if ((played === 'guitare' || played === 'basse') && !m.sings) return STRINGS_ROAM
  return null
}

/**
 * Index of the roam block at `u`: one per ROAM_BLOCK_BARS bars from the section start, except
 * that a block starting less than GLIDE before the section end is not started (the target before
 * holds), so the section always ends on a reached target.
 */
function roamBlock(u: number, uEnd: number, block: number): number {
  const j = Math.max(0, Math.floor(u / block))
  return j > 0 && j * block > uEnd - GLIDE ? j - 1 : j
}

/**
 * Adds the roam offset of `shape` to `out.offset`. `fromRoam` / `toRoam`: the previous / next
 * contiguous section is one where this member roams the same way, so the roam carries on across
 * the boundary (no return to the base spot in between).
 */
function roam(
  c: Readonly<DanceContext>,
  u: number,
  uEnd: number,
  bpb: number,
  seed: number,
  shape: RoamShape,
  fromRoam: boolean,
  toRoam: boolean,
  out: PlayingPose
): void {
  // A new target every 4 felt bars, reached in GLIDE. The first one is reached from the stand, or
  // from the previous section's last target when the roam carries on; back to the stand over the
  // last GLIDE unless it carries on into the next section.
  const block = ROAM_BLOCK_BARS * bpb
  const j = roamBlock(u, uEnd, block)
  const blockFelt = c.sectionFeltStart + j * block
  const tx = roamTarget(seed, blockFelt, CH_ROAM_X, shape.x)
  const tz = roamTarget(seed, blockFelt, CH_ROAM_Z, shape.z)
  let fx = 0
  let fz = 0
  if (j > 0) {
    fx = roamTarget(seed, blockFelt - block, CH_ROAM_X, shape.x)
    fz = roamTarget(seed, blockFelt - block, CH_ROAM_Z, shape.z)
  } else if (fromRoam) {
    const prevBlock = ROAM_BLOCK_BARS * c.prevBeatsPerBar
    const prevEnd = c.sectionFeltStart - c.prevSectionFeltStart
    const lastFelt = c.prevSectionFeltStart + roamBlock(prevEnd, prevEnd, prevBlock) * prevBlock
    fx = roamTarget(seed, lastFelt, CH_ROAM_X, shape.x)
    fz = roamTarget(seed, lastFelt, CH_ROAM_Z, shape.z)
  }
  const t = smooth((u - j * block) / GLIDE)
  const home = toRoam ? 1 : smooth((uEnd - u) / GLIDE)
  let ox = (fx + (tx - fx) * t) * home
  let oz = (fz + (tz - fz) * t) * home
  const r = Math.hypot(ox, oz)
  if (r > shape.radius) {
    ox *= shape.radius / r
    oz *= shape.radius / r
  }
  out.offset.x += ox
  out.offset.z += oz
}

/** Singer: mic in hand while roaming (`roaming`), at the stand otherwise. */
function sing(
  c: Readonly<DanceContext>,
  u: number,
  uEnd: number,
  bpb: number,
  roaming: boolean,
  out: PlayingPose
): void {
  const rest = REST.chant
  if (!roaming) {
    copyV(out.left, rest.left)
    copyV(out.right, rest.right)
    return
  }
  out.micInHand = true
  copyV(out.left, MIC_HAND)
  // High chorus: right arm up on bar beats 0 and 2 (then down), faded in over the first felt
  // beat and out over the last one, so that it never snaps at the chorus boundaries.
  if (c.sectionKind === 'refrain' && c.energy === 'haute') {
    const bib = u - Math.floor(u / bpb) * bpb
    const even = Math.floor(bib / 2) * 2
    const d = Math.min(bib - even, Math.min(even + 2, bpb) - bib)
    const fade = smooth(u / GLIDE) * smooth((uEnd - u) / GLIDE)
    out.rightArmUp = d >= 1 ? 0 : fade * (0.5 + 0.5 * Math.cos(Math.PI * d))
  }
  const a = out.rightArmUp
  setV(
    out.right,
    rest.right[0] + (ARM_UP[0] - rest.right[0]) * a,
    rest.right[1] + (ARM_UP[1] - rest.right[1]) * a,
    rest.right[2] + (ARM_UP[2] - rest.right[2]) * a
  )
}

/**
 * Adds the glide between the main spot (0, 0) and the second instrument's spot, over the first
 * felt beat of the section. A drummer going back to the kit leaves earlier, over the last felt
 * beat of the section before: he is seated at the kit for the crash that opens the next one.
 * `near`: 0 for someone who stands elsewhere, the instrument in hand.
 */
function secondGlide(
  m: PlayingInput['member'],
  c: Readonly<DanceContext>,
  u: number,
  uEnd: number,
  near: number,
  out: PlayingPose
): void {
  const second = m.second
  if (second === null) return
  const early = m.instrument === 'batterie'
  const to = playsSecond(m, c.sectionId) ? 1 : 0
  // The early return is done by the time this section starts.
  const from = playsSecond(m, c.prevSectionId) && !(early && to === 0) ? 1 : 0
  if (from === 0 && to === 0) return
  let k = from + (to - from) * smooth(u / GLIDE)
  if (early && to === 1 && c.nextSectionId !== null && !playsSecond(m, c.nextSectionId))
    k *= smooth((uEnd - u) / GLIDE)
  out.atSecond = k
  const p = SECOND_SPOTS[second.side][m.instrument === 'batterie' ? 1 : 0]
  const reach = second.instrument === 'clavier' ? SECOND_KEYBOARD_REACH : SECOND_STAND_REACH
  out.offset.x += p.x * k * near
  out.offset.z += (p.z - reach) * k * near
}

/** Turns a hand by `rotationY` (three.js, about +y) around the keyboard centre. */
function turnAboutKeyboard(h: V3, cos: number, sin: number): void {
  const x = h[0]
  const z = h[2] - KEYBOARD_Z
  h[0] = x * cos + z * sin
  h[2] = KEYBOARD_Z - x * sin + z * cos
}

/** Hands on a second keyboard: turned with it about its centre. */
function turnToSecondKeyboard(m: PlayingInput['member'], out: PlayingPose): void {
  const p = SECOND_SPOTS[m.second!.side][m.instrument === 'batterie' ? 1 : 0]
  const cos = Math.cos(p.rotationY)
  const sin = Math.sin(p.rotationY)
  turnAboutKeyboard(out.left, cos, sin)
  turnAboutKeyboard(out.right, cos, sin)
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

/**
 * Keeps the moved body on the stage (the member bounds of `clampToStage` / `placeOnStage`,
 * without their 5 cm snap so that glides stay smooth). The offset is in the member's frame:
 * rotated by `rotationY` (three.js, about +y) into stage coordinates and back. A member already
 * off the stage may move back toward it, never further out.
 */
function clampOffset(
  m: PlayingInput['member'],
  stage: PlayingInput['stage'],
  o: { x: number; z: number }
): void {
  if (o.x === 0 && o.z === 0) return
  const cos = Math.cos(m.rotationY)
  const sin = Math.sin(m.rotationY)
  const px = m.position.x
  const pz = m.position.z
  const wx = px + o.x * cos + o.z * sin
  const wz = pz - o.x * sin + o.z * cos
  const half = stage.width / 2
  const cx = clamp(wx, Math.min(-half, px), Math.max(half, px))
  const cz = clamp(wz, Math.min(-stage.depth, pz), Math.max(stageFront('member'), pz))
  if (cx === wx && cz === wz) return
  const dx = cx - px
  const dz = cz - pz
  o.x = dx * cos - dz * sin
  o.z = dx * sin + dz * cos
}

/** Where the drummer's last eighth of the section goes (see `drums`). */
function lastDrumStroke(m: PlayingInput['member'], c: Readonly<DanceContext>): V3 {
  if (c.nextSectionId === null || playedInstrument(m, c.nextSectionId) !== 'batterie') return HIHAT
  return c.nextFree ? RIDE : CRASH
}

/**
 * Playing pose of a member at the dance context. Outside every section (and without a song):
 * rest pose, hands on the main instrument. Fills `out` (no allocation) and returns it.
 */
export function playingPose(i: PlayingInput, out: PlayingPose): PlayingPose {
  const m = i.member
  const c = i.ctx
  const away = i.away ?? 0
  out.footDown = 0
  out.micInHand = false
  out.rightArmUp = 0
  out.atSecond = 0
  out.offset.x = 0
  out.offset.z = 0
  if (c.sectionId === null) {
    out.instrument = m.instrument
    const rest = restOf(m.instrument)
    copyV(out.left, rest.left)
    copyV(out.right, rest.right)
    return out
  }
  const played = playedInstrument(m, c.sectionId)
  out.instrument = played
  const u = c.felt - c.sectionFeltStart
  const uEnd = c.sectionFeltEnd - c.sectionFeltStart
  const bpb = c.beatsPerBar > 0 ? c.beatsPerBar : 4
  switch (played) {
    case 'batterie':
      drums(c, u, uEnd, bpb, lastDrumStroke(m, c), out)
      break
    case 'guitare':
    case 'basse':
      strings(played, c, u, uEnd, bpb, i.seed, out)
      break
    case 'clavier':
      keys(c, u, uEnd, bpb, i.seed, out)
      if (played !== m.instrument) turnToSecondKeyboard(m, out)
      break
    case 'chant':
      sing(
        c,
        u,
        uEnd,
        bpb,
        away > 0 || roamShape(m, c.sectionId, c.energy, c.free, c.sectionKind) !== null,
        out
      )
      break
    default:
      copyV(out.left, REST.autre.left)
      copyV(out.right, REST.autre.right)
  }
  const shape = roamShape(m, c.sectionId, c.energy, c.free, c.sectionKind)
  if (shape !== null) {
    const from = roamShape(m, c.prevSectionId, c.prevEnergy, c.prevFree, c.prevSectionKind)
    const to = roamShape(m, c.nextSectionId, c.nextEnergy, c.nextFree, c.nextSectionKind)
    roam(c, u, uEnd, bpb, i.seed, shape, from === shape, to === shape, out)
  }
  secondGlide(m, c, u, uEnd, 1 - away, out)
  clampOffset(m, i.stage, out.offset)
  return out
}
