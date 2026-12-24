// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fireEvent } from '@testing-library/react'
import { SongQuestions } from '../../src/renderer/src/ui/dialogs/SongQuestions'
import type { Preview } from '../../src/renderer/src/audio/preview'
import { readLastGenre } from '../../src/renderer/src/ui/lastGenre'
import { suggestedMainColor } from '@core/autoprog/genres'
import { hexToRgb, rgbToHex } from '../../src/renderer/src/ui/panels/format'

const play = vi.hoisted(() => vi.fn<Preview['play']>(async () => {}))
vi.mock('../../src/renderer/src/audio/preview', () => ({
  createPreview: () => ({ play, stop: () => {}, close: () => {} })
}))

const SONG = {
  audio: { name: 'a.mp3', bytes: new Uint8Array([1]) },
  sound: {
    durationSec: 100,
    peaks: { bucketsPerSec: 1, min: new Float32Array(100), max: new Float32Array(100).fill(1) }
  }
}

beforeEach(() => {
  localStorage.clear()
  play.mockClear()
})

afterEach(cleanup)

describe('SongQuestions', () => {
  it('preselects the suggested mood and marks it', () => {
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="t" onDone={() => {}} onCancel={() => {}} />)
    expect((screen.getByRole('checkbox', { name: /Sombre/ }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByText('suggérée')).toBeTruthy()
    expect(screen.getAllByRole('checkbox', { name: /Énergique|Sombre|Mélancolique|Joyeux|Planant|Agressif|Romantique/ })).toHaveLength(7)
  })

  it('hides the original artist for a compo', async () => {
    const user = userEvent.setup()
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="t" onDone={() => {}} onCancel={() => {}} />)
    expect(screen.getByLabelText('Artiste original')).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: 'Compo' }))
    expect(screen.queryByLabelText('Artiste original')).toBeNull()
  })

  it('reports the entered values', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="mon_fichier" onDone={onDone} onCancel={() => {}} />)
    const title = screen.getByLabelText('Titre')
    await user.clear(title)
    await user.type(title, 'Ma chanson')
    await user.type(screen.getByLabelText('Artiste original'), 'Groupe')
    await user.click(screen.getByRole('checkbox', { name: /Joyeux/ }))
    await user.click(screen.getByRole('checkbox', { name: /Sombre/ }))
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith({ kind: 'reprise', title: 'Ma chanson', artist: 'Groupe', moods: ['joyeux'], genre: 'autre', mainColor: null, bpm: 120, trim: null })
  })

  it('reports a null artist for a compo', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="planant" defaultTitle="a" onDone={onDone} onCancel={() => {}} />)
    await user.click(screen.getByRole('radio', { name: 'Compo' }))
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith({ kind: 'compo', title: 'a', artist: null, moods: ['planant'], genre: 'autre', mainColor: null, bpm: 120, trim: null })
  })

  it('« Annuler » cancels without reporting answers (final review C1)', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    const onCancel = vi.fn()
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="planant" defaultTitle="a" onDone={onDone} onCancel={onCancel} />)
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onDone).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(2)
  })

  it('changing the genre updates the proposed colour until the user picks one', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="agressif" defaultTitle="a" onDone={onDone} onCancel={() => {}} />)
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
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="a" onDone={() => {}} onCancel={() => {}} />)
    await user.click(screen.getByRole('checkbox', { name: /Joyeux/ }))
    await user.click(screen.getByRole('checkbox', { name: /Sombre/ }))
    expect((screen.getByLabelText('Couleur principale') as HTMLInputElement).value).toBe(
      rgbToHex(suggestedMainColor('autre', 'joyeux'))
    )
  })

  it('mixes up to three moods, the first one giving the main colour; one at least', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="agressif" defaultTitle="a" onDone={onDone} onCancel={() => {}} />)
    const box = (name: RegExp): HTMLInputElement => screen.getByRole('checkbox', { name })
    expect(box(/Agressif/).disabled).toBe(true)
    await user.click(box(/Mélancolique/))
    expect(box(/Agressif/).disabled).toBe(false)
    screen.getByText("Couplets : Mélancolique. Refrains et breakdowns : Agressif. Le reste : selon l'énergie.")
    await user.click(box(/Sombre/))
    screen.getByText('Couplets : Mélancolique. Pré-refrains, ponts et solos : Sombre. Refrains et breakdowns : Agressif.')
    expect(box(/Joyeux/).disabled).toBe(true)
    expect((screen.getByLabelText('Couleur principale') as HTMLInputElement).value).toBe(
      rgbToHex(suggestedMainColor('autre', 'agressif'))
    )
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({ moods: ['agressif', 'melancolique', 'sombre'] })
    )
  })

  it('submitting stores the genre as the last chosen one; it is the next default', async () => {
    const user = userEvent.setup()
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="a" onDone={() => {}} onCancel={() => {}} />)
    await user.selectOptions(screen.getByLabelText('Genre'), 'jazz')
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(readLastGenre()).toBe('jazz')
    cleanup()
    render(<SongQuestions {...SONG} bpm={120} tempos={[120]} suggestedMood="sombre" defaultTitle="a" onDone={() => {}} onCancel={() => {}} />)
    expect((screen.getByLabelText('Genre') as HTMLSelectElement).value).toBe('jazz')
  })

  it('offers the tempos the song may be felt at, the most likely one chosen', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<SongQuestions {...SONG} bpm={93.1} tempos={[93.1, 186.2]} suggestedMood="sombre" defaultTitle="a" onDone={onDone} onCancel={() => {}} />)
    expect((screen.getByRole('radio', { name: /^93 BPM.*suggéré/ }) as HTMLInputElement).checked).toBe(true)
    await user.click(screen.getByRole('radio', { name: '186 BPM' }))
    await user.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ bpm: 186.2 }))
  })

  it('a single tempo is only told, and none when none was found', () => {
    const props = { suggestedMood: 'sombre', defaultTitle: 'a', onDone: () => {}, onCancel: () => {} } as const
    const { rerender } = render(<SongQuestions {...SONG} bpm={114.6} tempos={[114.6]} {...props} />)
    screen.getByText('Tempo trouvé : 115 BPM')
    expect(screen.queryByRole('radio', { name: /BPM/ })).toBeNull()
    rerender(<SongQuestions {...SONG} bpm={120} tempos={[]} {...props} />)
    expect(screen.queryByText(/BPM/)).toBeNull()
  })

  it('waits for the beats of another tempo, and keeps the answers when that fails', async () => {
    const user = userEvent.setup()
    let fail = (): void => {}
    const onDone = vi.fn(() => new Promise<void>((_, no) => (fail = () => no(new Error('Raté')))))
    render(<SongQuestions {...SONG} bpm={75} tempos={[75, 150]} suggestedMood="sombre" defaultTitle="Mon titre" onDone={onDone} onCancel={() => {}} />)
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

  describe('the blanks', () => {
    const props = { bpm: 75, tempos: [75], suggestedMood: 'sombre', defaultTitle: 'a', onCancel: () => {} } as const
    const audio = { ...SONG.audio, trim: { start: 3.2, end: 92 } }
    const go = (): void => void fireEvent.click(screen.getByRole('button', { name: "Générer l'éclairage" }))
    const kept = (onDone: ReturnType<typeof vi.fn>): unknown => onDone.mock.lastCall![0].trim

    it('are cut from the start, which is told; « Garder tout le morceau » takes it back', () => {
      const onDone = vi.fn()
      render(<SongQuestions {...props} sound={SONG.sound} audio={audio} onDone={onDone} />)
      screen.getByText(/^Coupé : 3,2 s au début et 8,0 s à la fin/)
      go()
      expect(kept(onDone)).toEqual({ start: 3.2, end: 92 })
      fireEvent.click(screen.getByRole('button', { name: 'Garder tout le morceau' }))
      screen.getByText(/^Rien de coupé/)
      fireEvent.click(screen.getByRole('button', { name: 'Couper les blancs' }))
      screen.getByText(/^Coupé : 3,2 s/)
    })

    it('are moved with the buttons and the keyboard, never past each other', () => {
      const onDone = vi.fn(() => new Promise<void>(() => {}))
      render(<SongQuestions {...props} {...SONG} onDone={onDone} />)
      expect(screen.queryByRole('button', { name: 'Couper les blancs' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Fin : plus tôt' }))
      const start = screen.getByRole('slider', { name: 'Début du morceau' })
      fireEvent.keyDown(start, { key: 'ArrowRight', shiftKey: true })
      expect(start.getAttribute('aria-valuetext')).toBe('0:01,0')
      for (let i = 0; i < 120; i++) fireEvent.keyDown(start, { key: 'ArrowRight', shiftKey: true })
      expect(start.getAttribute('aria-valuetext')).toBe('1:34,9')
      go()
      screen.getByText('Analyse du morceau raccourci…')
    })

    it('are dragged on the waveform: the nearest edge follows', () => {
      const onDone = vi.fn()
      const { container } = render(<SongQuestions {...props} {...SONG} onDone={onDone} />)
      const wave = container.querySelector('.trim-wave') as HTMLElement
      wave.setPointerCapture = () => {}
      wave.getBoundingClientRect = () => ({ left: 10, width: 200 }) as DOMRect
      fireEvent.pointerDown(wave, { clientX: 30, button: 0 })
      fireEvent.pointerMove(wave, { clientX: 20 })
      fireEvent.pointerUp(wave)
      fireEvent.pointerMove(wave, { clientX: 100 })
      fireEvent.pointerDown(wave, { clientX: 190, button: 0 })
      go()
      expect(kept(onDone)).toEqual({ start: 5, end: 90 })
    })

    it('are listened to: the start until stopped, or the last seconds', () => {
      render(<SongQuestions {...props} sound={SONG.sound} audio={audio} onDone={() => {}} />)
      fireEvent.click(screen.getByRole('button', { name: 'Écouter le début' }))
      expect(play.mock.lastCall!.slice(0, 2)).toEqual([3.2, 92])
      screen.getByRole('button', { name: 'Arrêter' })
      fireEvent.click(screen.getByRole('button', { name: 'Écouter la fin' }))
      expect(play.mock.lastCall!.slice(0, 2)).toEqual([87, 92])
    })
  })

  it('an invalid stored genre reads as « autre »', () => {
    localStorage.setItem('lightjam.lastGenre', 'zouk')
    expect(readLastGenre()).toBe('autre')
  })
})
