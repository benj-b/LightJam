import type { RGB } from '@core/model/types'
import { PYRO_TAIL_SEC, type PyroKind, type PyroShot } from '@core/effects/pyro'
import { PYRO_PARTICLES } from '../quality'

/**
 * Special-effect particles as pure functions of (shot, particle index, time since the shot):
 * no state, no wall clock, so a paused or scrubbed playhead shows exactly the picture of that
 * moment. Positions are relative to the unit's floor point (y = 0 is the floor), in metres.
 *
 * Continuous effects (flames, sparks, CO₂) recycle each particle with a fixed period: particle
 * `i` is (re)born at `phase_i + n·period` while the shot fires, then lives its life; nothing is
 * born after the shot's `length`, so the effect dies out by itself in its tail.
 */

/** Height of the nozzle above the floor (top of the unit's box). */
export const PYRO_NOZZLE_Y: Record<PyroKind, number> = {
  flammes: 0.36,
  etincelles: 0.26,
  co2: 0.3,
  confettis: 0.5
}
/** The confetti tube leans toward the audience (+z): its mouth is this far forward, metres. */
export const CONFETTI_MOUTH_Z = 0.1

export interface PyroParticle {
  x: number
  y: number
  z: number
  /** Velocity, m/s (sparks draw a streak along it). */
  vx: number
  vy: number
  vz: number
  /** Metres (sprite diameter, or confetti length). */
  size: number
  /** sRGB 0..1. */
  r: number
  g: number
  b: number
  /** 0 = not drawn. */
  a: number
  /** Confetti tumble: turn about x then about y, radians. */
  rx: number
  ry: number
}

export function createPyroParticle(): PyroParticle {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, r: 1, g: 1, b: 1, a: 0, rx: 0, ry: 0 }
}

export interface PyroEnv {
  /** Highest point a particle may reach (under the rig), metres above the floor. */
  ceiling: number
  /** Song main colour (« Couleur du morceau » confettis), sRGB. */
  main: RGB
}

// ---------------------------------------------------------------------------------------------
// Deterministic randomness

/** Uniform in [0, 1) from (seed, particle, channel). */
function rnd(seed: number, i: number, k: number): number {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca77)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** Smooth value noise of `t` in [0, 1). */
function noise(seed: number, t: number): number {
  const k = Math.floor(t)
  const f = t - k
  const s = f * f * (3 - 2 * f)
  const a = rnd(seed, k, 77)
  return a + (rnd(seed, k + 1, 77) - a) * s
}

/**
 * Cycle number of the current life of a particle born at `phase + n·period` while the shot
 * fires (births at most at `length`), or -1 when it has not been born.
 */
function cycle(since: number, length: number, phase: number, period: number): number {
  if (since < phase || length < phase) return -1
  const n = Math.floor((since - phase) / period)
  const last = Math.floor((length - phase) / period)
  return n < last ? n : last
}

/** Fewer particles (lower quality) are drawn a little brighter so the effect keeps its weight. */
function densityGain(kind: PyroKind, count: number): number {
  return Math.min(2, Math.sqrt(PYRO_PARTICLES.haute[kind] / Math.max(1, count)))
}

function hide(out: PyroParticle): PyroParticle {
  out.a = 0
  out.size = 0
  return out
}

// ---------------------------------------------------------------------------------------------
// Étincelles froides: a fountain of white-gold sparks thrown up to the set height, falling back.

const SPARK_G = 18

function sparkLifeFor(apex: number, nozzle: number): number {
  return Math.sqrt((2 * (apex - nozzle)) / SPARK_G) + Math.sqrt((2 * apex) / SPARK_G)
}

function spark(
  s: PyroShot,
  i: number,
  count: number,
  env: PyroEnv,
  out: PyroParticle
): PyroParticle {
  const n0 = PYRO_NOZZLE_Y.etincelles
  const top = Math.max(n0 + 0.1, Math.min(s.height, env.ceiling))
  const period = sparkLifeFor(top, n0)
  const phase = rnd(s.seed, i, 0) * period
  const n = cycle(s.since, s.length, phase, period)
  if (n < 0) return hide(out)
  const age = s.since - (phase + n * period)
  const k = n * 8
  const apex = n0 + (top - n0) * (0.72 + 0.28 * Math.sqrt(rnd(s.seed, i, k + 1)))
  const life = sparkLifeFor(apex, n0)
  if (age >= life) return hide(out)
  const v0 = Math.sqrt(2 * SPARK_G * (apex - n0))
  const angle = 2 * Math.PI * rnd(s.seed, i, k + 2)
  const vh = (0.15 + 0.5 * rnd(s.seed, i, k + 3)) * Math.sqrt(top / 3)
  const vx = vh * Math.cos(angle)
  const vz = vh * Math.sin(angle)
  out.x = vx * age
  out.z = vz * age
  out.y = Math.max(0, n0 + v0 * age - 0.5 * SPARK_G * age * age)
  out.vx = vx
  out.vy = v0 - SPARK_G * age
  out.vz = vz
  const u = age / life
  out.r = 1
  out.g = 0.93 - 0.33 * u
  out.b = 0.72 - 0.5 * u
  const flicker = 0.65 + 0.35 * rnd(s.seed, i, 1000 + Math.floor(s.since * 30))
  out.a = (1 - 0.6 * u) * flicker * densityGain('etincelles', count)
  out.size = 0.05
  out.rx = 0
  out.ry = 0
  return out
}

// ---------------------------------------------------------------------------------------------
// Flammes: a vertical column of fire puffs rising to the set height, white-yellow at the
// nozzle, orange then dark red at the top.

/** Seconds a puff takes from the nozzle to the top of the column. */
const FLAME_RISE = 0.38
/** The column dies out this long after the shot stops. */
const FLAME_STOP = PYRO_TAIL_SEC.flammes

const FLAME_RAMP: [number, number, number, number][] = [
  [0, 1, 0.9, 0.55],
  [0.12, 1, 0.72, 0.28],
  [0.35, 1, 0.46, 0.08],
  [0.7, 0.85, 0.22, 0.03],
  [1, 0.4, 0.07, 0.02]
]

function flameColor(u: number, out: PyroParticle): void {
  let j = 1
  while (j < FLAME_RAMP.length - 1 && FLAME_RAMP[j][0] < u) j++
  const a = FLAME_RAMP[j - 1]
  const b = FLAME_RAMP[j]
  const f = Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0])))
  out.r = a[1] + (b[1] - a[1]) * f
  out.g = a[2] + (b[2] - a[2]) * f
  out.b = a[3] + (b[3] - a[3]) * f
}

function flame(
  s: PyroShot,
  i: number,
  count: number,
  env: PyroEnv,
  out: PyroParticle
): PyroParticle {
  if (s.since >= s.length + FLAME_STOP) return hide(out)
  const n0 = PYRO_NOZZLE_Y.flammes
  const height = Math.min(s.height, env.ceiling)
  const hs = Math.sqrt(Math.max(1, height) / 3)
  // Largest puff (u = 1, widest variation): the puff centres stop half of it under the top.
  const maxSize = (0.22 + 0.5) * hs * 1.2
  const top = Math.max(n0 + 0.1, height - maxSize / 2)
  const phase = rnd(s.seed, i, 0) * FLAME_RISE
  const n = cycle(s.since, s.length, phase, FLAME_RISE)
  if (n < 0) return hide(out)
  const birth = phase + n * FLAME_RISE
  const age = s.since - birth
  const u = age / FLAME_RISE
  if (u >= 1) return hide(out)
  const k = n * 8
  const rise = 1 - Math.pow(1 - u, 1.4)
  out.y = n0 + (top - n0) * rise
  // Turbulence around the axis, wider toward the top; the column sways with the birth time
  // (a bend born at the nozzle travels up).
  const radius = (0.04 + 0.42 * Math.pow(u, 1.3)) * hs * Math.sqrt(rnd(s.seed, i, k + 1))
  const angle = 2 * Math.PI * rnd(s.seed, i, k + 2)
  const sway = 0.22 * hs * Math.pow(u, 1.4)
  out.x = radius * Math.cos(angle) + sway * (noise(s.seed, birth * 3.1) - 0.5)
  out.z = radius * Math.sin(angle) + sway * (noise(s.seed ^ 0x51ed, birth * 2.7) - 0.5)
  out.vx = 0
  out.vy = ((top - n0) * 1.4 * Math.pow(1 - u, 0.4)) / FLAME_RISE
  out.vz = 0
  out.size = (0.22 + 0.5 * u) * hs * (0.8 + 0.4 * rnd(s.seed, i, k + 3))
  flameColor(u, out)
  const fadeIn = Math.min(1, u / 0.06)
  const fadeOut = u > 0.7 ? Math.pow(1 - (u - 0.7) / 0.3, 1.2) : 1
  const stop = s.since > s.length ? 1 - (s.since - s.length) / FLAME_STOP : 1
  out.a = 0.32 * fadeIn * fadeOut * stop * densityGain('flammes', count)
  out.rx = 0
  out.ry = 0
  return out
}

/**
 * Level 0..1 of the warm light a flame throws: up in 0.12 s, flickering by a deterministic
 * noise of `since`, dark `PYRO_TAIL_SEC.flammes` after the shot.
 */
export function flameGlow(s: PyroShot): number {
  if (s.since < 0 || s.since >= s.length + FLAME_STOP) return 0
  const up = Math.min(1, s.since / 0.12)
  const stop = s.since > s.length ? 1 - (s.since - s.length) / FLAME_STOP : 1
  const flicker = 0.72 + 0.28 * noise(s.seed, s.since * 11)
  return up * stop * flicker
}

// ---------------------------------------------------------------------------------------------
// CO₂: a white jet that blooms into a cloud; each puff lives 2 s, so the cloud is gone 2 s
// after the shot.

const CO2_LIFE = PYRO_TAIL_SEC.co2
const CO2_RADIUS = 1.4
const CO2_JET = 4.2
/** Braking time of a puff, seconds. */
const CO2_BRAKE = 0.5

function co2Grow(t: number): number {
  return 0.06 + 0.94 * (1 - Math.exp(-t / 0.9))
}

/** Radius of the CO₂ plume at `since`: grows as the jet builds up and again as the cloud spreads. */
export function co2PlumeRadius(s: PyroShot): number {
  const t = Math.max(0, s.since)
  return CO2_RADIUS * co2Grow(Math.min(t, CO2_LIFE)) * (1 + 0.6 * Math.max(0, t - s.length))
}

/** Top of the CO₂ jet under this rig, metres above the floor. */
export function co2JetTop(env: PyroEnv): number {
  return Math.max(PYRO_NOZZLE_Y.co2 + 0.5, Math.min(CO2_JET, env.ceiling - 0.6))
}

function co2(s: PyroShot, i: number, count: number, env: PyroEnv, out: PyroParticle): PyroParticle {
  if (s.since >= s.length + CO2_LIFE) return hide(out)
  const n0 = PYRO_NOZZLE_Y.co2
  const top = co2JetTop(env)
  const phase = rnd(s.seed, i, 0) * CO2_LIFE
  const n = cycle(s.since, s.length, phase, CO2_LIFE)
  if (n < 0) return hide(out)
  const age = s.since - (phase + n * CO2_LIFE)
  if (age >= CO2_LIFE) return hide(out)
  const k = n * 8
  const after = Math.max(0, s.since - s.length)
  // age ≤ min(since, life), so the puff stays inside co2PlumeRadius.
  // Denser toward the axis.
  const spread = CO2_RADIUS * co2Grow(age) * (1 + 0.6 * after) * rnd(s.seed, i, k + 1)
  const angle = 2 * Math.PI * rnd(s.seed, i, k + 2)
  out.x = spread * Math.cos(angle)
  out.z = spread * Math.sin(angle)
  // Shot up fast, braking: a puff reaches its own height (70–100 % of the jet) at the end of its
  // life, so the old puffs spread through a cloud instead of piling up at one point.
  const reach = (top - n0) * (0.7 + 0.3 * rnd(s.seed, i, k + 4))
  const rise = reach / (1 - Math.exp(-CO2_LIFE / CO2_BRAKE))
  out.y = n0 + rise * (1 - Math.exp(-age / CO2_BRAKE))
  out.vx = 0
  out.vy = (rise / CO2_BRAKE) * Math.exp(-age / CO2_BRAKE)
  out.vz = 0
  out.size =
    (0.3 + 1.2 * (1 - Math.exp(-age / 0.7))) * (0.75 + 0.5 * rnd(s.seed, i, k + 3)) + 0.4 * after
  out.r = 1
  out.g = 1
  out.b = 1
  // Under a low rig the same gas is packed into a shorter jet: thin it so it does not blow out.
  const room = Math.max(0.5, (top - n0) / (CO2_JET - n0))
  // Dense where the jet leaves the nozzle, thin as the puff grows into the cloud (opacity per
  // puff falls with its size, so the cloud stays soft instead of piling up into a ball).
  out.a =
    0.45 *
    room *
    Math.min(1, age / 0.05) *
    Math.pow(1 - age / CO2_LIFE, 1.4) *
    Math.pow(Math.min(1, 0.3 / out.size), 0.9) *
    densityGain('co2', count)
  out.rx = 0
  out.ry = 0
  return out
}

// ---------------------------------------------------------------------------------------------
// Confettis: one salvo up and a little toward the audience; the paper brakes hard, then flutters
// down and lies on the floor, until it fades out at ~8 s.

const CONFETTI_DRAG = 0.45
const CONFETTI_APEX = 5.2
const CONFETTI_TILT = 0.25
const CONFETTI_FADE_FROM = 6.3
const CONFETTI_GONE = 7.8
/** Seconds over which a falling piece turns flat before touching the floor. */
const CONFETTI_SETTLE = 0.25

/**
 * Time at which a piece launched up at `v0y` from `n0`, braking toward the terminal fall `vty`
 * (< 0), reaches the floor: root of y(t) = n0 + vty·t + (v0y − vty)·τ·(1 − e^(−t/τ)). y is concave
 * and positive at 0, so Newton from a point past the root converges to it from above (fixed
 * iterations, deterministic).
 */
function confettiLanding(n0: number, v0y: number, vty: number): number {
  const tau = CONFETTI_DRAG
  // y(t) ≤ n0 + (v0y − vty)·τ + vty·t, which is 0 here: the root is before.
  let t = (n0 + (v0y - vty) * tau) / -vty
  for (let k = 0; k < 8; k++) {
    const e = Math.exp(-t / tau)
    const y = n0 + vty * t + (v0y - vty) * tau * (1 - e)
    const dy = vty + (v0y - vty) * e
    if (y > -1e-9 || dy >= 0) break
    t -= y / dy
  }
  return t
}

const MULTI: RGB[] = [
  { r: 1, g: 0.15, b: 0.2 },
  { r: 1, g: 0.85, b: 0.1 },
  { r: 0.15, g: 0.85, b: 0.3 },
  { r: 0.15, g: 0.45, b: 1 },
  { r: 1, g: 0.35, b: 0.75 },
  { r: 1, g: 0.55, b: 0.1 },
  { r: 0.65, g: 0.3, b: 1 }
]

/** Opaque paper: the same look whatever the particle count. */
function confetti(s: PyroShot, i: number, env: PyroEnv, out: PyroParticle): PyroParticle {
  const t = s.since - 0.06 * rnd(s.seed, i, 0)
  if (t < 0 || s.since >= CONFETTI_GONE) return hide(out)
  const n0 = PYRO_NOZZLE_Y.confettis
  const ceiling = Math.max(n0 + 0.5, Math.min(CONFETTI_APEX, env.ceiling - 0.3))
  const apex = n0 + (ceiling - n0) * (0.55 + 0.45 * rnd(s.seed, i, 1))
  // Initial upward speed for that apex with a drag time τ: y ≤ apex (the terminal fall only lowers it).
  const v0y = (apex - n0) / CONFETTI_DRAG
  // Direction in a cone around an axis leaning toward the audience.
  const cone = 0.35 * Math.sqrt(rnd(s.seed, i, 2))
  const az = 2 * Math.PI * rnd(s.seed, i, 3)
  const dx = Math.sin(cone) * Math.cos(az)
  const dy0 = Math.cos(cone)
  const dz0 = Math.sin(cone) * Math.sin(az)
  const dy = dy0 * Math.cos(CONFETTI_TILT) - dz0 * Math.sin(CONFETTI_TILT)
  const dz = dy0 * Math.sin(CONFETTI_TILT) + dz0 * Math.cos(CONFETTI_TILT)
  const v0x = (dx / dy) * v0y
  const v0z = (dz / dy) * v0y
  // Terminal drift: falling, toward the audience, a little sideways.
  const vty = -(0.55 + 0.45 * rnd(s.seed, i, 4))
  const vtx = (rnd(s.seed, i, 5) - 0.5) * 0.6
  const vtz = 0.15 + 0.25 * rnd(s.seed, i, 6)
  // Once on the floor the piece lies still: everything is evaluated at min(t, landing time).
  const tLand = confettiLanding(n0, v0y, vty)
  const landed = t >= tLand
  const tm = landed ? tLand : t
  const e = Math.exp(-tm / CONFETTI_DRAG)
  const brake = CONFETTI_DRAG * (1 - e)
  // Fluttering grows in once the salvo has slowed down.
  const flutterW = 2 + 3 * rnd(s.seed, i, 7)
  const flutterP = 2 * Math.PI * rnd(s.seed, i, 8)
  const flutter = 0.14 * Math.min(1, tm / 1.5)
  out.x = vtx * tm + (v0x - vtx) * brake + flutter * Math.sin(flutterW * tm + flutterP)
  out.z =
    CONFETTI_MOUTH_Z + vtz * tm + (v0z - vtz) * brake + flutter * Math.cos(flutterW * tm + flutterP)
  out.y = landed ? 0 : Math.max(0, n0 + vty * tm + (v0y - vty) * brake)
  out.vx = landed ? 0 : vtx + (v0x - vtx) * e
  out.vy = landed ? 0 : vty + (v0y - vty) * e
  out.vz = landed ? 0 : vtz + (v0z - vtz) * e
  // Tumble, settling flat (the nearest rx = π/2 + kπ) over the last moments of the fall.
  const tumble = 2 * Math.PI * rnd(s.seed, i, 9) + (3 + 6 * rnd(s.seed, i, 11)) * tm
  const flat = Math.PI / 2 + Math.PI * Math.round((tumble - Math.PI / 2) / Math.PI)
  const settle = Math.min(1, (tLand - tm) / CONFETTI_SETTLE)
  out.rx = flat + (tumble - flat) * settle
  out.ry = 2 * Math.PI * rnd(s.seed, i, 10) + (2 + 4 * rnd(s.seed, i, 12)) * tm
  out.size = 0.05
  // Paper catches the light when it faces up/forward.
  const glint = 0.4 + 0.6 * Math.abs(Math.cos(out.rx))
  let c: RGB
  if (s.colors === 'multi') c = MULTI[Math.floor(rnd(s.seed, i, 13) * MULTI.length)]
  else c = rnd(s.seed, i, 13) < 0.55 ? env.main : WHITE
  out.r = c.r * glint
  out.g = c.g * glint
  out.b = c.b * glint
  out.a =
    s.since <= CONFETTI_FADE_FROM
      ? 1
      : Math.max(0, (CONFETTI_GONE - s.since) / (CONFETTI_GONE - CONFETTI_FADE_FROM))
  return out
}

const WHITE: RGB = { r: 1, g: 1, b: 1 }

/**
 * Particle `i` (of `count` for this shot) of a `kind` shot at `shot.since`, written into `out`
 * (returned). `out.a === 0` means not drawn. Pure and allocation-free.
 */
export function pyroParticle(
  kind: PyroKind,
  shot: PyroShot,
  i: number,
  count: number,
  env: PyroEnv,
  out: PyroParticle
): PyroParticle {
  switch (kind) {
    case 'etincelles':
      return spark(shot, i, count, env, out)
    case 'flammes':
      return flame(shot, i, count, env, out)
    case 'co2':
      return co2(shot, i, count, env, out)
    case 'confettis':
      return confetti(shot, i, env, out)
  }
}
