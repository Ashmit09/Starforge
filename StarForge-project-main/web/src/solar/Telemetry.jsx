import { useMemo } from 'react'
import { fluxClass, utc, useApi } from '../api'
import { status, trace } from './telemetryData'
import './telemetry.css'

export function Source({ meta, error, label, date = true }) {
  const state = status(meta,error)
  return <span className="source-line" data-status={state}>
    {meta?.url ? <a href={meta.url} target="_blank" rel="noreferrer">{label} ↗</a> : label}
    {date && meta?.observed && <> · <time dateTime={meta.observed}>{meta.date_only ? meta.observed.slice(0,10)+' UTC' : utc(meta.observed)}</time></>}
    {' · '}{state}
    {meta?.fetched_at && <> · Updated <time dateTime={meta.fetched_at}>{utc(meta.fetched_at)}</time></>}
  </span>
}

export function ScaleNote({ scales }) {
  if (!scales.data) return <span role="status">{scales.error ? 'NOAA scales unavailable.' : 'Retrieving NOAA scales…'}</span>
  return <Source label="NOAA SWPC observed scales" meta={scales.data.meta} error={scales.error}/>
}

export function FlightConditions({scales}) {
  const d = scales.data
  return <a className="air-conditions" href="#impact">
    {d ? <>NOAA · Observed R{d.R} S{d.S} G{d.G} · {utc(d.observed)} · {status(d.meta,scales.error)} ↗</>
      : scales.error ? 'NOAA scales unavailable ↗' : 'Checking NOAA scales…'}
  </a>
}

export function Bulletins() {
  const { data, error, reload } = useApi('/api/alerts',120_000)
  return <section className="swpc-bulletins">
    <h2>Recent NOAA bulletins</h2>
    <p>Issue times are historical. A notice may have expired or been superseded. Check NOAA for active warnings.</p>
    {data ? <>
      <Source label="NOAA SWPC bulletin feed" meta={data.meta} error={error} date={false}/>
      {data.items.map(b => <details key={b.issued+b.product}>
        <summary><time dateTime={b.issued}>{utc(b.issued)}</time> {b.title}</summary>
        <pre>{b.message}</pre>
      </details>)}
      {!data.items.length && <p>No bulletins in this feed.</p>}
    </> : <p role="status">{error ? <>NOAA bulletins unavailable. <button onClick={reload}>Retry</button></> : 'Loading NOAA bulletins…'}</p>}
  </section>
}

// Use the measured timestamps for horizontal spacing and leave dropouts empty.
export function FluxTrace({flux}) {
  const {data,error} = flux
  const plot = useMemo(()=>trace(data),[data])
  if (!plot) return <p role="status">{error || data ? <>GOES observations unavailable. <button type="button" className="flare-link" onClick={flux.reload}>Retry</button></> : 'Loading GOES observations…'}</p>
  const {line,start,end,peak,last,low,high} = plot
  const sat = data.meta?.satellite
  return <figure className="xrs-trace">
    <div className="xrs-value"><strong>{last.value.toExponential(2)} W/m²</strong>
      <span>{fluxClass(last.value)} equivalent</span></div>
    <figcaption>Observed soft X-rays · 0.1–0.8 nm · 1 min averages</figcaption>
    <svg viewBox="-45 0 450 92" role="img" aria-label={'24-hour log flux history. Peak '+peak.value.toExponential(2)+' watts per square metre at '+utc(peak.time)}>
      {[low,high].map((n,i)=><g key={n}>
        <text x="-44" y={i ? 11 : 87}>1e{n}</text>
        <path d={i ? 'M0 7H400' : 'M0 83H400'} stroke="#fff3"/>
      </g>)}
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.4" vectorEffect="non-scaling-stroke"/>
      <circle cx={peak.x} cy={peak.y} r="3.2" fill="#fff3d0"/>
      <circle cx={last.x} cy={last.y} r="3" fill="currentColor"/>
    </svg>
    <div className="trace-times"><span>{utc(start).slice(5)}</span><span>{utc(end).slice(5)}</span></div>
    <p>24 h peak · {peak.value.toExponential(2)} W/m² at {utc(peak.time)}</p>
    <Source meta={data.meta} error={error} label={'NOAA SWPC · GOES'+(sat ? '-'+sat : '')} />
  </figure>
}

export function SourceGuide() {
  return <details className="source-guide">
    <summary>Sources and update times</summary>
    <p><a href="https://www.spaceweather.gov/products/goes-x-ray-flux">NOAA GOES XRS ↗</a> measures X-ray flux in W/m².
      The equivalent class describes intensity. A flare report identifies an event and its peak.</p>
    <p><a href="https://services.swpc.noaa.gov/text/srs.txt">USAF/NOAA region summary ↗</a> gives daily sunspot locations.
      The official daily outlook and HelioSentry’s rolling forecast have different time windows.</p>
    <p><a href="https://science.nasa.gov/mission/sdo/">NASA SDO ↗</a> imagery comes through Helioviewer.
      The image time is the observation time. Updates record retrieval. All times use UTC.</p>
    <p>HelioSentry flags cached fallback data as delayed. It also flags GOES measurements after 15 minutes, NOAA scales after 30 minutes and the latest SDO frame after an hour. Daily products follow their own reporting schedules.</p>
    <p><a href="#research">Historical data and references ↗</a> · Archived results and procedural scenes are separate from current measurements.</p>
  </details>
}
