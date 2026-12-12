import { lazy, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, RotateCcw, RotateCw } from 'lucide-react'
import { useApi, utc } from '../api'
import { status } from '../solar/telemetryData'
import { Aviation } from '../journey/Aviation.jsx'
import { DeepSpace } from '../journey/DeepSpace.jsx'
import { Hero } from '../journey/Hero'
import { DisturbanceLabels, EruptionReference } from '../journey/DisturbanceNotes'
import { Attribution } from '../journey/Science'
import { PredictionEngine } from '../journey/PredictionEngine'
import { ImpactReadout, Jump, Near, SolarReadout, chapters, systems } from '../journey/FieldNotes'
import { useJourneyScroll, useMotionPreference } from '../journey/scroll'
import '../journey/journey.css'

const Live = lazy(() => import('./Live'))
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

function FlightStage({ flight, shapRef, engineRef, opening, timeline, rotation, flightState, enabled, regions, report, region, selectRegion, system, selectSystem, onRendering }) {
  const canvas = useRef(null)
  useEffect(() => {
    const target = canvas.current
    const root = flight.current
    if (!enabled || !target || !root) return
    let disposed = false
    let dispose
    import('../journey/flight').then(({ mountFlight }) => {
      if (!disposed) dispose = mountFlight(target, root, { shapRef, engineRef, opening, timeline, rotation, flightState, setRendering: value => { if (!disposed) onRendering(value) } })
    }).catch(() => {})
    return () => { disposed = true; dispose?.() }
  }, [enabled, flight, shapRef, engineRef, opening, timeline, rotation, flightState, onRendering])

  return <div className="flight-stage">
    <canvas ref={canvas} className="flight-canvas" aria-hidden="true" />
    <DisturbanceLabels />
    <div data-region-markers>
      {enabled && regions.filter(row => Number.isFinite(row.lat) && Number.isFinite(row.lon) && Math.abs(row.lon) < 84).map(row => {
        const lat = row.lat * Math.PI / 180, lon = row.lon * Math.PI / 180
        return <button key={row.region} type="button" className="world-marker solar-marker" title={report}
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

export default function Home({ now, mode, model, entry }) {
  const flight = useRef(null)
  const opening = useRef({ zoom: 1 })
  const timeline = useRef(0)
  const rotation = useRef(0)
  const engineRef = useRef(null)
  const shapRef = useRef(null)
  const flightState = useRef(null)
  const reduced = useMotionPreference()
  const [paused, pause] = useState(false)
  const [rendering, setRendering] = useState(false)
  const [regionId, selectRegion] = useState(null)
  const [channel, change] = useState('flux')
  const flux = useApi('/api/flux?hours=24', 60_000)
  const scales = useApi('/api/scales', 60_000)
  const [system, selectSystem] = useState('radio')
  const enabled = !reduced && !paused
  // The archive above this target mounts on demand. Preserve an explicit jump
  // through that layout change, then yield immediately to manual navigation.
  useEffect(() => {
    const target = document.getElementById('intelligence-center')
    const archive = document.getElementById('archive-flight')
    if (!archive || !target) return
    const observer = new ResizeObserver(() => {
      if (document.activeElement === target) target.scrollIntoView({block:'start', behavior:'instant'})
    })
    const stop = () => observer.disconnect()
    const start = () => {
      observer.observe(archive)
      observer.observe(target)
    }
    const events = ['wheel', 'pointerdown', 'keydown']
    events.forEach(event => window.addEventListener(event, stop, {passive:true}))
    target.addEventListener('focus', start)
    target.addEventListener('blur', stop)
    return () => {
      events.forEach(event => window.removeEventListener(event, stop))
      target.removeEventListener('focus', start)
      target.removeEventListener('blur', stop)
      stop()
    }
  }, [])
  const forecast = now.data
  const regions = forecast?.regions ?? []
  const regionStatus = status(forecast?.sources?.srs, now.error)
  const region = regions.find(row => row.region === regionId) ?? regions[0]
  useJourneyScroll(flight, enabled, timeline)
  // The scroll chapters expand when the WebGL scene replaces their static fallback.
  useEffect(() => {
    if (entry !== '#shap-explained') return
    const section = document.getElementById('shap-explained')
    if (!section) return
    const frame = requestAnimationFrame(() => {
      section.focus({ preventScroll: true })
      const offset = enabled && rendering ? (section.offsetHeight - innerHeight) / 12 : 0
      window.scrollTo({ top: window.scrollY + section.getBoundingClientRect().top + offset, behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [entry, rendering, enabled])

  return <div className="journey" data-motion={enabled}>
    <div className="flight" ref={flight} data-motion={enabled} data-rendering={rendering}>
      <FlightStage shapRef={shapRef} engineRef={engineRef} flight={flight} opening={opening} timeline={timeline} rotation={rotation} flightState={flightState} enabled={enabled}
        report={'NOAA SRS · ' + utc(forecast?.srs_issued) + ' · ' + regionStatus}
        regions={channel === 'regions' || regionStatus === 'current' ? regions : []}
        region={region} selectRegion={id => { selectRegion(id); change('regions') }} system={system} selectSystem={selectSystem} onRendering={setRendering} />
      <Hero reduced={reduced} paused={paused} pause={pause} rendering={rendering} controls={opening} />
      <Chapter id="solar-surface" name="SOLAR ATMOSPHERE" title={<>At the edge<br />of the Sun.</>} className="atmosphere-chapter">
        <p className="flight-intro">Magnetic fields shape vast loops above the visible surface. A sudden release of magnetic energy can brighten a flare as a nearby prominence rises.</p>
        <dl className="atmosphere-key">
          <div><dt>Photosphere</dt><dd>Visible surface</dd></div>
          <div><dt>Coronal loops</dt><dd>Plasma tracing magnetic fields</dd></div>
        </dl>
        <p className="journey-note">Procedural illustration · distance and timing are compressed.</p>
        <EruptionReference />
      </Chapter>
      <Chapter id="solar-observations" name="SOLAR INTELLIGENCE" title={<>Read the<br />active Sun.</>} className="observations-chapter">
        <SolarReadout now={now} flux={flux} region={region} select={selectRegion} channel={channel} change={change} />
        <Jump external target="#explorer">Open Solar Explorer</Jump>
      </Chapter>
      <Chapter id="earth-transit" name="SUN TO EARTH" title={<>Across the<br />space between.</>} className="transit-chapter">
        <dl className="transit-key">
          <div><dt>Solar Flare</dt><dd>Electromagnetic radiation reaches Earth in about eight minutes. Some flares occur without a CME.</dd></div>
          <div><dt>Solar Energetic Particles</dt><dd>Fast electrons and ions follow magnetic fields. Arrival depends on particle energy and magnetic connection, and can precede the CME.</dd></div>
          <div><dt>Coronal Mass Ejection</dt><dd>A bulk cloud of magnetized plasma. An Earth-directed CME can take many hours to several days to arrive.</dd></div>
        </dl>
        <p className="journey-note">Illustrative paths through interplanetary space. The scroll sequence does not represent arrival times. <a href="https://science.nasa.gov/sun/solar-storms-and-flares/" className="transit-source">NASA science reference ↗</a></p>
      </Chapter>
      <Chapter id="earth-approach" name="EARTH’S MAGNETOSPHERE" title={<>The field<br />around us.</>} className="earth-chapter">
        <p className="flight-intro">The solar wind shapes Earth’s magnetic environment. Interaction depends on the direction of the incoming magnetic field and conditions near Earth.</p>
        <p className="journey-note">Earth rendering and schematic field lines.</p>
      </Chapter>
      <Chapter id="earth-environment" name="EARTH IMPACT" title={<>Where it<br />matters.</>} className="earth-chapter impact-chapter">
        <Near label="NOAA status"><ImpactReadout scales={scales} system={system} select={selectSystem} /></Near>
        {enabled && rendering && <div className="flight-options" role="group" aria-label="Rotate Earth">
          <button type="button" onClick={() => { rotation.current -= .5 }}><RotateCcw size={15} aria-hidden="true" /> Rotate left</button>
          <button type="button" onClick={() => { rotation.current += .5 }}><RotateCw size={15} aria-hidden="true" /> Rotate right</button>
        </div>}
        <p className="journey-note">Hotspots identify affected systems. The orbit and globe locations are illustrative.</p>
      </Chapter>
      <Aviation scales={scales} rendering={enabled && rendering} />
      <DeepSpace rendering={enabled && rendering} />
      <PredictionEngine now={now} model={model} mode={mode} rendering={enabled && rendering} engineRef={engineRef}/>
      <Attribution now={now} mode={mode} model={model} rendering={enabled && rendering} shapRef={shapRef}/>
    </div>
    <div className="journey-index" role="navigation" aria-label="Journey chapters">
      <div className="journey-frame">{chapters.map(([id, label]) => <Jump key={id} target={id}>{label}</Jump>)}</div>
    </div>
    <Section id="archive-flight" name="HISTORICAL ARCHIVE" title="Replay the storms."><Near label="storm archive"><Replay embedded /></Near></Section>
    <Section id="intelligence-center" name="INTELLIGENCE CENTER" title="Current conditions."><Near label="intelligence center"><Live embedded sharedFlux={flux} sharedScales={scales} now={now} mode={mode} model={model} /></Near>
      <a href="#research" className="journey-link">Read the research and data sources <ArrowUpRight size={16} aria-hidden="true" /></a>
    </Section>
  </div>
}
