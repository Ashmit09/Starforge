import { lazy, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, RotateCcw, RotateCw } from 'lucide-react'
import { Hero } from '../journey/Hero'
import { Attribution, PredictionFlow } from '../journey/Science'
import { ImpactReadout, Jump, Near, Operations, SolarReadout, chapters, systems } from '../journey/FieldNotes'
import { useJourneyScroll, useMotionPreference } from '../journey/scroll'
import '../journey/journey.css'

const Replay = lazy(() => import('./Replay'))

function Chapter({ id, name, title, children, className = '' }) {
  return <section id={id} tabIndex={-1} data-flight className={'flight-chapter ' + className} aria-labelledby={id + '-title'}>
    <div className="journey-frame"><div className="flight-copy">
      <p className="journey-kicker">{name}</p>
      <h2 id={id + '-title'}>{title}</h2>
      {children}
    </div></div>
  </section>
}

function Section({ id, name, title, children }) {
  return <section className="journey-section" id={id} tabIndex={-1} aria-labelledby={id + '-title'}>
    <div className="journey-frame">
      <header className="journey-section-title">
        <p className="journey-kicker">{name}</p><h2 id={id + '-title'}>{title}</h2>
      </header>
      {children}
    </div>
  </section>
}

function FlightStage({ flight, opening, timeline, rotation, enabled, regions, region, selectRegion, system, selectSystem, onRendering }) {
  const canvas = useRef(null)
  useEffect(() => {
    const target = canvas.current
    const root = flight.current
    if (!enabled || !target || !root) return
    let disposed = false
    let dispose
    import('../journey/flight').then(({ mountFlight }) => {
      if (!disposed) dispose = mountFlight(target, root, { opening, timeline, rotation, setRendering: value => { if (!disposed) onRendering(value) } })
    }).catch(() => {})
    return () => { disposed = true; dispose?.() }
  }, [enabled, flight, opening, timeline, rotation, onRendering])

  return <div className="flight-stage">
    <canvas ref={canvas} className="flight-canvas" aria-hidden="true" />
    <div data-region-markers>
      {enabled && regions.filter(row => Number.isFinite(row.lat) && Number.isFinite(row.lon) && Math.abs(row.lon) < 84).map(row => {
        const lat = row.lat * Math.PI / 180, lon = row.lon * Math.PI / 180
        return <button key={row.region} type="button" className="world-marker solar-marker"
          data-world-marker data-x={Math.sin(lon) * Math.cos(lat)} data-y={Math.sin(lat)} data-z={Math.cos(lon) * Math.cos(lat)}
          aria-pressed={region?.region === row.region} onClick={() => selectRegion(row.region)}>AR {row.region}</button>
      })}
    </div>
    <div data-earth-markers>
      {enabled && systems.map(({ id, name, x, y }) => <button key={id} type="button" className="world-marker earth-marker"
        data-world-marker data-x={x} data-y={y} data-z={Math.sqrt(1 - x * x - y * y)}
        aria-pressed={system === id} onClick={() => selectSystem(id)}>{name}</button>)}
    </div>
  </div>
}

export default function Home({ now, mode, model }) {
  const flight = useRef(null)
  const opening = useRef({ zoom: 1 })
  const timeline = useRef(0)
  const rotation = useRef(0)
  const reduced = useMotionPreference()
  const [paused, pause] = useState(false)
  const [rendering, setRendering] = useState(false)
  const [regionId, selectRegion] = useState(null)
  const [system, selectSystem] = useState('radio')
  const enabled = !reduced && !paused
  const forecast = now.data
  const regions = forecast?.regions ?? []
  const region = regions.find(row => row.region === regionId) ?? regions[0]
  useJourneyScroll(flight, enabled, timeline)

  return <div className="journey" data-motion={enabled}>
    <div className="flight" ref={flight} data-motion={enabled} data-rendering={rendering}>
      <FlightStage flight={flight} opening={opening} timeline={timeline} rotation={rotation} enabled={enabled} regions={regions}
        region={region} selectRegion={selectRegion} system={system} selectSystem={selectSystem} onRendering={setRendering} />
      <Hero reduced={reduced} paused={paused} pause={pause} rendering={rendering} controls={opening} />
      <Chapter id="solar-surface" name="SOLAR ATMOSPHERE" title={<>At the edge<br />of the Sun.</>} className="atmosphere-chapter">
        <p className="flight-intro">Above the visible surface lies the corona. Magnetic fields shape loops of hot plasma, and some eruptions send material into space.</p>
        <dl className="atmosphere-key">
          <div><dt>Photosphere</dt><dd>Visible surface</dd></div>
          <div><dt>Coronal loops</dt><dd>Plasma tracing magnetic fields</dd></div>
        </dl>
        <p className="journey-note">Illustrated eruption · scale and timing are compressed.</p>
      </Chapter>
      <Chapter id="solar-observations" name="SOLAR INTELLIGENCE" title={<>Read the<br />active Sun.</>} className="observations-chapter">
        <SolarReadout forecast={forecast} mode={mode} region={region} select={selectRegion} />
        <Jump external target="#explorer">Inspect SDO imagery and magnetograms</Jump>
      </Chapter>
      <Chapter id="earth-transit" name="SUN TO EARTH" title={<>Across the<br />space between.</>} className="transit-chapter">
        <p className="flight-intro">Flare radiation travels at light speed. Ejected solar plasma moves more slowly and can drive a geomagnetic storm if it reaches Earth under suitable conditions.</p>
        <p className="journey-note">Illustrative transport · distance and timing are compressed.</p>
      </Chapter>
      <Chapter id="earth-approach" name="EARTH’S MAGNETOSPHERE" title={<>The field<br />around us.</>} className="earth-chapter">
        <p className="flight-intro">The solar wind shapes Earth’s magnetic environment. Interaction depends on the direction of the incoming magnetic field and conditions near Earth.</p>
        <p className="journey-note">Earth rendering and schematic field lines.</p>
      </Chapter>
      <Chapter id="earth-environment" name="EARTH IMPACT" title={<>Where it<br />matters.</>} className="earth-chapter impact-chapter">
        <Near label="NOAA status"><ImpactReadout system={system} select={selectSystem} /></Near>
        {enabled && rendering && <div className="flight-options" role="group" aria-label="Rotate Earth">
          <button type="button" onClick={() => { rotation.current -= .5 }}><RotateCcw size={15} aria-hidden="true" /> Rotate left</button>
          <button type="button" onClick={() => { rotation.current += .5 }}><RotateCw size={15} aria-hidden="true" /> Rotate right</button>
        </div>}
        <p className="journey-note">Hotspots identify affected systems. The orbit and globe locations are illustrative.</p>
      </Chapter>
    </div>
    <div className="journey-index" role="navigation" aria-label="Journey chapters">
      <div className="journey-frame">{chapters.map(([id, label]) => <Jump key={id} target={id}>{label}</Jump>)}</div>
    </div>
    <Section id="prediction-engine" name="THE PREDICTION ENGINE" title="From signal to probability."><PredictionFlow model={model} /></Section>
    <Section id="shap-explained" name="EXPLAINABLE AI" title="What moves the forecast?"><Attribution forecast={forecast} mode={mode} /></Section>
    <Section id="archive-flight" name="HISTORICAL ARCHIVE" title="Replay the storms."><Near label="storm archive"><Replay embedded /></Near></Section>
    <Section id="intelligence-center" name="INTELLIGENCE CENTER" title="Current conditions."><Near label="intelligence center"><Operations now={now} mode={mode} /></Near>
      <a href="#research" className="journey-link">Read the research and data sources <ArrowUpRight size={16} aria-hidden="true" /></a>
    </Section>
  </div>
}
