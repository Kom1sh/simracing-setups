import { useEffect, useRef, useState } from 'react'
import { a } from '../i18n/dashboard'
import { locale } from '../i18n/locale'
import { api, ApiError } from '../lib/api'
import { units } from '../lib/units'
import { readJSON, writeJSON } from '../lib/storage'
import type { Car, Track, Values } from '../data/types'
import { AdviceForm, type AdviceDraft } from './AdviceForm'
import { AdviceResult, type AdviceError } from './AdviceResult'
import { changeText } from './changes'
import type { Advice, AdviceChange } from './types'

interface Props {
  car: Car
  track: Track
  conditions: Values
  setup: Values
  setupId: string | null
  labels: Record<string, string>
  thread: string
  pitClicks: Record<string, number>
  onCorrect: (v: Values) => void
  onApply: (changes: AdviceChange[]) => boolean
}

const ru = locale === 'ru'
const empty: AdviceDraft = { text: '', symptom: null, phase: null, when: 'any', adjustment: 'garage' }

export function AssistantPanel({ car, track, conditions, setup, setupId, labels, thread, pitClicks, onCorrect, onApply }: Props) {
  const key = 'simracing:ask:' + thread
  const [draft, setDraft] = useState<AdviceDraft>(() => readJSON(key) ?? empty)
  const [formError, setFormError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState<Advice[]>([])
  const [error, setError] = useState<AdviceError>(null)
  const [applied, setApplied] = useState<Set<string>>(new Set())
  const abortRef = useRef<AbortController | null>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const advice = messages[0] ?? null
  const oval = car.category === 'nascar' && track.kind === 'oval'

  useEffect(() => { writeJSON(key, draft) }, [key, draft])
  useEffect(() => {
    const controller = new AbortController()
    void api<{advice: Advice[]}>('/api/v2/advice?lang=' + locale + '&thread_id=' + encodeURIComponent(thread), { signal: controller.signal }).then(r => {
      if (!controller.signal.aborted) setMessages(list => [...list, ...r.advice.filter(m => !list.some(x => x.id === m.id))])
    }).catch(() => {})
    return () => { controller.abort(); abortRef.current?.abort() }
  }, [thread])
  useEffect(() => {
    setApplied(new Set(readJSON<string[]>('simracing:applied:' + advice?.id) ?? []))
  }, [advice?.id])

  const send = async () => {
    const text = draft.text.trim()
    if (!draft.symptom && text.length < 2) { setFormError(a.textRequired); return }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError(null)
    try {
      const body = { ...draft, text, units, car_id: car.id, track_id: track.id, conditions, setup, setup_id: setupId, lang: locale, thread_id: thread, pit_clicks: pitClicks }
      const r = await api<Advice>('/api/v2/advice', { method: 'POST', body, signal: controller.signal, timeoutMs: 90_000 })
      if (controller.signal.aborted) return
      if (r.corrections && Object.keys(r.corrections).length) onCorrect(r.corrections)
      setMessages(list => [r, ...list])
      setDraft(d => d.text === draft.text ? { ...d, text: '' } : d)
    } catch (e) {
      if (controller.signal.aborted) return
      setError(e instanceof ApiError ? (e.status === 429 ? 'limit' : e.status === 401 ? 'auth' : 'network') : 'network')
    } finally {
      if (abortRef.current === controller) setLoading(false)
    }
    requestAnimationFrame(() => {
      titleRef.current?.focus({ preventScroll: true })
      titleRef.current?.closest('.chat-log')?.scrollIntoView({ block: 'start' })
    })
  }

  const apply = (id: string) => {
    const c = advice?.changes.find(x => x.effect_id === id)
    if (!c || !advice || applied.has(id)) return
    const changes = c.batch ? advice.changes.filter(x => x.batch === c.batch) : [c]
    if (!onApply(changes)) return
    const next = new Set([...applied, ...changes.map(x => x.effect_id)])
    setApplied(next)
    writeJSON('simracing:applied:' + advice.id, [...next])
  }

  const feedback = async (result: 'better' | 'same' | 'worse') => {
    if (!advice) return
    try {
      await api('/api/v2/advice/' + advice.id + '/feedback', { method: 'POST', body: { result, applied: applied.size > 0 } })
      setMessages(list => list.map(m => m.id === advice.id ? {...m, feedback: result} : m))
    } catch { setError('network') }
  }

  return <div className={advice || error || loading ? 'assistant has-result' : 'assistant'}>
    <div className="assistant__form">
      <AdviceForm oval={oval} draft={draft} error={formError} loading={loading}
        onChange={patch => { setDraft(d => ({...d, ...patch})); setFormError(null); setError(null) }} onSubmit={() => void send()} />
    </div>
    {(advice || error || loading) && <div className="chat-log">
      {messages.length > 1 && <details className="earlier">
        <summary>{ru ? 'Предыдущие сообщения' : 'Earlier messages'} · {messages.length - 1}</summary>
        {messages.slice(1).reverse().map(m => <div key={m.id}><strong>{m.text || (m.diagnosis && a.symptoms[m.diagnosis.symptom])}</strong>
          <p>{m.question || m.summary}</p>
          {m.changes.length > 0 && <ul className="history__changes">{m.changes.map(c =>
            <li key={c.effect_id}><span>{labels[c.param] ?? c.label} {c.slot !== 'all' && c.slot.toUpperCase()}</span>
              <strong>{changeText(c)}</strong>{c.why && <p>{c.why}</p>}
            </li>)}</ul>}</div>)}
      </details>}
      {advice && !loading && <p className="driver-line">{a.modes[advice.adjustment]} · {advice.text || (advice.diagnosis && a.symptoms[advice.diagnosis.symptom])}</p>}
      <AdviceResult ref={titleRef} loading={loading} advice={advice} error={error} labels={labels} applied={applied}
        onApply={apply} onFeedback={feedback} onRetry={() => void send()} />
    </div>}
  </div>
}
