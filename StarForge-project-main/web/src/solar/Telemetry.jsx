import { useMemo, useState } from 'react'
import { ChevronDown, Clock3 } from 'lucide-react'
import { describeBulletin, feedState } from './bulletinData'
import { fluxClass, utc, useApi } from '../api'
import { status, trace } from './telemetryData'
import './telemetry.css'

export function Source({ meta, error, label, date = true, showStatus = true }) {
  const state = status(meta,error)
  return <span className="source-line" data-status={state}>
    {meta?.url ? <a href={meta.url} target="_blank" rel="noreferrer">{label} ↗</a> : label}
    {date && meta?.observed && <> · <time dateTime={meta.observed}>{meta.date_only ? meta.observed.slice(0,10)+' UTC' : utc(meta.observed)}</time></>}
    {showStatus && ' · '+state}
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

const filters = {all:'All', R:'Radio', S:'Radiation', G:'Geomagnetic', other:'Other'}

function BulletinCard({item}) {
  const {group,category,subject,kind,scale,what,why}=item
  return <li data-group={group}>
    <time dateTime={item.issued}>Issued {utc(item.issued)}</time>
    <article>
      <header>
        <span>{category}</span>
        {kind && <b>{kind}</b>}
        {scale && <b>{scale}</b>}
      </header>
      <h3>{subject}</h3>
      <dl>
        <div><dt>What happened?</dt><dd>{what}</dd></div>
        <div><dt>Why does it matter?</dt><dd>{why}</dd></div>
      </dl>
      <details>
        <summary>View Original Bulletin <ChevronDown size={16} aria-hidden="true"/></summary>
        <pre>{item.message}</pre>
      </details>
    </article>
  </li>
}

export function Bulletins({feed}={}) {
  return feed ? <NoticeList {...feed}/> : <LiveNotices/>
}

function LiveNotices() {
  const feed=useApi('/api/alerts',120_000)
  return <NoticeList {...feed}/>
}

function NoticeList({data,error,reload}) {
  const [filter,setFilter]=useState('all')
  const items=useMemo(()=>(data?.items || []).map(item=>({...item,...describeBulletin(item)}))
    .sort((a,b)=>Date.parse(b.issued)-Date.parse(a.issued)),[data])
  const visible=filter==='all' ? items : items.filter(item=>item.group===filter)
  const state=feedState(data?.meta,error)
  return <section className="swpc-bulletins">
    <h2>Recent NOAA bulletins</h2>
    <p>Times show when NOAA issued each notice. Earlier notices may have expired or been replaced.</p>
    {data ? <>
      <div className="bulletin-info" role="status">
        <span data-feed={state}>Feed · {state}</span>
        <strong>{items.length} {items.length===1?'bulletin':'bulletins'}</strong>
        {items.length>0 && <span><Clock3 size={14} aria-hidden="true"/>Latest issue <time dateTime={items[0].issued}>{utc(items[0].issued)}</time></span>}
        <Source label="NOAA SWPC bulletin feed" meta={data.meta} error={error} date={false} showStatus={false}/>
      </div>
      <div className="bulletin-filters" role="group" aria-label="Filter NOAA bulletins">
        {Object.entries(filters).map(([key,label])=><button key={key} type="button"
          aria-pressed={key===filter} onClick={()=>setFilter(key)}>{label}</button>)}
      </div>
      {visible.length ? <ol className="bulletin-list">
        {visible.map(item=><BulletinCard key={item.issued+item.product} item={item}/>)}
      </ol> : <p role="status">{items.length ? 'No bulletins in this category. Select All to see the other notices.' : 'No bulletins in this feed.'}</p>}
    </> : <p role="status">{error ? <>Feed unavailable. <button onClick={reload}>Retry</button></> : 'Loading NOAA bulletins…'}</p>}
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
