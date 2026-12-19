// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SongQuestions } from '../../src/renderer/src/ui/dialogs/SongQuestions'

afterEach(cleanup)

describe('SongQuestions', () => {
  it('preselects the suggested mood and marks it', () => {
    render(<SongQuestions suggestedMood="sombre" defaultTitle="t" onDone={() => {}} onCancel={() => {}} />)
    expect((screen.getByRole('radio', { name: /Sombre/ }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByText('suggérée')).toBeTruthy()
    expect(screen.getAllByRole('radio', { name: /Énergique|Sombre|Mélancolique|Joyeux|Planant|Agressif|Romantique/ })).toHaveLength(7)
  })

  it('hides the original artist for a compo', async () => {
    const user = userEvent.setup()
    render(<SongQuestions suggestedMood="sombre" defaultTitle="t" onDone={() => {}} onCancel={() => {}} />)
    expect(screen.getByLabelText('Artiste original')).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: 'Compo' }))
    expect(screen.queryByLabelText('Artiste original')).toBeNull()
  })

  it('reports the entered values', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions suggestedMood="sombre" defaultTitle="mon_fichier" onDone={onDone} onCancel={() => {}} />)
    const title = screen.getByLabelText('Titre')
    await user.clear(title)
    await user.type(title, 'Ma chanson')
    await user.type(screen.getByLabelText('Artiste original'), 'Groupe')
    await user.click(screen.getByRole('radio', { name: /Joyeux/ }))
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith({ kind: 'reprise', title: 'Ma chanson', artist: 'Groupe', mood: 'joyeux' })
  })

  it('reports a null artist for a compo', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions suggestedMood="planant" defaultTitle="a" onDone={onDone} onCancel={() => {}} />)
    await user.click(screen.getByRole('radio', { name: 'Compo' }))
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith({ kind: 'compo', title: 'a', artist: null, mood: 'planant' })
  })

  it('« Annuler » cancels without reporting answers (final review C1)', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    const onCancel = vi.fn()
    render(<SongQuestions suggestedMood="planant" defaultTitle="a" onDone={onDone} onCancel={onCancel} />)
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onDone).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(2)
  })
})
