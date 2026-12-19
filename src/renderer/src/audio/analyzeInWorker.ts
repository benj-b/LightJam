import type { AnalysisResult } from '@core/analysis/analyzeSong'
import type { MonoAudio } from '@core/analysis/wav'
import type { AnalysisRequest } from './analysisWorker'

type WorkerReply = { ok: true; result: AnalysisResult } | { ok: false; message: string }

/** Runs the analysis in a dedicated worker; the samples buffer is transferred. */
export function analyzeInWorker(
  audio: MonoAudio,
  opts?: { forcedBpm?: number }
): Promise<AnalysisResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analysisWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<WorkerReply>): void => {
      worker.terminate()
      if (e.data.ok) resolve(e.data.result)
      else reject(new Error(e.data.message))
    }
    worker.onerror = (e): void => {
      worker.terminate()
      reject(new Error(e.message || "Échec de l'analyse"))
    }
    const request: AnalysisRequest = { audio, opts }
    worker.postMessage(request, [audio.samples.buffer])
  })
}
