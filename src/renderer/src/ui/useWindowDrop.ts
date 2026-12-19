import { useEffect } from 'react'

/** Accepts a file dropped anywhere on the window. */
export function useWindowDrop(onFile: (file: File) => void): void {
  useEffect(() => {
    // Only files: other drags (effects onto the timeline) must not see the whole window as a target.
    const over = (e: DragEvent): void => {
      if (Array.from(e.dataTransfer?.types ?? []).includes('Files')) e.preventDefault()
    }
    const drop = (e: DragEvent): void => {
      e.preventDefault()
      const file = e.dataTransfer?.files[0]
      if (file) onFile(file)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [onFile])
}
