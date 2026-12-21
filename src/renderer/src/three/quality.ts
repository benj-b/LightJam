import type { Quality } from '@core/model/types'
import type { PyroKind } from '@core/effects/pyro'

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

/**
 * Particles per special-effect shot (« basse » ≈ ¼ of « haute »). Computed on the CPU every
 * frame from the time since the shot, so the count is the cost.
 */
export const PYRO_PARTICLES: Record<Quality, Record<PyroKind, number>> = {
  basse: { flammes: 60, etincelles: 120, co2: 50, confettis: 220 },
  moyenne: { flammes: 120, etincelles: 240, co2: 100, confettis: 440 },
  haute: { flammes: 240, etincelles: 480, co2: 200, confettis: 880 }
}

/**
 * Real point lights for the flames (warm, flickering). Mounted only up to the number of flame
 * units (a light-count change recompiles the lit shaders, so it happens when units are added,
 * never per frame); when more flames fire, the ones nearest the stage centre get them.
 */
export const FLAME_LIGHTS: Record<Quality, number> = { basse: 0, moyenne: 1, haute: 2 }
