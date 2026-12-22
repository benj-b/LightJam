import { Component, type ErrorInfo, type ReactNode } from 'react'
import { saveProjectAs } from './fileActions'
import { isMac } from './platform'
import './shell.css'

interface Props {
  children: ReactNode
  /** Reloads the window (injectable for tests). */
  onReload?(): void
}

interface State {
  crashed: boolean
  /** The computer gives no 3D (three's error when it gets no WebGL context). */
  no3d: boolean
  /** Outcome of the backup save, shown under the buttons. */
  notice: string | null
}

/**
 * Last resort for a render crash: the project still lives in the store, so it can be saved
 * as a backup copy before reloading the window.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { crashed: false, no3d: false, notice: null }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { crashed: true, no3d: /WebGL context/i.test(String(error)) }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('LightJam: render crash', error, info.componentStack)
  }

  private saveBackup = async (): Promise<void> => {
    let failure: string | null = null
    const saved = await saveProjectAs((message) => {
      failure = message
    })
    this.setState({ notice: saved ? 'Copie enregistrée.' : failure })
  }

  private reload = (): void => {
    if (this.props.onReload) this.props.onReload()
    else window.location.reload()
  }

  render(): ReactNode {
    if (!this.state.crashed) return this.props.children
    return (
      <div className="app-modal">
        <div className="dialog" role="alert">
          {this.state.no3d ? (
            <p>
              LightJam n&apos;arrive pas à afficher la 3D sur cet ordinateur : sa carte graphique ne
              répond pas ou n&apos;est pas prise en charge.{' '}
              {isMac() ? 'Mets macOS à jour' : 'Mets à jour le pilote de la carte graphique'}, puis
              redémarre l&apos;ordinateur.
            </p>
          ) : (
            <p>
              Une erreur inattendue est survenue. Enregistre une copie de secours du projet, puis
              recharge l&apos;application.
            </p>
          )}
          <button type="button" onClick={() => void this.saveBackup()}>
            Enregistrer une copie de secours…
          </button>
          <button type="button" onClick={this.reload}>
            Recharger
          </button>
          {this.state.notice && <p>{this.state.notice}</p>}
        </div>
      </div>
    )
  }
}
