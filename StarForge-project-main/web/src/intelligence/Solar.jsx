import {useState} from 'react'
import {Activity,Aperture,ScanLine,SunMedium} from 'lucide-react'
import {fluxClass,pct,utc} from '../api'
import Sun from '../solar/Sun'
import Observation from '../solar/Observation'
import {Source} from '../solar/Telemetry'
import {status} from '../solar/telemetryData'
import {Watchlist} from '../components/panels'

const views=[[SunMedium,'3D Sun'],[ScanLine,'Regions'],[Aperture,'NASA SDO']]
export function Solar({now,embedded}){
  const [view,setView]=useState(embedded?2:0)
  const [id,pick]=useState(null)
  const f=now.data
  const groups=f?.srs_issued?f.regions:null
  const region=groups?.find(r=>r.region===id)??groups?.[0]
  const mapped=groups?.filter(r=>Number.isFinite(r.lat) && Number.isFinite(r.lon) && Math.abs(r.lon)<=90)
  return <section className="lc-sun" aria-label="Solar observation viewer">
    <div className="lc-switch" role="group" aria-label="Solar view">
      {views.map(([Icon,label],i)=><button key={label} aria-pressed={i===view} onClick={()=>setView(i)}><Icon size={15}/>{label}</button>)}
    </div>
    {view===2?<Observation/>:<>
      <Sun locked={view===1} regions={view===1?mapped:undefined} selected={region?.region} onPick={pick}/>
      {view===1 && <div className="lc-location">{region?<select aria-label="Reported region" value={region.region} onChange={ev=>pick(+ev.target.value)}>
          {groups.map(r=><option value={r.region} key={r.region}>AR {r.region} · {r.location} · {r.mag}</option>)}
        </select>:groups?'No numbered regions':'NOAA region report unavailable'}
          {groups && <small>NOAA SRS · {utc(f.srs_issued)} · {status(f.sources?.srs,now.error)}</small>}
      </div>}
    </>}
  </section>
}

export function Readouts({now}){
  const f=now.data
  const peak=f?.recent_flares?.[0]
  const x=f?.flux_now
  const items=[
    [Activity,'GOES flux at issue',Number.isFinite(x) && x>0?x.toExponential(2):'—','W/m²',f?.flux_class??fluxClass(x),'xrays',f?.sources?.xrays?.observed],
    [SunMedium,'Last reported C+ flare',peak?.cls??'—','',peak?.satellite?'GOES-'+peak.satellite:'','flares',peak?.peak],
    [ScanLine,'Active regions',f?.srs_issued?f.regions?.length??'—':'—','','NOAA SRS','srs',f?.srs_issued],
    [Aperture,'NOAA daily M outlook',pct(f?.noaa?.m_today),'','M class','probs',f?.noaa?.date],
  ]
  const freshness=key=>{
    if(!now.data && !now.error)return 'loading'
    const state=status(f?.sources?.[key],now.error)
    return key==='flares' || key==='probs'?'feed '+state:state
  }
  return <dl className="lc-readouts">
    {items.map(([Icon,label,value,unit,detail,key,stamp])=><div key={key}>
      <dt><Icon size={16}/>{label}</dt>
      <dd>{value} <small>{unit} {key==='xrays'?detail!=='–'?'· '+detail+' equiv.':'':detail}</small></dd>
      <dd>{stamp ? key==='probs'?stamp.slice(0,10)+' UTC':utc(stamp):'—'} · {freshness(key)}</dd>
    </div>)}
  </dl>
}

export function Regions({now}){
  const f=now.data
  return <details>
    <summary>Active-region watchlist</summary>
    <Source label="USAF / NOAA Solar Region Summary" meta={f?.sources?.srs} error={now.error}/>
    <Source label="Regional M-class outlook" meta={f?.sources?.regions} error={now.error}/>
    <p>Area in millionths of a solar hemisphere. Class rates use historical groups from 1996–2021.</p>
    {f?.srs_issued && Array.isArray(f.regions)?<Watchlist regions={f.regions}/>:<p>Region report unavailable.</p>}
    <a href="#explorer">Open Solar Explorer ↗</a>
  </details>
}
