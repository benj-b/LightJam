import { useState } from 'react'
import { addTap, MIN_TAPS, tapBpm } from '@core/time/tapTempo'
import { getTransport } from '../../audio/transport'
import { useUiStore } from '../../store/uiStore'

/** Finds a tempo by tapping on the beats of the song, which can be played from here. */
export function TapTempo({ onBpm }: { onBpm(bpm: number): void }): React.JSX.Element {
  const [taps, setTaps] = useState<number[]>([])
  const playing = useUiStore((s) => s.playing)
  const ready = useUiStore((s) => s.audioStatus === 'ready')

  const tap = (ms: number): void => {
    const next = addTap(taps, ms)
    setTaps(next)
    const bpm = tapBpm(next)
    if (bpm !== null) onBpm(Math.round(bpm))
  }

  return (
    <>
      <div className="tl-dialog-choices">
        <button type="button" disabled={!ready} onClick={() => getTransport().toggle()}>
          {playing ? 'Pause' : 'Écouter'}
        </button>
        <button
          type="button"
          className="tl-tap"
          title="Clique en rythme, ou appuie sur Espace en rythme"
          // On the press, not the release: that is where the beat is felt.
          onPointerDown={(e) => {
            if (e.button === 0) tap(e.timeStamp)
          }}
          onKeyDown={(e) => {
            if (e.key !== ' ' && e.key !== 'Enter') return
            e.preventDefault()
            if (!e.repeat) tap(e.timeStamp)
          }}
        >
          Taper le tempo
        </button>
      </div>
      {/* Always there: a line that comes with the first tap would move the button away. */}
      <p role="status">
        {taps.length === 0
          ? 'Tape une fois sur chaque temps du morceau.'
          : taps.length < MIN_TAPS
            ? `Continue à taper sur chaque temps : encore ${MIN_TAPS - taps.length}.`
            : `${taps.length} temps tapés. Plus tu continues, plus c'est précis.`}
      </p>
    </>
  )
}
