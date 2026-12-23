// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fireEvent } from '@testing-library/react'
import { SongQuestions } from '../../src/renderer/src/ui/dialogs/SongQuestions'
import { readLastGenre } from '../../src/renderer/src/ui/lastGenre'
import { suggestedMainColor } from '@core/autoprog/genres'
import { hexToRgb, rgbToHex } from '../../src/renderer/src/ui/panels/format'

beforeEach(() => localStorage.clear())

afterEach(cleanup)

describe('SongQuestions', () => {
  it('preselects the suggested mood and marks it', () => {
    render(<SongQuestions bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="t" onDone={() => {}} onCancel={() => {}} />)
    expect((screen.getByRole('radio', { name: /Sombre/ }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByText('suggérée')).toBeTruthy()
    expect(screen.getAllByRole('radio', { name: /Énergique|Sombre|Mélancolique|Joyeux|Planant|Agressif|Romantique/ })).toHaveLength(7)
  })

  it('hides the original artist for a compo', async () => {
    const user = userEvent.setup()
    render(<SongQuestions bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="t" onDone={() => {}} onCancel={() => {}} />)
    expect(screen.getByLabelText('Artiste original')).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: 'Compo' }))
    expect(screen.queryByLabelText('Artiste original')).toBeNull()
  })

  it('reports the entered values', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="mon_fichier" onDone={onDone} onCancel={() => {}} />)
    const title = screen.getByLabelText('Titre')
    await user.clear(title)
    await user.type(title, 'Ma chanson')
    await user.type(screen.getByLabelText('Artiste original'), 'Groupe')
    await user.click(screen.getByRole('radio', { name: /Joyeux/ }))
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith({ kind: 'reprise', title: 'Ma chanson', artist: 'Groupe', mood: 'joyeux', genre: 'autre', mainColor: null, bpm: 120 })
  })

  it('reports a null artist for a compo', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions bpm={120} tempos={[120]} suggestedMood="planant" defaultTitle="a" onDone={onDone} onCancel={() => {}} />)
    await user.click(screen.getByRole('radio', { name: 'Compo' }))
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith({ kind: 'compo', title: 'a', artist: null, mood: 'planant', genre: 'autre', mainColor: null, bpm: 120 })
  })

  it('« Annuler » cancels without reporting answers (final review C1)', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    const onCancel = vi.fn()
    render(<SongQuestions bpm={120} tempos={[120]} suggestedMood="planant" defaultTitle="a" onDone={onDone} onCancel={onCancel} />)
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onDone).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(2)
  })

  it('changing the genre updates the proposed colour until the user picks one', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions bpm={120} tempos={[120]} suggestedMood="agressif" defaultTitle="a" onDone={onDone} onCancel={() => {}} />)
    const color = screen.getByLabelText('Couleur principale') as HTMLInputElement
    expect(color.value).toBe(rgbToHex(suggestedMainColor('autre', 'agressif')))
    await user.selectOptions(screen.getByLabelText('Genre'), 'metal')
    expect(color.value).toBe(rgbToHex(suggestedMainColor('metal', 'agressif')))
    expect(color.value).not.toBe(rgbToHex(suggestedMainColor('pop', 'agressif')))

    fireEvent.change(color, { target: { value: '#8000ff' } })
    await user.selectOptions(screen.getByLabelText('Genre'), 'pop')
    expect(color.value).toBe('#8000ff')
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({ genre: 'pop', mainColor: hexToRgb('#8000ff') })
    )
  })

  it('follows the mood too while the colour is untouched', async () => {
    const user = userEvent.setup()
    render(<SongQuestions bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="a" onDone={() => {}} onCancel={() => {}} />)
    await user.click(screen.getByRole('radio', { name: /Joyeux/ }))
    expect((screen.getByLabelText('Couleur principale') as HTMLInputElement).value).toBe(
      rgbToHex(suggestedMainColor('autre', 'joyeux'))
    )
  })

  it('submitting stores the genre as the last chosen one; it is the next default', async () => {
    const user = userEvent.setup()
    render(<SongQuestions bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="a" onDone={() => {}} onCancel={() => {}} />)
    await user.selectOptions(screen.getByLabelText('Genre'), 'jazz')
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(readLastGenre()).toBe('jazz')
    cleanup()
    render(<SongQuestions bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="a" onDone={() => {}} onCancel={() => {}} />)
    expect((screen.getByLabelText('Genre') as HTMLSelectElement).value).toBe('jazz')
  })

  it('offers the tempos the song may be felt at, the most likely one chosen', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions bpm={93.1} tempos={[93.1, 186.2]} suggestedMood="sombre" defaultTitle="a" onDone={onDone} onCancel={() => {}} />)
    expect((screen.getByRole('radio', { name: /^93 BPM.*suggéré/ }) as HTMLInputElement).checked).toBe(true)
    await user.click(screen.getByRole('radio', { name: '186 BPM' }))
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ bpm: 186.2 }))
  })

  it('a single tempo is only told, and none when none was found', () => {
    const props = { suggestedMood: 'sombre', defaultTitle: 'a', onDone: () => {}, onCancel: () => {} } as const
    const { rerender } = render(<SongQuestions bpm={114.6} tempos={[114.6]} {...props} />)
    screen.getByText('Tempo trouvé : 115 BPM')
    expect(screen.queryByRole('radio', { name: /BPM/ })).toBeNull()
    rerender(<SongQuestions bpm={120} tempos={[]} {...props} />)
    expect(screen.queryByText(/BPM/)).toBeNull()
  })

  it('waits for the beats of another tempo, and keeps the answers when that fails', async () => {
    const user = userEvent.setup()
    let fail = (): void => {}
    const onDone = vi.fn(() => new Promise<void>((_, no) => (fail = () => no(new Error('Raté')))))
    render(<SongQuestions bpm={75} tempos={[75, 150]} suggestedMood="sombre" defaultTitle="Mon titre" onDone={onDone} onCancel={() => {}} />)
    const go = screen.getByRole('button', { name: "Générer l'éclairage" }) as HTMLButtonElement
    await user.click(screen.getByRole('radio', { name: '150 BPM' }))
    await user.click(go)
    expect(go.disabled).toBe(true)
    screen.getByText('Recalcul des temps à 150 BPM…')
    fail()
    expect((await screen.findByRole('alert')).textContent).toBe('Raté')
    expect(go.disabled).toBe(false)
    expect((screen.getByLabelText('Titre') as HTMLInputElement).value).toBe('Mon titre')
  })

  it('an invalid stored genre reads as « autre »', () => {
    localStorage.setItem('lightjam.lastGenre', 'zouk')
    expect(readLastGenre()).toBe('autre')
  })
})
