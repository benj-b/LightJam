// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { menuOnRelease } from '../../src/renderer/src/three/menuOnRelease'

const menuEvent = (buttons: number): MouseEvent =>
  new MouseEvent('contextmenu', { buttons, clientX: 100, clientY: 50 })
const release = (clientX: number, type = 'pointerup'): void =>
  void window.dispatchEvent(new MouseEvent(type, { clientX, clientY: 50 }))

describe('menuOnRelease', () => {
  it('Windows: already released, opens at once', () => {
    const open = vi.fn()
    menuOnRelease(menuEvent(0), open)
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('macOS: opens when released in place, once', () => {
    const open = vi.fn()
    menuOnRelease(menuEvent(2), open)
    expect(open).not.toHaveBeenCalled()
    release(102)
    release(102)
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('macOS: moving the camera opens nothing, then or later', () => {
    const open = vi.fn()
    menuOnRelease(menuEvent(2), open)
    release(130)
    release(100)
    menuOnRelease(menuEvent(2), open)
    release(100, 'pointercancel')
    release(100)
    expect(open).not.toHaveBeenCalled()
  })
})
