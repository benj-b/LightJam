import { useEffect, useMemo, useRef, useState } from 'react'
import { trimOf, type AudioTrim } from '@core/analysis/trim'
import type { WholeSound } from '../../audio/importSong'
import type { Peaks } from '../../audio/peaks'
import { createPreview, type Preview } from '../../audio/preview'
import { getTransport } from '../../audio/transport'

/** The least that is kept of a song. */
const MIN_KEPT_SEC = 5
const STEP_SEC = 0.1
const BIG_STEP_SEC = 1
/** « Écouter la fin » plays this much of it. */
const END_LISTEN_SEC = 5
const COLUMNS = 500

type Edge = 'start' | 'end'
const NAMES = { start: 'Début', end: 'Fin' } as const

/** `m:ss,d`: whole seconds are too coarse to cut a blank. */
function clock(sec: number): string {
  const tenths = Math.round(sec * 10)
  const s = Math.floor(tenths / 10)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')},${tenths % 10}`
}

function seconds(sec: number): string {
  return `${sec.toFixed(1).replace('.', ',')} s`
}

/** The whole file as one shape, `COLUMNS` wide and 2 high. */
function shapeOf({ min, max }: Peaks): string {
  const each = max.length / COLUMNS
  const highest = max.reduce((m, v, i) => Math.max(m, v, -min[i]), 0) || 1
  let d = ''
  for (let x = 0; x < COLUMNS; x++) {
    const from = Math.floor(x * each)
    const to = Math.max(from + 1, Math.floor((x + 1) * each))
    let level = 0
    for (let i = from; i < to && i < max.length; i++) level = Math.max(level, max[i], -min[i])
    const h = Math.max(0.01, level / highest)
    d += `M${x + 0.5} ${1 - h}V${1 + h}`
  }
  return d
}

interface Props {
  sound: WholeSound
  /** The audio file, to listen to it. */
  bytes: Uint8Array
  /** The blanks LightJam found (null: none). */
  found: AudioTrim | null
  trim: AudioTrim | null
  onChange(trim: AudioTrim | null): void
}

/** What is kept of the song: two handles on its waveform. */
export function TrimEditor({ sound, bytes, found, trim, onChange }: Props): React.JSX.Element {
  const { peaks, durationSec } = sound
  const { start, end } = trim ?? { start: 0, end: durationSec }
  const shape = useMemo(() => shapeOf(peaks), [peaks])
  const wave = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState<Edge | null>(null)
  const preview = useRef<Preview | null>(null)
  const [listening, setListening] = useState<Edge | null>(null)
  const [mute, setMute] = useState(false)
  useEffect(
    () => () => {
      preview.current?.close()
      preview.current = null
    },
    []
  )

  const stop = (): void => {
    preview.current?.stop()
    setListening(null)
  }

  const listen = (edge: Edge): void => {
    if (listening === edge) return stop()
    getTransport().pause()
    preview.current ??= createPreview(bytes)
    setListening(edge)
    const from = edge === 'start' ? start : Math.max(start, end - END_LISTEN_SEC)
    preview.current
      .play(from, end, () => setListening(null))
      .catch(() => {
        setListening(null)
        setMute(true)
      })
  }

  const move = (edge: Edge, sec: number): void => {
    stop()
    const kept = Math.min(MIN_KEPT_SEC, durationSec)
    onChange(
      edge === 'start'
        ? trimOf(Math.min(Math.max(0, sec), Math.max(0, end - kept)), end, durationSec)
        : trimOf(
            start,
            Math.max(Math.min(durationSec, sec), Math.min(durationSec, start + kept)),
            durationSec
          )
    )
  }

  const secAt = (clientX: number): number => {
    const { left, width } = wave.current!.getBoundingClientRect()
    return ((clientX - left) / (width || 1)) * durationSec
  }

  const percent = (sec: number): string => `${(sec / durationSec) * 100}%`

  const handle = (edge: Edge): React.JSX.Element => {
    const at = edge === 'start' ? start : end
    return (
      <div
        className={`trim-handle trim-handle-${edge}`}
        role="slider"
        tabIndex={0}
        aria-label={`${NAMES[edge]} du morceau`}
        aria-valuemin={0}
        aria-valuemax={durationSec}
        aria-valuenow={at}
        aria-valuetext={clock(at)}
        style={{ left: percent(at) }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? BIG_STEP_SEC : STEP_SEC
          if (e.key === 'ArrowLeft') move(edge, at - step)
          else if (e.key === 'ArrowRight') move(edge, at + step)
          else return
          e.preventDefault()
        }}
      />
    )
  }

  const row = (edge: Edge): React.JSX.Element => {
    const at = edge === 'start' ? start : end
    const name = NAMES[edge]
    return (
      <div className="trim-row">
        <span>{name}</span>
        <button
          type="button"
          aria-label={`${name} : plus tôt`}
          title="0,1 s plus tôt"
          onClick={() => move(edge, at - STEP_SEC)}
        >
          −
        </button>
        <output>{clock(at)}</output>
        <button
          type="button"
          aria-label={`${name} : plus tard`}
          title="0,1 s plus tard"
          onClick={() => move(edge, at + STEP_SEC)}
        >
          +
        </button>
        <button type="button" onClick={() => listen(edge)}>
          {listening === edge
            ? 'Arrêter'
            : edge === 'start'
              ? 'Écouter le début'
              : 'Écouter la fin'}
        </button>
      </div>
    )
  }

  const cut = [
    ...(start > 0 ? [`${seconds(start)} au début`] : []),
    ...(end < durationSec ? [`${seconds(durationSec - end)} à la fin`] : [])
  ].join(' et ')

  return (
    <fieldset className="dialog-trim" aria-label="Début et fin du morceau">
      <div
        ref={wave}
        className="trim-wave"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          const sec = secAt(e.clientX)
          const edge = Math.abs(sec - start) <= Math.abs(sec - end) ? 'start' : 'end'
          e.currentTarget.setPointerCapture(e.pointerId)
          setHeld(edge)
          move(edge, sec)
        }}
        onPointerMove={(e) => held && move(held, secAt(e.clientX))}
        onPointerUp={() => setHeld(null)}
        onPointerCancel={() => setHeld(null)}
      >
        <svg viewBox={`0 0 ${COLUMNS} 2`} preserveAspectRatio="none" aria-hidden="true">
          <path d={shape} />
        </svg>
        <div className="trim-out" style={{ left: 0, width: percent(start) }} />
        <div className="trim-out" style={{ left: percent(end), right: 0 }} />
        {handle('start')}
        {handle('end')}
      </div>
      {row('start')}
      {row('end')}
      <div className="trim-row">
        <p>
          {cut
            ? `Coupé : ${cut}. Ton fichier audio ne change pas.`
            : 'Rien de coupé : fais glisser les bords pour raccourcir.'}
        </p>
        {trim ? (
          <button type="button" onClick={() => (stop(), onChange(null))}>
            Garder tout le morceau
          </button>
        ) : (
          found && (
            <button type="button" onClick={() => (stop(), onChange(found))}>
              Couper les blancs
            </button>
          )
        )}
      </div>
      {mute && <p role="alert">Impossible d&apos;écouter le morceau</p>}
    </fieldset>
  )
}
