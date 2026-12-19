import { describe, expect, it, vi } from 'vitest'
import { askUnsaved } from '../../src/renderer/src/ui/dialogs/UnsavedPrompt'

describe('askUnsaved', () => {
  it('continues without prompting when nothing is dirty', async () => {
    const prompt = vi.fn()
    expect(await askUnsaved(false, prompt, async () => true)).toBe(true)
    expect(prompt).not.toHaveBeenCalled()
  })
  it('stops on cancel', async () => {
    expect(await askUnsaved(true, async () => 'annuler', async () => true)).toBe(false)
  })
  it('stops when the save is cancelled', async () => {
    const save = vi.fn(async () => false)
    expect(await askUnsaved(true, async () => 'enregistrer', save)).toBe(false)
    expect(save).toHaveBeenCalledOnce()
  })
  it('continues after a successful save', async () => {
    expect(await askUnsaved(true, async () => 'enregistrer', async () => true)).toBe(true)
  })
  it('continues without saving on ignore', async () => {
    const save = vi.fn(async () => true)
    expect(await askUnsaved(true, async () => 'ignorer', save)).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })
})
