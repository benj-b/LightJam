export {}

declare global {
  interface LightJamApi {
    openShow(): Promise<{ path: string; bytes: Uint8Array } | null>
    /** Reads a .show file dropped on the window; null when the file has no path on disk. */
    openDroppedShow(file: File): Promise<{ path: string; bytes: Uint8Array } | null>
    /** Paths of the .show files opened or saved last, the latest first. */
    recentShows(): Promise<string[]>
    /** Reads one of them; 'introuvable' when it is gone (it leaves the list), null when not listed. */
    openRecentShow(path: string): Promise<{ path: string; bytes: Uint8Array } | 'introuvable' | null>
    /** The .show file LightJam was asked to open by a double-click; null when none waits. */
    takeAskedShow(): Promise<{ path: string; bytes: Uint8Array } | null>
    /** Such a file arrives while LightJam runs (Mac). Returns an unsubscribe function. */
    onShowAsked(cb: () => void): () => void
    /** path null opens the « Enregistrer sous » dialog (*.show filter). Resolves the saved path, or null if cancelled. */
    saveShow(bytes: Uint8Array, path: string | null, defaultName?: string): Promise<string | null>
    pickAudio(): Promise<{ name: string; bytes: Uint8Array } | null>
    setDirty(dirty: boolean): void
    /**
     * Tells main whether a video export is running (from the click on « Exporter la vidéo… » to
     * its end): main keeps the computer awake, and closing the window asks first.
     */
    setExporting(exporting: boolean): void
    /**
     * Main asks (returns an unsubscribe function) the renderer to stop the export: the window is
     * closing (« Fermer » in « Un export vidéo est en cours. Fermer quand même ? »).
     */
    onAbortExport(cb: () => void): () => void
    /**
     * A command chosen with the mouse in the Édition menu of a Mac. `cb` says whether the page
     * used it; otherwise it goes to the text field that has the focus.
     */
    onEdit(cb: (command: 'undo' | 'redo' | 'copy' | 'paste') => boolean): void
    /**
     * The main process asks (returns an unsubscribe function) the renderer to handle closing
     * while the project is dirty. Each request is acknowledged at once: without an answer
     * within about 2 s, main shows its own « Quitter sans enregistrer » dialog.
     */
    onCloseRequested(cb: () => void): () => void
    /** The renderer authorizes the window to close. */
    confirmClose(): void
    /**
     * Keeps a copy of the unsaved work, in the place of the previous one. `show` is a .show with
     * an empty audio: the sound comes apart, 'same' when it is the one of the previous copy.
     */
    keepCopy(copy: {
      show: Uint8Array
      sound: Uint8Array | 'same' | null
      name: string
      path: string | null
    }): Promise<void>
    /** The work is saved, or replaced on purpose. */
    dropCopy(): void
    /** The latest copy left by a LightJam that stopped with unsaved work; null when none. */
    findCopy(): Promise<{ id: string; name: string; savedAt: number } | null>
    /**
     * Takes a found copy back; null when it is gone. `path`: the file of the project, null when it
     * had none or when that file has changed since.
     */
    takeCopy(
      id: string
    ): Promise<{ show: Uint8Array; sound: Uint8Array | null; path: string | null } | null>
    /** Deletes a found copy. */
    forgetCopy(id: string): Promise<void>
    /** Native « Enregistrer les modifications ? » dialog, of the project or of the setlist. */
    askSaveChanges(what?: 'setlist'): Promise<'enregistrer' | 'ignorer' | 'annuler'>
    /** « Ouvrir » dialog for .show files; their paths, none when cancelled. */
    pickShows(multiple: boolean): Promise<string[]>
    /** Reads a .show of a setlist, without making it writable. Rejects when it cannot be read. */
    readSetlistShow(path: string): Promise<{ status: 'ok'; bytes: Uint8Array } | { status: 'absent' }>
    /** Opens a .setlist file, its songs' paths brought up to date; null when cancelled. */
    openSetlist(): Promise<{ path: string; text: string } | null>
    /** path null opens the « Enregistrer sous » dialog. Resolves the saved path, or null if cancelled. */
    saveSetlist(text: string, path: string | null): Promise<string | null>
    /**
     * Video export: the « Enregistrer » dialog (*.mp4, suggesting `<defaultName>.mp4`). Main
     * creates the file and returns its handle id and base name; null if cancelled. The renderer
     * never sees the path.
     */
    exportChooseFile(defaultName: string): Promise<{ id: number; fileName: string } | null>
    /** Writes `bytes` at byte offset `position` of the export file. A failed write deletes it. */
    exportWrite(id: number, position: number, bytes: Uint8Array): Promise<void>
    /**
     * Closes the finished export file, which is kept, and resolves its base name: the one chosen,
     * or `<nom> (2).mp4`… when that file stayed locked by another program.
     */
    exportClose(id: number): Promise<string>
    /** Closes and deletes an unfinished export file; a no-op once closed. */
    exportAbort(id: number): Promise<void>
    /** Shows the closed export file in the system file manager. */
    exportReveal(id: number): Promise<void>
    /** Puts a timeline copy (text) in the system clipboard, in LightJam's own format. */
    writeTimelineClipboard(text: string): Promise<void>
    /** The last timeline copy of any LightJam window; null when something else was copied since. */
    readTimelineClipboard(): Promise<string | null>
  }
  interface Window {
    api: LightJamApi
  }
}
