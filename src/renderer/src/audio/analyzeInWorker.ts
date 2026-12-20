import type { AnalysisResult } from '@core/analysis/analyzeSong'
import type { MonoAudio } from '@core/analysis/wav'
import type { AnalysisRequest } from './analysisWorker'

type WorkerReply =
  | { ok: true; result: AnalysisResult }
  | { ok: true; beatTimes: number[] }
  | { ok: false; message: string }

/** Runs one request in a dedicated worker (the samples buffer is transferred) and returns its reply. */
function runInWorker(request: AnalysisRequest): Promise<WorkerReply & { ok: true }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analysisWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<WorkerReply>): void => {
      worker.terminate()
      if (e.data.ok) resolve(e.data)
      else reject(new Error(e.data.message))
    }
    worker.onerror = (e): void => {
      worker.terminate()
      reject(new Error(e.message || "Échec de l'analyse"))
    }
    worker.postMessage(request, [request.audio.samples.buffer])
  })
}

export async function analyzeInWorker(
  audio: MonoAudio,
  opts?: { forcedBpm?: number }
): Promise<AnalysisResult> {
  const reply = await runInWorker({ type: 'analyze', audio, opts })
  if (!('result' in reply)) throw new Error("Échec de l'analyse")
  return reply.result
}

/** Re-tracks the beats of [startSec, endSec) at `bpm`; returns their times in seconds. */
export async function retrackInWorker(
  audio: MonoAudio,
  bpm: number,
  startSec: number,
  endSec: number
): Promise<number[]> {
  const reply = await runInWorker({ type: 'retrack', audio, bpm, startSec, endSec })
  if (!('beatTimes' in reply)) throw new Error("Échec de l'analyse")
  return reply.beatTimes
}
