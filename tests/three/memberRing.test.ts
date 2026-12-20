import { describe, expect, it } from 'vitest'
import type { Instrument, Member } from '@core/model/types'
import { rotationHandleLayout, selectionRing } from '../../src/renderer/src/three/memberRing'
import { lookFromId } from '@core/model/memberLook'

const member = (instrument: Instrument, rotationY = 0): Member => ({
  id: 'M1',
  name: 'Léa',
  instrument,
  position: { x: 1, y: 0, z: -2 },
  rotationY,
  sings: false,
  second: null,
  look: lookFromId('M1')
})

describe('selectionRing', () => {
  it('standing: around the feet; seated (drums): wider, centred 0.3 m forward', () => {
    expect(selectionRing('chant')).toEqual({ inner: 0.45, outer: 0.52, forward: 0 })
    expect(selectionRing('batterie')).toEqual({ inner: 0.85, outer: 0.92, forward: 0.3 })
  })
})

describe('rotationHandleLayout', () => {
  it('standing, facing the audience: ring around the member, 0.15 m outside the selection ring', () => {
    const h = rotationHandleLayout(member('guitare'))
    expect(h.center).toEqual({ x: 1, z: -2 })
    expect(h.radius).toBeCloseTo(0.67, 12)
    expect(h.knob.x).toBeCloseTo(1, 12)
    expect(h.knob.z).toBeCloseTo(-2 + 0.67, 12)
  })

  it('seated: centred like the selection ring (forward offset), radius 1.07, knob clear of the kit', () => {
    const h = rotationHandleLayout(member('batterie'))
    expect(h.center.x).toBeCloseTo(1, 12)
    expect(h.center.z).toBeCloseTo(-1.7, 12)
    expect(h.radius).toBeCloseTo(1.07, 12)
    // Kick drum front head at 0.955 m in front of the drummer.
    expect(h.knob.z - -2).toBeGreaterThan(0.955 + 0.07)
    expect(h.knob.z).toBeCloseTo(-2 + 0.3 + 1.07, 12)
  })

  it('turned a quarter (facing +x): the offset and the knob turn with the member', () => {
    const h = rotationHandleLayout(member('batterie', Math.PI / 2))
    expect(h.center.x).toBeCloseTo(1.3, 12)
    expect(h.center.z).toBeCloseTo(-2, 12)
    expect(h.knob.x).toBeCloseTo(1 + 1.37, 12)
    expect(h.knob.z).toBeCloseTo(-2, 12)
  })
})
