// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent } from '@testing-library/react'
import { keys, rightClickOnMac, systemName } from '../../src/renderer/src/ui/platform'

const on = (platform: string): void => {
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue(platform)
}
afterEach(() => vi.restoreAllMocks())

describe('what the system changes', () => {
  it('shortcuts are written as on each system', () => {
    const all = ['Ctrl+N', 'Ctrl+Maj+S', 'Ctrl+Y', 'Zoomer (Ctrl+molette)', 'Maj+clic', 'Suppr pour effacer']
    on('Win32')
    expect(all.map(keys)).toEqual(all)
    expect(systemName()).toBe('Windows')
    on('MacIntel')
    expect(all.map(keys)).toEqual(['⌘N', '⇧⌘S', '⇧⌘Z', 'Zoomer (⌘ molette)', '⇧ clic', '⌫ pour effacer'])
    expect(systemName()).toBe('macOS')
  })

  it('Ctrl+click on a Mac only opens the menu', () => {
    const press = (init: object): boolean => {
      const seen = vi.fn()
      const el = document.body.appendChild(document.createElement('div'))
      el.addEventListener('pointerdown', seen)
      const off = rightClickOnMac(window)
      fireEvent.pointerDown(el, init)
      off()
      return seen.mock.calls.length > 0
    }
    on('MacIntel')
    expect(press({ button: 0, ctrlKey: true })).toBe(false)
    expect(press({ button: 0, metaKey: true })).toBe(true)
    expect(press({ button: 0 })).toBe(true)
    on('Win32')
    expect(press({ button: 0, ctrlKey: true })).toBe(true)
  })
})
