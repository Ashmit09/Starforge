import {useEffect,useState} from 'react'
import {ArrowLeft,ArrowRight,FlaskConical,RotateCcw} from 'lucide-react'
import {industries} from './profile'
import IndustryArt from './IndustryArt'
import {loadDemo} from './client'
import Dashboard from './Dashboard'
import ProfileSummary from './ProfileSummary'

function Scenario({industry,back,exit}) {
  const [attempt,reset]=useState(0)
  const [demo,setDemo]=useState(null)
  const [error,fail]=useState('')
  const [profile,show]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    loadDemo(industry,AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])).then(result=>{
      if(!controller.signal.aborted)setDemo(result)
    }).catch(e=>{if(!controller.signal.aborted)fail(e.message)})
    return ()=>controller.abort()
  },[attempt,industry])
  function restart() {
    show(false)
    fail('')
    setDemo(null)
    reset(n=>n+1)
    window.scrollTo(0,0)
  }
  const a=demo?.records[0].assessment
  return <>
    <div className="bd-banner">
      <strong><FlaskConical size={17}/>Simulated demonstration data — not a live forecast</strong>
      <button onClick={exit}>Exit demo</button>
    </div>
    <div className="bd bd-demo-bar">
      <button className="bi-link" onClick={back}><ArrowLeft size={16}/>All demos</button>
      <span>Fictional organization, assets, sites, assessments and reports</span>
      <button className="bi-link" onClick={restart}><RotateCcw size={15}/>Reset demo</button>
    </div>
    {error ? <p className="bi-failure" role="alert">{error} Use Reset demo to retry.</p> :
      !a ? <p className="bi-message" role="status">Loading simulated scenarios…</p> :
        <>
          {profile && <section className="bd-panel bd-demo-profile bi-form">
            <div className="bd-line"><h2>{a.business_context.display_name} · Fictional profile</h2>
              <button className="bi-link" onClick={()=>show(false)}>Close profile</button>
            </div>
            <ProfileSummary profile={a.business_context}/>
          </section>}
          <div hidden={profile}>
            <Dashboard demo={demo} record={{organization_id:a.organization_id,profile:a.business_context,revision:a.profile_revision}}
              organizations={[]} view={()=>{show(true);window.scrollTo(0,0)}}/>
          </div>
        </>}
  </>
}

const topics = {
  telecommunications:'Satellite links, GNSS timing and HF radio',
  aviation:'Flight routes, HF radio and GNSS navigation',
  satellite_operations:'Spacecraft electronics and ground links',
  power_infrastructure:'Transmission lines, transformers and grid dependencies',
}

export default function Demo({exit,initial}) {
  const [industry,select]=useState(initial)
  function choose(value) {select(value);window.scrollTo(0,0)}
  if (industry) return <Scenario industry={industry} back={()=>choose(null)} exit={exit}/>
  return <div className="bd bd-demos">
    <div className="bd-line"><p className="bi-kicker">Business intelligence / Simulation</p>
      <button className="bi-link" onClick={exit}><ArrowLeft size={15}/>Back to organizations</button></div>
    <h1>Explore a fictional organization</h1>
    <p>Compare two simulated forecasts and read a sample report. These read-only demos stay out of your organization history.</p>
    <div className="bd-grid">
      {Object.entries(industries).map(([key,details],i)=>
        <button className="bd-panel" data-industry={key} key={key} onClick={()=>choose(key)}>
          <IndustryArt industry={key}/>
          <span aria-hidden="true" className="bi-kicker">Scenario 0{i+1}</span>
          <strong>{details.title}</strong>
          <span>{topics[key]}</span>
          <span className="bi-link">Explore demo <ArrowRight size={15}/></span>
        </button>)}
    </div>
  </div>
}
