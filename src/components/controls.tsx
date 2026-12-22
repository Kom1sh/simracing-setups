import { scale } from '../lib/units'
import { locale } from '../i18n/locale'
import { w } from '../i18n/dashboard'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { clamp, snap } from '../lib/params'
import { formatNumber, formatSigned, formatTimeOfDay } from '../lib/format'

interface NumberFieldProps {
  value: number
  min: number
  max: number
  step: number
  decimals: number
  unit?: string
  /** time — «14:30», signed — разница с базой: «+1,5», «−0,5» */
  format?: 'time' | 'signed'
  label: string
  compact?: boolean
  onChange: (v: number) => void
}

function display(value: number, decimals: number, format?: 'time' | 'signed') {
  if (format === 'time') return formatTimeOfDay(value)
  return (format === 'signed' ? formatSigned(value, decimals) : formatNumber(value, decimals)).replace(/ /g, ' ')
}

function parse(text: string, format?: 'time' | 'signed'): number | null {
  const t = text.trim()
  if (format === 'time') {
    const m = t.match(/^(\d{1,2})(?::(\d{2}))?$/)
    if (!m) return null
    const h = Number(m[1])
    const min = Number(m[2] ?? 0)
    if (h > 23 || min > 59) return null
    return h * 60 + min
  }
  const n = Number(t.replace(/\s/g, '').replace(locale === 'ru' ? ',' : /,/g, locale === 'ru' ? '.' : '').replace('−', '-').replace(/^\+/, ''))
  return Number.isFinite(n) ? n : null
}

/** Поле значения со степпером. Стрелки ↑↓ меняют на шаг, с Shift — на десять шагов. */
export function NumberField({ value, min, max, step, decimals, unit, format, label, compact, onChange }: NumberFieldProps) {
  const { symbol, factor, digits, offset } = scale(unit, decimals)
  const fmt = (v: number) => display(v * factor + offset, digits, format)
  const [text, setText] = useState(() => fmt(value))
  const editing = useRef(false)
  // Ширина поля по самому длинному значению диапазона, чтобы «150 000» и «−0,40» не обрезались
  const chars = Math.max(fmt(min).length, fmt(max).length, 2)

  useEffect(() => {
    if (!editing.current) setText(fmt(value))
  }, [value, decimals, format])

  const commit = (next: number) => {
    const v = clamp(snap(clamp(next, min, max), step, min, decimals), min, max)
    onChange(v)
    setText(fmt(v))
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const k = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1)
      editing.current = false
      commit(value + k * step)
    } else if (e.key === 'Enter') {
      ;(e.target as HTMLInputElement).blur()
    } else if (e.key === 'Escape') {
      editing.current = false
      setText(fmt(value))
    }
  }

  return (
    <div className={compact ? 'numfield numfield--compact' : 'numfield'}>
      <button
        type="button"
        className="numfield__step"
        aria-label={w.less(label)}
        disabled={value <= min}
        onClick={() => commit(value - step)}
      >
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8" /></svg>
      </button>
      <label className="numfield__box">
        <span className="visually-hidden">{label}</span>
        <input
          className="numfield__input"
          style={{ width: `${chars * 0.52 + 0.3}em` }}
          inputMode={format === 'time' ? 'numeric' : 'decimal'}
          value={text}
          onFocus={(e) => {
            editing.current = true
            e.target.select()
          }}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            editing.current = false
            const n = parse(text, format)
            if (n === null) setText(fmt(value))
            else if (text !== fmt(value)) commit((n - offset) / factor)
          }}
          onKeyDown={onKey}
        />
        {!compact && symbol && <span className="numfield__unit">{symbol}</span>}
      </label>
      <button
        type="button"
        className="numfield__step"
        aria-label={w.more(label)}
        disabled={value >= max}
        onClick={() => commit(value + step)}
      >
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8M6 2v8" /></svg>
      </button>
    </div>
  )
}

interface SliderProps {
  value: number
  min: number
  max: number
  step: number
  label: string
  valueText?: string
  onChange: (v: number) => void
}

export function Slider({ value, min, max, step, label, valueText, onChange }: SliderProps) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <input
      type="range"
      className="slider"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      aria-valuetext={valueText}
      style={{ ['--fill' as string]: `${pct}%` }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  )
}

interface SegmentedProps {
  value: string
  options: { value: string; label: string }[]
  label: string
  onChange: (v: string) => void
  tone?: 'light' | 'band'
  size?: 'md' | 'lg'
}

/** Группа радиокнопок: выбранный вариант — жёлтый. Стрелки переключают. */
export function Segmented({ value, options, label, onChange, tone = 'light', size = 'md' }: SegmentedProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const move = (e: KeyboardEvent, i: number) => {
    let next = -1
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % options.length
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + options.length) % options.length
    if (e.key === 'Home') next = 0
    if (e.key === 'End') next = options.length - 1
    if (next < 0) return
    e.preventDefault()
    onChange(options[next].value)
    refs.current[next]?.focus()
  }
  return (
    <div className={`segmented segmented--${tone} segmented--${size}`} role="radiogroup" aria-label={label}>
      {options.map((o, i) => {
        const selected = o.value === value
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (!value && i === 0) ? 0 : -1}
            className="segmented__option"
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => move(e, i)}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: (v: boolean) => void }) {
  const id = useId()
  return (
    <div className="toggle">
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>{label}</label>
    </div>
  )
}
