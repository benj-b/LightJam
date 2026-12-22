/** What differs from a system to the other in the interface; the rest of the code ignores it. */
export function isMac(): boolean {
  return navigator.platform.startsWith('Mac')
}

/** For the messages about the system itself. */
export function systemName(): string {
  return isMac() ? 'macOS' : 'Windows'
}

/** A text naming keys, written for a PC keyboard, as a Mac shows them. */
export function keys(text: string): string {
  if (!isMac()) return text
  return text
    .replace(/Ctrl\+Y\b/g, '⇧⌘Z')
    .replace(/Ctrl\+Maj\+/g, '⇧⌘')
    .replace(/Ctrl\+(?=[a-z])/g, '⌘ ')
    .replace(/Ctrl\+/g, '⌘')
    .replace(/Maj\+(?=[a-z])/g, '⇧ ')
    .replace(/Maj\+/g, '⇧')
    .replace(/\bSuppr\b/g, '⌫')
}

/**
 * Ctrl+click is the right click of a Mac: the menu opens, and the press must neither select nor
 * start a drag. Returns what takes the listener away.
 */
export function rightClickOnMac(win: Window): () => void {
  if (!isMac()) return () => {}
  const onPress = (e: PointerEvent): void => {
    if (e.button === 0 && e.ctrlKey) e.stopPropagation()
  }
  win.addEventListener('pointerdown', onPress, true)
  return () => win.removeEventListener('pointerdown', onPress, true)
}
