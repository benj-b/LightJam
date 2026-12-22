import { describe, expect, it, vi } from 'vitest'
import { macMenu } from '../../src/main/macMenu'

describe('the menu of the Mac', () => {
  const edit = { page: vi.fn(() => true), system: vi.fn() }
  const items = macMenu('LightJam', edit).flatMap((m) => m.submenu as Electron.MenuItemConstructorOptions[])
  it('has what text fields and ⌘Q need, and nothing that would lose the work', () => {
    const roles = items.map((i) => i.role).filter(Boolean)
    const keys = items.map((i) => i.accelerator).filter(Boolean)
    expect(keys).toEqual(['Cmd+Z', 'Shift+Cmd+Z', 'Cmd+C', 'Cmd+V'])
    for (const r of ['cut', 'selectAll', 'quit', 'close', 'hide', 'minimize']) expect(roles).toContain(r)
    for (const r of ['reload', 'forceReload', 'toggleDevTools']) expect(roles).not.toContain(r)
  })
  it('a click acts on the show; a key, which the page has already refused, on the text', () => {
    const undo = items.find((i) => i.label === 'Annuler')!
    const press = (event: object): void => undo.click!(undefined as never, undefined, event as never)
    press({ triggeredByAccelerator: false })
    expect(edit.page).toHaveBeenCalledWith('undo')
    expect(edit.system).not.toHaveBeenCalled()
    press({ triggeredByAccelerator: true })
    expect(edit.page).toHaveBeenCalledTimes(1)
    expect(edit.system).toHaveBeenCalledWith('undo')
    // Nothing in the window has the focus: a file name being typed in a save panel.
    edit.page.mockReturnValue(false)
    press({ triggeredByAccelerator: false })
    expect(edit.system).toHaveBeenCalledTimes(2)
  })
  it('is in French', () => {
    for (const i of items) if (i.type !== 'separator') expect(i.label, i.role).toBeTruthy()
    expect(items.map((i) => i.label)).toContain('Quitter LightJam')
  })
})
