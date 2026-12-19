import { describe, expect, it } from 'vitest'
import { createPathGuard } from '../src/main/pathGuard'

describe('createPathGuard', () => {
  it('only accepts paths previously allowed', () => {
    const g = createPathGuard()
    g.allow('C:/a.show')
    expect(g.isAllowed('C:/a.show')).toBe(true)
    expect(g.isAllowed('C:/evil.txt')).toBe(false)
    expect(g.isAllowed(null)).toBe(false)
  })
})
