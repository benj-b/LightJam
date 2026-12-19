import { Component, type ErrorInfo, type ReactNode } from 'react'
import { saveProjectAs } from './fileActions'
import './shell.css'

interface Props {
  children: ReactNode
  /** Reloads the window (injectable for tests). */
  onReload?(): void
}

interface State {
  crashed: boolean
  /** Outcome of the backup save, shown under the buttons. */
  notice: string | null
}

/**
 * Last resort for a render crash: the project still lives in the store, so it can be saved
 * as a backup copy before reloading the window.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { crashed: false, notice: null }

  static getDerivedStateFromError(): Partial<State> {
    return { crashed: true }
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
          <p>
            Une erreur inattendue est survenue. Enregistre une copie de secours du projet, puis
            recharge l&apos;application.
          </p>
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
