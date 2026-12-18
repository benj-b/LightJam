import { analyzeSong } from '@core/analysis/analyzeSong'
import type { MonoAudio } from '@core/analysis/wav'

self.onmessage = (e: MessageEvent<MonoAudio>): void => {
  try {
    self.postMessage({ ok: true, result: analyzeSong(e.data) })
  } catch (err) {
    self.postMessage({ ok: false, message: err instanceof Error ? err.message : String(err) })
  }
}
