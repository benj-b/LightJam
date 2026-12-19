import { analyzeSong } from '@core/analysis/analyzeSong'
import type { MonoAudio } from '@core/analysis/wav'

export interface AnalysisRequest {
  audio: MonoAudio
  opts?: { forcedBpm?: number }
}

self.onmessage = (e: MessageEvent<AnalysisRequest>): void => {
  try {
    self.postMessage({ ok: true, result: analyzeSong(e.data.audio, e.data.opts) })
  } catch (err) {
    self.postMessage({ ok: false, message: err instanceof Error ? err.message : String(err) })
  }
}
