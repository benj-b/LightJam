import { analyzeSong } from '@core/analysis/analyzeSong'
import { trackBeatsInRange } from '@core/analysis/beats'
import { computeSpectra, spectralFlux } from '@core/analysis/spectrum'
import type { MonoAudio } from '@core/analysis/wav'

export type AnalysisRequest =
  | { type: 'analyze'; audio: MonoAudio; opts?: { forcedBpm?: number } }
  | { type: 'retrack'; audio: MonoAudio; bpm: number; startSec: number; endSec: number }

self.onmessage = (e: MessageEvent<AnalysisRequest>): void => {
  try {
    const req = e.data
    if (req.type === 'retrack') {
      const spectra = computeSpectra(req.audio)
      const onset = spectralFlux(spectra)
      const beatTimes = trackBeatsInRange(onset, spectra.hopSec, req.bpm, req.startSec, req.endSec)
      self.postMessage({ ok: true, beatTimes })
    } else {
      self.postMessage({ ok: true, result: analyzeSong(req.audio, req.opts) })
    }
  } catch (err) {
    self.postMessage({ ok: false, message: err instanceof Error ? err.message : String(err) })
  }
}
