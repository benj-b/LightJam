import { describe, expect, it } from 'vitest'
import { fileLabel, windowTitle } from '../../src/renderer/src/ui/windowTitle'

describe('windowTitle', () => {
  it.each([
    [null, false, 'LightJam — Sans titre'],
    ['C:\\a\\b\\Mon morceau.show', true, 'LightJam — Mon morceau.show •'],
    ['/x/y.show', false, 'LightJam — y.show']
  ] as const)('(%s, %s) → %s', (filePath, dirty, expected) => {
    expect(windowTitle(filePath, dirty)).toBe(expected)
  })

  it('fileLabel splits on both separators', () => {
    expect(fileLabel('C:/a\\b/c.show')).toBe('c.show')
    expect(fileLabel(null)).toBe('Sans titre')
  })
})
