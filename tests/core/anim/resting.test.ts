import { describe, expect, it } from 'vitest'
import { createRestingDance, DanceContextTracker } from '@core/anim/dance'
import { newPlayingPose, playingPose, relaxHands, walkingHands } from '@core/anim/playing'
import { handTargets } from '@core/stage/memberSpots'
import { crowdField, crowdMove, mixCrowdMove, newCrowdMove } from '@core/anim/crowdMoves'
import { createEmptyProject } from '@core/model/defaults'
import { showProject } from '../../helpers/shows'

describe('the band and the crowd between two songs', () => {
  it('rest is a slow sway that goes on with the time, in no part of a song', () => {
    const rest = createRestingDance()
    expect(rest(3)).toMatchObject({ free: true, energy: 'basse', sectionId: null, sec: 3 })
    expect(rest(8.5).sec).toBe(8.5)
  })

  it('the hands go back to the instrument, the foot leaves the pedal', () => {
    const song = showProject({}).song!
    const dance = new DanceContextTracker()
    const member = {
      id: 'm', instrument: 'batterie', second: null, sings: false, position: { x: 0, y: 0, z: -3 }, rotationY: 0
    } as const
    const pose = (k: number): ReturnType<typeof newPlayingPose> => {
      const p = playingPose({ member, ctx: dance.at(song, 5.25), stage: { width: 10, depth: 7 }, seed: 3 }, newPlayingPose())
      p.footDown = 1
      return relaxHands(p, k)
    }
    const rest = handTargets('batterie', true)
    expect(pose(0).left).not.toEqual(rest.left)
    expect(pose(0).footDown).toBe(1)
    expect(pose(1)).toMatchObject({ left: rest.left, right: rest.right, footDown: 0 })
    const half = pose(0.5).right[1]
    expect(half).toBeCloseTo((pose(0).right[1] + rest.right[1]) / 2)
  })

  it('a mic in the hand stays there', () => {
    const p = { ...newPlayingPose(), instrument: 'chant' as const, micInHand: true, left: [0.06, 1.4, 0.2] as [number, number, number] }
    expect(relaxHands(p, 1).left).toEqual([0.06, 1.4, 0.2])
  })

  it('people go from the song to the rest without a jump', () => {
    const stage = createEmptyProject('x').stage
    const none = new Float32Array(1)
    const field = crowdField(stage, 12, none, new Float32Array([4]), none, new Uint32Array([9]))
    const song = showProject({}).song!
    const a = { ...crowdMove(field, 0, new DanceContextTracker().at(song, 5.3), 5.3, [], newCrowdMove()) }
    const b = { ...crowdMove(field, 0, createRestingDance()(2), 0, [], newCrowdMove()) }
    expect(b).toMatchObject({ lift: 0, armL: 0, armR: 0, phone: 0, bend: 0 })
    const m = mixCrowdMove({ ...a }, b, 0.25)
    expect(m.sway).toBeCloseTo(a.sway * 0.75 + b.sway * 0.25)
  })
})

describe('the hands of someone walking', () => {
  it('hang and swing against the legs, except on a guitar or a microphone', () => {
    const p = (instrument: 'clavier' | 'guitare' | 'chant', micInHand = false): ReturnType<typeof newPlayingPose> => ({
      ...newPlayingPose(), instrument, micInHand, left: [0.2, 1.3, 0.3], right: [-0.2, 1.3, 0.3]
    })
    // Left leg forward: right hand forward, left hand back.
    const k = walkingHands(p('clavier'), 1, 0.3)
    expect(k.right[2]).toBeGreaterThan(0.1)
    expect(k.left[2]).toBeLessThan(0)
    expect(k.left[1]).toBeLessThan(1)
    expect(walkingHands(p('clavier'), 0, 0.3)).toEqual(p('clavier'))
    expect(walkingHands(p('guitare'), 1, 0.3)).toEqual(p('guitare'))
    expect(walkingHands(p('chant', true), 1, 0.3).left).toEqual([0.2, 1.3, 0.3])
  })
})
