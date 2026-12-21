import { describe, expect, it } from 'vitest'
import type { PyroKind, PyroShot } from '@core/effects/pyro'
import {
  co2PlumeRadius,
  createPyroParticle,
  flameGlow,
  pyroParticle,
  type PyroEnv,
  type PyroParticle
} from '../../src/renderer/src/three/pyro/particles'
import { PYRO_PARTICLES } from '../../src/renderer/src/three/quality'

const KINDS: PyroKind[] = ['flammes', 'etincelles', 'co2', 'confettis']
const ENV: PyroEnv = { ceiling: Infinity, main: { r: 0.48, g: 0.17, b: 1 } }
const N = PYRO_PARTICLES.haute

function shot(since: number, length: number, height = 3, seed = 12345): PyroShot {
  return { since, length, height, colors: 'morceau', seed }
}

/** Every particle of a shot at `since`. */
function all(kind: PyroKind, s: PyroShot, env: PyroEnv = ENV): PyroParticle[] {
  const out: PyroParticle[] = []
  for (let i = 0; i < N[kind]; i++)
    out.push({ ...pyroParticle(kind, s, i, N[kind], env, createPyroParticle()) })
  return out
}

/** `since` from `from` to `to` by `step`. */
function times(from: number, to: number, step: number): number[] {
  const t = []
  for (let s = from; s <= to + 1e-9; s += step) t.push(s)
  return t
}

describe('pyroParticle', () => {
  it('is deterministic: same inputs, same particle', () => {
    for (const kind of KINDS) {
      for (const since of [0, 0.13, 1.7, 4.2]) {
        const a = all(kind, shot(since, 2))
        const b = all(kind, shot(since, 2))
        expect(a).toEqual(b)
      }
    }
  })

  it('depends on the shot seed', () => {
    const a = all('etincelles', shot(0.8, 2, 3, 1))
    const b = all('etincelles', shot(0.8, 2, 3, 2))
    expect(a).not.toEqual(b)
  })

  it('reuses `out` (no allocation per particle)', () => {
    const out = createPyroParticle()
    expect(pyroParticle('co2', shot(0.5, 2), 3, N.co2, ENV, out)).toBe(out)
  })

  it('étincelles reach the set height (±10 %)', () => {
    for (const height of [1, 3, 4]) {
      const length = 2
      let top = 0
      for (const since of times(0, length + 1.5, 0.02)) {
        for (const p of all('etincelles', shot(since, length, height))) {
          if (p.a <= 0) continue
          top = Math.max(top, p.y)
          expect(p.y).toBeGreaterThanOrEqual(0)
        }
      }
      expect(top).toBeGreaterThanOrEqual(height * 0.9)
      expect(top).toBeLessThanOrEqual(height * 1.1)
    }
  })

  it('étincelles fall back toward the floor after the shot, then are gone by length + 1.5 s', () => {
    for (const height of [3, 4]) {
      const length = 2
      const visible = (since: number): PyroParticle[] =>
        all('etincelles', shot(since, length, height)).filter((p) => p.a > 0)
      // 0.9 s after the last births every spark is past its apex: all falling, under 90 %.
      const falling = visible(length + 0.9)
      expect(falling.length).toBeGreaterThan(20)
      for (const p of falling) {
        expect(p.vy).toBeLessThan(0)
        expect(p.y).toBeLessThan(height * 0.9)
      }
      // Lower and fewer as they land.
      const later = visible(length + 1.15)
      expect(later.length).toBeLessThan(falling.length)
      expect(Math.max(...later.map((p) => p.y))).toBeLessThan(Math.max(...falling.map((p) => p.y)))
      expect(visible(length + 1.5)).toEqual([])
    }
  })

  it('étincelles stay under the ceiling', () => {
    const env = { ...ENV, ceiling: 2.5 }
    for (const since of times(0, 3.5, 0.05)) {
      for (const p of all('etincelles', shot(since, 2, 4), env))
        if (p.a > 0) expect(p.y).toBeLessThanOrEqual(2.5)
    }
  })

  it('confettis never go below the floor and are faded out at since = 8 s', () => {
    for (const since of times(0, 8, 0.1)) {
      for (const p of all('confettis', shot(since, 0))) expect(p.y).toBeGreaterThanOrEqual(0)
    }
    for (const p of all('confettis', shot(8, 0))) expect(p.a).toBe(0)
    // They fly up first, then fall.
    const up = all('confettis', shot(1, 0))
    expect(Math.max(...up.map((p) => p.y))).toBeGreaterThan(3)
    const late = all('confettis', shot(6, 0))
    expect(late.some((p) => p.a > 0)).toBe(true)
  })

  it('landed confettis lie still and flat where they landed', () => {
    const n = N.confettis
    let landedSeen = 0
    for (let i = 0; i < n; i += 7) {
      // First sample where it lies on the floor (before the fade-out).
      let t1 = -1
      let before: PyroParticle | null = null
      for (const since of times(0.5, 6.4, 0.02)) {
        const p = pyroParticle('confettis', shot(since, 0), i, n, ENV, createPyroParticle())
        if (p.y === 0) {
          t1 = since
          break
        }
        before = { ...p }
      }
      if (t1 < 0) continue
      landedSeen++
      const at = (since: number): PyroParticle =>
        pyroParticle('confettis', shot(since, 0), i, n, ENV, createPyroParticle())
      const a = at(t1)
      for (const later of [t1 + 0.3, t1 + 1, 7.5]) {
        const b = at(later)
        expect(b.y).toBe(0)
        expect(b.x).toBeCloseTo(a.x, 9)
        expect(b.z).toBeCloseTo(a.z, 9)
        expect(b.rx).toBeCloseTo(a.rx, 9)
        expect(b.ry).toBeCloseTo(a.ry, 9)
        expect([b.vx, b.vy, b.vz]).toEqual([0, 0, 0])
      }
      // Flat on the floor, and already nearly flat just before landing (no snap).
      expect(Math.abs(Math.cos(a.rx))).toBeLessThan(1e-9)
      expect(before).not.toBeNull()
      expect(Math.abs(Math.cos(before!.rx))).toBeLessThan(0.2)
      expect(Math.hypot(before!.x - a.x, before!.z - a.z)).toBeLessThan(0.05)
    }
    expect(landedSeen).toBeGreaterThan(20)
  })

  it('confettis « morceau » use the song colour and white', () => {
    const colours = new Set<string>()
    for (const p of all('confettis', shot(0.5, 0))) {
      const shade = Math.max(p.r, p.g, p.b)
      colours.add(
        `${(p.r / shade).toFixed(2)},${(p.g / shade).toFixed(2)},${(p.b / shade).toFixed(2)}`
      )
    }
    const main = ENV.main
    const m = Math.max(main.r, main.g, main.b)
    expect(colours).toEqual(
      new Set([
        `${(main.r / m).toFixed(2)},${(main.g / m).toFixed(2)},${(main.b / m).toFixed(2)}`,
        '1.00,1.00,1.00'
      ])
    )
  })

  it('CO₂: the plume widens with `since` and is gone 2 s after the shot', () => {
    const length = 3
    const r = (since: number): number => co2PlumeRadius(shot(since, length))
    expect(r(0.2)).toBeLessThan(r(0.6))
    expect(r(0.6)).toBeLessThan(r(1.2))
    expect(r(length + 0.5)).toBeLessThan(r(length + 1.5))
    for (const since of [0.2, 1, 2.5, length + 1]) {
      const radius = r(since)
      for (const p of all('co2', shot(since, length))) {
        if (p.a > 0) expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(radius + 1e-9)
      }
    }
    for (const p of all('co2', shot(length + 2, length))) expect(p.a).toBe(0)
  })

  it('flames never top the set height and stop within 0.2 s', () => {
    for (const height of [2, 3, 4]) {
      for (const since of times(0, 2.2, 0.03)) {
        for (const p of all('flammes', shot(since, 2, height))) {
          if (p.a > 0) expect(p.y + p.size / 2).toBeLessThanOrEqual(height + 1e-9)
        }
      }
      for (const p of all('flammes', shot(2.2, 2, height))) expect(p.a).toBe(0)
    }
  })
})

describe('flameGlow', () => {
  it('flickers deterministically while firing and is dark 0.2 s after', () => {
    const a = flameGlow(shot(0.5, 2))
    expect(a).toBe(flameGlow(shot(0.5, 2)))
    expect(a).toBeGreaterThan(0.4)
    expect(a).toBeLessThanOrEqual(1)
    expect(flameGlow(shot(0.5, 2))).not.toBe(flameGlow(shot(0.9, 2)))
    expect(flameGlow(shot(2.2, 2))).toBe(0)
  })
})

describe('PYRO_PARTICLES', () => {
  it('« basse » has about a quarter of the particles of « haute »', () => {
    for (const kind of KINDS) {
      const ratio = PYRO_PARTICLES.basse[kind] / PYRO_PARTICLES.haute[kind]
      expect(ratio).toBeGreaterThanOrEqual(0.25 * 0.9)
      expect(ratio).toBeLessThanOrEqual(0.25 * 1.1)
      expect(PYRO_PARTICLES.moyenne[kind]).toBeLessThan(PYRO_PARTICLES.haute[kind])
      expect(PYRO_PARTICLES.moyenne[kind]).toBeGreaterThan(PYRO_PARTICLES.basse[kind])
    }
  })
})
