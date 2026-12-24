/** Whether a click adds to the selection, or takes out of it: with Maj, or Ctrl (Cmd on a Mac). */
export const isAdditive = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): boolean =>
  e.shiftKey || e.ctrlKey || e.metaKey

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

const EDIT_KEYS = { undo: 'z', redo: 'z', copy: 'c', paste: 'v' }

/**
 * Plays the shortcut of a command chosen in the Édition menu of a Mac, where the keyboard would
 * send it. Says whether the page used it: it leaves the keys of a text field alone.
 */
export function playEdit(command: keyof typeof EDIT_KEYS): boolean {
  const key = new KeyboardEvent('keydown', {
    key: EDIT_KEYS[command],
    metaKey: true,
    shiftKey: command === 'redo',
    bubbles: true,
    cancelable: true
  })
  return !(document.activeElement ?? document.body).dispatchEvent(key)
}
