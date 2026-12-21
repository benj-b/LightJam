export {}

declare global {
  interface LightJamApi {
    openShow(): Promise<{ path: string; bytes: Uint8Array } | null>
    /** Reads a .show file dropped on the window; null when the file has no path on disk. */
    openDroppedShow(file: File): Promise<{ path: string; bytes: Uint8Array } | null>
    /** path null opens the « Enregistrer sous » dialog (*.show filter). Resolves the saved path, or null if cancelled. */
    saveShow(bytes: Uint8Array, path: string | null, defaultName?: string): Promise<string | null>
    pickAudio(): Promise<{ name: string; bytes: Uint8Array } | null>
    setDirty(dirty: boolean): void
    /**
     * The main process asks (returns an unsubscribe function) the renderer to handle closing
     * while the project is dirty. Each request is acknowledged at once: without an answer
     * within about 2 s, main shows its own « Quitter sans enregistrer » dialog.
     */
    onCloseRequested(cb: () => void): () => void
    /** The renderer authorizes the window to close. */
    confirmClose(): void
    /** Native « Enregistrer les modifications ? » dialog. */
    askSaveChanges(): Promise<'enregistrer' | 'ignorer' | 'annuler'>
    /**
     * Video export: the « Enregistrer » dialog (*.mp4, suggesting `<defaultName>.mp4`). Main
     * creates the file and returns its handle id and base name; null if cancelled. The renderer
     * never sees the path.
     */
    exportChooseFile(defaultName: string): Promise<{ id: number; fileName: string } | null>
    /** Writes `bytes` at byte offset `position` of the export file. A failed write deletes it. */
    exportWrite(id: number, position: number, bytes: Uint8Array): Promise<void>
    /** Closes the finished export file, which is kept. */
    exportClose(id: number): Promise<void>
    /** Closes and deletes an unfinished export file; a no-op once closed. */
    exportAbort(id: number): Promise<void>
    /** Shows the closed export file in the system file manager. */
    exportReveal(id: number): Promise<void>
  }
  interface Window {
    api: LightJamApi
  }
}
