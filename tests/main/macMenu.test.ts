import { describe, expect, it } from 'vitest'
import { macMenu } from '../../src/main/macMenu'

describe('the menu of the Mac', () => {
  const items = macMenu('LightJam').flatMap((m) => m.submenu as Electron.MenuItemConstructorOptions[])
  it('has what text fields and ⌘Q need, and nothing that would lose the work', () => {
    const roles = items.map((i) => i.role).filter(Boolean)
    for (const r of ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'quit', 'close', 'hide', 'minimize']) expect(roles).toContain(r)
    for (const r of ['reload', 'forceReload', 'toggleDevTools']) expect(roles).not.toContain(r)
  })
  it('is in French', () => {
    for (const i of items) if (i.type !== 'separator') expect(i.label, i.role).toBeTruthy()
    expect(items.map((i) => i.label)).toContain('Quitter LightJam')
  })
})
