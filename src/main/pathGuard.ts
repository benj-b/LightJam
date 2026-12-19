/** Remembers the paths main itself handed out, so the renderer cannot write elsewhere. */
export function createPathGuard(): { allow(path: string): void; isAllowed(path: string | null): boolean } {
  const allowed = new Set<string>()
  return {
    allow: (path) => {
      allowed.add(path)
    },
    isAllowed: (path) => path !== null && allowed.has(path)
  }
}
