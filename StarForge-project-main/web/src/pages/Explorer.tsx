import {useState} from 'react'
import Sun from '../solar/Sun'
import Observation from '../solar/Observation'
import {utc,pct} from '../api'
import {Source} from '../solar/Telemetry'
import {Status} from '../components/Readings'
export default function Explorer({now,mode}){
 const [view,setView]=useState('map'),[id,pick]=useState<number>(),[query,search]=useState(''),[date,choose]=useState(''),[channel,setChannel]=useState('171')
 const s=now.data,regions=s?.regions||[]
 const rows=regions.filter(r=>[r.region,r.location,r.mag,r.mcintosh].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
 const region=rows.find(r=>r.region===id)||rows[0]
 const [today]=useState(()=>new Date().toISOString().slice(0,10))
 const at=date.includes('T') ? date : date&&date!==today ? date+'T12:00:00Z' : null
 return <>
  <header className="page-heading"><div className="eyebrow">NASA SDO / NOAA regions</div><h1>Solar explorer</h1><p className="study-intro">Locate active regions and inspect the Sun across wavelengths.</p></header>
  <div className="tools">{[['map','Region map'],['render','3D Sun'],['sdo','SDO observations']].map(([key,label])=>
   <button key={key} aria-pressed={view===key} onClick={()=>{if(key==='sdo')setChannel('171');setView(key)}}>{label}</button>)}</div>
  {view==='sdo'?<div className="deck">
   <section className="pane"><h2>Observation archive</h2>
    <p>Browse SDO images alongside the forecast. The current model does not use these pixels.</p>
    <div className="tools"><input aria-label="Observation date" type="date" min="2011-01-01" max={today} value={date.slice(0,10)} onChange={e=>choose(e.target.value)}/>
     <button onClick={()=>choose('')}>Latest</button></div>
    <p className="mt-4">{at ? 'Requested time · '+utc(at) : 'Latest available observation · Checked every five minutes'}</p>
    <div className="tools"><button onClick={()=>choose('2024-05-14')}>May 2024 storm</button><button onClick={()=>choose('2025-11-11')}>November 2025 storm</button></div>
   </section>
   <section className="pane"><Observation key={channel} initial={channel} at={at}/></section>
  </div>:<>
   <Status now={now} mode={mode}/>
   <div className="deck explorer">
    <div className="observatory"><Sun locked={view==='map'} regions={view==='map'?rows:[]} selected={region?.region} onPick={pick}/></div>
    <section className="pane">
     {view==='render'?<><h2>Explore the surface</h2><p>Drag to rotate the Sun. Zoom to examine the plasma texture or pause the animation. This procedural illustration has no measured surface features. Use SDO observations to see the actual Sun.</p>
     <div className="tools"><button onClick={()=>setView('sdo')}>View satellite images →</button></div></>:<>
      <h2>Active regions</h2><Source label="NOAA report issued" meta={s?.sources?.srs} error={now.error}/>
      <div className="tools"><input type="search" placeholder="Region, class or location" aria-label="Filter regions" value={query} onChange={e=>search(e.target.value)}/></div>
      <div className="tools">{rows.map(r=><button key={r.region} aria-pressed={region===r} onClick={()=>pick(r.region)}>AR {r.region}</button>)}</div>
      {region?<><dl className="ledger">{[['Location',region.location],['Magnetic class',region.mag],['McIntosh class',region.mcintosh],['Area (millionths of hemisphere)',region.area],['Historical class rate',pct(region.p_m_mcintosh,1)],['NOAA M-class outlook',pct(region.noaa_m_prob)]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
       <Source label="NOAA regional forecast" meta={s?.sources?.regions} error={now.error}/>
       <p>Positions are projected onto an illustrative disk. The model combines regional properties across the Sun. Historical rates describe similar groups in 1996–2021.</p>
       <div className="tools"><button onClick={()=>{setChannel('hmi');choose(s?.srs_issued||'');setView('sdo')}}>Inspect HMI disk near report time →</button></div></>:<p className="mt-4">{query?'No matching regions.':s?.srs_issued?'No sunspot regions reported.':'Region report unavailable.'}</p>}
     </>}
    </section>
   </div>
  </>}
 </>
}
