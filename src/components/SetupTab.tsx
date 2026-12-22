import { Icon } from './Identity'
import { measure } from '../lib/units'
import { changeText } from '../assistant/changes'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Change } from '../lib/params'
import { slotName } from '../lib/params'

import { api } from '../lib/api'
import { locale } from '../i18n/locale'
import { a, t, w } from '../i18n/dashboard'
import type { Advice } from '../assistant/types'

type Rating = NonNullable<Advice['feedback']>
type HistoryItem = Advice & { created_at: string }

const RATINGS: Rating[] = ['better', 'same', 'worse']
const dateFormat = new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

interface Props {
  thread: string
  carId: string
  trackId: string
  carName: string
  trackName: string
  changes: Change[]
  totalParams: number
  /** Названия регулировок гаража на языке страницы — для правок в истории советов */
  labels: Record<string, string>
  onReset: (change: Change) => void
  onResetAll: () => void
  onOpenGroup: (groupId: string) => void
  onAsk: () => void
  garage: ReactNode
}

function valueText(c: Change, v: unknown) {
  if (c.param.kind === 'choice') return c.param.options.find((o) => o.value === v)?.label ?? String(v)
  const decimals = 'decimals' in c.param ? c.param.decimals : 0
  return typeof v === 'number' ? measure(v, c.param.unit, decimals) : String(v)
}

function ChangeValue({ c }: { c: Change }) {
  if (c.param.relative) {
    const decimals = 'decimals' in c.param ? c.param.decimals : 0
    return <>{measure(c.to as number, c.param.unit, decimals, true)}</>
  }
  return (
    <>
      {c.from !== '' && <s>{valueText(c, c.from)}</s>} {valueText(c, c.to)}
    </>
  )
}

/** «Мой сетап»: правки от базового сетапа, советы ассистента для этой пары с отзывами, полный гараж — по кнопке */
export function SetupTab(props: Props) {
  const { changes } = props
  const native = props.carId.startsWith('nascar-')
  const ru = locale === 'ru'
  const garageId = useId()
  const [review, setReview] = useState(false)
  const [history, setHistory] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)

  // Строка со сброшенной правкой исчезает — фокус переводим на заголовок списка, а не теряем
  const reset = (c: Change) => {
    props.onReset(c)
    titleRef.current?.focus()
  }

  return (
    <div className="my-setup">
      <header className="garage-head">
        <h1>{native ? (ru ? 'Текущие настройки' : 'Current settings') : t.tabCar}</h1>
        <button type="button" className="button button--primary" onClick={props.onAsk}>{ru ? 'К ассистенту' : 'To assistant'} <Icon name="arrow" size={17}/></button>
      </header>
      <p className="garage-note">{native ? (ru ? 'Введите значения из iRacing. Можно заполнить только нужные поля.' : 'Enter your iRacing values. Fill in only the settings you need.') : (ru ? 'Значения показывают разницу с базовым сетапом iRacing.' : 'Values show changes from the iRacing baseline.')}</p>
      <div className="garage-views" aria-label={t.tabCar}>
        <button type="button" aria-pressed={!history && !review} onClick={()=>{setReview(false); setHistory(false)}}>{ru ? 'Гараж' : 'Garage'}</button>
        <button type="button" aria-pressed={review} onClick={()=>{setReview(true); setHistory(false)}}>{native ? (ru ? 'Заполнено' : 'Entered') : (ru ? 'Изменения' : 'Changes')} · {changes.length}</button>
        <button type="button" aria-pressed={history} onClick={()=>{setHistory(true); setReview(false)}}>{ru ? 'История советов' : 'Advice history'}</button>
      </div>
      {review && <section className="my-setup__block" aria-labelledby="my-setup-changes">
        <h2 id="my-setup-changes" ref={titleRef} tabIndex={-1} className="my-setup__title">
          {native ? (ru ? 'Текущие значения' : 'Current values') : t.changesTitle}
        </h2>
        <p className="my-setup__sub">{changes.length === 0 ? native ? (ru ? 'Пока ничего не заполнено.' : 'No settings entered yet.') : t.changesEmpty : w.changedOf(changes.length, props.totalParams)}</p>
        {changes.length > 0 && (
          <>
            <ul className="edits">
              {changes.map((c) => {
                const label = props.labels[c.param.id]
                const name = c.index !== undefined ? `${label} ${slotName(c.param, c.index)}` : label
                return (
                  <li key={`${c.param.id}-${c.index ?? 0}`} className="edits__row">
                    <button type="button" className="edits__name" onClick={() => {setReview(false); props.onOpenGroup(c.group.id)}}>
                      {label}
                      {c.index !== undefined && <span className="changes__slot">{slotName(c.param, c.index)}</span>}
                    </button>
                    <span className="changes__values">
                      <ChangeValue c={c} />
                    </span>
                    <button type="button" className="text-button edits__reset" aria-label={c.param.native ? (ru ? 'Очистить ' : 'Clear ')+name : t.resetOne(name)} onClick={() => reset(c)}>
                      {c.param.native ? (ru ? 'Очистить' : 'Clear') : t.resetShort}
                    </button>
                  </li>
                )
              })}
            </ul>
            <button type="button" className="text-button my-setup__more" onClick={props.onResetAll}>
              {native ? (ru ? 'Очистить значения' : 'Clear values') : w.resetAll}
            </button>
          </>
        )}
      </section>}
      {!review && !history && <div id={garageId}>{props.garage}</div>}
      {history && <AdviceHistory key={props.thread} {...props} />}
    </div>
  )
}

/** Советы ассистента для текущей машины и трассы: что предложил и помогло ли. Отзыв можно поменять */
function AdviceHistory({ thread, carId, trackId, carName, trackName, labels, onAsk }: Props) {
  const [items, setItems] = useState<HistoryItem[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    api<{ advice: HistoryItem[] }>(`/api/v2/advice?lang=${locale}&thread_id=${encodeURIComponent(thread)}&car_id=${encodeURIComponent(carId)}&track_id=${encodeURIComponent(trackId)}`, { signal: controller.signal })
      .then((r) => setItems(r.advice))
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [thread, carId, trackId])

  const rate = async (id: string, result: Rating) => {
    setItems((list) => list && list.map((h) => (h.id === id ? { ...h, feedback: result } : h)))
    try {
      await api(`/api/v2/advice/${id}/feedback`, { method: 'POST', body: { result } })
    } catch {
      // отзыв не критичен: при ошибке просто не учтётся
    }
  }

  return (
    <section className="my-setup__block" aria-labelledby="my-setup-history" aria-busy={items === null && !failed}>
      <h2 id="my-setup-history" className="my-setup__title">
        {t.historyTitle}
      </h2>
      <p className="my-setup__sub">{t.historyIntro(carName, trackName)}</p>
      {failed ? (
        <p className="my-setup__sub">{t.historyFailed}</p>
      ) : items === null ? (
        <p className="my-setup__sub">{t.historyLoading}</p>
      ) : items.length === 0 ? (
        <div className="my-setup__empty">
          <p>{t.historyEmpty}</p>
          <button type="button" className="button button--ghost" onClick={onAsk}>
            {t.askAssistant}
          </button>
        </div>
      ) : (
        <ol className="history">
          {items.map((h) => (
            <li key={h.id} className="history__item">
              <div className="history__meta">
                {h.diagnosis && <strong>{a.diagnosis(a.symptoms[h.diagnosis.symptom], a.phases[h.diagnosis.phase])}</strong>}
                <time dateTime={h.created_at}>{dateFormat.format(new Date(h.created_at))}</time>
              </div>
              {h.changes.length > 0 ? (
                <ul className="history__changes">
                  {h.changes.map((c) => (
                    <li key={c.effect_id}>
                      <span>{labels[c.param] ?? c.label} {c.slot !== 'all' && c.slot.toUpperCase()}</span>
                      <strong>{changeText(c)}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="history__text">{h.status === 'question' ? h.question : h.summary}</p>
              )}
              {h.status === 'advice' && (
                <div className="history__rate" role="group" aria-label={a.feedbackQ}>
                  <span className="history__q">{h.feedback ? t.rated : a.feedbackQ}</span>
                  {RATINGS.map((r) => (
                    <button key={r} type="button" className={h.feedback === r ? 'chip is-on' : 'chip'} aria-pressed={h.feedback === r} onClick={() => void rate(h.id, r)}>
                      {a[r]}
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
