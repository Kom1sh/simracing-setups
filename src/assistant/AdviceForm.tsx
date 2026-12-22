import { useId } from 'react'
import { locale } from '../i18n/locale'
import { a } from '../i18n/dashboard'
import { Segmented } from '../components/controls'
import { Icon } from '../components/Identity'
import { PHASES, SYMPTOMS, TEXT_MAX, WHENS, type Adjustment, type Phase, type Symptom, type When } from './types'

export interface AdviceDraft {
  adjustment: Adjustment
  text: string
  symptom: Symptom | null
  phase: Phase | null
  when: When
}

interface Props {
  oval: boolean
  draft: AdviceDraft
  error: string | null
  loading: boolean
  onChange: (patch: Partial<AdviceDraft>) => void
  onSubmit: () => void
}

const ru = locale === 'ru'
const modes = [
  { id: 'garage', label: a.modes.garage, hint: ru ? 'До выезда на трассу' : 'Before going on track' },
  { id: 'in_car', label: a.modes.in_car, hint: ru ? 'Front Brake Bias' : 'While driving · Front Brake Bias' },
  { id: 'pitstop', label: a.modes.pitstop, hint: ru ? 'Давление в шинах и Spring Perch' : 'In the pits · pressures and Spring Perch' },
] as const

export function AdviceForm({ oval, draft, error, loading, onChange, onSubmit }: Props) {
  const text = useId()
  const inGarage = draft.adjustment !== 'in_car' && draft.adjustment !== 'pitstop'
  const race = !inGarage || (oval && draft.adjustment === 'quick')
  const selected = inGarage ? 'garage' : draft.adjustment
  return (
    <form className="ask" noValidate onSubmit={e => {e.preventDefault(); onSubmit()}}>
      <div className="ask__problem">
        <h1>{ru ? 'Как ведёт себя машина?' : 'How does the car feel?'}</h1>
        <div className="ask__field">
          <label className="visually-hidden" htmlFor={text}>{a.textLabel}</label>
          <textarea id={text} className={error ? 'text-input ask__comment is-invalid' : 'text-input ask__comment'}
            rows={3} maxLength={TEXT_MAX} placeholder={ru ? 'Например, на выходе из поворота заднюю ось срывает, как только добавляю газ.' : 'For example, the rear steps out when I get back on the throttle.'}
            value={draft.text} aria-invalid={!!error} aria-describedby={error ? text+'-error' : undefined}
            onChange={e => onChange({ text: e.target.value })}/>
          {draft.text.length > 800 && <span className="ask__count">{a.counter(draft.text.length, TEXT_MAX)}</span>}
          {error && <p id={text+'-error'} className="field-error" role="alert">{error}</p>}
        </div>
        <div className="symptom-options">
          <p>{ru ? 'Или выберите симптом' : 'Or choose a symptom'}</p>
          <Segmented value={draft.symptom ?? ''} label={a.symptomLabel}
            options={(race ? SYMPTOMS.slice(0,2) : SYMPTOMS).map(s => ({value:s,label:race ? (s === 'understeer' ? 'Tight' : 'Loose') : a.symptoms[s]}))}
            onChange={v => onChange({symptom: draft.symptom === v ? null : v as Symptom})}/>
        </div>
        <button type="submit" className="button button--primary ask__submit mobile-submit" disabled={loading}>
          {loading ? a.submitting : a.submit}<Icon name="arrow"/>
        </button>
        <div className="ask__hints">
          <div className="hint-caption">{ru ? 'Уточнения по желанию' : 'Optional details'}</div>
          <div>
            <p>{ru ? 'Фаза поворота' : 'Corner phase'}</p>
            <Segmented value={draft.phase ?? ''} label={a.phaseLabel} options={PHASES.map(p => ({value:p,label:a.phases[p]}))}
              onChange={v => onChange({phase:draft.phase === v ? null : v as Phase})}/>
          </div>
          <div>
            <p>{ru ? 'Когда проявляется' : 'When it happens'}</p>
            <Segmented value={draft.when} label={a.whenLabel} options={WHENS.map(w => ({value:w,label:a.whens[w]}))}
              onChange={v => onChange({when:v as When})}/>
          </div>
        </div>
      </div>
      <div className="race-modes">
        {oval && <fieldset className="mode-options">
          <legend>{ru ? 'Где менять настройки?' : 'Where can you make changes?'}</legend>
          {modes.map(m => <label key={m.id} className={m.id === selected ? 'is-selected' : ''}>
            <Icon name={m.id} size={23}/>
            <span><b>{m.label}</b><small>{m.hint}</small></span>
            <input type="radio" name="mode" value={m.id} aria-label={m.label} checked={m.id === selected}
              onChange={() => onChange({adjustment:m.id, symptom: draft.symptom === 'lockup' || draft.symptom === 'wheelspin' ? null : draft.symptom})}/>
          </label>)}
          <small className="mode-caption">{modes.find(m => m.id === selected)?.hint}</small>
        </fieldset>}
        {inGarage && <div className="difficulty">
          <p>{ru ? 'Сложность правки' : 'Adjustment difficulty'}</p>
          <Segmented label={ru ? 'Сложность' : 'Difficulty'} value={draft.adjustment}
            options={[{value:'garage',label:ru ? 'Любая' : 'Any'}, {value:'quick',label:ru ? 'Быстрая' : 'Quick'}, {value:'advanced', label:ru ? 'Сложная' : 'Advanced'}]}
            onChange={v => onChange({adjustment:v as Adjustment, symptom: oval && v === 'quick' ? null : draft.symptom})}/>
          {oval && draft.adjustment === 'quick' && <small>{ru ? 'Давление в шинах на пит-стопе' : 'Tyre pressures at the pit stop'}</small>}
        </div>}
      </div>
      <div className="submit-area"><button type="submit" className="button button--primary ask__submit desktop-submit" disabled={loading}>
        {loading ? a.submitting : a.submit}<Icon name="arrow"/>
      </button></div>
    </form>
  )
}
