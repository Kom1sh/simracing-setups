import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import carsData from './data/cars.json'
import { trackMeta } from './data/trackMeta'
import { categories, conditionGroups, ENGINE_POSITION, garage, trackSearchTerms, tracks } from './data/localized'
import type { Car, CategoryId, Param, ParamValue, Track, TrackKind, Values } from './data/types'
import { baseValues, countParams, fullLabel, listChanges, sanitize, type Change } from './lib/params'
import { measure, imperial, unitsKey, volume } from './lib/units'
import { locale } from './i18n/locale'
import { parseLapTime } from './lib/format'
import { planFuel } from './lib/fuel'
import { runChecks } from './lib/checks'
import { readJSON, writeJSON } from './lib/storage'
import { api } from './lib/api'
import { engineText } from './lib/cars'
import { TrackMap, directionText } from './components/TrackMap'
import { TrackPicker } from './components/TrackPicker'
import { CarPicker } from './components/CarPicker'
import { Icon, Wordmark } from './components/Identity'
import { CarPhoto } from './components/CarPhoto'
import { Segmented } from './components/controls'
import { SettingsPanel } from './components/SettingsPanel'
import { Summary } from './components/Summary'
import { SetupTab } from './components/SetupTab'
import { SetupsDialog } from './components/SetupsDialog'
import { UserMenu } from './components/UserMenu'
import { AssistantPanel } from './assistant/AssistantPanel'
import type { AdviceChange } from './assistant/types'
import { t } from './i18n/dashboard'
import { pagePath } from './i18n/locale'
import type { Session } from './lib/session'

const ru = locale === 'ru'
const other = ru ? 'en' : 'ru'
const cars = carsData as Car[]

const LEGACY_DRAFT_KEY = 'simracing-setups:draft:v1'
const LEGACY_SAVED_KEY = 'simracing-setups:saved:v1'
const FILE_FORMAT = 'simracing-setups/v1'

type Tab = 'assistant' | 'track' | 'car'
const TABS: Tab[] = ['assistant', 'track', 'car']

interface Draft {
  thread: string
  pitClicks: Record<string, number>
  perLapUnit: 'L' | 'gal'
  version: 2
  legacy?: boolean
  savedId: string | null
  name: string
  nameEdited: boolean
  trackId: string
  carId: string
  conditions: Values
  setup: Values
  symmetric: Record<string, boolean>
  lapTime: string
  perLap: string
}

interface Saved extends Draft {
  id: string
  savedAt: string
}

const trackById = (id: string) => tracks.find((t) => t.id === id)
const carById = (id: string) => cars.find((c) => c.id === id)
const categoryOf = (id: CategoryId) => categories.find((c) => c.id === id)!

/** Трасса подходит классу: NASCAR — овалы и дорожные, GT и кубковые — только дорожные */
function trackFits(track: Track | undefined, category: CategoryId): track is Track {
  return !!track && categoryOf(category).tracks.includes(track.kind)
}

function autoName(track: { name: string }, car: Car) {
  if (car.category === 'nascar') return track.name + ', NASCAR Next Gen'
  return `${track.name}, ${car.brand} ${car.model}`
}

/** По умолчанию — NASCAR Next Gen в Дайтоне: под эту пару сделаны правила ассистента */
function freshDraft(): Draft {
  const car = carById('nascar-next-gen-chevrolet-camaro') ?? cars[0]
  const track = trackById(categoryOf(car.category).defaultTrack) ?? tracks[0]
  return {
    thread: crypto.randomUUID(), version: 2, pitClicks: {}, perLapUnit: imperial ? 'gal' : 'L',
    savedId: null,
    name: autoName(track, car),
    nameEdited: false,
    trackId: track.id,
    carId: car.id,
    conditions: baseValues(conditionGroups),
    setup: baseValues(garage(car, track)),
    symmetric: {},
    lapTime: '',
    perLap: '',
  }
}

/** Всё, что пришло из хранилища или файла, проверяем и чиним */
function repairDraft(raw: Partial<Draft> | null): Draft | null {
  if (!raw || typeof raw !== 'object') return null
  const fresh = freshDraft()
  const car = (raw.carId && carById(raw.carId)) || carById(fresh.carId)!
  const saved = raw.trackId ? trackById(raw.trackId) : undefined
  const track = trackFits(saved, car.category) ? saved : trackById(categoryOf(car.category).defaultTrack)!
  const old = car.category === 'nascar' && raw.version !== 2
  // Older drafts store baseline offsets. Only unambiguous absolute choices can migrate.
  const values = old ? Object.fromEntries(Object.entries(raw.setup ?? {}).filter(([k,v]) =>
    (k === 'arbFrontArm' || k === 'arbRearArm') && v !== 'P3' ||
    k === 'arbFrontDiameter' && v === 'soft' || k === 'arbRearDiameter' && v === 'stiff')) : raw.setup
  const conditions = {...raw.conditions}
  if (typeof conditions.rubber === 'string') conditions.rubber = ({ low: 10, moderate: 50, high: 90 } as Record<string,number>)[conditions.rubber] ?? 50
  return {
    thread: typeof raw.thread === 'string' && /^[a-z0-9-]{36}$/i.test(raw.thread) ? raw.thread : fresh.thread,
    pitClicks: Object.fromEntries(['lr','rr'].map(k => {
      const n = raw.pitClicks?.[k]
      return [k, typeof n === 'number' && Number.isInteger(n) && Math.abs(n) <= 10 ? n : 0]
    })), version: 2, perLapUnit: raw.perLapUnit === 'gal' ? 'gal' : 'L',
    legacy: old || raw.legacy === true,
    savedId: typeof raw.savedId === 'string' ? raw.savedId : null,
    name: raw.nameEdited && typeof raw.name === 'string' && raw.name.trim() ? raw.name : autoName(track, car),
    nameEdited: raw.nameEdited === true,
    trackId: track.id,
    carId: car.id,
    conditions: sanitize(conditionGroups, conditions),
    setup: sanitize(garage(car, track, values), values),
    symmetric: raw.symmetric && typeof raw.symmetric === 'object' ? raw.symmetric : {},
    lapTime: typeof raw.lapTime === 'string' ? raw.lapTime : '',
    perLap: typeof raw.perLap === 'string' ? raw.perLap : '',
  }
}

/** Сетап на сервере: имя, машина, трасса и всё остальное из черновика в data */
interface ServerSetup {
  id: string
  name: string
  car_id: string
  track_id: string
  data: Partial<Draft>
  updated_at: string
}

function toServer(d: Draft) {
  return { name: d.name, car_id: d.carId, track_id: d.trackId, data: { version: d.version, thread: d.thread, pitClicks: d.pitClicks, perLapUnit: d.perLapUnit, nameEdited: d.nameEdited, conditions: d.conditions, setup: d.setup, symmetric: d.symmetric, lapTime: d.lapTime, perLap: d.perLap } }
}

function fromServer(s: ServerSetup): Saved | null {
  const d = repairDraft({ ...s.data, name: s.name, carId: s.car_id, trackId: s.track_id, savedId: s.id })
  return d ? { ...d, id: s.id, savedAt: s.updated_at } : null
}

function parseLitres(s: string): number | null {
  const t = s.trim().replace(',', '.')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) && n > 0 && n < 30 ? n : null
}

export default function App({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  // Сетапы у каждого аккаунта свои; старые, сохранённые до входа, достаются первому, кто войдёт
  const DRAFT_KEY = `${LEGACY_DRAFT_KEY}:${session.email}`
  const SAVED_KEY = `${LEGACY_SAVED_KEY}:${session.email}`
  const bookKey = DRAFT_KEY + ':threads'
  const [drafts, setDrafts] = useState<Draft[]>(() => {
    const saved = readJSON<Draft[]>(bookKey)
    const valid = Array.isArray(saved) ? saved.map(repairDraft).filter((d): d is Draft => !!d) : []
    return valid.length ? valid : [repairDraft(readJSON<Draft>(DRAFT_KEY) ?? readJSON<Draft>(LEGACY_DRAFT_KEY)) ?? freshDraft()]
  })
  const draft = drafts[0]
  const setDraft = useCallback((fn: (d: Draft) => Draft) => {
    setDrafts(list => list.map(d => d.thread === draft.thread ? fn(d) : d))
  }, [draft.thread])
  const drawer = useRef<HTMLDialogElement>(null)
  const [carRequest, setCarRequest] = useState(0)
  const trackDetails = useRef<HTMLDialogElement>(null)
  const [stored, setStored] = useState(true)
  const activate = (next: Draft) => {
    setDrafts(list => [next, ...list.filter(d => d.thread !== next.thread)])
    drawer.current?.close()
    setTab('assistant')
    setGroup('')
    window.scrollTo({top:0})
  }
  const [saved, setSaved] = useState<Saved[]>([])
  const [tab, setTab] = useState<Tab>(() => TABS.find(x => x === readJSON(bookKey + ':tab')) ?? 'assistant')
  const [group, setGroup] = useState(() => readJSON<string>(bookKey+':group') ?? '')
  useEffect(() => { writeJSON(bookKey+':group',group) }, [bookKey,group])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null)
  const lastCarByCategory = useRef<Partial<Record<CategoryId, string>>>({})
  const lastTrackByKind = useRef<Partial<Record<TrackKind, string>>>({})
  const tabsRef = useRef<HTMLDivElement>(null)

  const track = trackById(draft.trackId)!
  const car = carById(draft.carId)!
  const category = car.category
  const categoryInfo = categoryOf(category)
  const groups = useMemo(() => garage(car, track, draft.setup), [car, track, draft.setup.front_mc, draft.setup.rear_mc])
  const classTracks = useMemo(() => tracks.filter((x) => categoryInfo.tracks.includes(x.kind)), [categoryInfo])
  const rainPossible = car.rain && track.rain

  useEffect(() => {
    setStored(writeJSON(bookKey, drafts))
  }, [drafts, bookKey])
  useEffect(() => {
    writeJSON(bookKey + ':tab', tab)
  }, [bookKey, tab])

  // Сетапы — в аккаунте на сервере. Старые из этого браузера один раз переносим туда же
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        let list = (await api<{ setups: ServerSetup[] }>('/api/v2/setups')).setups
        const local = readJSON<Saved[]>(SAVED_KEY) ?? readJSON<Saved[]>(LEGACY_SAVED_KEY)
        if (Array.isArray(local) && local.length) {
          for (const old of local) {
            const fixed = repairDraft(old)
            if (fixed) await api('/api/v2/setups', { method: 'POST', body: toServer(fixed) })
          }
          writeJSON(SAVED_KEY, [])
          writeJSON(LEGACY_SAVED_KEY, [])
          list = (await api<{ setups: ServerSetup[] }>('/api/v2/setups')).setups
        }
        if (alive) setSaved(list.map(fromServer).filter((x): x is Saved => x !== null))
      } catch {
        if (alive) say(t.toast.listFailed)
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(t)
  }, [toast])

  const say = (text: string) => setToast({ text, key: Date.now() })

  const update = useCallback((patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => {
    setDraft((d) => {
      const p = typeof patch === 'function' ? patch(d) : patch
      const next = { ...d, ...p }
      if (!next.nameEdited) {
        const t = trackById(next.trackId)
        const c = carById(next.carId)
        if (t && c) next.name = autoName(t, c)
      }
      return next
    })
  }, [setDraft])

  const visible = useCallback(
    (p: Param) => {
      if (p.id === 'duration') return draft.conditions.distance !== 'laps'
      if (p.id === 'laps') return draft.conditions.distance === 'laps'
      if (p.requires === 'abs') return car.abs !== false
      if (p.requires === 'tc') return car.tc !== false
      if (p.requires === 'rain') return rainPossible
      return true
    },
    [car, rainPossible, draft.conditions.distance],
  )

  const changes = useMemo(() => listChanges(groups, draft.setup, visible), [groups, draft.setup, visible])
  const totalParams = useMemo(() => countParams(groups, visible), [groups, visible])

  const lapSeconds = parseLapTime(draft.lapTime)
  const byLaps = draft.conditions.distance === 'laps'
  const rawPerLap = parseLitres(draft.perLap)
  const perLap = rawPerLap ? rawPerLap * (draft.perLapUnit === 'gal' ? 3.785411784 : 1) : null
  const shownPerLap = perLap && imperial !== (draft.perLapUnit === 'gal') ? String(Number((perLap / (imperial ? 3.785411784 : 1)).toFixed(4))) : draft.perLap
  const plan = (byLaps || lapSeconds) && perLap && perLap < categoryInfo.tankL ? planFuel(Number(draft.conditions.duration), lapSeconds ?? 1, perLap, Number(draft.conditions.pitStops), categoryInfo.tankL, byLaps ? Number(draft.conditions.laps) : 0, Number(draft.conditions.tyreLife)) : null
  const checks = runChecks({ ...draft.conditions, ...trackMeta[track.id] }, draft.setup, plan, plan !== null, rainPossible)

  const chooseTrack = (id: string) => {
    const next = trackById(id)
    if (next) lastTrackByKind.current[next.kind] = id
    if (!next || next.id === draft.trackId) return
    activate({...draft, savedId: null, thread: crypto.randomUUID(), trackId: id, pitClicks: {}, name: autoName(next, car), nameEdited: false, setup: sanitize(garage(car, next, draft.setup), draft.setup)})
  }

  const chooseCar = (id: string) => {
    const c = carById(id)
    if (!c) return
    lastCarByCategory.current[c.category] = id
    // У машин класса гаражи разные: правки, которых у новой машины нет, отбрасываются
    if (id !== car.id) activate({...draft, thread: crypto.randomUUID(), savedId: null, carId: id, nameEdited: false, name: autoName(track, c), setup: sanitize(garage(c, track), draft.setup)})
  }

  /** У класса свой гараж: правки начинаются с базы. NASCAR уходит на овал, GT и кубковые — на дорожную трассу */
  const chooseCategory = (id: string) => {
    const cat = id as CategoryId
    if (cat === 'nascar') setCarRequest(n => n + 1)
    if (cat === category) return
    lastCarByCategory.current[category] = car.id
    lastTrackByKind.current[track.kind] = track.id
    const next = lastCarByCategory.current[cat] ?? cars.find((c) => c.category === cat)?.id
    if (!next) return
    const info = categoryOf(cat)
    const preferred: TrackKind = info.tracks[0]
    const keep = track.kind === preferred
    const nextTrack = keep ? track : (trackById(lastTrackByKind.current[preferred] ?? info.defaultTrack) ?? track)
    activate({
      ...freshDraft(), conditions: draft.conditions, name: autoName(nextTrack, carById(next)!),
      carId: next,
      trackId: nextTrack.id,
      setup: baseValues(garage(carById(next)!, nextTrack)),
      symmetric: {},
    })
    say(t.toast.category(info.label, keep ? null : nextTrack.name))
  }

  const switchTab = (next: Tab, focus = false) => {
    setTab(next)
    const bar = tabsRef.current
    if (bar && bar.getBoundingClientRect().top < 60) bar.scrollIntoView({ block: 'start' })
    if (focus) document.getElementById(`tab-${next}`)?.focus()
  }

  const onTabKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const i = TABS.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : -1)
      switchTab(TABS[(i + TABS.length) % TABS.length], true)
    }
  }

  const openGroup = (groupId = '') => {
    setGroup(groupId)
    setTab('car')
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView({block: 'start'}))
  }

  const save = async () => {
    if (!draft.name.trim()) { say(ru ? 'Введите название сетапа.' : 'Enter a setup name.'); return }
    const existing = !draft.legacy && draft.savedId && saved.some((s) => s.id === draft.savedId) ? draft.savedId : null
    try {
      const r = await api<{ setup: ServerSetup }>(existing ? `/api/v2/setups/${existing}` : '/api/v2/setups', { method: 'POST', body: toServer(draft) })
      const entry = fromServer(r.setup)
      if (!entry) return
      setSaved((list) => [entry, ...list.filter((s) => s.id !== entry.id)])
      setDraft((d) => ({ ...d, legacy: false, savedId: entry.id }))
      say(t.toast.saved(draft.name))
    } catch {
      say(t.toast.saveFailed)
    }
  }

  const load = (id: string) => {
    const s = saved.find((x) => x.id === id)
    const repaired = repairDraft(s ?? null)
    if (!repaired) return
    const existing = drafts.find(x => x.savedId === id)
    activate(existing ?? { ...repaired, savedId: id })
    setDialogOpen(false)
    say(t.toast.opened(repaired.name))
  }

  const remove = async (id: string) => {
    const s = saved.find((x) => x.id === id)
    try {
      await api(`/api/v2/setups/${id}/delete`, { method: 'POST' })
    } catch {
      say(t.toast.saveFailed)
      return
    }
    setSaved((list) => list.filter((x) => x.id !== id))
    setDrafts(list => list.map(d => d.savedId === id ? {...d, savedId:null} : d))
    if (s) say(t.toast.removed(s.name))
  }

  const exportFile = () => {
    const payload = {
      format: FILE_FORMAT, version: 2, perLapUnit: draft.perLapUnit, pitClicks: draft.pitClicks,
      exportedAt: new Date().toISOString(),
      name: draft.name,
      track: { id: track.id, name: track.name },
      car: { id: car.id, name: `${car.brand} ${car.model}`, category },
      conditions: draft.conditions,
      setup: draft.setup,
      symmetric: draft.symmetric,
      fuel: { lapTime: draft.lapTime, perLap: draft.perLap },
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `setup-${track.id}-${car.id}.json`
    a.click()
    URL.revokeObjectURL(url)
    say(t.toast.downloaded)
  }

  const importFile = async (file: File) => {
    let data: Record<string, unknown>
    try {
      data = JSON.parse(await file.text())
    } catch {
      say(t.toast.notJson)
      return
    }
    if (data?.format !== FILE_FORMAT) {
      say(t.toast.notOurs)
      return
    }
    const trackId = (data.track as { id?: string } | undefined)?.id
    const carId = (data.car as { id?: string } | undefined)?.id
    const fuel = (data.fuel ?? {}) as { lapTime?: string; perLap?: string }
    const repaired = repairDraft({
      version: data.version === 2 ? 2 : undefined,
      pitClicks: data.pitClicks as Record<string,number>,
      perLapUnit: data.perLapUnit === 'gal' ? 'gal' : 'L',
      name: data.name as string,
      nameEdited: true,
      trackId,
      carId,
      conditions: data.conditions as Values,
      setup: data.setup as Values,
      symmetric: data.symmetric as Record<string, boolean>,
      lapTime: fuel.lapTime,
      perLap: fuel.perLap,
    })
    if (!repaired) return
    activate(repaired)
    const noTrack = !!trackId && !trackById(trackId)
    const noCar = !!carId && !carById(carId)
    say(noTrack || noCar ? t.toast.partly(noTrack, noCar) : t.toast.loaded(repaired.name))
  }

  const labels = useMemo(() => Object.fromEntries(groups.flatMap((g) => g.params.map((p) => [p.id, fullLabel(p)]))), [groups])

  /** Правка ассистента → черновик гаража: шаг от текущего значения, в пределах диапазона */
  const applyAdvice = (batch: AdviceChange[]) => {
    const setup = { ...draft.setup }
    const symmetric = { ...draft.symmetric }
    const pitClicks = { ...draft.pitClicks }
    const stale = () => { say(ru ? 'Сетап изменился. Запросите новый совет.' : 'Setup changed. Request fresh advice.'); return false }
    for (const c of batch) {
      const p = groups.flatMap(g => g.params).find(x => x.id === c.param)
      const cur = setup[c.param]
      if (!p || c.manual || (c.from !== undefined && c.from !== cur) || (c.current !== undefined && c.current !== cur)) return stale()
      if (p.kind === 'choice' && c.to && p.options.some(o => o.value === c.to)) setup[p.id] = c.to
      else if (p.kind === 'scalar' && typeof cur === 'number' && c.delta !== undefined) {
        const next = Number((cur + c.delta).toFixed(p.decimals))
        if (next < p.range.min || next > p.range.max) return stale()
        setup[p.id] = next
      } else if ((p.kind === 'axle' || p.kind === 'corners') && Array.isArray(cur) && c.delta !== undefined) {
        const next = cur.map((v, i) => c.indexes?.includes(i) ? Number((v + c.delta!).toFixed(p.decimals)) : v)
        if (next.some((v,i) => {
          const r = i < (p.kind === 'axle' ? 1 : 2) ? p.front : p.rear
          return v < r.min || v > r.max
        })) return stale()
        setup[p.id] = next
        if (p.kind === 'corners' && c.indexes?.length === 1) symmetric[p.id] = false
      } else return stale()
      if (c.pit_wheel && c.pit_step) {
        const n = (pitClicks[c.pit_wheel] ?? 0) + c.pit_step
        if (Math.abs(n) > 10) return stale()
        pitClicks[c.pit_wheel] = n
      }
    }
    update({ setup, symmetric, pitClicks })
    // The submitting card confirms success inside the live region.
    setToast(null)
    return true
  }

  /** Вернуть одну правку к базе: у колёс и осей — только её позицию */
  const resetChange = (c: Change) =>
    update((d) => {
      const cur = d.setup[c.param.id]
      const next = c.index !== undefined && Array.isArray(cur) ? cur.map((v, i) => (i === c.index ? (c.from as number) : v)) : c.from
      return { setup: { ...d.setup, [c.param.id]: next } }
    })

  const setValue = (key: 'conditions' | 'setup') => (id: string, v: ParamValue) => update(d => {
    const values = { ...d[key], [id]: v }
    if (key === 'setup' && (id === 'front_mc' || id === 'rear_mc') && d.setup[id] !== v) values.brakeBias = ''
    return { [key]: values }
  })

  const electronics =
    car.abs === false && car.tc === false
      ? t.elec.none
      : car.abs === true && car.tc === true
        ? t.elec.both
        : car.abs === false
          ? car.tc === true
            ? t.elec.tcOnly
            : t.elec.noAbs
          : car.tc === false
            ? car.abs === true
              ? t.elec.absOnly
              : t.elec.noTc
            : null

  const altitude = track.altitudeM
  const toggleUnits = () => {
    if (writeJSON(unitsKey, imperial ? 'metric' : 'imperial')) location.reload()
  }
  const preferences = <>
    <a className="tool locale" href={pagePath('app', other)} hrefLang={other} title={ru ? 'Switch to English' : 'Перейти на русский'}><Icon name="globe" size={17}/>{other.toUpperCase()}</a>
    <label className="tool measure-switch">
      <select aria-label={ru ? 'Система единиц' : 'Units'} value={imperial ? 'US' : 'SI'} onChange={toggleUnits}>
        <option value="SI">{ru ? 'Метрические' : 'Metric'}</option>
        <option value="US">{ru ? 'Имперские' : 'Imperial'}</option>
      </select>
      <span>{imperial ? 'US' : 'SI'}</span><Icon name="down" size={15}/>
    </label>
  </>
  const garageAction = changes.length ? (ru ? 'Изменить настройки' : 'Edit settings') : (ru ? 'Указать текущие настройки' : 'Enter current settings')
  return (
    <>
      <a className="skip-link" href="#workspace">
        {t.skip}
      </a>
      <header className="topbar">
        <div className="topbar__inner">
          <div className="brand-group">
            <button type="button" className="tool menu-toggle" onClick={() => drawer.current?.showModal()} aria-label={ru ? 'Меню и чаты' : 'Menu & chats'}><Icon name="menu" size={23}/></button>
            <a className="wordmark" href={pagePath('home')} title={ru ? 'На главную' : 'Home'}><Wordmark /></a>
            <button type="button" className="tool saved-button" onClick={() => setDialogOpen(true)}>
              <Icon name="folder"/>{t.mySetups}{saved.length > 0 && <span className="count">{saved.length}</span>}
            </button>
          </div>
          <div className="topbar__actions">
            {preferences}
            <button type="button" className="tool topbar__save" onClick={save} aria-label={t.save}><Icon name="save" size={18}/><span>{t.save}</span></button>
            <UserMenu session={session} onSignOut={onSignOut} />
          </div>
        </div>
      </header>

      <dialog className="drawer sessions" ref={drawer} aria-label={ru ? 'Чаты' : 'Chats'} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        <div className="drawer__inner">
          <header className="drawer__head"><h2 className="drawer__title">{ru ? 'Чаты и сетапы' : 'Chats & setups'}</h2><button className="icon-button" onClick={() => drawer.current?.close()}>×</button></header>
          <div className="session-actions">
            <button className="button button--primary" onClick={() => {
              const next = freshDraft()
              activate({...next, name: next.name + ' · ' + (drafts.length + 1), nameEdited: true})
            }}>{ru ? '+ Новый чат' : '+ New chat'}</button>
            <button className="button button--ghost" onClick={() => activate({...draft, thread:crypto.randomUUID(), name:draft.name.slice(0,72) + ' · ' + (drafts.length + 1), savedId:null, nameEdited:true})}>{ru ? 'Копия сетапа' : 'Duplicate setup'}</button>
          </div>
          <p>{ru ? 'Черновики сохраняются в этом браузере автоматически.' : 'Drafts save automatically in this browser.'}</p>
          <input className="text-input" aria-label={ru ? 'Название чата' : 'Chat name'} value={draft.name} maxLength={80} onChange={e => update({name:e.target.value, nameEdited:true})} />
          <div className="session-list">{drafts.map((d,i) => <button key={d.thread} aria-current={i === 0} onClick={() => activate(d)}>
            <b>{d.name || autoName(trackById(d.trackId)!, carById(d.carId)!)}</b><small>{trackById(d.trackId)?.name} · {d.savedId ? (ru ? 'В аккаунте' : 'In account') : ru ? 'Черновик' : 'Draft'}</small>
          </button>)}</div>
          <button className="button button--ghost" onClick={() => {drawer.current?.close(); setDialogOpen(true)}}>{t.mySetups}</button>
          <button className="button button--ghost" onClick={() => {drawer.current?.close(); void save()}}>{t.save}</button>
          {TABS.map(id => <button key={id} className="button button--ghost" onClick={() => {drawer.current?.close(); switchTab(id)}}>{id === 'track' ? t.tabTrack : id === 'car' ? t.tabCar : t.tabAssistant}</button>)}
          <div className="session-actions">{preferences}</div>
          <a href={pagePath('home')}>{ru ? 'На главную' : 'Home'}</a>
        </div>
      </dialog>
      {!stored && <p role="alert">{ru ? 'Автосохранение недоступно. Сохраните сетап в аккаунт.' : 'Autosave unavailable. Save your setup to your account.'}</p>}
      <section className={tab === 'assistant' ? 'band with-action' : 'band'} aria-label={t.bandLabel}>
        <div className="band__inner">
          <CarPhoto car={car}>
            <dl className="facts">
              {engineText(car) && <div><dt>{t.engine}</dt><dd>{engineText(car)}</dd></div>}
              {car.enginePosition && <div><dt>{t.enginePos}</dt><dd>{ENGINE_POSITION[car.enginePosition]}</dd></div>}
              {car.year && <div><dt>{t.debut}</dt><dd>{car.year}</dd></div>}
              {electronics && <div><dt>{t.electronics}</dt><dd>{electronics}</dd></div>}
            </dl>
          </CarPhoto>
          <div className="band__car">
            <Segmented tone="band" label={t.carCategory} value={category} options={categories.map(c => ({value:c.id,label:c.label}))} onChange={chooseCategory}/>
            <CarPicker openRequest={carRequest} cars={cars} category={category} value={car} onChange={chooseCar}/>
            <div className="tank"><Icon name="fuel" size={19}/>{ru ? 'Объём бака' : 'Fuel capacity'} <strong>{volume(categoryInfo.tankL).replace(' L', ru ? ' л' : ' L')}</strong></div>
          </div>
          <div className="band__track">
            <div>
              <span className="track-type">{ru ? 'Трасса' : 'Track'} · {track.kind === 'oval' ? (ru ? 'Овал' : 'Oval') : 'Road Course'}</span>
              <TrackPicker tracks={classTracks} aliases={trackSearchTerms} value={track} onChange={chooseTrack}/>
              <div className="track-stats">{measure(track.lengthKm,'km',3)} · {track.country}</div>
            </div>
            <button type="button" className="mini-map" aria-label={ru ? 'Открыть схему трассы' : 'Open track map'} onClick={()=>trackDetails.current?.showModal()}>
              <span>{ru ? 'Схема' : 'Map'}</span><svg viewBox={track.viewBox} aria-hidden="true"><path d={track.path} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="3" vectorEffect="non-scaling-stroke" /></svg>
            </button>
          </div>
          {tab === 'assistant' && <button className="garage-action" type="button" onClick={()=>openGroup()}>
            <Icon name="car" size={19}/>{garageAction}<Icon name="arrow" size={18}/>
          </button>}
          <dialog className="specs track-details" ref={trackDetails} aria-label={track.name} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}>
            <div>
              <button type="button" className="specs-close" aria-label={ru ? 'Закрыть' : 'Close'} onClick={()=>trackDetails.current?.close()}><Icon name="close"/></button>
              <TrackMap track={track} variant="hero"/>
              <dl className="facts">
                <div><dt>{t.lapLength}</dt><dd>{measure(track.lengthKm,'km',3)}</dd></div>
                {track.turns !== null && <div><dt>{t.turns}</dt><dd>{track.turns}</dd></div>}
                {directionText(track) && <div><dt>{t.direction}</dt><dd>{directionText(track)}</dd></div>}
                <div><dt>{t.layout}</dt><dd>{track.layout}</dd></div>
                {altitude !== undefined && <div><dt>{t.altitude}</dt><dd>{measure(altitude,'m')}</dd></div>}
              </dl>
              {trackMeta[track.id]?.layoutNote && <p className="band__note">{trackMeta[track.id].layoutNote}</p>}
            </div>
          </dialog>
        </div>
      </section>

      <div className="tabs" ref={tabsRef}>
        <div className="tabs__inner" role="tablist" aria-label={t.settingsTabs}>
          {TABS.map((id) => (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className="tab"
              onClick={() => switchTab(id)}
              onKeyDown={onTabKey}
            >
              <Icon name={id} size={19}/>{id === 'track' ? t.tabTrack : id === 'car' ? t.tabCar : t.tabAssistant}
              {id === 'car' && changes.length > 0 && <span className="tab__count">{changes.length}</span>}
            </button>
          ))}
        </div>
      </div>

      <main id="workspace" className={tab === 'assistant' ? 'workspace workspace--wide' : 'workspace'}>
        <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="workspace__panel">
          {tab === 'track' && (
            <SettingsPanel
              key="track"
              idPrefix="track"
              groups={conditionGroups}
              values={draft.conditions}
              onChange={setValue('conditions')}
              visible={visible}
            />
          )}
          {tab === 'car' && (
            <SetupTab key={draft.thread} thread={draft.thread}
              carId={car.id}
              trackId={track.id}
              carName={`${car.brand} ${car.model}`}
              trackName={track.name}
              changes={changes}
              totalParams={totalParams}
              labels={labels}
              onReset={resetChange}
              onResetAll={() => update({ setup: baseValues(groups), pitClicks: {} })}
              onOpenGroup={openGroup}
              onAsk={() => switchTab('assistant')}
              garage={
                <SettingsPanel
                  key="car"
                  idPrefix="car"
                  currentGroup={group}
                  onGroup={setGroup}
                  groups={groups}
                  values={draft.setup}
                  onChange={setValue('setup')}
                  visible={visible}
                  showDelta
                  symmetric={draft.symmetric}
                  onSymmetricChange={(id, v) => update((d) => ({ symmetric: { ...d.symmetric, [id]: v } }))}
                />
              }
            />
          )}
          {tab === 'assistant' && <AssistantPanel key={draft.thread} thread={draft.thread} pitClicks={draft.pitClicks} onCorrect={v => update(d => ({setup: {...d.setup, ...v}}))} car={car} track={track} conditions={draft.conditions} setup={draft.setup} setupId={draft.savedId} labels={labels} onApply={applyAdvice} />}
        </div>

        {tab !== 'assistant' && (
        <Summary
          name={draft.name}
          onNameChange={(v) => update({ name: v, nameEdited: v.trim().length > 0 })}
          lapTime={draft.lapTime}
          perLap={shownPerLap}
          onLapTime={(v) => update({ lapTime: v })}
          onPerLap={(v) => update({ perLap: v, perLapUnit: imperial ? 'gal' : 'L' })}
          lapValid={!draft.lapTime.trim() || lapSeconds !== null}
          perLapValid={!draft.perLap.trim() || (perLap !== null && perLap < categoryInfo.tankL)}
          plan={plan}
          byLaps={byLaps}
          pitStops={draft.conditions.pitStops as number}
          isRace={draft.conditions.sessionType === 'race'}
          tank={typeof draft.setup.fuel === 'number' ? {
            loaded: draft.setup.fuel,
            fill: litres => update(d => ({ setup: { ...d.setup, fuel: litres } })),
          } : undefined}
          checks={checks}
          onSave={save}
          onExport={exportFile}
          onImport={importFile}
        />
        )}
      </main>

      <SetupsDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onLoad={load}
        onDelete={remove}
        items={saved.map((s) => {
          const tr = trackById(s.trackId)
          const c = carById(s.carId)
          const g = c ? garage(c, tr, s.setup) : groups
          return {
            id: s.id,
            name: s.name,
            trackName: tr?.name ?? t.trackGone,
            carName: c ? `${c.brand} ${c.model}` : t.carGone,
            savedAt: s.savedAt,
            changes: listChanges(g, sanitize(g, s.setup)).length,
          }
        })}
      />

      <div className="toast-region" aria-live="polite">
        {toast && (
          <p key={toast.key} className="toast">
            {toast.text}
          </p>
        )}
      </div>
    </>
  )
}
