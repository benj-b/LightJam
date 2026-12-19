import { describe, it, expect } from 'vitest'
import { FRAME, computeSpectra, spectralFlux, chromaPerFrame } from '@core/analysis/spectrum'

function sine(hz: number, sec: number, sampleRate: number, amp = 0.5): Float32Array {
  const out = new Float32Array(Math.round(sec * sampleRate))
  for (let i = 0; i < out.length; i++) out[i] = amp * Math.sin((2 * Math.PI * hz * i) / sampleRate)
  return out
}

describe('spectre', () => {
  it('rééchantillonne à 22050 Hz, hop de 512, FRAME/2+1 bandes', () => {
    const s = computeSpectra({ samples: sine(1000, 2, 44100), sampleRate: 44100 })
    expect(s.hopSec).toBeCloseTo(512 / 22050, 9)
    expect(s.binHz).toBeCloseTo(22050 / FRAME, 9)
    expect(s.mags.length).toBe(Math.ceil((2 * 22050) / 512))
    expect(s.mags[0].length).toBe(FRAME / 2 + 1)
    const mid = s.mags[40]
    let peak = 0
    for (let k = 1; k < mid.length; k++) if (mid[k] > mid[peak]) peak = k
    expect(Math.abs(peak * s.binHz - 1000)).toBeLessThan(s.binHz)
  })

  it('filtre l’anti-repliement avant le sous-échantillonnage', () => {
    // 21 990 Hz at 44.1 kHz would alias to 60 Hz after plain 2:1 decimation.
    const s = computeSpectra({ samples: sine(21990, 1, 44100, 0.8), sampleRate: 44100 })
    const kickBin = Math.round(60 / s.binHz)
    expect(s.mags[20][kickBin]).toBeLessThan(1e-3)
    const pass = computeSpectra({ samples: sine(1000, 1, 44100, 0.8), sampleRate: 44100 })
    expect(Math.max(...pass.mags[20])).toBeGreaterThan(0.3)
  })

  it('flux : normalisé à 1, pic à l’attaque, nul sur du silence', () => {
    const samples = new Float32Array(22050)
    samples.set(sine(200, 0.5, 22050), 11025)
    const s = computeSpectra({ samples, sampleRate: 22050 })
    const flux = spectralFlux(s)
    expect(flux.length).toBe(s.mags.length)
    expect(flux[0]).toBe(0)
    expect(Math.max(...flux)).toBeCloseTo(1, 6)
    expect(Math.abs(flux.indexOf(1) * s.hopSec - 0.5)).toBeLessThan(0.03)
    // A signal that starts on a hit has its onset at frame 0 (the frame before counts as silence).
    const hit = spectralFlux(computeSpectra({ samples: sine(200, 0.5, 22050), sampleRate: 22050 }))
    expect(hit[0]).toBeCloseTo(1, 6)
    const quiet = spectralFlux(
      computeSpectra({ samples: new Float32Array(22050), sampleRate: 22050 })
    )
    expect(Math.max(...quiet)).toBe(0)
  })

  it('chroma : un la 440 Hz domine la classe 9 (do = 0)', () => {
    const chroma = chromaPerFrame(
      computeSpectra({ samples: sine(440, 1, 44100), sampleRate: 44100 })
    )
    const c = chroma[20]
    expect(c.length).toBe(12)
    let best = 0
    for (let k = 1; k < 12; k++) if (c[k] > c[best]) best = k
    expect(best).toBe(9)
    expect(c[9]).toBeCloseTo(1, 6)
  })
})
