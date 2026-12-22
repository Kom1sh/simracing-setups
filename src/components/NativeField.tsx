import { useState } from 'react'
import type { ParamValue, ScalarParam, ChoiceParam } from '../data/types'
import { locale } from '../i18n/locale'
import { imperial, measure, scale } from '../lib/units'
import { snap } from '../lib/params'

const ru = locale === 'ru'
function option(id: string, value: string) {
  if (id.endsWith('Diameter')) return (value === 'soft' ? 'Soft ' : 'Stiff ') + measure(value === 'soft' ? 1.375 : 2, 'in', 3)
  if (id.endsWith('_mc')) {
    const [num, den = 1] = value.split('/').map(Number)
    return imperial ? value + ' in' : measure(num / den,'in',3)
  }
  if (id === 'steering_pinion_in_per_rev') return measure(Number(value), 'in', 2) + '/rev'
  return value
}

export function NativeField({p, value, onChange}: {p: ScalarParam | ChoiceParam; value: ParamValue; onChange: (v: ParamValue) => void}) {
  const [error, setError] = useState(false)
  const unknown = ru ? 'Не задано' : 'Not set'
  if (p.kind === 'choice') return (
    <select className="text-input native-choice" aria-label={p.label} value={String(value)} onChange={e => onChange(e.target.value)}>
      <option value="">{unknown}</option>
      {p.options.map(o => <option key={o.value} value={o.value}>{option(p.id, o.value)}</option>)}
    </select>
  )
  const {min, max} = p.range
  const {factor, symbol} = scale(p.unit, p.decimals)
  const fmt = (n: number) => measure(n, p.unit, p.decimals, false, false)
  const known = typeof value === 'number'
  const collar = p.id.endsWith('_offset_in')
  const commit = (n: number) => {
    const v = Number(n.toFixed(p.decimals))
    if (!Number.isFinite(v) || v < min || v > max) { setError(true); return }
    setError(false)
    onChange(v)
  }
  return <div className="native-field">
    <div className="numfield">
      {!p.variable && <button type="button" className="numfield__step" aria-label={p.label + ' −'} disabled={!known || value - p.step < min - 1e-8} onClick={() => known && commit(value - p.step)}>−</button>}
      <label className="numfield__box">
        <input key={String(value)} className="numfield__input" aria-label={p.label} aria-invalid={error} inputMode={p.unit === 'in/32' || min < 0 ? 'text' : 'decimal'} placeholder={ru ? 'Ввести' : 'Enter'}
          defaultValue={known ? fmt(value) : ''} onFocus={e => e.target.select()} onKeyDown={e => {
            if (e.key === 'Escape') e.currentTarget.value = known ? fmt(value) : ''
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
          }} onBlur={e => {
            const input = e.target
            if (!input.value.trim()) { setError(false); onChange(''); return }
            if (known && input.value === fmt(value)) return
            const raw = input.value.replace(/\s/g,'').replace('−','-').replace(/,(?=\d{3}$)/, locale === 'en' ? '' : ',').replace(',','.')
            const n = Number(imperial && p.unit === 'in/32' ? raw.replace(/\/32$/, '') : raw) / factor
            const v = p.variable || collar ? Number(n.toFixed(p.decimals)) : snap(n, p.step, min, p.decimals)
            commit(v)
            input.value = v >= min && v <= max ? fmt(v) : known ? fmt(value) : ''
          }} />
        <span className="numfield__unit">{symbol}</span>
      </label>
      {!p.variable && <button type="button" className="numfield__step" aria-label={p.label + ' +'} disabled={!known || value + p.step > max + 1e-8} onClick={() => known && commit(value + p.step)}>+</button>}
    </div>
    <small className={error ? 'field-error' : ''}>{error && (ru ? 'Допустимо ' : 'Allowed ')} {fmt(min)} … {fmt(max)} {symbol}
      {!p.variable && ' · ' + (ru ? 'шаг ' : 'step ') + fmt(p.step)}
      {p.id === 'brakeBias' && (ru ? ' · Шаг зависит от Front MC / Rear MC' : ' · Step depends on Front MC / Rear MC')}
    </small>
  </div>
}
