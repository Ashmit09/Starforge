import { Suspense, useEffect, useRef, useState } from 'react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { pct, utc } from '../api'
import { FluxTrace, ScaleNote, Source } from '../solar/Telemetry'
import Observation from '../solar/Observation'

export const chapters = [
  ['flight-start', 'The Sun'], ['solar-surface', 'Solar atmosphere'], ['solar-observations', 'Solar intelligence'],
  ['earth-transit', 'Journey to Earth'], ['earth-environment', 'Earth impact'], ['aviation', 'Aviation'],
  ['deep-space', 'Deep space'], ['prediction-engine', 'Prediction engine'],
  ['shap-explained', 'Why this forecast'], ['archive-flight', 'Storm replay'], ['intelligence-center', 'Intelligence center'],
]

export const systems = [
  { id: 'radio', name: 'HF radio', code: 'R', x: -.34, y: .36,
    text: 'Flare X-rays can increase absorption of high-frequency radio on the sunlit side. NOAA’s R-scale describes these radio blackouts.' },
  { id: 'navigation', name: 'GNSS / GPS', code: 'G', x: .48, y: .03,
    text: 'Geomagnetic storms can disturb the ionosphere, degrading positioning accuracy or disrupting GNSS signals.' },
  { id: 'satellites', name: 'Satellites', code: 'S', x: -.05, y: -.63,
    text: 'Energetic particles can affect satellite electronics. Geomagnetic storms can also heat the upper atmosphere and increase drag in low Earth orbit.' },
]

export function Jump({ target, children, external }) {
  return external ? <a className="journey-link" href={target}>{children}<ArrowUpRight size={16} aria-hidden="true" /></a> :
    <button className="journey-link" type="button" onClick={() => {
      const element = document.getElementById(target)
      element?.focus({ preventScroll: true })
      element?.scrollIntoView({ block: 'start', behavior: 'auto' })
    }}>{children}<ArrowDownRight size={16} aria-hidden="true" /></button>
}

export function Near({ children, label }) {
  const target = useRef(null)
  const [shown, show] = useState(false)
  useEffect(() => {
    if (!('IntersectionObserver' in window)) { show(true); return }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { show(true); observer.disconnect() }
    }, { rootMargin: '360px' })
    observer.observe(target.current)
    return () => observer.disconnect()
  }, [])
  return <div ref={target} className={shown ? undefined : 'journey-deferred'}>
    {shown && <Suspense fallback={<p role="status">Loading {label}…</p>}>{children}</Suspense>}
  </div>
}

export function SolarReadout({ now, region, select, flux, channel, change }) {
  const forecast = now.data
  const [event, setEvent] = useState(null)
  const sources = forecast?.sources
  return <div className="flight-readout">
    <div className="flight-options" role="group" aria-label="Solar observations">
      {[['flux', 'GOES flux'], ['regions', 'Regions'], ['flares', 'Flares'], ['sdo','SDO images']].map(([key, label]) =>
        <button key={key} type="button" aria-pressed={channel === key} onClick={() => {setEvent(null); change(key)}}>{label}</button>)}
    </div>
    {channel === 'sdo' && <>
      <p className="journey-note">Observed disk · The animated Sun is an illustration.</p>
      <Observation/>
    </>}
    {!forecast && ['regions','flares'].includes(channel) && <p role="status">{now.error ? 'NOAA data unavailable.' : 'Loading NOAA reports…'}</p>}
    {channel === 'regions' && forecast && <>
      <Source label="NOAA region report issued" meta={sources?.srs} error={now.error}/>
      {forecast?.regions?.length > 0 ? <>
        <div className="flight-options" role="group" aria-label="Select NOAA active region">
          {forecast.regions.map(row => <button key={row.region} type="button" aria-pressed={region?.region === row.region}
            onClick={() => select(row.region)}>AR {row.region}</button>)}
        </div>
        {region && <dl className="flight-ledger">
          <div><dt>Heliographic position</dt><dd>{region.location}</dd></div>
          <div><dt>Magnetic class</dt><dd>{region.mag}</dd></div>
          <div><dt>McIntosh class</dt><dd>{region.mcintosh}</dd></div>
          <div><dt>Area · millionths of a hemisphere</dt><dd>{region.area}</dd></div>
          <div><dt>NOAA M-class outlook</dt><dd>{pct(region.noaa_m_prob)}</dd></div>
        </dl>}
      </> : forecast?.srs_issued && <p>No active regions in the latest available report.</p>}
      <Source label="NOAA regional forecast" meta={sources?.regions} error={now.error}/>
      <p className="journey-note">Markers project reported positions onto an illustrative Sun.</p>
    </>}
    {channel === 'flux' && <div>
      <FluxTrace flux={flux}/>
      <p className="journey-note">The animated eruption illustrates the physics. It runs independently of the measurements.</p>
      <Jump external target="#live">Open the flux monitor</Jump>
    </div>}
    {channel === 'flares' && forecast && (
      <div>
        <Source label="NOAA GOES · reported peaks" meta={sources?.flares} date={false} error={now.error}/>
        {event ? <>
          <button className="flare-link" onClick={()=>setEvent(null)}>← All peaks</button> · {event.cls} · {utc(event.peak)}
          <p className="journey-note">GOES{event.satellite ? '-'+event.satellite : ''} peak · {event.flux.toExponential(2)} W/m² · 0.1–0.8 nm</p>
          <Observation at={event.peak} initial="193"/>
          <p className="journey-note">The exposure may miss the peak. The 3D eruption is illustrative.</p>
        </> : forecast.recent_flares?.length ? <>
          <p className="journey-note">C-class or stronger · Select a peak to inspect the nearest SDO frame.</p>
          <ul className="flight-ledger">
            {forecast.recent_flares.slice(0, 5).map(flare => <li key={flare.peak}>
              <button type="button" className="flare-link" onClick={()=>setEvent(flare)}>{flare.cls} ↗</button>
              <time dateTime={flare.peak}>{utc(flare.peak)}</time>
            </li>)}
          </ul>
        </> : <p>No reported C-class or stronger peaks available.</p>}
        <Jump target="archive-flight">Explore historical events</Jump>
      </div>
    )}
  </div>
}

export function ImpactReadout({ system, select, scales }) {
  const active = systems.find(entry => entry.id === system)
  return <div className="flight-readout">
    <div className="flight-options" role="group" aria-label="Earth impact systems">
      {systems.map(({ id, name }) =>
        <button key={id} type="button" aria-pressed={id === system} onClick={() => select(id)}>{name}</button>)}
    </div>
    <div aria-live="polite"><h3>{active.name}</h3><p>{active.text}</p></div>
    <dl className="scale-ledger">
      {[['R','Radio'],['S','Radiation'],['G','Geomagnetic']].map(([id,label]) =>
        <div key={id}><dt>{label}</dt><dd>{id}{scales.data?.[id] ?? '—'}</dd></div>)}
    </dl>
    <ScaleNote scales={scales}/>
    <Jump external target="#impact">Operations briefing and NOAA bulletins</Jump>
  </div>
}
