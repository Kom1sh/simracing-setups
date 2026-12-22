import { useId, useRef } from 'react'
import type { Check } from '../lib/checks'
import type { FuelPlan } from '../lib/fuel'
import { imperial, volume } from '../lib/units'
import { locale } from '../i18n/locale'
import { w } from '../i18n/dashboard'

interface Props {
  name: string
  onNameChange: (v: string) => void
  lapTime: string
  perLap: string
  onLapTime: (v: string) => void
  onPerLap: (v: string) => void
  lapValid: boolean
  perLapValid: boolean
  plan: FuelPlan | null
  byLaps: boolean
  pitStops: number
  isRace: boolean
  tank?: { loaded: number; fill: (litres: number) => void }
  checks: Check[]
  onSave: () => void
  onExport: () => void
  onImport: (file: File) => void
}

const ru = locale === 'ru'

export function Summary(props: Props) {
  const { plan } = props
  const nameId = useId()
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <aside className="summary" aria-label={w.summary}>
      <div className="summary__block">
        <label className="summary__label" htmlFor={nameId}>
          {w.setupName}
        </label>
        <textarea
          id={nameId}
          className="text-input text-input--name"
          rows={2}
          value={props.name}
          maxLength={80}
          onChange={(e) => props.onNameChange(e.target.value.replace(/\n/g, ' '))}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        />
      </div>

      <div className="summary__block">
        <h3 className="summary__title">{w.fuelTitle}</h3>
        <div className="fuel-inputs">
          {!props.byLaps && <label className="field">
            <span>{w.lapTime}</span>
            <input className={props.lapValid ? 'text-input' : 'text-input is-invalid'} inputMode="decimal" placeholder={w.lapPlaceholder} value={props.lapTime} onChange={(e) => props.onLapTime(e.target.value)} />
          </label>}
          <label className="field">
            <span>{imperial ? (ru ? 'US gal за круг' : 'US gal per lap') : w.perLap}</span>
            <input className={props.perLapValid ? 'text-input' : 'text-input is-invalid'} inputMode="decimal" placeholder={imperial ? '0.85' : w.perLapPlaceholder} value={props.perLap} onChange={(e) => props.onPerLap(e.target.value)} />
          </label>
        </div>
        {!plan && (
          <p className="summary__muted">
            {props.lapValid && props.perLapValid
              ? props.byLaps ? (ru ? 'Введите расход топлива за круг.' : 'Enter fuel consumption per lap.') : w.fuelHint
              : w.fuelFormat}
          </p>
        )}
        {plan && (
          <div className="fuel-plan">
            <p><strong>{plan.laps} {ru ? 'кр.' : 'laps'} · {volume(plan.total)}</strong> {plan.reserve ? (ru ? 'с кругом запаса' : 'including a reserve lap') : (ru ? 'без запаса. Для дополнительного круга нужна ещё одна остановка.' : 'without reserve. One extra lap would require another stop.')}</p>
            <p>{ru ? 'Пит-стопы' : 'Pit stops'} · <strong>{plan.stints - 1}</strong></p>
            <p className="summary__muted">{ru ? 'По регламенту' : 'Mandatory'} {props.pitStops} · {ru ? 'по топливу' : 'fuel'} {plan.fuelStops} · {ru ? 'по износу' : 'tyres'} {plan.tyreStops}</p>
            <p className="summary__muted">{ru ? 'Кругов на полном баке' : 'Laps per tank'} · {plan.capacity}</p>
            {!props.isRace && <p className="summary__muted">{w.notRace}</p>}
            {!props.tank ? (
              <p>{ru ? 'Расход на первый отрезок' : 'First stint fuel'} · <strong>{volume(plan.atStart)}</strong></p>
            ) : props.tank.loaded !== plan.atStart ? (
              <button type="button" className="button button--ghost" onClick={() => props.tank?.fill(plan.atStart)}>
                {ru ? 'Залить на старт' : 'Start with'} · {volume(plan.atStart)}
              </button>
            ) : (
              <p className="summary__ok">{ru ? 'В баке' : 'In tank'} · {volume(plan.atStart)}</p>
            )}
          </div>
        )}
      </div>

      {props.checks.length > 0 && <div className="summary__block">
        <h3 className="summary__title">{w.checksTitle}</h3>
        <ul className="checks">{props.checks.map(c => <li key={c.id}>{c.text}</li>)}</ul>
      </div>}

      <div className="summary__actions">
        <button type="button" className="button button--primary" onClick={props.onSave}>
          {w.saveSetup}
        </button>
        <div className="summary__row">
          <button type="button" className="button button--ghost" onClick={props.onExport}>
            {w.download}
          </button>
          <button type="button" className="button button--ghost" onClick={() => fileRef.current?.click()}>
            {w.upload}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) props.onImport(f)
              e.target.value = ''
            }}
          />
        </div>
      </div>
    </aside>
  )
}
