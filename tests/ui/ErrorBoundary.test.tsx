// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ErrorBoundary } from '../../src/renderer/src/ui/ErrorBoundary'
import { projectStore } from '../../src/renderer/src/store/projectStore'
import { createEmptyProject } from '@core/model/defaults'

const api = { saveShow: vi.fn() }

function Boom(): React.JSX.Element {
  throw new Error('rendu cassé')
}

beforeEach(() => {
  ;(window as unknown as { api: typeof api }).api = api
  api.saveShow.mockReset()
  projectStore.getState().loadFrom(createEmptyProject('Sans titre'), null, 'C:/shows/a.show')
  // React logs the caught render error: keep the test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ErrorBoundary (final review I5)', () => {
  it('renders its children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>ok</p>
      </ErrorBoundary>
    )
    expect(screen.getByText('ok')).toBeTruthy()
  })

  it('shows a French message, a backup save (Save As) and a reload on a thrown render', async () => {
    const reload = vi.fn()
    render(
      <ErrorBoundary onReload={reload}>
        <Boom />
      </ErrorBoundary>
    )
    expect(screen.getByRole('alert').textContent).toContain('Une erreur inattendue est survenue')
    api.saveShow.mockResolvedValue('C:/shows/secours.show')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Enregistrer une copie de secours…' }))
    })
    expect(api.saveShow).toHaveBeenCalledWith(expect.any(Uint8Array), null, 'Sans titre')
    expect(screen.getByText(/Copie enregistrée/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Recharger' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('says that the 3D is missing when that is what stopped it', () => {
    const NoGl = (): React.JSX.Element => {
      throw new Error('THREE.WebGLRenderer: Error creating WebGL context.')
    }
    render(
      <ErrorBoundary>
        <NoGl />
      </ErrorBoundary>
    )
    const said = screen.getByRole('alert').textContent
    expect(said).toContain("LightJam n'arrive pas à afficher la 3D sur cet ordinateur")
    expect(said).not.toContain('inattendue')
    expect(screen.getByRole('button', { name: 'Recharger' })).toBeTruthy()
  })

  it('reports a failed backup save', async () => {
    render(
      <ErrorBoundary onReload={() => {}}>
        <Boom />
      </ErrorBoundary>
    )
    api.saveShow.mockRejectedValue(new Error('EACCES'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Enregistrer une copie de secours…' }))
    })
    expect(screen.getByText("Échec de l'enregistrement")).toBeTruthy()
  })
})
