import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { fluxClass, fmt, pct, useApi, utc } from '../api'

const Charts = lazy(() => import('../components/charts').then(module => ({ default: module.FluxChart })))

export const chapters = [
  ['flight-start', 'The Sun'], ['solar-surface', 'Solar atmosphere'], ['solar-observations', 'Solar intelligence'],
  ['earth-transit', 'Journey to Earth'], ['earth-environment', 'Earth impact'], ['prediction-engine', 'Prediction engine'],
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

export function SolarReadout({ forecast, region, mode, select }) {
  const [channel, change] = useState('regions')
  const reading = channel === 'regions' ? 'Region report' : channel === 'flux' ? 'X-ray readings' : 'Recent flares'
  return <div className="flight-readout">
    <div className="flight-options" role="group" aria-label="Solar observations">
      {[['regions', 'Regions'], ['flux', 'GOES flux'], ['flares', 'Flare history']].map(([key, label]) =>
        <button key={key} type="button" aria-pressed={channel === key} onClick={() => change(key)}>{label}</button>)}
    </div>
    <p className="journey-note">{reading} · {mode === 'live' ? 'NOAA SWPC' : 'Last available NOAA data'}</p>
    {channel === 'regions' && <>
      <p className="mono">{forecast?.srs_issued ? utc(forecast.srs_issued) : 'No region report available'}</p>
      {forecast?.regions?.length > 0 ? <>
        <div className="flight-options" role="group" aria-label="Select NOAA active region">
          {forecast.regions.map(row => <button key={row.region} type="button" aria-pressed={region?.region === row.region}
            onClick={() => select(row.region)}>AR {row.region}</button>)}
        </div>
        {region && <dl className="flight-ledger">
          <div><dt>Heliographic position</dt><dd>{region.location}</dd></div>
          <div><dt>Magnetic class</dt><dd>{region.mag}</dd></div>
          <div><dt>McIntosh class</dt><dd>{region.mcintosh}</dd></div>
          <div><dt>NOAA M-class outlook</dt><dd>{pct(region.noaa_m_prob)}</dd></div>
        </dl>}
      </> : forecast?.srs_issued && <p>No active regions in the latest available report.</p>}
      <p className="journey-note">Region markers are schematic. Dates and region properties come from NOAA.</p>
    </>}
    {channel === 'flux' && <div>
      {forecast ? <p className="flight-big-reading">{forecast.flux_class} <small>{utc(forecast.issued)}</small></p> : <p>No X-ray reading available.</p>}
      <p>M starts at 10⁻⁵ W/m². X starts at 10⁻⁴ W/m² in the GOES 0.1–0.8 nm band.</p>
      <Jump external target="#live">Open the flux monitor</Jump>
    </div>}
    {channel === 'flares' && (
      <div>
        {forecast?.recent_flares?.length ? <ul className="flight-ledger">
          {forecast.recent_flares.slice(0, 6).map((flare, i) => <li key={flare.peak + i}>
            <strong>{flare.cls || fluxClass(flare.flux)}</strong><time dateTime={flare.peak}>{utc(flare.peak)}</time>
          </li>)}
        </ul> : <p>No recent flare reports available in this feed.</p>}
        <Jump target="archive-flight">Explore historical events</Jump>
      </div>
    )}
  </div>
}

export function ImpactReadout({ system, select }) {
  const scales = useApi('/api/scales', 60_000)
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
    <p className="journey-note">{scales.data ? 'NOAA SWPC · ' + utc(scales.data.observed) + (scales.error ? ' · Last available' : '') :
      scales.error ? 'NOAA scales unavailable.' : 'Retrieving NOAA scales…'}</p>
    <Jump external target="#impact">Open Earth impact center</Jump>
  </div>
}

export function Operations({ now, mode }) {
  const report = now.data
  const flux = useApi('/api/flux?hours=24', 60_000)
  const skill = useApi('/api/skill')
  const compare = useApi('/api/compare')
  const hs = skill.data?.models?.HelioSentry
  const refs = compare.data?.summary
  const state = { live:'Live NOAA feed', cached:'Updates paused', expired:'Forecast expired', offline:'Forecast unavailable', connecting:'Connecting to NOAA' }[mode]
  const flareMarkers = report?.recent_flares?.filter(row => row.flux >= 1e-5 && row.peak >= flux.data?.t[0] && row.peak <= flux.data?.t.at(-1)) ?? []
  return <div className="operations">
    <div className="operations-feed"><span data-live={mode === 'live'}><i />{state}</span>
      <time dateTime={report?.issued}>{report ? 'Forecast issued ' + utc(report.issued) : 'Forecast timestamp unavailable'}</time>
    </div>
    {report?.stale_sources?.length > 0 && <p className="journey-note">Cached inputs · {report.stale_sources.join(', ')}</p>}
    <div className="operations-grid">
      <div className="operations-outlook">
        <span className="journey-kicker">24-hour probability</span>
        <strong>{pct(report?.probability, 1)}</strong>
        <p>M-class or stronger {report?.level && '· ' + report.level.toLowerCase() + ' likelihood'}</p>
        {report?.valid_until && <p className="journey-note">Valid through {utc(report.valid_until)}</p>}
        {!report && now.error && <button className="journey-link" type="button" onClick={now.reload}>Retry forecast</button>}
        <Jump target="shap-explained">Inspect SHAP drivers</Jump>
        <Jump external target="#live">Open full live forecast</Jump>
      </div>
      <div className="operations-flux">
        <h3>GOES X-ray monitor</h3>
        <p className="journey-note">{flux.data?.t?.length ? (flux.error ? 'Last available plot · ' : 'Latest plotted measurement · ') + utc(flux.data.t.at(-1)) :
          flux.error ? 'Flux data unavailable.' : 'Loading NOAA observations…'}</p>
        {flux.data?.t?.length > 0 && <Suspense fallback={<p role="status">Loading chart…</p>}><Charts
          t={flux.data.t} xrsb={flux.data.xrsb} xrsa={flux.data.xrsa} flares={flareMarkers} height={270} /></Suspense>}
        {flux.error && <button className="journey-link" type="button" onClick={flux.reload}>Retry GOES feed</button>}
      </div>
    </div>
    <dl className="operations-benchmark">
      <div><dt>Held-out Brier score</dt><dd>{fmt(hs?.Brier)}</dd><Jump external target="#skill">Performance and calibration</Jump></div>
      <div><dt>Brier skill vs persistence</dt><dd>{pct(hs?.BSS_persistence, 1)}</dd><Jump external target="#skill">Historical test results</Jump></div>
      <div><dt>NOAA comparison · 2023–24</dt><dd>{fmt(refs?.['HelioSentry (22:00 cut-off)']?.Brier)} / {fmt(refs?.['NOAA SWPC']?.Brier)}</dd>
        <Jump external target="#noaa">Same-cutoff Brier scores</Jump></div>
    </dl>
  </div>
}
