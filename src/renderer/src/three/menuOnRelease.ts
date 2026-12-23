/** Pixels the pointer may move between press and release for a click. */
export const CLICK_PX = 2

/**
 * Opens the menu a `contextmenu` event asks for, once the button is released where it was pressed:
 * a longer move turns the camera. Windows sends the event on release; macOS on press, before it
 * is known whether the pointer will move.
 */
export function menuOnRelease(e: MouseEvent, open: () => void): void {
  if (e.buttons === 0) return open()
  const stop = (): void => {
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', stop)
  }
  const onUp = (up: PointerEvent): void => {
    stop()
    if (Math.hypot(up.clientX - e.clientX, up.clientY - e.clientY) <= CLICK_PX) open()
  }
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', stop)
}
