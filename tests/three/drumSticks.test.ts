import { describe, expect, it } from 'vitest'
import { newPlayingPose, playingPose, type V3 } from '@core/anim/playing'
import type { DanceContext } from '@core/anim/dance'
import {
  STICK_REACH,
  STICK_TIPS,
  stickDirection,
  stickTip
} from '../../src/renderer/src/three/figure/drumSticks'
import { KIT } from '../../src/renderer/src/three/figure/drumKitLayout'

const ctx = (felt: number, o: Partial<DanceContext> = {}): DanceContext => ({
  energy: 'moyenne',
  free: false,
  moodEnergy: 0.5,
  sec: undefined,
  felt,
  sectionId: 's1',
  sectionKind: 'couplet',
  sectionFeltStart: 0,
  sectionFeltEnd: 1000,
  prevSectionId: null,
  prevSectionKind: null,
  prevEnergy: 'moyenne',
  prevFree: false,
  prevSectionFeltStart: 0,
  prevBeatsPerBar: 4,
  nextSectionId: null,
  nextSectionKind: null,
  nextEnergy: 'moyenne',
  nextFree: false,
  beatsPerBar: 4,
  sinceKick: Infinity,
  ...o
})

const drummer = {
  id: 'd',
  instrument: 'batterie' as const,
  second: null,
  position: { x: 0, y: 0, z: -4 },
  rotationY: 0
}

/** Stick tips of both hands at a felt beat. */
function tips(felt: number, o: Partial<DanceContext> = {}): { left: V3; right: V3 } {
  const p = playingPose(
    { member: drummer, ctx: ctx(felt, o), stage: { width: 10, depth: 8 }, seed: 3 },
    newPlayingPose()
  )
  return { left: stickTip('left', p.left, [0, 0, 0]), right: stickTip('right', p.right, [0, 0, 0]) }
}

const dist = (a: V3, b: Readonly<V3>): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Horizontal distance from a disc's centre, and height above its centre. */
function onDisc(p: V3, c: { x: number; y: number; z: number; r: number }): void {
  expect(Math.hypot(p[0] - c.x, p[2] - c.z)).toBeLessThan(c.r - 0.02)
}

describe('drum sticks', () => {
  it('stick tips are on the kit at each stroke instant', () => {
    // Crash on the section's first beat, hi-hat on the next eighth, snare on bar beat 1.
    const crash = tips(0).right
    const hihat = tips(0.5).right
    const snare = tips(1).left
    const ride = tips(0, { free: true }).right
    expect(dist(crash, STICK_TIPS.crash)).toBeLessThan(0.01)
    expect(dist(hihat, STICK_TIPS.hihat)).toBeLessThan(0.01)
    expect(dist(snare, STICK_TIPS.snare)).toBeLessThan(0.01)
    expect(dist(ride, STICK_TIPS.ride)).toBeLessThan(0.01)
    onDisc(snare, KIT.snare)
    onDisc(hihat, KIT.hihat)
    onDisc(crash, KIT.crash)
    onDisc(ride, KIT.ride)
    // On the drum head / cymbal top (stick radius above it), within 2 cm.
    expect(snare[1] - (KIT.snare.y + KIT.snare.h / 2)).toBeGreaterThan(-0.005)
    expect(snare[1] - (KIT.snare.y + KIT.snare.h / 2)).toBeLessThan(0.02)
    expect(Math.abs(hihat[1] - KIT.hihat.y)).toBeLessThan(0.02)
    expect(Math.abs(ride[1] - KIT.ride.y)).toBeLessThan(0.02)
    // The crash is tilted toward the drummer: its near edge is a little lower than its centre.
    expect(crash[1]).toBeLessThan(KIT.crash.y + 0.02)
    expect(crash[1]).toBeGreaterThan(KIT.crash.y - 0.04)
  })

  it('strike rule for the tips: lowest at the stroke, at least 5 cm higher halfway', () => {
    // Hi-hat eighths (right), snare on beats 1 and 3 (left).
    expect(tips(0.75).right[1] - tips(0.5).right[1]).toBeGreaterThanOrEqual(0.05)
    expect(tips(0.75).right[1] - tips(1).right[1]).toBeGreaterThanOrEqual(0.05)
    expect(tips(2).left[1] - tips(1).left[1]).toBeGreaterThanOrEqual(0.05)
    expect(tips(2).left[1] - tips(3).left[1]).toBeGreaterThanOrEqual(0.05)
    for (const d of [0.02, 0.05]) {
      expect(tips(0.5 + d).right[1]).toBeGreaterThan(tips(0.5).right[1])
      expect(tips(1 - d).left[1]).toBeGreaterThan(tips(1).left[1])
    }
  })

  it('directions are unit vectors; the tip is STICK_REACH from the grip', () => {
    for (const felt of [0, 0.13, 0.5, 0.77, 1.4, 2.25, 3.9]) {
      const p = playingPose(
        { member: drummer, ctx: ctx(felt), stage: { width: 10, depth: 8 }, seed: 3 },
        newPlayingPose()
      )
      for (const hand of ['left', 'right'] as const) {
        const d = stickDirection(hand, p[hand], [0, 0, 0])
        expect(Math.hypot(...d)).toBeCloseTo(1, 9)
        expect(dist(stickTip(hand, p[hand], [0, 0, 0]), p[hand])).toBeCloseTo(STICK_REACH, 9)
      }
    }
  })

  it('writes into `out` and returns it', () => {
    const out: V3 = [9, 9, 9]
    expect(stickDirection('right', [0.16, 0.96, 0.34], out)).toBe(out)
    expect(stickTip('left', [0.2, 0.78, 0.36], out)).toBe(out)
  })
})
