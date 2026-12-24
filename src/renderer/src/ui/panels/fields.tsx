import { useEffect, useRef, useState } from 'react'
import type { RGB } from '@core/model/types'
import { formatNumber, hexToRgb, parseNumber, rgbToHex } from './format'

/*
 * Form fields shared by the panels. Each user gesture commits ONE store action:
 * text and number fields on blur or Enter (Escape reverts), sliders and colour pickers
 * on release. Until then the field only shows its draft.
 *
 * A draft remembers the store value it was started from (`base`). When the store value
 * changes under it (undo, another panel), the draft is dropped: the field shows the new
 * value and nothing is committed. Exception: a slider whose thumb is held keeps its draft.
 * A draft still pending when the field unmounts (selection changed) is committed.
 */

/** Shown by a field that stands for several items whose values differ (`mixed`). */
export const MIXED = 'Différents'

interface Draft<T> {
  value: T
  base: unknown
}

/** Calls the latest `commit` when the field unmounts (it is a no-op without a pending draft). */
function useCommitOnUnmount(commit: () => void): void {
  const ref = useRef(commit)
  useEffect(() => {
    ref.current = commit
  })
  useEffect(() => () => ref.current(), [])
}

function onEditKeys(
  e: React.KeyboardEvent<HTMLInputElement>,
  commit: () => void,
  revert: () => void
): void {
  if (e.key === 'Enter') {
    e.preventDefault()
    commit()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    revert()
  }
}

/** Shared state of the text and number fields: the typed text, valid while `value` is unchanged. */
function useTextDraft<V>(
  value: V,
  accept: (text: string) => void
): {
  shown: string | null
  edit(text: string): void
  commit(): void
  revert(): void
} {
  const [draft, setDraft] = useState<Draft<string> | null>(null)
  const live = draft !== null && Object.is(draft.base, value) ? draft.value : null
  const commit = (): void => {
    if (draft === null) return
    setDraft(null)
    if (live !== null) accept(live)
  }
  useCommitOnUnmount(commit)
  return {
    shown: live,
    edit: (text) => setDraft({ value: text, base: value }),
    commit,
    revert: () => setDraft(null)
  }
}

interface TextFieldProps {
  label: string
  value: string
  onCommit(value: string): void
  /** When false (default), an empty text reverts instead of committing. */
  allowEmpty?: boolean
  placeholder?: string
}

export function TextField({
  label,
  value,
  onCommit,
  allowEmpty = false,
  placeholder
}: TextFieldProps): React.JSX.Element {
  const d = useTextDraft(value, (text) => {
    const t = text.trim()
    if (!allowEmpty && t === '') return
    if (t !== value) onCommit(t)
  })
  return (
    <label className="pn-field">
      <span className="pn-label">{label}</span>
      <input
        type="text"
        value={d.shown ?? value}
        placeholder={placeholder}
        onChange={(e) => d.edit(e.target.value)}
        onBlur={d.commit}
        onKeyDown={(e) => onEditKeys(e, d.commit, d.revert)}
      />
    </label>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  onCommit(value: number): void
  min?: number
  max?: number
  integer?: boolean
  decimals?: number
  disabled?: boolean
  /** Several items with different values: empty until a value is typed for all. */
  mixed?: boolean
}

export function NumberField({
  label,
  value,
  onCommit,
  min = -Infinity,
  max = Infinity,
  integer = false,
  decimals = 2,
  disabled = false,
  mixed = false
}: NumberFieldProps): React.JSX.Element {
  const d = useTextDraft(value, (text) => {
    let n = parseNumber(text)
    if (!Number.isFinite(n)) return
    if (integer) n = Math.round(n)
    n = Math.min(max, Math.max(min, n))
    if (mixed || n !== value) onCommit(n)
  })
  return (
    <label className="pn-field">
      <span className="pn-label">{label}</span>
      <input
        type="text"
        inputMode={integer ? 'numeric' : 'decimal'}
        className="pn-number"
        disabled={disabled}
        placeholder={mixed ? MIXED : undefined}
        value={d.shown ?? (mixed ? '' : formatNumber(value, integer ? 0 : decimals))}
        onChange={(e) => d.edit(e.target.value)}
        onBlur={d.commit}
        onKeyDown={(e) => onEditKeys(e, d.commit, d.revert)}
      />
    </label>
  )
}

/** Commits on the native `change` event, which range and colour inputs fire once, on release. */
function useNativeChange(commit: () => void): React.RefObject<HTMLInputElement | null> {
  const commitRef = useRef(commit)
  useEffect(() => {
    commitRef.current = commit
  })
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    const onChange = (): void => commitRef.current()
    el.addEventListener('change', onChange)
    return () => el.removeEventListener('change', onChange)
  }, [])
  return inputRef
}

interface SliderFieldProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  format(v: number): string
  onCommit(value: number): void
  /** Exposed as data-param (clip settings). */
  param?: string
  /** Several items with different values: the thumb is at the first one's until it moves. */
  mixed?: boolean
}

export function SliderField({
  label,
  value,
  min,
  max,
  step,
  format,
  onCommit,
  param,
  mixed = false
}: SliderFieldProps): React.JSX.Element {
  // Refs make the commit idempotent when release fires several events (pointerup, change, blur).
  const pending = useRef<Draft<number> | null>(null)
  const heldRef = useRef(false)
  const [draft, setDraft] = useState<Draft<number> | null>(null)
  const [held, setHeld] = useState(false)
  const live = draft !== null && (held || draft.base === value) ? draft.value : null
  const commit = (): void => {
    const d = pending.current
    const wasHeld = heldRef.current
    heldRef.current = false
    setHeld(false)
    if (d === null) return
    pending.current = null
    setDraft(null)
    // Stale draft: the store changed since, and the thumb was not held.
    if (!wasHeld && d.base !== value) return
    if (mixed || d.value !== value) onCommit(d.value)
  }
  const inputRef = useNativeChange(commit)
  useCommitOnUnmount(commit)
  const shown = live ?? value
  return (
    <label className="pn-field pn-slider">
      <span className="pn-label">{label}</span>
      <input
        ref={inputRef}
        type="range"
        data-param={param}
        min={min}
        max={max}
        step={step}
        value={shown}
        onPointerDown={() => {
          heldRef.current = true
          setHeld(true)
        }}
        onChange={(e) => {
          // A held thumb keeps the value it started from; otherwise each step starts afresh.
          const base = heldRef.current && pending.current ? pending.current.base : value
          const d = { value: Number(e.target.value), base }
          pending.current = d
          setDraft(d)
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="pn-value">{mixed && live === null ? MIXED : format(shown)}</span>
    </label>
  )
}

interface ColorFieldProps {
  label: string
  value: RGB
  onCommit(value: RGB): void
  param?: string
  /** Colours offered under the field, « Couleurs du morceau » (none: no row). */
  swatches?: RGB[]
  swatchesLabel?: string
  /** Several items with different colours: the first one's is shown. */
  mixed?: boolean
}

export function ColorField({
  label,
  value,
  onCommit,
  param,
  swatches,
  swatchesLabel = 'Couleurs du morceau',
  mixed = false
}: ColorFieldProps): React.JSX.Element {
  const current = rgbToHex(value)
  const pending = useRef<Draft<string> | null>(null)
  const [draft, setDraft] = useState<Draft<string> | null>(null)
  const live = draft !== null && draft.base === current ? draft.value : null
  const commit = (): void => {
    const d = pending.current
    if (d === null) return
    pending.current = null
    setDraft(null)
    if (d.base !== current || (!mixed && d.value.toLowerCase() === current)) return
    const rgb = hexToRgb(d.value)
    if (rgb) onCommit(rgb)
  }
  // React's onChange follows every move in the picker; the native change event fires when it closes.
  const inputRef = useNativeChange(commit)
  useCommitOnUnmount(commit)
  // Same root with or without swatches: the input (and its native listener) is never remounted.
  return (
    <div className="pn-color">
      <label className="pn-field">
        <span className="pn-label">{label}</span>
        {mixed && live === null && <span className="pn-dim">{MIXED}</span>}
        <input
          ref={inputRef}
          type="color"
          data-param={param}
          value={live ?? current}
          onChange={(e) => {
            const d = { value: e.target.value, base: current }
            pending.current = d
            setDraft(d)
          }}
          onBlur={commit}
        />
      </label>
      {swatches && swatches.length > 0 && (
        <div className="pn-color-row" role="group" aria-label={swatchesLabel}>
          <span className="pn-caption">{swatchesLabel}</span>
          <div className="pn-swatches">
            {swatches.map((c, i) => {
              const hex = rgbToHex(c)
              return (
                <button
                  key={`${i}${hex}`}
                  type="button"
                  className="pn-swatch pn-swatch-small"
                  aria-label={hex}
                  aria-pressed={!mixed && hex === current}
                  title={hex}
                  style={{ background: hex }}
                  onClick={() => {
                    // A picked swatch replaces any colour still being chosen in the picker.
                    pending.current = null
                    setDraft(null)
                    if (mixed || hex !== current) onCommit({ ...c })
                  }}
                />
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

interface SelectFieldProps<T extends string> {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange(value: T): void
  param?: string
  /** Options shown but not selectable. */
  disabledOptions?: readonly T[]
  disabled?: boolean
  /** Several items with different values: none is shown as chosen. */
  mixed?: boolean
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  param,
  disabledOptions,
  disabled,
  mixed = false
}: SelectFieldProps<T>): React.JSX.Element {
  return (
    <label className="pn-field">
      <span className="pn-label">{label}</span>
      <select
        data-param={param}
        value={mixed ? '' : value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {mixed && (
          <option value="" disabled>
            {MIXED}
          </option>
        )}
        {options.map(([v, text]) => (
          <option key={v} value={v} disabled={disabledOptions?.includes(v)}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

interface ConfirmDialogProps {
  message: string
  confirmLabel: string
  onConfirm(): void
  onCancel(): void
}

/** In-app confirmation (modal: timeline shortcuts are off while it is open). */
export function ConfirmDialog({
  message,
  confirmLabel,
  onConfirm,
  onCancel
}: ConfirmDialogProps): React.JSX.Element {
  return (
    <div className="pn-backdrop">
      <div
        className="pn-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={message}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onCancel()
          }
        }}
      >
        <p>{message}</p>
        <div className="pn-dialog-buttons">
          <button type="button" autoFocus onClick={onCancel}>
            Annuler
          </button>
          <button type="button" className="pn-danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
