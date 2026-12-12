import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {ArrowUpRight} from 'lucide-react'
import {fmt,fluxClass,pct,utc,useApi} from '../api'
import {Source,SourceGuide} from '../solar/Telemetry'
import {Monitor} from '../intelligence/Monitor'
import {Drivers,Forecast} from '../intelligence/Outlook'
import {Solar,Readouts,Regions} from '../intelligence/Solar'
import {Scales,Notices,Impacts} from '../intelligence/Conditions'
import {outlook,bulletin} from '../intelligence/forecastData'
import '../intelligence/live.css'

const ProbTimeline=lazy(()=>import('../components/charts').then(m=>({default:m.ProbTimeline})))

function visit(ref){
  ref.current?.focus({preventScroll:true})
  ref.current?.scrollIntoView({block:'start'})
}

export default function Live({now,mode,model,embedded=false,sharedFlux,sharedScales}) {
  const [hours,choose]=useState(24)
  const [clock,tick]=useState(Date.now)
  const [showHistory,expand]=useState(false)
  const drivers=useRef(null),notices=useRef(null)
  const alerts=useApi('/api/alerts',120000)
  const scales=useApi(sharedScales?null:'/api/scales',60000)
  const day=useApi(sharedFlux || hours===72?null:'/api/flux?hours=24',60000)
  const wider=useApi(hours===72?'/api/flux?hours=72':null,60000)
  const flux=hours===72?wider:sharedFlux||day
  const f=now.data
  const latest=alerts.data?.items?.[0]
  const view=outlook(now,model,mode,clock)
  useEffect(()=>{
    const update=()=>tick(Date.now())
    const id=setInterval(update,15000)
    document.addEventListener('visibilitychange',update)
    return ()=>{clearInterval(id); document.removeEventListener('visibilitychange',update)}
  },[])
  return <div className="lc">
    <header className="lc-line lc-header">
      {embedded?<a href="#live">Open live intelligence <ArrowUpRight size={16}/></a>:<h1>Live intelligence</h1>}
      <span>{view.forecast?.model_run && <>Run {view.forecast.model_run.slice(0,8)} · </>}Last forecast update · <time dateTime={f?.generated}>{utc(f?.generated)}</time></span>
    </header>
    <div className="lc-stage">
      <Forecast now={now} view={view} inspect={()=>visit(drivers)}/>
      <Solar now={now} embedded={embedded}/>
      <Scales scales={sharedScales||scales} alerts={alerts} open={()=>visit(notices)}
        latest={latest?bulletin(latest,clock):null}/>
    </div>
    <Readouts now={now}/>
    {view.state==='delayed' && <p className="lc-delay" role="status">
      {f?.stale_sources?.length?'Delayed or missing feeds · '+f.stale_sources.join(', '):'Forecast refresh or model context could not be verified.'} Check source times below.
    </p>}
    <div className="lc-pair">
      <Monitor flux={flux} hours={hours} setHours={choose} now={now}/>
      <Notices alerts={alerts} clock={clock} target={notices}/>
    </div>
    <div className="lc-pair">
      <Drivers view={view} target={drivers} embedded={embedded}/>
      <div>
        <Impacts/>
        <Regions now={now}/>
        <details>
          <summary>Forecast inputs and source times</summary>
          {Object.entries({xrays:'GOES X-rays',flares:'GOES flare reports',srs:'Solar Region Summary',regions:'Region outlook',probs:'NOAA daily probabilities'}).map(([key,label])=>
            <Source key={key} meta={f?.sources?.[key]} label={label} error={now.error}/>)}
          <Source label="NOAA observed scales" meta={(sharedScales||scales).data?.meta} error={(sharedScales||scales).error}/>
          <p>GOES X-rays set the model input cutoff. Daily outlooks and observed NOAA scales are separate context.</p>
          <SourceGuide/>
        </details>
      </div>
    </div>
    <Benchmark/>
    <details onToggle={ev=>expand(ev.currentTarget.open)}>
      <summary>Forecast details and 30-day history</summary>
      {showHistory && <History forecast={view.forecast}/>}
    </details>
  </div>
}

function Benchmark(){
  const skill=useApi('/api/skill')
  const compare=useApi('/api/compare')
  const hs=skill.data?.models?.HelioSentry
  const refs=compare.data?.summary
  return <section className="lc-benchmark">
    <div className="lc-line"><h3>Historical performance</h3><a href="#skill">Calibration &amp; results ↗</a></div>
    <p>Held-out model evaluation · {skill.data?.test_period?.map(t=>t.slice(0,10)).join(' to ')??(skill.error?'unavailable':'loading')} · Lower Brier scores are better.</p>
    <dl>
      <div><dt>Brier score</dt><dd>{fmt(hs?.Brier)}</dd></div>
      <div><dt>Skill vs. persistence</dt><dd>{pct(hs?.BSS_persistence,1)}</dd></div>
      <div><dt><a href="#noaa">Matched Brier · model / NOAA · 2023–24 ↗</a></dt>
        <dd>{fmt(refs?.['HelioSentry (22:00 cut-off)']?.Brier)} / {fmt(refs?.['NOAA SWPC']?.Brier)}</dd></div>
    </dl>
    {skill.error && <button onClick={skill.reload}>Retry model results</button>}
    {compare.error && <button onClick={compare.reload}>Retry NOAA comparison</button>}
  </section>
}

function History({forecast:f}) {
  const history=useApi('/api/history?days=30',300000)
  const archive=history.data?.archive
  const live=history.data?.live
  return <>
    {f && <dl className="ledger">
      <div><dt>24-hour peak X-ray intensity</dt><dd>{fluxClass(f.flux_max_24h)}</dd></div>
      <div><dt>Model threshold at issue</dt><dd>{pct(f.threshold,1)}</dd></div>
      <div><dt>Model alert at issue</dt><dd>{f.alert==null?'—':f.alert?'Triggered':'Below threshold'}</dd></div>
    </dl>}
    {history.error && <button onClick={history.reload}>History refresh failed · Retry</button>}
    {!archive && !history.error && <p>Loading history…</p>}
    <Suspense fallback={<p>Loading charts…</p>}>
      {live?.t?.length>0 && <>
        <h3>Logged forecasts</h3><p>Issued {utc(live.t[0])} – {utc(live.t.at(-1))}</p>
        <ProbTimeline t={live.t} p={live.p}/>
      </>}
      {archive?.t?.length>0 && <>
        <h3>Retrospective hourly evaluations</h3>
        <p>Last 30 days of the test archive · {utc(archive.t[0])} – {utc(archive.t.at(-1))} · {archive.flare_source}</p>
        <ProbTimeline t={archive.t} p={archive.p} baseline={archive.persistence} events={history.data.m_flares}/>
      </>}
    </Suspense>
  </>
}
