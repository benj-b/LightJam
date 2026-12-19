import { useEffect, useRef, useState } from 'react'
import type { RGB } from '@core/model/types'
import { formatNumber, hexToRgb, parseNumber, rgbToHex } from './format'

/*
 * Form fields shared by the panels. Each user gesture commits ONE store action:
 * text and number fields on blur or Enter (Escape reverts), sliders and colour pickers
 * on release. Until then the field only shows the edited value.
 */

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
  const [text, setText] = useState<string | null>(null)
  const commit = (): void => {
    if (text === null) return
    setText(null)
    const t = text.trim()
    if (!allowEmpty && t === '') return
    if (t !== value) onCommit(t)
  }
  return (
    <label className="pn-field">
      <span className="pn-label">{label}</span>
      <input
        type="text"
        value={text ?? value}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => onEditKeys(e, commit, () => setText(null))}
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
}

export function NumberField({
  label,
  value,
  onCommit,
  min = -Infinity,
  max = Infinity,
  integer = false,
  decimals = 2
}: NumberFieldProps): React.JSX.Element {
  const [text, setText] = useState<string | null>(null)
  const commit = (): void => {
    if (text === null) return
    setText(null)
    let n = parseNumber(text)
    if (!Number.isFinite(n)) return
    if (integer) n = Math.round(n)
    n = Math.min(max, Math.max(min, n))
    if (n !== value) onCommit(n)
  }
  return (
    <label className="pn-field">
      <span className="pn-label">{label}</span>
      <input
        type="text"
        inputMode={integer ? 'numeric' : 'decimal'}
        className="pn-number"
        value={text ?? formatNumber(value, integer ? 0 : decimals)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => onEditKeys(e, commit, () => setText(null))}
      />
    </label>
  )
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
}

export function SliderField({
  label,
  value,
  min,
  max,
  step,
  format,
  onCommit,
  param
}: SliderFieldProps): React.JSX.Element {
  // The ref makes the commit idempotent when release fires several events (pointerup, change, blur).
  const pending = useRef<number | null>(null)
  const [local, setLocal] = useState<number | null>(null)
  const commit = (): void => {
    const v = pending.current
    if (v === null) return
    pending.current = null
    setLocal(null)
    if (v !== value) onCommit(v)
  }
  const commitRef = useRef(commit)
  useEffect(() => {
    commitRef.current = commit
  })
  // The native change event of a range input fires once, on release.
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    const onChange = (): void => commitRef.current()
    el.addEventListener('change', onChange)
    return () => el.removeEventListener('change', onChange)
  }, [])
  const shown = local ?? value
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
        onChange={(e) => {
          const v = Number(e.target.value)
          pending.current = v
          setLocal(v)
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="pn-value">{format(shown)}</span>
    </label>
  )
}

interface ColorFieldProps {
  label: string
  value: RGB
  onCommit(value: RGB): void
  param?: string
}

export function ColorField({ label, value, onCommit, param }: ColorFieldProps): React.JSX.Element {
  const pending = useRef<string | null>(null)
  const [local, setLocal] = useState<string | null>(null)
  const current = rgbToHex(value)
  const commit = (): void => {
    const hex = pending.current
    if (hex === null) return
    pending.current = null
    setLocal(null)
    if (hex.toLowerCase() !== current) onCommit(hexToRgb(hex))
  }
  const commitRef = useRef(commit)
  useEffect(() => {
    commitRef.current = commit
  })
  // React's onChange follows every move in the picker; the native change event fires when it closes.
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    const onChange = (): void => commitRef.current()
    el.addEventListener('change', onChange)
    return () => el.removeEventListener('change', onChange)
  }, [])
  return (
    <label className="pn-field">
      <span className="pn-label">{label}</span>
      <input
        ref={inputRef}
        type="color"
        data-param={param}
        value={local ?? current}
        onChange={(e) => {
          pending.current = e.target.value
          setLocal(e.target.value)
        }}
        onBlur={commit}
      />
    </label>
  )
}

interface SelectFieldProps<T extends string> {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange(value: T): void
  param?: string
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  param
}: SelectFieldProps<T>): React.JSX.Element {
  return (
    <label className="pn-field">
      <span className="pn-label">{label}</span>
      <select data-param={param} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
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
