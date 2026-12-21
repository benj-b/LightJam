/** The part of Electron's `powerSaveBlocker` used (replaceable in tests). */
export interface PowerBlocker {
  start(type: 'prevent-app-suspension'): number
  stop(id: number): void
}

/** What a close during an export needs from the window. */
export interface CloseDuringExport {
  /** Asks « Un export vidéo est en cours. Fermer quand même ? »: true for « Fermer ». */
  ask(): Promise<boolean>
  /** Stops the export and deletes its file. */
  stop(): Promise<void>
  /** Closes the window again: the normal close (and its dirty-project question) goes on. */
  closeAgain(): void
}

export interface ExportActivity {
  /** Whether the renderer says an export is running (preparation included). */
  readonly exporting: boolean
  /**
   * The renderer's flag (untrusted: anything but `true` counts as false). While it is set the
   * app is kept from suspending (the screen may still turn off).
   */
  setExporting(value: unknown): void
  /**
   * For the window's `close` event. False when no export runs: the close goes on as usual.
   * Otherwise true, and the close must be prevented: it asks (once while its question is
   * shown), and on « Fermer » stops the export, then calls `closeAgain`.
   */
  interceptClose(hooks: CloseDuringExport): boolean
  /** The window is gone (closed, or its renderer crashed): nothing is exporting anymore. */
  windowGone(): void
}

/**
 * The export as main sees it: a flag set by the renderer, which keeps the computer awake and
 * makes closing the window ask first, whatever the project's dirty state.
 */
export function createExportActivity(blocker: PowerBlocker): ExportActivity {
  let exporting = false
  let blockerId: number | null = null
  let asking = false

  function setExporting(value: unknown): void {
    exporting = value === true
    if (exporting && blockerId === null) blockerId = blocker.start('prevent-app-suspension')
    else if (!exporting && blockerId !== null) {
      blocker.stop(blockerId)
      blockerId = null
    }
  }

  async function askThenClose(hooks: CloseDuringExport): Promise<void> {
    let close = false
    try {
      close = await hooks.ask()
    } catch {
      // No answer: the window and the export stay.
    } finally {
      asking = false
    }
    if (!close) return
    try {
      await hooks.stop()
    } catch {
      // The window closes all the same: main deletes the export files once it is gone.
    }
    setExporting(false)
    hooks.closeAgain()
  }

  return {
    get exporting() {
      return exporting
    },
    setExporting,
    interceptClose(hooks) {
      if (!exporting) return false
      if (!asking) {
        asking = true
        void askThenClose(hooks)
      }
      return true
    },
    windowGone: () => setExporting(false)
  }
}
