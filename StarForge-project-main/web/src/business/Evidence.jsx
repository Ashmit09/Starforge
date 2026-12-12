import {Fragment} from 'react'
import {ArrowUpRight, Database, Sun} from 'lucide-react'
import {pct, utc} from '../api'
import {engineData, validProbability} from '../journey/engineData'
import {Source} from '../solar/Telemetry'
import {safeSource} from './dashboardData'

export function Time({value, dateOnly, seconds=false}) {
  if (!Number.isFinite(Date.parse(value))) return 'Unavailable'
  return <time title={value} dateTime={value}>{dateOnly ? value.slice(0,10)+' UTC' : seconds ? new Date(value).toISOString().slice(0,19).replace('T',' ')+' UTC' : utc(value)}</time>
}

export function Rows({rows}) {
  return <dl className="bd-rows">{rows.map(([label,value],i)=><Fragment key={i}>
    <dt>{label}</dt><dd>{value ?? 'Unavailable'}</dd>
  </Fragment>)}</dl>
}

export function List({items,empty}) {
  if (!items?.length) return empty ? <p className="bd-muted">{empty}</p> : null
  return <ul className="bd-list">{items.map((item,i)=><li key={i}>{item}</li>)}</ul>
}

export function LiveForecast({now,feed}) {
  const {forecast:f} = engineData({data:now.data})
  const state = !f ? now.error ? 'Temporarily unavailable' : now.data ? 'No forecast' : 'Loading'
    : feed==='expired' ? 'Expired' : now.error || feed!=='live' ? 'Last available' : 'Live'
  const source = f?.sources?.xrays
  return <section className="bd-panel bd-solar">
    <div className="bd-line"><h2><Sun/>Solar forecast</h2><span className="bd-badge" data-live={state==='Live'}>{state}</span></div>
    {f ? <>
      <div className="bd-reading">
        <strong title="Approximate percentage">{f.probability===0 || f.probability===1 ? pct(f.probability)
          : pct(f.probability,1)==='0.0%' ? '< 0.1%' : pct(f.probability,1)==='100.0%' ? '> 99.9%' : '≈ '+pct(f.probability,1)}</strong>
        <span>Chance of at least one M-class or stronger flare peak within {f.horizon_h} hours</span>
      </div>
      <p className="bd-raw">Model probability <b>{String(f.probability)}</b></p>
      <div className="bd-metrics">
        <div>Observed GOES class<b>{f.flux_class || 'Unavailable'}</b></div>
        <div>Issued<b><Time value={f.issued}/></b></div>
      </div>
      <details className="bd-details">
        <summary>Forecast details</summary>
        <ForecastFacts forecast={f}/>
        <Source meta={source && {...source,url:safeSource(source.url)}} label={source?.source || 'X-ray observations'}/>
        <a className="bi-link" href="#live">Live forecast <ArrowUpRight size={15}/></a>
      </details>
      {state!=='Live' && <p role="status">Check for a current forecast before assessing exposure. <button className="bi-link" onClick={now.reload}>Retry</button></p>}
    </> : <div className="bd-gap" role="status">
      <p>{now.error ? 'The forecast service is temporarily unavailable.' : now.data ? 'No complete prediction is available.' : 'Retrieving the latest prediction…'}</p>
      {(now.error || now.data) && <button className="bi-link" onClick={now.reload}>Retry forecast</button>}
    </div>}
  </section>
}

export function ForecastFacts({forecast:p}) {
  return <Rows rows={[
    ['Probability',validProbability(p.probability) ? String(p.probability) : 'Unavailable'],
    ['Forecast target','At least one M-class or stronger flare peak'],
    ['Horizon',p.horizon_h ? p.horizon_h+' hours' : null],
    ['Issued',<Time key="issued" value={p.issued}/>],['Valid until',<Time key="until" value={p.valid_until}/>],
    ['Predicted class',p.predicted_class || 'No exact class forecast'],
    ['Observed GOES class',p.flux_class],
    ['Model run',<code key="model">{p.model_run || 'Unavailable'}</code>],
    ['Forecast source',p.source || '/api/now'],
  ]}/>
}

function Citation({meta, name}) {
  if (!meta) return <p>{name} · Source information unavailable</p>
  const url = safeSource(meta.url)
  return <details className="bd-details">
    <summary>{name} · {meta.source} · {meta.status} at capture
      {meta.observed && <> · <Time value={meta.observed} dateOnly={meta.date_only}/></>}
    </summary>
    <Rows rows={[
      ['Source',url ? <a href={url} target="_blank" rel="noreferrer">{url} ↗</a> : meta.source],
      ['Observation',meta.date_only ? <Time value={meta.observed} dateOnly/> : meta.observed],
      ['Retrieved',meta.fetched_at],['Freshness deadline',meta.expires_at],
      ['Origin',meta.origin],['Satellite',meta.satellite],['Band',meta.band],['Units',meta.units],
    ].filter(([,value])=>value!=null)}/>
  </details>
}

export function Observations({context}) {
  const scales = context?.readings
  const notices = context?.geomagnetic_bulletins
  return <>
    <h3>NOAA observations at assessment</h3>
    {scales ? <div className="bd-metrics">
      {Object.entries({R:'Radio blackouts',S:'Radiation storms',G:'Geomagnetic storms'}).map(([k,label])=>
        <div key={k}>{label}<b>{scales[k]==null ? 'Unavailable' : k+scales[k]}</b></div>)}
    </div> : <p>NOAA scales were {context?.status || 'unavailable'}. No independent readings are available for this assessment.</p>}
    <Citation name="NOAA scales" meta={context?.meta}/>
    {notices && <>
      <h3>Geomagnetic bulletins</h3>
      <p>Feed {notices.status} at assessment. Check bulletin validity separately.</p>
      <List items={notices.items.map((b,i)=><span key={i}>#{i+1} · {b.product} · <Time value={b.issued}/> {b.title}</span>)} empty="No matching bulletins available in this snapshot."/>
      <Citation name="NOAA bulletins" meta={notices.meta}/>
    </>}
  </>
}

export function Evidence({assessment:a,report}) {
  const p = report?.solar_activity.forecast || a.prediction
  const refs = report?.evidence_and_sources
  const sources = Object.entries(p.sources || {})
  return <>
    <h3><Database/>Saved prediction</h3>
    <ForecastFacts forecast={p}/>
    <Rows rows={[
      ['Forecast reference',<code key="forecast">{a.prediction_reference}</code>],
      ['Assessment ID',<code key="assessment">{a.assessment_id}</code>],
      ['Assessed at',refs?.assessed_at || a.assessed_at],
      ['Profile revision',a.profile_revision],['Rules version',a.rules_version],
      ['Forecast generated',p.generated],['Region summary issued',p.srs_issued],
    ]}/>
    <h3>Forecast inputs</h3>
    {sources.length ? sources.map(([key,meta])=><Citation key={key} meta={meta} name={key}/>) : <p>No source metadata available.</p>}
    {p.recent_flares?.length>0 && <details className="bd-details">
      <summary>Observed flare peaks · {p.recent_flares.length}</summary>
      <List items={p.recent_flares.map((f,i)=><span key={i}>{f.cls} · <Time value={f.peak}/> · {f.flux} W/m²{f.satellite && ' · GOES-'+f.satellite}</span>)}/>
    </details>}
    {a.simulated ? <p>Demonstration only. No agency observations were used.</p> :
      <Observations context={report?.solar_activity.observations || a.scientific_context}/>}
    {refs && <>
      <h3>Report provenance</h3>
      <p>{refs.source_note}</p>
      <Rows rows={[
        ['Report ID',<code key="report">{report.report_id}</code>],['Generated at',report.report_generated_at],
        ['Organization ID',<code key="org">{report.organization_id}</code>],
        ['Assessment source',<code key="source">{refs.assessment_source}</code>],
        ['Summary references',refs.summary_references.join('\n')],
        ['Monitoring references',refs.monitoring_references.join('\n')],
        ['Precaution references',refs.precaution_references.join('\n')],
      ]}/>
    </>}
  </>
}

export function DemoForecast({prediction}) {
  return <section className="bd-panel bd-solar">
    <div className="bd-line"><h2><Sun/>Simulated forecast</h2><span className="bd-tag">Demo only</span></div>
    <div className="bd-reading">
      <strong>{prediction.probability}</strong>
      <span>Illustrative probability of an M-class or stronger flare peak within {prediction.horizon_h} hours</span>
    </div>
    <p className="bd-muted">Fictional input. No live observations or model runs.</p>
    <details className="bd-details"><summary>Scenario details</summary><ForecastFacts forecast={prediction}/></details>
  </section>
}
