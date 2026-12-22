import type { MenuItemConstructorOptions } from 'electron'

/** What the Édition menu does to the show as well as to a text. */
export type EditCommand = 'undo' | 'redo' | 'copy' | 'paste'

export interface EditTargets {
  /** Hands the command to the page; false when the page does not have the focus. */
  page(command: EditCommand): boolean
  /** Hands it to the text field that has the focus, a save panel's included. */
  system(command: EditCommand): void
}

/**
 * The menu bar of the Mac. Without its Édition menu, ⌘C and ⌘V do nothing in text fields. No
 * Reload: it would lose unsaved work. The page gets the keys first: a shortcut only reaches the
 * menu when the page left it. A click comes here straight, so the page is asked then.
 */
export function macMenu(name: string, edit: EditTargets): MenuItemConstructorOptions[] {
  const item = (
    command: EditCommand,
    label: string,
    accelerator: string
  ): MenuItemConstructorOptions => ({
    label,
    accelerator,
    click: (_item, _win, event) => {
      if (event.triggeredByAccelerator || !edit.page(command)) edit.system(command)
    }
  })
  return [
    {
      label: name,
      submenu: [
        { role: 'about', label: `À propos de ${name}` },
        { type: 'separator' },
        { role: 'hide', label: `Masquer ${name}` },
        { role: 'hideOthers', label: 'Masquer les autres' },
        { role: 'unhide', label: 'Tout afficher' },
        { type: 'separator' },
        { role: 'quit', label: `Quitter ${name}` }
      ]
    },
    {
      label: 'Édition',
      submenu: [
        item('undo', 'Annuler', 'Cmd+Z'),
        item('redo', 'Rétablir', 'Shift+Cmd+Z'),
        { type: 'separator' },
        { role: 'cut', label: 'Couper' },
        item('copy', 'Copier', 'Cmd+C'),
        item('paste', 'Coller', 'Cmd+V'),
        { role: 'selectAll', label: 'Tout sélectionner' }
      ]
    },
    {
      label: 'Fenêtre',
      submenu: [
        { role: 'minimize', label: 'Placer dans le Dock' },
        { role: 'togglefullscreen', label: 'Plein écran' },
        { type: 'separator' },
        { role: 'close', label: 'Fermer' }
      ]
    }
  ]
}
