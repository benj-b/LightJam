import { useEffect, useRef } from 'react'
import { rgbToHex } from '../panels/format'
import type { MenuEntry } from './context'

interface Props {
  x: number
  y: number
  entries: MenuEntry[]
  onClose(): void
}

/** Floating menu at a pointer position; closes on outside press, Escape or after a choice. */
export function ContextMenu({ x, y, entries, onClose }: Props): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDown = (e: PointerEvent): void => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  // Keep the menu inside the window.
  const left = Math.max(0, Math.min(x, window.innerWidth - 200))
  const top = Math.max(0, Math.min(y, window.innerHeight - 28 * (entries.length + 1) - 8))

  return (
    <div
      ref={ref}
      role="menu"
      className="tl-menu"
      style={{ left, top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {entries.map((entry, i) =>
        entry === 'separator' ? (
          <div key={i} role="separator" className="tl-menu-sep" />
        ) : 'swatches' in entry ? (
          <div key={i} role="group" aria-label={entry.label} className="tl-menu-colors">
            {entry.swatches.map(rgbToHex).map((hex, k) => (
              <button
                key={hex}
                type="button"
                role="menuitemradio"
                aria-checked={hex === rgbToHex(entry.current)}
                aria-label={hex}
                title={hex}
                className="tl-menu-color"
                style={{ background: hex }}
                onClick={() => {
                  onClose()
                  entry.onPick(entry.swatches[k])
                }}
              />
            ))}
          </div>
        ) : (
          <button
            key={i}
            type="button"
            role={entry.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={entry.checked}
            disabled={entry.disabled}
            className="tl-menu-item"
            onClick={() => {
              onClose()
              entry.onSelect()
            }}
          >
            <span className="tl-menu-check" aria-hidden="true">
              {entry.checked ? '✓' : ''}
            </span>
            {entry.label}
          </button>
        )
      )}
    </div>
  )
}
