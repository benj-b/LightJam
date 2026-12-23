// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { HelpPanel } from '../../../src/renderer/src/ui/help/HelpPanel'
import { HELP } from '../../../src/renderer/src/ui/help/content'
import { uiStore } from '../../../src/renderer/src/store/uiStore'

const onClose = vi.fn()
const search = (): HTMLElement => screen.getByLabelText("Chercher dans l'aide")
const open = (name: string): void => void fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => onClose.mockReset())
afterEach(() => {
  cleanup()
  uiStore.setState({ setlist: false })
})

describe('HelpPanel', () => {
  it('lists every topic, and opens one with its steps and links', () => {
    render(<HelpPanel onClose={onClose} />)
    for (const t of HELP.flatMap((s) => s.topics)) screen.getByRole('button', { name: t.title })
    open('Contrôler un seul projecteur, sans le reste du groupe')
    const title = screen.getByRole('heading', { name: /Contrôler un seul projecteur/ })
    expect(document.activeElement).toBe(title)
    const steps = within(screen.getAllByRole('list')[0]).getAllByRole('listitem')
    expect(steps[1].textContent).toMatch(/^Choisis Programmer : sa ligne/)
    expect(within(steps[1]).getByText('Programmer').tagName).toBe('B')
    open('Choisir quel projecteur éclaire pendant un silence')
    expect(screen.getByText('Suppr').tagName).toBe('KBD')
    open('← Retour')
    screen.getByRole('button', { name: 'Importer un morceau' })
  })

  it('searches, says when nothing is found, and goes back to the results', () => {
    render(<HelpPanel onClose={onClose} />)
    expect(document.activeElement).toBe(search())
    fireEvent.change(search(), { target: { value: 'confettis' } })
    expect(screen.queryByRole('button', { name: 'Importer un morceau' })).toBeNull()
    open('Lancer des flammes, étincelles, CO₂ ou confettis')
    open('← Retour')
    screen.getByRole('button', { name: 'Lancer des flammes, étincelles, CO₂ ou confettis' })
    fireEvent.change(search(), { target: { value: 'zzzz' } })
    screen.getByText(/Rien trouvé/)
  })

  it('Échap closes the help and nothing else', () => {
    const show = vi.fn()
    window.addEventListener('keydown', show)
    render(<HelpPanel onClose={onClose} />)
    fireEvent.keyDown(search(), { key: 'Escape' })
    window.removeEventListener('keydown', show)
    expect(onClose).toHaveBeenCalledOnce()
    expect(show).not.toHaveBeenCalled()
  })

  it('leaves the keyboard to the show while one is running', () => {
    uiStore.setState({ setlist: true })
    render(<HelpPanel onClose={onClose} />)
    expect(document.activeElement).toBe(document.body)
  })
})
