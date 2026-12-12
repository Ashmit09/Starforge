import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight } from 'lucide-react'
import { utc } from '../api'
import { briefingMarkup, updateBriefing } from '../briefing'
import { Status } from '../components/Readings'
import ImpactEarth from './ImpactEarth'
import { industries } from '../business/profile'
import { levels } from '../business/dashboardData'
import { assessmentFor, loadProfiles, selectedOrganization } from '../business/client'
import IndustryArt from '../business/IndustryArt'

const sectors = {
  telecommunications: [
    'Long-range radio links can fade when flare X-rays increase absorption on sunlit paths.',
    'Check NOAA radio blackout levels and signal reports from remote sites.',
  ],
  aviation: [
    'Polar crews may lose HF radio contact. Changes in the upper atmosphere can reduce satellite navigation accuracy.',
    'Review route advisories and particle readings before assessing radiation risk.',
  ],
  satellite_operations: [
    'Energetic particles can upset onboard electronics. A geomagnetic storm can increase drag in low orbit.',
    'Compare proton measurements and magnetic activity with spacecraft telemetry.',
  ],
  power_infrastructure: [
    'Rapid magnetic changes can drive currents along transmission lines and heat transformers.',
    'Compare geomagnetic alerts with local field changes and grid readings.',
  ],
}

function SavedAssessment() {
  const [saved,setSaved]=useState(null)
  useEffect(()=>{
    const id=selectedOrganization()
    if (!id) return
    const request=new AbortController()
    const signal=AbortSignal.any([request.signal,AbortSignal.timeout(15000)])
    async function read() {
      const {record}=await loadProfiles(id,signal)
      if (record?.organization_id!==id) return
      const result=await assessmentFor(id,{signal})
      if (result && !signal.aborted) setSaved(result)
    }
    read().catch(()=>{if(!request.signal.aborted)setSaved('unavailable')})
    return ()=>request.abort()
  },[])
  if (!saved) return null
  if (saved==='unavailable') return <p role="status">Saved assessment unavailable.</p>
  const {relevance}=saved.business_assessment
  return <div className="ops-snapshot">
    <span>Saved assessment · {industries[saved.business_context.industry].title} · Profile v{saved.profile_revision} · {utc(saved.assessed_at)}</span>
    <p><strong>{levels[relevance.level]}</strong> · {relevance.reason}</p>
  </div>
}

const chapters = {sector:'Industry', outlook:'Forecast', dependencies:'Dependencies', plan:'Action plan'}

function BusinessImpact({industry,select}) {
  const [effect,monitor]=sectors[industry]
  return <div className="orbit-copy">
    <div className="orbit-picker" role="group" aria-label="Industry">
      {Object.keys(sectors).map((id,i)=>
        <button key={id} aria-pressed={industry===id} onClick={()=>select(id)}>
          {['Telecom','Aviation','Satellites','Power'][i]}
        </button>)}
    </div>
    <div className="orbit-beat" key={industry}>
      <h1>{industries[industry].title}</h1>
      <p>{effect}</p>
      <div className="ops-watch"><b>What to monitor</b>{monitor}</div>
    </div>
    <small>Possible effects only · Confirm local conditions with operators.</small>
  </div>
}

// Keep the shared forecast explanation, checklist and offline replay markup in sync.
export default function Operations({now,mode,readings,observed}) {
  const [chapter,show]=useState('sector')
  const [industry,select]=useState('telecommunications')
  const [host,setHost]=useState(null)
  const attach=useCallback(node=>{
    if (node && !node.firstChild) node.innerHTML=briefingMarkup({interactive:true}).replace('/*SUN*/','')
    setHost(node)
  },[])
  const forecast=now.data
  useLayoutEffect(()=>{
    if (!host || !forecast) return
    updateBriefing(host,{
      p:forecast.probability, issued:forecast.issued, mode, alert:forecast.alert,
      drivers:forecast.drivers.map(d=>[d.direction,d.text]),
    })
  },[host,forecast,mode])
  const current=readings.every(r=>r.current)
  const active=forecast ? chapter : 'sector'
  return <div className="earth-operations">
    <Status now={now} mode={mode}/>
    <section className="earth-hero orbit-story ops-stage" data-chapter={active}>
      <ImpactEarth/>
      <div className="ops-content">
        <p className="hero-caption">Operations briefing</p>
        {active==='sector' && <BusinessImpact industry={industry} select={select}/>}
        {forecast && <div ref={attach} className="impact" hidden={active==='sector'}/>}
        {host && forecast && createPortal(<>
          <div>{readings.map(({key,title,code})=><span key={key}>{title} <b>{code}</b></span>)}</div>
          {observed.data ? <a href={observed.data.meta.url} target="_blank" rel="noreferrer">
            NOAA SWPC · {current?'Observed':'Last reported · updates delayed'} {utc(observed.data.observed)} ↗
          </a> : observed.error?'NOAA observations unavailable':'Loading NOAA observations…'}
        </>,host.querySelector('.brief-observed'))}
        {forecast && <div className="ops-chapters" role="group" aria-label="Briefing sections">
          {Object.entries(chapters).map(([id,label])=>
            <button key={id} aria-pressed={active===id} onClick={()=>show(id)}>{label}</button>)}
        </div>}
      </div>
      {active==='sector' && <div className="orbit-emblem" key={industry}>
        <IndustryArt industry={industry}/>
      </div>}
    </section>
    <details className="orbit-archive">
      <summary>Organization assessment</summary>
      <SavedAssessment/>
      <a className="earth-reference" href="#business">Business intelligence <ArrowUpRight size={16}/></a>
    </details>
  </div>
}
