/** Message of an export stopped by a lost WebGL context (GPU reset, driver update, sleep). */
export const GPU_RESET_ERROR =
  "La carte graphique a été réinitialisée pendant l'export. Relance l'export."

/** The part of three's WebGLRenderer used: its context's lost state. */
export interface ContextOwner {
  getContext(): { isContextLost(): boolean }
}

/**
 * Throws `GPU_RESET_ERROR` when the renderer's WebGL context is lost. three then skips every
 * render without an error, so frames would be encoded blank or frozen.
 */
export function throwIfContextLost(gl: ContextOwner): void {
  if (gl.getContext().isContextLost()) throw new Error(GPU_RESET_ERROR)
}
