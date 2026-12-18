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
