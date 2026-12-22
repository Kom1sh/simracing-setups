import { Icon } from './Identity'
import { locale } from '../i18n/locale'
import { normalizeSearch } from '../lib/format'
import { t, w } from '../i18n/dashboard'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Param, ParamGroup, ParamValue, Values } from '../data/types'
import { fullLabel, listChanges } from '../lib/params'
import { ParamRow } from './ParamRow'

interface Props {
  idPrefix: string
  currentGroup?: string
  onGroup?: (id:string) => void
  groups: ParamGroup[]
  values: Values
  onChange: (id: string, v: ParamValue) => void
  visible?: (p: Param) => boolean
  showDelta?: boolean
  symmetric?: Record<string, boolean>
  onSymmetricChange?: (id: string, v: boolean) => void
  intro?: ReactNode
  groupExtra?: Record<string, ReactNode>
  paramExtra?: Record<string, ReactNode>
}

/** Группы регулировок с навигацией слева; активная группа подсвечивается при прокрутке */
export function SettingsPanel({ idPrefix, currentGroup, onGroup, groups, values, onChange, visible = () => true, showDelta = false, symmetric = {}, onSymmetricChange, intro, groupExtra = {}, paramExtra = {} }: Props) {
  const shown = groups.map((g) => ({ ...g, params: g.params.filter(visible) })).filter((g) => g.params.length > 0 || groupExtra[g.id])
  const [filter, setFilter] = useState('')
  const ru = locale === 'ru'
  const query = normalizeSearch(filter)
  const single = !!onGroup
  const selected = shown.find(g => g.id === currentGroup) ?? shown[0]
  const results = !single ? shown : !query ? [selected] : shown.map(g => ({
    ...g,
    params: g.params.filter(p => normalizeSearch(g.title+' '+p.label).includes(query) || normalizeSearch(fullLabel(p)).includes(query)),
  })).filter(g => g.params.length)
  const [current, setCurrent] = useState<string | undefined>(shown[0]?.id)
  const refs = useRef<Record<string, HTMLElement | null>>({})

  useEffect(() => {
    if (single) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visibleEntries[0]) setCurrent(visibleEntries[0].target.getAttribute('data-group') ?? undefined)
      },
      { rootMargin: '-140px 0px -55% 0px' },
    )
    Object.values(refs.current).forEach((el) => el && observer.observe(el))
    return () => observer.disconnect()
  }, [shown.length, idPrefix, single])

  const jump = (id: string) => {
    if (onGroup) {
      setFilter('')
      onGroup(id)
      return
    }
    const el = refs.current[id]
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    el.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
    setCurrent(id)
  }

  return (
    <div className={single ? 'settings garage-settings' : 'settings'}>
      {single && <label className="param-finder">
        <Icon name="search" size={18}/><input type="search" aria-label={ru ? 'Найти настройку' : 'Find a setting'} placeholder={ru ? 'Найти настройку' : 'Find a setting'} value={filter} onChange={e=>setFilter(e.target.value)}/>
      </label>}
      {single && <select className="group-picker" aria-label={w.groupsNav} value={query ? '' : selected.id} onChange={e=>jump(e.target.value)}>
        {query && <option value="" disabled>{ru ? 'Результаты' : 'Results'}</option>}
        {shown.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}
      </select>}
      <nav className="subnav" aria-label={w.groupsNav}>
        <ul>
          {shown.map((g) => {
            const n = showDelta ? listChanges([g], values, visible).length : 0
            const active = single ? !query && g.id === selected.id : g.id === current
            return (
              <li key={g.id}>
                <button type="button" className={active ? 'subnav__link is-current' : 'subnav__link'} aria-current={active ? 'true' : undefined} onClick={() => jump(g.id)}>
                  <span>{g.title}</span>
                  {n > 0 && (
                    <span className="subnav__count" aria-label={t.nChanged(n)}>
                      {n}
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
      <div className={query ? 'settings__body filtered' : 'settings__body'}>
        {intro}
        {!results.length && <p className="garage-note">{ru ? 'Такой настройки нет. Проверьте название на английском.' : 'No matching settings. Check the name.'}</p>}
        {results.map((g) => (
          <section
            key={g.id}
            className={g.id === 'tyres' && g.params[0]?.native && !query ? 'group tire-matrix' : 'group'}
            data-group={g.id}
            id={`${idPrefix}-${g.id}`}
            aria-label={g.title}
            ref={(el) => {
              refs.current[g.id] = el
            }}
          >
            {(!query || !single || g.params.length > 1 || !g.params[0]?.native) && <header className="group__head">
              <h2 id={`${idPrefix}-${g.id}-title`} className="group__title" tabIndex={-1}>
                {g.id === 'tyres' && g.params[0]?.native && !query ? 'Cold Air Pressure' : g.title}
              </h2>
              {single && g.id === 'tyres' && g.params[0]?.native && <p className="group__desc">{ru ? 'Давление в холодных шинах' : 'Cold air pressure'}</p>}
              {single && g.params.some(p=>p.id.endsWith('_spring_rate_lbs_per_in')) && <p className="group__desc">{ru ? 'Перед сменой пружин отсоедините оба ARB. После регулировки подключите их обратно.' : 'Disconnect both ARBs before spring changes. Reattach them afterwards.'}</p>}
              {!single && g.description && <p className="group__desc">{g.description}</p>}
            </header>}
            {groupExtra[g.id]}
            {g.params.map((p, index) => (
              <Fragment key={p.id}>
              {!query && p.scope && p.scope !== g.title && g.params[index - 1]?.scope !== p.scope &&
                <h3 className="param-section">{p.scope}</h3>}
              <ParamRow
                tirePosition={g.id === 'tyres' && p.native && !query ? g.params.indexOf(p) : undefined}
                param={query && p.scope ? { ...p, label: fullLabel(p) } : p}
                value={values[p.id]}
                onChange={(v) => onChange(p.id, v)}
                showDelta={showDelta}
                symmetric={symmetric[p.id] ?? true}
                onSymmetricChange={p.kind === 'corners' && onSymmetricChange ? (v) => onSymmetricChange(p.id, v) : undefined}
                extra={paramExtra[p.id]}
              />
              </Fragment>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}
