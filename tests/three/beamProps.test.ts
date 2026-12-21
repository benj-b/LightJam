import { describe, expect, it } from 'vitest'
import type { FixtureState } from '@core/model/types'
import { FIXTURE_TYPES } from '@core/fixtures/library'
import { createEmptyProject } from '@core/model/defaults'
import { CROWD_FRONT_Z } from '@core/anim/dance'
import { MAX_HEIGHT } from '../../src/renderer/src/three/crowdLook'
import type { VenueKind } from '@core/model/types'
import { beamProps, kelvinToRgb } from '../../src/renderer/src/three/beamProps'
import { CAMERA_PRESETS, cameraPresets } from '../../src/renderer/src/three/cameraPresets'
import { QUALITY_SETTINGS } from '../../src/renderer/src/three/quality'

function state(patch: Partial<FixtureState> = {}): FixtureState {
  return {
    intensity: 1,
    color: { r: 1, g: 0, b: 0 },
    colorTemp: null,
    pan: 0,
    tilt: -90,
    zoom: 20,
    strobeHz: 0,
    tir: 0,
    ...patch
  }
}

const wash = FIXTURE_TYPES['lyre-wash']

describe('beamProps', () => {
  it('intensity 0 is not visible', () => {
    expect(beamProps(state({ intensity: 0 }), wash, 0).visible).toBe(false)
  })

  it('strobe at 10 Hz is visible at t = 0.01 and invisible at t = 0.06', () => {
    expect(beamProps(state({ strobeHz: 10 }), wash, 0.01).visible).toBe(true)
    expect(beamProps(state({ strobeHz: 10 }), wash, 0.06).visible).toBe(false)
  })

  it('without strobe a lit fixture is visible', () => {
    expect(beamProps(state({ intensity: 0.5 }), wash, 0.06).visible).toBe(true)
  })

  it('pan 90 and tilt 0 on a fixture aimed at the floor turns the direction around y', () => {
    const down = beamProps(state({ pan: 0, tilt: -90 }), wash, 0).direction
    expect(down.x).toBeCloseTo(0, 6)
    expect(down.y).toBeCloseTo(-1, 6)
    expect(down.z).toBeCloseTo(0, 6)
    const side = beamProps(state({ pan: 90, tilt: 0 }), wash, 0).direction
    expect(side.x).toBeCloseTo(1, 6)
    expect(side.y).toBeCloseTo(0, 6)
    expect(side.z).toBeCloseTo(0, 6)
  })

  it('pan 0 and tilt 0 points toward the back of the stage (-z)', () => {
    const d = beamProps(state({ pan: 0, tilt: 0 }), wash, 0).direction
    expect(d.z).toBeCloseTo(-1, 6)
  })

  it('angleDeg equals state.zoom', () => {
    expect(beamProps(state({ zoom: 20 }), wash, 0).angleDeg).toBe(20)
    expect(beamProps(state({ zoom: 35 }), wash, 0).angleDeg).toBe(35)
  })

  it('opacity follows intensity and colour follows state.color', () => {
    const p = beamProps(state({ intensity: 0.4, color: { r: 0.2, g: 0.5, b: 1 } }), wash, 0)
    expect(p.opacity).toBeCloseTo(0.4)
    expect(p.color).toEqual({ r: 0.2, g: 0.5, b: 1 })
  })

  it('a colour temperature replaces the colour', () => {
    const p = beamProps(state({ colorTemp: 3200 }), wash, 0)
    expect(p.color).toEqual(kelvinToRgb(3200))
  })

  it('reuses the output object when one is given', () => {
    const out = beamProps(state(), wash, 0)
    const again = beamProps(state({ intensity: 0 }), wash, 0, out)
    expect(again).toBe(out)
    expect(out.visible).toBe(false)
  })
})

describe('kelvinToRgb', () => {
  it('3200 K is warm', () => {
    const c = kelvinToRgb(3200)
    expect(c.r).toBeGreaterThan(c.b)
  })

  it('6500 K is close to white', () => {
    const c = kelvinToRgb(6500)
    expect(c.r).toBeGreaterThan(0.95)
    expect(c.g).toBeGreaterThan(0.95)
    expect(c.b).toBeGreaterThan(0.95)
  })
})

describe('QUALITY_SETTINGS', () => {
  it('matches the quality table', () => {
    expect(QUALITY_SETTINGS).toEqual({
      basse: { dpr: 1, beamSegments: 16, shadows: false, reflections: false },
      moyenne: { dpr: 1.25, beamSegments: 32, shadows: false, reflections: true },
      haute: { dpr: 2, beamSegments: 64, shadows: true, reflections: true }
    })
  })
})

describe('cameraPresets', () => {
  const stage = createEmptyProject('t').stage

  it('CAMERA_PRESETS is the preset set of the default stage', () => {
    expect(CAMERA_PRESETS).toEqual(cameraPresets(stage))
  })

  it('face is in front of the stage, side is beside it, top view is above the truss', () => {
    const p = cameraPresets(stage)
    expect(p.face.position.z).toBeGreaterThan(0)
    expect(Math.abs(p.face.position.x)).toBeLessThan(1e-9)
    expect(p.cote.position.x).toBeGreaterThan(stage.width / 2)
    expect(p.plongee.position.y).toBeGreaterThan(stage.trussHeight)
    for (const v of Object.values(p)) {
      expect(v.target.z).toBeLessThanOrEqual(0)
      expect(v.target.z).toBeGreaterThanOrEqual(-stage.depth)
    }
  })

  it('face sees the stage deck above a crowd up to 1.9 m tall', () => {
    for (const venue of ['club', 'salle', 'plein-air'] as VenueKind[]) {
      const st = createEmptyProject('t', venue).stage
      const { position: cam } = cameraPresets(st).face
      // Sightline from the camera to the centre of the deck (floor level).
      const deckZ = -st.depth / 2
      for (let z = CROWD_FRONT_Z; z < cam.z; z += 0.25) {
        const h = (cam.y * (z - deckZ)) / (cam.z - deckZ)
        expect(h).toBeGreaterThanOrEqual(MAX_HEIGHT - 1e-9)
      }
    }
  })

  it('scales with the stage dimensions', () => {
    const big = {
      ...stage,
      width: stage.width * 2,
      depth: stage.depth * 2,
      trussHeight: stage.trussHeight * 2
    }
    const a = cameraPresets(stage)
    const b = cameraPresets(big)
    expect(b.face.position.z).toBeGreaterThan(a.face.position.z)
    expect(b.cote.position.x).toBeGreaterThan(a.cote.position.x)
    expect(b.plongee.position.y).toBeGreaterThan(a.plongee.position.y)
  })
})
