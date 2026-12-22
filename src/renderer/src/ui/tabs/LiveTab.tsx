import { useEffect, useState } from 'react'
import { getTransport } from '../../audio/transport'
import { getLiveRunner, type LiveRunner } from '../../live/liveRunner'
import { keepScreenOn } from '../../live/keepScreenOn'
import { getMidiMonitor, type MidiMonitor } from '../../midi/midiMonitor'
import { uiStore } from '../../store/uiStore'
import { isEditableTarget, isModalOpen } from '../timeline/actions'
import { LiveConcert } from './LiveConcert'
import { MidiTest } from './MidiTest'
import '../panels/panels.css'
import './live.css'

const VIEWS = [
  ['concert', 'Concert'],
  ['midi', 'Test MIDI']
] as const

interface Props {
  runner?: LiveRunner
  monitor?: MidiMonitor
}

/** The « Live » tab: the song driven by the floor unit, and beside it the MIDI test. */
export function LiveTab({
  runner = getLiveRunner(),
  monitor = getMidiMonitor()
}: Props): React.JSX.Element {
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('concert')

  useEffect(() => {
    // The playhead follows the show from now on, not the audio.
    if (uiStore.getState().playing) getTransport().pause()
    void runner.open()
    const allowSleep = keepScreenOn()
    return () => {
      allowSleep()
      runner.close()
    }
  }, [runner])

  useEffect(() => {
    const leaveButton = (): void => {
      if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
    }
    // The click that opened the tab, and any later one, must not keep Espace for its button.
    leaveButton()
    const onClick = (e: MouseEvent): void => {
      if (e.detail > 0) leaveButton()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || isModalOpen()) return
      if (isEditableTarget(e.target)) return
      if (e.key === 'Escape') {
        if (runner.view.getState().learning) runner.learn(null)
        else runner.stop()
        return
      }
      // A button reached with the keyboard answers to its own keys, unless it no longer can.
      if (e.target instanceof Element && e.target.closest('button:not(:disabled)')) return
      if (e.key === ' ') runner.start()
      else if (e.key === 'Enter') runner.realign()
      else return
      e.preventDefault()
    }
    window.addEventListener('click', onClick)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', onClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [runner])

  return (
    <div className="live-tab">
      <div className="pn live-views">
        <div className="pn-tabs" role="tablist" aria-label="Live">
          {VIEWS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              className="pn-tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {view === 'concert' ? <LiveConcert runner={runner} /> : <MidiTest monitor={monitor} />}
    </div>
  )
}
