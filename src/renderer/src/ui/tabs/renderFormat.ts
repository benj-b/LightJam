import type { ExportSettings } from '../../store/uiStore'

/** Image size: the resolution names the short side; vertical swaps width and height. */
export function videoSize(
  format: ExportSettings['format'],
  resolution: ExportSettings['resolution']
): { width: number; height: number } {
  const long = Math.round((resolution * 16) / 9)
  return format === 'horizontal'
    ? { width: long, height: resolution }
    : { width: resolution, height: long }
}

/** « m:ss » of a duration in seconds. */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Message of an error, without the « Error invoking remote method '…': Error: » of IPC. */
export function errorMessage(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e)
  return text.replace(/^Error invoking remote method '[^']*': (?:[A-Za-z]*Error: )?/, '')
}
