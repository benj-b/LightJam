import { describe, expect, it } from 'vitest'
import { blendPoses, orbitPose, panPose, restOfShot, sanitizeShot, zoomPose } from '@core/camera/pose'
import type { CameraPose, Vec3 } from '@core/model/types'

const face: CameraPose = { position: { x: 0, y: 4, z: 14 }, target: { x: 0, y: 2, z: -3 } }
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const radius = (p: CameraPose): number => dist(p.position, p.target)
const finite = (p: CameraPose): boolean => [p.position, p.target].every((v) => [v.x, v.y, v.z].every(Number.isFinite))

describe('moving a framing with the mouse', () => {
  it('turns around the target, at the same distance; a drag to the right goes round to the left', () => {
    const p = orbitPose(face, 100, 0, 400)
    expect(p.target).toEqual(face.target)
    expect(radius(p)).toBeCloseTo(radius(face), 6)
    expect(p.position.x).toBeLessThan(-1)
    expect(p.position.y).toBeCloseTo(4, 6)
    const back = orbitPose(p, -100, 0, 400)
    expect(dist(back.position, face.position)).toBeLessThan(1e-6)
  })

  it('never goes under the floor nor over the top', () => {
    for (const dy of [-5000, 5000]) {
      const p = orbitPose(face, 0, dy, 400)
      expect(finite(p)).toBe(true)
      expect(p.position.y).toBeGreaterThan(0)
      // Still in front: it did not flip over.
      expect(p.position.z).toBeGreaterThanOrEqual(p.target.z)
    }
    const low = panPose(face, 0, -5000, 400)
    expect(low.target.y).toBeGreaterThanOrEqual(0)
    expect(low.position.y).toBeGreaterThan(0)
  })

  it('shifts the camera and its target together, in the plane of the image', () => {
    const p = panPose(face, 50, 0, 400)
    expect(p.position.x - face.position.x).toBeCloseTo(p.target.x - face.target.x, 9)
    expect(p.target.x).toBeLessThan(0)
    expect(radius(p)).toBeCloseTo(radius(face), 6)
    expect(panPose(face, 0, 50, 400).target.y).toBeGreaterThan(face.target.y)
  })

  it('the wheel comes closer or further, within 1.5 and 90 m', () => {
    expect(radius(zoomPose(face, -100))).toBeLessThan(radius(face))
    expect(radius(zoomPose(face, 100))).toBeGreaterThan(radius(face))
    expect(radius(zoomPose(face, -1e6))).toBeCloseTo(1.5, 5)
    expect(radius(zoomPose(face, 1e6))).toBeCloseTo(90, 5)
  })

  it('works on a camera right above its target', () => {
    const top: CameraPose = { position: { x: 0, y: 12, z: 0 }, target: { x: 0, y: 0, z: 0 } }
    for (const p of [orbitPose(top, 30, 30, 400), orbitPose(top, 30, -30, 400), panPose(top, 30, 30, 400), zoomPose(top, 100)]) expect(finite(p)).toBe(true)
  })
})

describe('going from a framing to another', () => {
  it('starts and ends exactly on them', () => {
    const b = orbitPose(face, 77, 21, 400)
    expect(blendPoses(face, b, 0)).toEqual(face)
    expect(blendPoses(face, b, 1)).toEqual(b)
  })

  it('turns around the stage instead of crossing it, by the shorter side', () => {
    const at = (angle: number): CameraPose => ({ position: { x: 14 * Math.sin(angle), y: 4, z: -3 + 14 * Math.cos(angle) }, target: { x: 0, y: 2, z: -3 } })
    for (const [a, b] of [[-1.5, 1.5], [3, -3], [0, Math.PI]]) {
      const steps = Array.from({ length: 21 }, (_, i) => blendPoses(at(a), at(b), i / 20))
      for (const p of steps) expect(radius(p)).toBeCloseTo(radius(at(a)), 5)
      const length = steps.slice(1).reduce((s, p, i) => s + dist(p.position, steps[i].position), 0)
      expect(length).toBeLessThanOrEqual(14 * Math.PI + 0.1)
    }
    const near = Array.from({ length: 21 }, (_, i) => blendPoses(at(3), at(-3), i / 20))
    expect(Math.max(...near.map((p) => dist(p.position, at(3).position)))).toBeLessThan(5)
  })
})

describe('a view from above', () => {
  it('leaves and reaches it without spinning the image', () => {
    // Dragged down to the top, then half a turn sideways: the image is turned with it.
    const top = orbitPose(orbitPose(face, 0, 5000, 400), 120, 0, 400)
    const azimuth = (p: CameraPose): number => Math.atan2(p.position.x - p.target.x, p.position.z - p.target.z)
    const turned = (a: CameraPose, b: CameraPose): number => Math.abs(Math.atan2(Math.sin(azimuth(a) - azimuth(b)), Math.cos(azimuth(a) - azimuth(b))))
    expect(turned(top, face)).toBeGreaterThan(1)
    expect(turned(blendPoses(top, face, 0.001), top)).toBeLessThan(0.02)
    expect(turned(blendPoses(face, top, 0.999), top)).toBeLessThan(0.02)
  })
})

describe('a shot from a file', () => {
  it('is kept when whole, without the rest', () => {
    expect(sanitizeShot({ from: { ...face, other: 1 }, to: face })).toEqual({ from: face, to: face })
    expect(sanitizeShot({ from: face })).toEqual({ from: face })
  })

  it.each([null, 'x', {}, { from: null }, { from: { position: face.position } }, { from: { position: { x: 0, y: 'a', z: 1 }, target: face.target } }, { from: { position: { x: 0, y: null, z: 1 }, target: face.target } }, { from: { position: face.target, target: face.target } }, { from: { position: { x: 1e30, y: 1, z: 1 }, target: face.target } }])('damaged: %j is no shot', (raw) => {
    expect(sanitizeShot(raw)).toBeNull()
  })

  it('a damaged end leaves a fixed shot', () => {
    expect(sanitizeShot({ from: face, to: { position: 3 } })).toEqual({ from: face })
  })

  it('what follows a cut holds the last framing', () => {
    const b = orbitPose(face, 77, 21, 400)
    expect(restOfShot({ from: face, to: b })).toEqual({ from: b })
    expect(restOfShot({ from: face })).toEqual({ from: face })
  })
})
