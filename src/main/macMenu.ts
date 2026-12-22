import type { MenuItemConstructorOptions } from 'electron'

/**
 * The menu bar of the Mac. Without its Édition menu, ⌘C and ⌘V do nothing in text fields. No
 * Reload: it would lose unsaved work. The shortcuts the page handles itself never reach it.
 */
export function macMenu(name: string): MenuItemConstructorOptions[] {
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
        { role: 'undo', label: 'Annuler' },
        { role: 'redo', label: 'Rétablir' },
        { type: 'separator' },
        { role: 'cut', label: 'Couper' },
        { role: 'copy', label: 'Copier' },
        { role: 'paste', label: 'Coller' },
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
