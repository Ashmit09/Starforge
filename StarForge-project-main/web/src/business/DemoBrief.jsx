import {useState} from 'react'
import ImpactEarth from '../pages/ImpactEarth'
import '../pages/impact.css'
import {ArrowRight, CircleHelp, Globe2} from 'lucide-react'
import {pct} from '../api'
import {assetsFor, levels} from './dashboardData'
import {industries, orbits} from './profile'
import {DemoForecast, ForecastFacts, Time} from './Evidence'
import IndustryArt from './IndustryArt'
import './demoBrief.css'

// Keep the assessment's order. Several spacecraft can share one finding.
function highlights(business) {
  return business.findings.filter((f,i,all)=>all.findIndex(other=>other.topic===f.topic)===i).slice(0,3)
}

function Steps({items}) {
  return <ol className="db-steps">
    {items.slice(0,3).map(item=><li key={item}>{item}</li>)}
  </ol>
}

function headline({relevance:{basis,level,reason},routes,findings}) {
  if (basis==='hf_daylight' && level==='limited_relevance') {
    if (routes?.length && routes.every(r=>r.window_overlap==='outside')) return 'The listed flights fall outside this forecast. In-flight conditions remain unknown.'
    const radio=findings.find(f=>f.topic==='hf_radio')
    if (radio?.evidence.site_indices.length && !radio.evidence.sunlit_site_indices.length)
      return 'The sites had no daylight samples. Parts of the radio path may still be sunlit.'
  }
  if (level==='insufficient_information') {
    if (basis==='observed_radiation') return 'Spacecraft exposure is unknown without radiation measurements.'
    if (basis==='observed_geomagnetic') return 'Grid effects are unknown without geomagnetic and local grid data.'
  }
  if (basis==='hf_daylight' && level==='potential_relevance') return 'HF radio could weaken if a flare occurs while the signal path is sunlit.'
  return reason
}

export function DemoStage({industry,children}) {
  return <section className="earth-hero orbit-story db-stage">
    <ImpactEarth/>
    <div className="db-copy">{children}</div>
    <div className="orbit-emblem" key={industry}><IndustryArt industry={industry}/></div>
  </section>
}

const questions = {
  telecommunications:'Could radio links fade?',
  aviation:'Could flights lose contact?',
  satellite_operations:'Are spacecraft exposed?',
  power_infrastructure:'Could the grid be affected?',
}

export function DemoOverview({a,go}) {
  const {business_assessment:b,business_context:p,prediction}=a
  return <>
    <DemoStage industry={p.industry}>
      <p className="bi-kicker">Business impact · {levels[b.relevance.level]}</p>
      <h2>{questions[p.industry]}</h2>
      <p>{headline(b)}</p>
      <div className="db-signal">
        <strong title={String(prediction.probability)}>{pct(prediction.probability)}</strong>
        <div>Chance of at least one M-class or stronger flare peaking within {prediction.horizon_h} hours
          <small>Simulated · <Time value={prediction.issued}/> · Solar activity only</small>
        </div>
      </div>
      <div className="bd-actions">
        <button className="bi-primary" onClick={()=>go('Assessment')}>View assessment <ArrowRight size={16}/></button>
        <button className="bi-link" onClick={()=>go('Exposure')}><Globe2 size={16}/>Explore sites</button>
      </div>
    </DemoStage>
    <details className="db-full">
      <summary>Scenario details and physical exposure</summary>
      <p>{a.physical_exposure.finding}</p>
      <ForecastFacts forecast={prediction}/>
    </details>
  </>
}

// Describe the business question left open by each gap in the simulated findings.
const gaps = {
  gnss_timing:'Receiver data is needed to verify network timing.',
  gnss_navigation:'Navigation accuracy needs local receiver checks.',
  satellite_backhaul:'Satellite backhaul availability is unverified.',
  flight_radiation:'Crew radiation exposure remains unknown.',
  spacecraft_electronics:'The available data cannot confirm electronics damage.',
  spacecraft_communications:'Link logs are needed to verify communications.',
  grid_induction:'Local current measurements are missing, so transformer exposure is unknown.',
  grid_dependencies:'Intertie availability needs operator confirmation.',
}

function impact(f) {
  if (f.implication) return f.implication
  if (f.level==='insufficient_information') return gaps[f.topic] || f.reason
  if (f.topic==='hf_radio') return 'HF radio coverage remains unverified.'
  return f.reason
}

function assessmentDetail(f) {
  if (f.level!=='insufficient_information') return f.implication || f.reason
  if (f.topic==='spacecraft_electronics') return 'The simulation has no NOAA solar radiation storm reading.'
  if (f.topic==='grid_induction') return 'The simulation has no NOAA geomagnetic reading.'
  if (f.topic==='gnss_timing' || f.topic==='gnss_navigation') return 'Local ionospheric and receiver readings are missing.'
  if (f.topic==='satellite_backhaul') return 'No link measurements confirm an interruption.'
  if (f.topic==='flight_radiation') return 'Exposure requires route data and particle measurements.'
  return f.reason
}

const labels = {
  hf_radio:'HF radio', gnss_timing:'Timing', satellite_backhaul:'Satellite links',
  gnss_navigation:'Navigation', flight_radiation:'Crew exposure',
  spacecraft_electronics:'Electronics', spacecraft_communications:'Ground links',
  grid_induction:'Grid equipment', grid_dependencies:'Interconnections',
}

export function DemoAssessment({a,children}) {
  const b=a.business_assessment
  const findings=highlights(b)
  const [index,select]=useState(0)
  const finding=findings[index]
  return <>
    <DemoStage industry={a.business_context.industry}>
      <p className="bi-kicker">Assessment · {levels[finding?.level || b.relevance.level]}</p>
      <div className="orbit-picker" role="group" aria-label="Business impacts">
        {findings.map((f,i)=><button key={f.topic} aria-pressed={index===i} onClick={()=>select(i)}>
          {labels[f.topic] || f.dependency}
        </button>)}
      </div>
      {finding ? <div className="orbit-beat db-focus" key={finding.topic} aria-live="polite">
        <h2>{finding.dependency}</h2>
        <p>{finding.topic==='hf_radio' ? headline(b) : assessmentDetail(finding)}</p>
        <div className="ops-watch">
          <b>What to monitor</b>
          {finding.monitoring[0] || 'No monitoring priority listed for this dependency in this forecast window.'}
        </div>
        <small>{finding.limitations[0] || b.limitations[0]}</small>
      </div> : <p>{headline(b)}</p>}
    </DemoStage>
    <details className="db-full">
      <summary>Full assessment, evidence gaps and limitations</summary>
      {children}
    </details>
  </>
}

export function DemoAssets({a}) {
  const p=a.business_context
  const assets=assetsFor(p,a.business_assessment)
  const linked=assets.filter(item=>item.findings.length)
  return <section className="db-brief db-assets">
    <h2>Assets in review</h2>
    {!linked.length && <p>No asset-specific evidence is available for this assessment.</p>}
    {linked.map(({asset,findings,review})=>{
      const finding=findings[0]
      return <div className="db-asset" key={asset.asset_id}>
        <div>
          <h3>{asset.name}</h3>
          <small>{[industries[p.industry].asset,orbits[asset.orbit_category]].filter(Boolean).join(' · ')}</small>
        </div>
        <div>
          <strong>{finding.dependency}</strong>
          <p>{review?.missing_fields?.length ? 'Missing profile data · '+review.missing_fields.map(key=>key.replaceAll('_',' ')).join(', ') :
            review?.consideration?.split(/(?<=\.) /)[0] || impact(finding)}</p>
        </div>
        <span><CircleHelp size={16}/>{levels[finding.level]}</span>
      </div>
    })}
    {assets.length>linked.length && <p>Other profile assets have no linked findings. Their exposure is unknown.</p>}
  </section>
}

function summary({relevance:{level,basis,reason},routes}) {
  if (basis==='hf_daylight') {
    if (level==='potential_relevance') return 'Site samples include daylight. The forecast gives no flare time.'
    if (level==='limited_relevance') return routes.length && routes.every(route=>route.window_overlap==='outside')
      ? 'The listed flights fall outside this forecast. HF coverage remains unknown.'
      : reason
  }
  if (level==='insufficient_information') {
    if (basis==='observed_radiation') return 'Spacecraft exposure is unknown. A flare forecast alone cannot establish radiation dose.'
    if (basis==='observed_geomagnetic') return 'Local grid effects are unknown. A flare forecast alone cannot establish a geomagnetic storm.'
  }
  return reason
}

export function DemoReport({report:r,go,children}) {
  if (!r) return <p className="bd-note">No demo report is available for this assessment.</p>
  const b=r.industry_implications
  const actions=[...r.monitoring_actions.slice(0,2),...r.precautionary_considerations.slice(0,1),...r.monitoring_actions.slice(2)]
  return <>
    <article className="db-brief db-report">
      <header className="db-hero">
        <h3>Executive summary</h3>
        <h2>Operations briefing</h2>
        <p>{summary(b)}</p>
        <img src="/earth-poster.webp" alt=""/>
      </header>
      <div className="db-columns">
        <DemoForecast brief prediction={r.solar_activity.forecast}/>
        <section>
          <h3>Business impact</h3>
          {highlights(b).map(f=><p key={f.topic}>{impact(f)}</p>)}
        </section>
        <section>
          <h3>Recommended actions</h3>
          <Steps items={actions.map(item=>item.split(/(?<=\.) /)[0])}/>
        </section>
      </div>
      <footer className="db-limit">
        <h3>Important limitations</h3>
        <p>{b.findings[0]?.limitations[0]} The probability describes solar activity alone.</p>
        <div className="bd-line">
          <small>Simulated report · <Time value={r.report_generated_at}/> · No live observations</small>
          <button className="bi-link" onClick={()=>go('Evidence')}>View sources <ArrowRight size={15}/></button>
        </div>
      </footer>
    </article>
    <details className="db-full">
      <summary>Full report and references</summary>
      {children}
    </details>
  </>
}
