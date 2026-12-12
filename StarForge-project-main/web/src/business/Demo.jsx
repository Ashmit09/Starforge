import {useEffect,useState} from 'react'
import {ArrowLeft,ArrowRight,FlaskConical,RotateCcw} from 'lucide-react'
import {industries} from './profile'
import {DemoStage} from './DemoBrief'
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
    <div className="bd-banner db-toolbar">
      <button onClick={back}><ArrowLeft size={16}/>All demos</button>
      <strong><FlaskConical size={17}/>Simulated data · Fictional organization · No live forecast</strong>
      <div>
        <button onClick={restart}><RotateCcw size={15}/>Reset demo</button>
        <button onClick={exit}>Exit demo</button>
      </div>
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
  const [preview,previewIndustry]=useState(initial || 'telecommunications')
  function choose(value) {select(value);window.scrollTo(0,0)}
  if (industry) return <Scenario industry={industry} back={()=>choose(null)} exit={exit}/>
  return <div className="bd db-launch">
    <button className="bi-link" onClick={exit}><ArrowLeft size={15}/>Back to organizations</button>
    <DemoStage industry={preview}>
      <p className="bi-kicker">Business intelligence / Simulation</p>
      <h1>Choose an industry</h1>
      <p>Explore two simulated forecasts for a fictional organization.</p>
      <div className="db-choices">
        {Object.entries(industries).map(([id,details],i)=>
          <button key={id} onClick={()=>choose(id)} onFocus={()=>previewIndustry(id)}
            onPointerEnter={()=>previewIndustry(id)} data-preview={id===preview}>
            <span>0{i+1}</span>{details.title}<ArrowRight size={20}/>
          </button>)}
      </div>
      <p key={preview} className="db-caption orbit-beat">{topics[preview]}</p>
    </DemoStage>
  </div>
}
