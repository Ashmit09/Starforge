import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowDownRight, ArrowUpRight, Pause, Play, ZoomIn, ZoomOut } from 'lucide-react'
import './hero.css'

// Keep chapter jumps out of the route hash so the existing page router stays mounted.
function jump(id) {
  const section = document.getElementById(id)
  section?.focus({ preventScroll: true })
  section?.scrollIntoView({ block: 'start', behavior: 'auto' })
}

const destinations = [
  ['Home', 'flight-start'],
  ['Solar Intelligence', 'solar-observations'],
  ['Prediction Engine', 'prediction-engine'],
  ['Earth Impact', '#impact'],
  ['Storm Replay', '#replay'],
  ['Business Intelligence', '#business'],
  ['About', '#research'],
]

export function OpeningNav({ brand, sections, status, live }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const mast = useRef(null)
  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      } else if (event.type !== 'keydown' && !mast.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])
  function visit(id) {
    setOpen(false)
    jump(id)
  }
  const links = destinations.map(([label, target]) => target.startsWith('#')
    ? <a key={label} href={target} onClick={() => setOpen(false)}>{label}</a>
    : <button type="button" key={label} onClick={() => visit(target)}>{label}</button>)
  return <header ref={mast} className="opening-mast">
    <div className="opening-bar">
      {brand}
      <nav aria-label="Primary" className="opening-links">{links}</nav>
      <button type="button" className="opening-toggle" ref={trigger} aria-controls="opening-menu"
        aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
        <i/><i/>
      </button>
      {open && <nav id="opening-menu" aria-label="All sections" className="opening-menu">
        <div className="opening-mobile">{links}</div>
        <button type="button" onClick={() => visit('aviation')}>Aviation</button>
        <button type="button" onClick={() => visit('deep-space')}>Deep space</button>
        <a href="#live" onClick={() => setOpen(false)}>Live forecast <span data-live={live}>{status}</span></a>
        {sections.filter(([id]) => ['explorer', 'skill', 'noaa', 'method'].includes(id)).map(([id, label]) =>
          <a key={id} href={'#'+id} onClick={() => setOpen(false)}>{label}<ArrowUpRight size={15} aria-hidden="true" /></a>)}
      </nav>}
    </div>
  </header>
}

export function Hero({ reduced, paused, pause, rendering, controls }) {
  const [zoomed, setZoomed] = useState(false)
  const interactive = rendering && !paused && !reduced
  useEffect(() => {
    controls.current.zoom = interactive && zoomed ? 1.14 : 1
    if (!interactive) setZoomed(false)
  }, [interactive, zoomed, controls])

  return <section id="flight-start" className="flight-chapter flight-hero" data-flight tabIndex={-1} aria-labelledby="flight-headline">
    <div className="hero-poster" aria-hidden="true" />
    <div className="hero-copy">
      <p className="hero-caption">Solar flare forecasting</p>
      <h1 id="flight-headline" aria-label="THE SUN IS NEVER SILENT.">
        <span>THE SUN </span><span>IS NEVER </span><span>SILENT<b>.</b></span>
      </h1>
      <p className="hero-description">Predicting solar threats before they reach Earth. Powered by intelligent forecasting and real-time solar observations.</p>
      <div className="hero-actions">
        <button type="button" onClick={() => jump('solar-observations')}>EXPLORE SOLAR INTELLIGENCE <ArrowDownRight aria-hidden="true" size={17}/></button>
        <a href="#method">DISCOVER HELIOSENTRY <ArrowUpRight aria-hidden="true" size={17}/></a>
      </div>
    </div>
    <footer className="hero-instruments">
      <button className="hero-scroll" type="button" onClick={() => jump('solar-surface')}>
        <ArrowDown size={16} aria-hidden="true"/>Scroll to explore
      </button>
      <span className="hero-rule"/>
      <span>Illustrative Sun</span>
      {interactive && <button className="hero-dial" type="button" aria-pressed={zoomed}
        aria-label={zoomed ? 'Restore Sun view' : 'Zoom into Sun'} onClick={() => setZoomed(!zoomed)}>
        {zoomed ? <ZoomOut size={17}/> : <ZoomIn size={17}/>}
      </button>}
      {!reduced && <button className="hero-dial" type="button" aria-label={paused ? 'Resume motion' : 'Pause motion'}
        onClick={() => pause(!paused)}>{paused ? <Play size={15}/> : <Pause size={15}/>}</button>}
    </footer>
  </section>
}
