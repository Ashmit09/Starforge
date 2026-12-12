import {useState} from 'react'
import {ArrowUpRight,Plane,Satellite,Globe2,RadioTower} from 'lucide-react'
import {utc} from '../api'
import {Source} from '../solar/Telemetry'
import {status} from '../solar/telemetryData'
import {bulletin,scaleSteps} from './forecastData'

const alertsURL='https://www.swpc.noaa.gov/products/alerts-watches-and-warnings'
const scaleNames=[null,'Minor','Moderate','Strong','Severe','Extreme']
export function Scales({scales,latest,open,alerts}) {
  const d=scales.data
  return <aside className="lc-scales">
    <h3>Space weather</h3>
    <p>NOAA observed scales · {d?status(d.meta,scales.error):scales.error?'unavailable':'loading'}</p>
    {d && <time dateTime={d.observed}>{utc(d.observed)}</time>}
    <dl>{[['R','Radio blackouts'],['S','Radiation storms'],['G','Geomagnetic storms']].map(([key,name])=>{
      const n=scaleSteps(d?.[key])
      return <div key={key}><dt>{name}</dt>
        <dd><strong>{key}{n??'—'}</strong>
          <span aria-hidden="true">{[1,2,3,4,5].map(i=><i key={i} data-lit={n>=i}/>)}</span>
          {n==null?'Unavailable':n===0?'Below '+key+'1':scaleNames[n]}</dd>
      </div>
    })}</dl>
    {scales.error && <button onClick={scales.reload}>Retry scales</button>}
    <button className="lc-notice" onClick={open}>
      <span><RadioTower size={16}/> SWPC bulletins <ArrowUpRight size={16}/></span>
      {latest ? <>{latest.category} · {latest.headline}{latest.period==='Expired'?' · Expired':''}<small>{utc(latest.issued)} · {status(alerts.data.meta,alerts.error)} feed</small></>:
        alerts.data?'No recent notices':alerts.error?'Feed unavailable':'Checking notices…'}
    </button>
  </aside>
}

export function Notices({alerts,clock,target}) {
  const {data,error,reload}=alerts
  return <section ref={target} className="lc-notices" tabIndex={-1} aria-label="SWPC bulletin center">
    <h3>NOAA bulletins</h3>
    {data && <Source label="SWPC feed" meta={data.meta} error={error} date={false}/>}
    {error && <p role="status">Bulletin refresh failed. <button onClick={reload}>Retry</button></p>}
    {!data && !error && <p role="status">Fetching SWPC bulletins…</p>}
    {data?.items?.length===0 && <p>No notices in this feed.</p>}
    {data?.items?.map(item=>{
      const b=bulletin(item,clock)
      return <details key={b.issued+b.product}>
        <summary><span>{b.category} <em data-old={b.period==='Expired'}>{b.period}</em></span>
          <b>{b.headline}</b><time dateTime={b.issued}>Issued {utc(b.issued)}</time>
        </summary>
        {b.from && <p>Valid from {utc(b.from)}</p>}
        {b.until && <p>Valid until {utc(b.until)}</p>}
        {b.explanation && <p>{b.explanation}</p>}
        <details><summary>Original SWPC message · {b.product}</summary><pre>{b.message}</pre></details>
        <a href={alertsURL} target="_blank" rel="noreferrer">Check with NOAA ↗</a>
      </details>
    })}
    <p>Notices can be superseded before expiry. <a href={alertsURL} target="_blank" rel="noreferrer">Check active warnings ↗</a></p>
  </section>
}

const systems=[
  [Satellite,'Satellites','Energetic particles can upset spacecraft electronics. Disturbed ionospheric conditions can weaken communications and navigation signals. Check spacecraft telemetry and link quality.'],
  [Plane,'Aviation','Flare X-rays can interrupt HF radio on the sunlit side. Ionospheric storms can reduce GNSS accuracy. Significant particle events can increase radiation exposure on polar flights. Check aviation advisories.'],
  [Globe2,'Earth','Geomagnetic storms can bring auroras to lower latitudes and induce currents in power grids. Radio and navigation signals can also be disturbed. Check local grid and signal reports.'],
]
export function Impacts(){
  const [selected,pick]=useState(0)
  return <section className="lc-impacts">
    <div className="lc-line"><h3>Potential effects</h3><a href="#impact">Earth impact ↗</a></div>
    <p>Explanatory context only. A flare alone does not establish an impact.</p>
    <div role="group" aria-label="Potential effects">{systems.map(([Icon,label],i)=>
      <button key={label} aria-pressed={i===selected} onClick={()=>pick(i)}><Icon size={18}/>{label}</button>)}</div>
    <p aria-live="polite">{systems[selected][2]}</p>
    <a href="https://www.swpc.noaa.gov/noaa-scales-explanation" rel="noreferrer" target="_blank">NOAA scale definitions ↗</a>
  </section>
}
