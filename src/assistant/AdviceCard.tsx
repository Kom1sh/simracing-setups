import { Icon } from '../components/Identity'
import { a } from '../i18n/dashboard'
import { changeValues } from './changes'
import type { AdviceChange, Adjustment } from './types'

interface Props {
  change: AdviceChange
  adjustment: Adjustment
  label: string
  applied: boolean
  onApply: () => void
}

export function AdviceSource({source}: {source: AdviceChange['source']}) {
  return <details className="rec__source">
    <summary><span>{a.source}: {source.title}</span><Icon name="down" size={18}/></summary>
    {source.quote && <blockquote lang="en">{source.quote}</blockquote>}
    {source.url && <a href={source.url} target="_blank" rel="noreferrer">{a.openManual} · PDF</a>}
  </details>
}

export function AdviceCard({ change: c, adjustment, label, applied, onApply }: Props) {
  const titleId = 'adv-' + c.effect_id
  const slot = c.slot === 'all' ? '' : c.slot.toUpperCase()
  const [first, second] = changeValues(c)
  const inCar = adjustment === 'in_car'
  return (
    <article className="rec" aria-labelledby={titleId}>
      <header className="rec__head">
        <h3 id={titleId} className="rec__param">{label}{slot && <span className="rec__slot">{slot}</span>}</h3>
        <span className="rec__mode"><Icon name={inCar ? 'in_car' : 'garage'} size={17}/>{inCar ? a.modes.in_car : c.difficulty === 'quick' ? a.modes.quick : a.modes.garage}</span>
      </header>
      <dl className="rec__change">
        {second !== undefined && <div><dt>{a.initialValue}</dt><dd>{first}</dd></div>}
        <div><dt>{second !== undefined ? a.targetValue : inCar ? a.direction : a.adjustBy}</dt><dd>{second ?? first}</dd></div>
      </dl>
      <dl className="rec__body">
        <div><dt>{inCar ? a.action : a.why}</dt><dd>{c.why}</dd></div>
        <div><dt>{a.watch}</dt><dd>{c.watch}</dd></div>
      </dl>
      <AdviceSource source={c.source}/>
      <footer className="rec__foot">
        {c.manual ? <p>{inCar ? a.manualInCar : a.manualSetup}</p> :
          <button type="button" className={applied ? 'button button--ghost is-done' : 'button button--primary'} onClick={onApply} disabled={applied}>
            {applied ? a.applied : a.apply}
          </button>}
      </footer>
    </article>
  )
}
