import {useEffect, useRef, useState} from 'react'
import {
  Activity, ArrowLeft, ArrowRight, Bell, Boxes, FlaskConical, History, Building2, ClipboardList, Database, FileText, Globe2,
  LayoutGrid, LockKeyhole, Pencil, Plus, RefreshCw, Telescope,
} from 'lucide-react'
import IndustryArt from './IndustryArt'
import {Chart,Scales} from './Conditions'
import NetworkGlobe from './NetworkGlobe'
import {IndustryIcon} from './Fields'
import {industries} from './profile'
import {assessmentFor} from './client'
import {profileDetails,profileGaps} from './dashboardData'
import {Evidence, ForecastFacts, List, LiveForecast, Rows, Time} from './Evidence'
import {Assets, Industry, Relevance} from './Findings'
import Exposure, {SiteMap} from './Exposure'
import Report from './Report'
import ActivityLog from './Activity'
import './dashboard.css'
import './activity.css'
import './orbit.css'
import {DemoAssessment, DemoAssets, DemoOverview, DemoReport} from './DemoBrief'

const pages = [
  ['Overview',LayoutGrid],['Assessment',ClipboardList],['Exposure',Globe2],
  ['Assets',Boxes],['AI report',FileText],['Evidence',Database],['History',History],['Alerts',Bell],
]

export function Welcome({now,feed,create,explore,back}) {
  return <div className="bd bd-start">
    <NetworkGlobe chapters={<>
      <section className="bo-observe">
        <p className="bi-kicker">Space weather / Conditions</p>
        <LiveForecast now={now} feed={feed}/>
        <Scales/>
        <Chart/>
      </section>
      <section className="bo-destinations">
        <p className="bi-kicker">Industry simulations</p>
        <h2>Explore your sector</h2>
        <p>Compare two forecasts for a fictional organization.</p>
        <div className="db-choices">
          {Object.entries(industries).map(([key,{title}])=>
            <button key={key} onClick={()=>explore(key)}>
              <IndustryIcon industry={key} size={22}/>{title}<ArrowRight size={19}/>
            </button>)}
        </div>
      </section>
    </>}>
      {back ? <button className="bi-link" onClick={back}><ArrowLeft/>Return to dashboard</button>
        : <p className="bi-kicker">Space weather operations</p>}
      <h1>Business <span>Intelligence</span></h1>
      <p>Track solar activity, explore site daylight and see which systems your team should monitor.</p>
      <div className="bd-actions">
        <button className="bi-primary" onClick={create}><Plus size={18}/>Create organization</button>
        <button className="bd-button" onClick={()=>explore()}><FlaskConical size={16}/>Explore demos</button>
      </div>
      <div className="bi-privacy"><LockKeyhole size={15}/>Use this browser to return to your profile.</div>
    </NetworkGlobe>

  </div>
}

function Organization({record,view,edit}) {
  const p=record.profile
  const gaps=profileGaps(p)
  return <section className="bd-panel">
    <div className="bd-line">
      <h2><Building2/>Organization profile</h2>
      <button className="bi-link" onClick={view}>Profile details <ArrowRight size={15}/></button>
    </div>
    <p className="bd-muted">{gaps.length ? 'Required fields saved · Incomplete details for '+gaps.join(', ') : 'Required fields saved · Sites, industry details and assets supplied'}</p>
    <Rows rows={profileDetails(p).filter(([,v])=>v)}/>
    <div className="bd-line bd-bottom"><span>Revision {record.revision} · <Time value={record.updated_at}/></span>
      <button className="bi-link" onClick={edit}><Pencil size={14}/>Edit profile</button>
    </div>
  </section>
}

function Lookup({busy,open}) {
  return <details className="bd-details">
    <summary>Open a saved assessment by ID</summary>
    <form className="bd-lookup" onSubmit={e=>{
      e.preventDefault()
      open({id:e.currentTarget.elements.saved.value.toLowerCase()})
    }}>
      <input name="saved" aria-label="Assessment ID" placeholder="Assessment ID from Evidence" required
        pattern="[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}" title="Enter the full assessment UUID"/>
      <button className="bd-button" disabled={busy}>Open</button>
    </form>
  </details>
}

function Snapshot({a,record,live,historical,latest,busy,demo}) {
  const old = a.profile_revision!==record.revision
  const [clock,setClock] = useState(Date.now)
  useEffect(()=>{
    const id = setInterval(()=>setClock(Date.now()),30000)
    return ()=>clearInterval(id)
  },[])
  const expired = Date.parse(a.prediction.valid_until)<=clock
  const different = Number.isFinite(live?.probability) && (Date.parse(live.issued)!==Date.parse(a.prediction.issued) ||
    live.probability!==a.prediction.probability || live.model_run!==a.prediction.model_run)
  return <div className="bd-snapshot">
    <div className="bd-line">
      <span>{demo ? 'Assessed' : historical ? 'Opened by ID' : 'Latest saved assessment'} · <Time value={a.assessed_at}/>{!demo && <> · Profile v{a.profile_revision}</>}</span>
      {historical && <button disabled={busy} className="bi-link" onClick={latest}>Return to latest</button>}
    </div>
    {old && <p role="status">This assessment uses an earlier profile for {a.business_context.display_name} ({industries[a.business_context.industry].title}). Refresh to assess revision {record.revision}.</p>}
    {!demo && (expired || different) && <p>{expired ? 'The saved forecast window has closed.' : 'The live forecast differs from this assessment.'} Refresh the assessment for a new snapshot.</p>}
  </div>
}

function Assessment({a,go}) {
  const b=a.business_assessment
  return <>
    <section className="bd-panel">
      <div className="bd-line"><h2><ClipboardList/>Deterministic assessment</h2>
        <button className="bi-link" onClick={()=>go('AI report')}>{a.simulated?'Open demo report':'Open AI report'} <ArrowRight size={16}/></button>
      </div>
      <details className="bd-details">
        <summary>Saved forecast · Probability {String(a.prediction.probability)} · {a.prediction.horizon_h} h</summary>
        <ForecastFacts forecast={a.prediction}/>
      </details>
      <Industry assessment={a}/>
    </section>
    <div className="bd-grid">
      <section className="bd-panel"><h2>Monitoring priorities</h2><List items={b.monitoring}/>
        <h3>Precautionary considerations</h3><List items={b.preventive_considerations}/>
      </section>
      <section className="bd-panel"><h2>Limitations</h2><List items={[...a.limitations,...b.limitations]}/>
        <h3>Missing information</h3><List items={b.missing_information} empty="No additional gaps listed."/>
      </section>
    </div>
  </>
}

export default function Dashboard({now,feed,record,organizations,select,create,edit,view,explore,demo}) {
  const [page,setPage] = useState('Overview')
  const [cities,showCities] = useState(false)
  const [a,setAssessment] = useState(demo?.records[0].assessment || null)
  const [historical,setHistorical] = useState(false)
  const [pending,setPending] = useState(demo?'':'Loading assessment…')
  const [failure,setFailure] = useState(null)
  const [request,setRequest] = useState({})
  const heading = useRef(null)
  const org=record.organization_id
  const p=record.profile
  const busy=!!pending
  useEffect(()=>{
    if (demo) return
    const controller=new AbortController()
    assessmentFor(org,{...request,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(45000)])}).then(result=>{
      if (controller.signal.aborted) return
      setAssessment(result)
      setHistorical(!!request.id)
      setPending('')
    }).catch(error=>{
      if (controller.signal.aborted) return
      setFailure(error)
      setPending('')
    })
    return ()=>controller.abort()
  },[org,request,demo])

  function go(next) {
    setPage(next)
    heading.current?.focus({preventScroll:true})
    window.scrollTo(0,0)
  }
  function open(options) {
    const destination=options.id ? options.report?'AI report':'Assessment' : 'Overview'
    if (demo) {
      const entry=options.id ? demo.records.find(r=>r.assessment.assessment_id===options.id) : demo.records[0]
      setAssessment(entry.assessment)
      setHistorical(!!options.id)
      go(destination)
      return
    }
    setFailure(null)
    setPending(options.generate ? 'Generating assessment…' : 'Loading assessment…')
    setRequest(options)
    go(destination)
  }
  const latest=()=>open({})
  const generate=!demo && <button className="bi-primary" onClick={()=>open({generate:true})} disabled={busy}>
    {a ? <RefreshCw size={16}/> : <Activity size={17}/>}{a ? 'Refresh assessment' : 'Generate assessment'}
  </button>
  const snapshot=a && <Snapshot demo={demo} a={a} record={record} live={now?.data} historical={historical} latest={latest} busy={busy}/>
  const example=demo?.records.find(r=>r.assessment.assessment_id===a?.assessment_id)?.report
  const industry=a?.business_context.industry ?? p.industry
  const assessmentPanel=<section className="bd-panel bd-summary" data-industry={industry}>
    <IndustryArt industry={industry}/>
    <h2><Activity/>Business impact</h2>
    {a ? <>
      {snapshot}
      <Relevance decision={a.business_assessment.relevance}/>
      <div className="bd-actions">{generate}<button className="bi-link" onClick={()=>go('Assessment')}>View assessment <ArrowRight size={15}/></button></div>
    </> : !busy && !failure && <>
      <h3>No assessment yet</h3>
      <p>Run the industry rules against the current forecast and your saved profile. Missing information will be listed as evidence gaps.</p>
      <div className="bd-actions">{generate}</div>
    </>}
    {!demo && (!busy || a) && <Lookup busy={busy} open={open}/>}
  </section>

  if(cities) return <Welcome now={now} feed={feed} create={create} explore={explore} back={()=>{
    showCities(false)
    window.scrollTo(0,0)
  }}/>
  return <div className={demo?'bd db-demo':'bd'}>
    <header className="bd-head">
      <div>
        {!demo && <div className="bi-kicker">Business intelligence</div>}
        <h1 ref={heading} tabIndex={-1}>{p.display_name}</h1>
        <p><IndustryIcon size={17} industry={p.industry}/>{industries[p.industry].title}</p>
        {!demo && <button className="bi-link bo-cities" onClick={()=>{showCities(true);window.scrollTo(0,0)}}>
          <Globe2 size={15}/>City explorer <ArrowRight size={14}/>
        </button>}
      </div>
      <div className="bd-actions">
        {demo && page!=='History' && snapshot}
        {organizations.length>1 && <select aria-label="Select organization" className="bi-switch" value={org} onChange={e=>select(e.target.value)}>
          {organizations.map(item=><option key={item.organization_id} value={item.organization_id}>{item.display_name}</option>)}
        </select>}
        <button className="bd-button" onClick={view}><Building2 size={16}/>View profile</button>
        {!demo && <>
          <button className="bd-button" onClick={create}><Plus size={16}/>New organization</button>
          <button className="bi-link" onClick={()=>explore()}><FlaskConical size={16}/>Explore demos</button>
        </>}
      </div>
    </header>
    <nav className="bd-nav" aria-label="Business intelligence">
      {pages.filter(([label])=>!demo || label!=='Alerts').map(([label,Icon])=><button key={label} onClick={()=>setPage(label)} aria-current={page===label ? 'page' : undefined}>
        <Icon size={16}/>{demo && label==='AI report' ? 'Demo report' : label}
      </button>)}
    </nav>
    {pending && <p className="bd-note" role="status">{pending}{a && !request.id && ' Showing the saved result until this finishes.'}</p>}
    {failure && <div className="bi-failure" role="alert">
      {request.generate ? 'Assessment generation failed. ' : 'Assessment unavailable. '}{failure.message}
      {a && ' The previously opened assessment remains available in Overview.'}
      <div className="bd-actions">
        <button className="bi-link" onClick={latest}>Check latest assessment</button>
        <button className="bi-link" onClick={()=>select(org)}>Reload profiles</button>
      </div>
    </div>}
    {request.id && (busy || failure) && ['Assessment','AI report'].includes(page)
      ? failure && <button className="bi-link" onClick={()=>go('History')}>Return to history</button> :
      page==='History' || page==='Alerts' ?
      <ActivityLog key={page} org={org} demo={demo} open={open} kind={page==='History'?'assessments':'alerts'}/> :
      page==='Overview' && !demo ? <div className="bd-grid bo-workspace">
      <Scales/>
      <LiveForecast now={now} feed={feed}/>
      {assessmentPanel}
      {a && <NetworkGlobe key={a.assessment_id} assessment={a}/>}
      {a && <section className="bd-panel">
        <div className="bd-line"><h2><Globe2/>Physical exposure</h2>
          <button className="bi-link" onClick={()=>go('Exposure')}>Site details <ArrowRight size={15}/></button>
        </div>
        <p className="bd-muted">Saved forecast · <Time value={a.prediction.issued}/> · Profile v{a.profile_revision}</p>
        <SiteMap key={a.assessment_id} profile={a.business_context} exposure={a.physical_exposure}/>
        <p>{a.physical_exposure.finding}</p>
      </section>}
      {a && <section className="bd-panel">
        <h2><Telescope/>Monitoring priorities</h2>
        <List items={a.business_assessment.monitoring.slice(0,4)}/>
        <button className="bi-link" onClick={()=>go('Assessment')}>All checks and limitations <ArrowRight size={15}/></button>
        <div className="bd-bottom bd-line">
          <h3><FileText/>Intelligence report</h3>
          <button className="bd-button" onClick={()=>go('AI report')}>Open report <ArrowRight size={15}/></button>
        </div>
      </section>}
      <Chart/>
      <Organization record={record} view={view} edit={edit}/>
      {a && <section className="bd-panel bo-wide">
        <div className="bd-line"><h2><Boxes/>Industry findings</h2>
          <button className="bi-link" onClick={()=>go('Assets')}>Assets <ArrowRight size={15}/></button>
        </div>
        <List items={a.business_assessment.potential_impacts} empty="No conditional impacts identified in this snapshot. Evidence may be incomplete."/>
        <h3>Limitations</h3><List items={a.limitations.slice(0,3)}/>
      </section>}
    </div> : !a ? assessmentPanel : <div className="bd-stack" key={a.assessment_id}>
      {!demo && <div className="bd-line">{snapshot}{generate}</div>}
      {page==='Overview' && <DemoOverview a={a} go={go}/>}
      {page==='Assessment' && (demo
        ? <DemoAssessment a={a}><Assessment a={a} go={go}/></DemoAssessment>
        : <Assessment a={a} go={go}/>)}
      {page==='Exposure' && <NetworkGlobe assessment={a}/>}
      {page==='Exposure' && <section className="bd-panel"><h2><Globe2/>Physical exposure</h2><Exposure assessment={a}/></section>}
      {page==='Assets' && (demo ? <DemoAssets a={a}/> :
        <section className="bd-panel"><h2><Boxes/>Assets and dependencies</h2><Assets assessment={a}/></section>)}
      {page==='Evidence' && <section className="bd-panel"><h2>Evidence and sources</h2><Evidence assessment={a}/>
        {!demo && <Lookup busy={busy} open={open}/>}</section>}
      {page==='AI report' && (demo
        ? <DemoReport report={example} go={go}><Report assessment={a} example={example}/></DemoReport>
        : <Report assessment={a}/>)}
    </div>}
  </div>
}
