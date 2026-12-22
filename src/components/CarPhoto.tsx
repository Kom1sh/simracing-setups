import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BASE, locale } from '../i18n/locale'
import { Icon } from './Identity'
import type { Car } from '../data/types'
import carsData from '../data/cars.json'
import photos from '../data/photos.json'

const ru = locale === 'ru'
const nextGen = (carsData as Car[]).filter(car => car.category === 'nascar')
const imageUrl = (car: Car) => BASE + 'cars/' + (car.category === 'nascar' ? 'nextgen/' + car.brand.toLowerCase() : car.id) + '.jpg'
// Display crop relative to the original frame. Same crop in the selector and session.
const frames: Record<string,[number,number,number]> = {
  'ferrari-296-gt3': [1,50,95],
  'mercedes-amg-gt3-2020': [1,50,93],
  'aston-martin-vantage-gt3-evo': [1,50,86],
  'acura-nsx-gt3-evo22': [1.5,46,50],
  'aston-martin-vantage-gt4': [3.6,42,71],
  'mclaren-720s-gt3-evo': [1.55,56,60],
  'mclaren-570s-gt4': [1.34,76,45],
  'lamborghini-huracan-gt3-evo': [1.28,62,81],
  'porsche-911-gt3-r-992': [1.04,52,93],
  'ferrari-296-challenge': [1,50,53],
  'ford-mustang-gt4': [1.03,44,28],
  'porsche-718-cayman-gt4-clubsport': [1.04,53,79],
}
export function Photo({car}: {car: Car}) {
  const [zoom,x,y] = frames[car.id] ?? [1,50,50]
  return <img src={imageUrl(car)} alt={car.brand + ' ' + car.model}
    style={{width:zoom * 100 + '%',left:(1 - zoom) * x + '%',top:(1 - zoom) * y + '%',height:zoom * 100 + '%',objectPosition:'50% ' + y + '%'}} />
}

interface Props {
  car: Car
  children: ReactNode
}

function CarDetails({car, children, onClose, dialog}: Props & {
  onClose?: () => void
  dialog: React.RefObject<HTMLDialogElement | null>
}) {
  const credit = photos[car.id as keyof typeof photos]
  return (
    <dialog ref={dialog} className="specs" aria-label={car.model} onClose={onClose}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
      <div>
        <button type="button" className="specs-close" aria-label={ru ? 'Закрыть' : 'Close'} onClick={() => dialog.current?.close()}><Icon name="close"/></button>
        <img src={imageUrl(car)} alt={car.brand + ' ' + car.model}/>
        <div className="specs-body">
          <h2>{car.brand} {car.model}</h2>
          {children}
          {car.category === 'nascar'
            ? <p>{ru ? 'Изображение' : 'Image'} · <a target="_blank" rel="noreferrer" href="https://www.iracing.com/cars/">iRacing</a></p>
            : <p>{ru ? 'Фото' : 'Photo'} · <a target="_blank" rel="noreferrer" href={credit.source}>{credit.author}</a> · Wikimedia Commons · <a target="_blank" rel="noreferrer" href={credit.link}>{credit.license}</a></p>}
        </div>
      </div>
    </dialog>
  )
}

// The three body styles share the same setup. Changing a slide only changes this view.
function NextGenGallery({car, children}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [index, setIndex] = useState(() => Math.max(0, nextGen.findIndex(c => c.id === car.id)))
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [inspecting, setInspecting] = useState(false)
  const [visible, setVisible] = useState(!document.hidden)
  const current = nextGen[index]

  useEffect(() => {
    const visibility = () => setVisible(!document.hidden)
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const limitMotion = () => { if (motion.matches) setPlaying(false) }
    document.addEventListener('visibilitychange', visibility)
    motion.addEventListener('change', limitMotion)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      motion.removeEventListener('change', limitMotion)
    }
  }, [])

  useEffect(() => {
    if (!playing || !visible || inspecting) return
    const id = window.setInterval(() => setIndex(i => (i + 1) % nextGen.length), 5000)
    return () => window.clearInterval(id)
  }, [playing, visible, inspecting])

  const choose = (i: number) => {
    setPlaying(false)
    setIndex((i + nextGen.length) % nextGen.length)
  }
  const action = playing ? (ru ? 'Приостановить слайдшоу' : 'Pause slideshow') : (ru ? 'Запустить слайдшоу' : 'Play slideshow')
  return <>
    <div className="nextgen-gallery" role="group" aria-label="NASCAR Cup Series Next Gen" onKeyDown={e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        choose(index + (e.key === 'ArrowRight' ? 1 : -1))
      }
    }}>
      <button className="car-photo" type="button" onClick={() => {setInspecting(true); dialog.current?.showModal()}}
        aria-label={(ru ? 'О машине · ' : 'Car info · ') + current.brand + ' ' + current.model}>
        {nextGen.map((c, i) => <img key={c.id} src={imageUrl(c)} alt={c.brand + ' ' + c.model}
          className={index === i ? 'is-current' : undefined} aria-hidden={i !== index}/>)}
        <span><Icon name="info" size={16}/>{ru ? 'О машине' : 'Car info'}</span>
      </button>
      <div className="slide-controls">
        {nextGen.map((c, i) => <button key={c.id} type="button" aria-label={c.brand} title={c.brand}
          aria-pressed={i === index} onClick={() => choose(i)}><i/></button>)}
        <button type="button" title={action} aria-label={action} onClick={() => setPlaying(v => !v)}>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
            <path d={playing ? 'M2 1h3v10H2zM7 1h3v10H7z' : 'M2 1l9 5-9 5z'}/>
          </svg>
        </button>
      </div>
    </div>
    <CarDetails car={current} dialog={dialog} onClose={() => setInspecting(false)}>{children}</CarDetails>
  </>
}

export function CarPhoto({car, children}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  if (car.category === 'nascar') return <NextGenGallery key={car.id} car={car}>{children}</NextGenGallery>
  return <>
    <button className="car-photo" type="button" onClick={()=>dialog.current?.showModal()} aria-label={ru ? 'Фото и характеристики машины' : 'Car photo and specifications'}>
      <Photo car={car}/>
      <span><Icon name="info" size={16}/>{ru ? 'О машине' : 'Car info'}</span>
    </button>
    <CarDetails car={car} dialog={dialog}>{children}</CarDetails>
  </>
}
