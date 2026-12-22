import { useEffect } from 'react'

/** Accepts files dropped anywhere on the window (at least one). */
export function useWindowDrop(onFiles: (files: File[]) => void): void {
  useEffect(() => {
    // Only files: other drags (effects onto the timeline) must not see the whole window as a target.
    const over = (e: DragEvent): void => {
      if (Array.from(e.dataTransfer?.types ?? []).includes('Files')) e.preventDefault()
    }
    const drop = (e: DragEvent): void => {
      e.preventDefault()
      const files = Array.from(e.dataTransfer?.files ?? [])
      if (files.length > 0) onFiles(files)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [onFiles])
}
