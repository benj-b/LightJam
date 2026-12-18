import type { Quality } from '@core/model/types'

export interface QualitySettings {
  /** Device pixel ratio of the canvas. */
  dpr: number
  /** Radial segments of the beam cones. */
  beamSegments: number
  shadows: boolean
  /** Reflective stage floor. */
  reflections: boolean
}

export const QUALITY_SETTINGS: Record<Quality, QualitySettings> = {
  basse: { dpr: 1, beamSegments: 16, shadows: false, reflections: false },
  moyenne: { dpr: 1.25, beamSegments: 32, shadows: false, reflections: true },
  haute: { dpr: 2, beamSegments: 64, shadows: true, reflections: true }
}

export interface LightPoolSettings {
  /** Real spot lights shared by the strongest beams. */
  lights: number
  /** How many of those lights (the first ones) cast shadows. */
  shadowCasters: number
}

/**
 * Fixed pool of real lights per quality: lit materials pay for every light per pixel, and a
 * change in light count recompiles every lit shader, so the count never follows the fixtures.
 */
export const LIGHT_POOL: Record<Quality, LightPoolSettings> = {
  basse: { lights: 0, shadowCasters: 0 },
  moyenne: { lights: 6, shadowCasters: 0 },
  haute: { lights: 12, shadowCasters: 4 }
}
