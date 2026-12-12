import {useEffect, useRef, useState} from 'react'
import {BookOpen, FileText, RefreshCw, Sparkles} from 'lucide-react'
import {reportFor} from './client'
import {Evidence, ForecastFacts, List, Time} from './Evidence'
import Exposure from './Exposure'
import {Industry, Assets} from './Findings'

function Chapters({assessment:a, report:r}) {
  const sections = useRef([])
  const uncertainty = r.uncertainty_and_limitations
  const chapters = [
    ['Executive summary',<p className="bd-executive" key="summary">{r.executive_summary}</p>],
    ['Solar activity and forecast',<>
      <p>{r.solar_activity.summary}</p>
      <ForecastFacts forecast={r.solar_activity.forecast}/>
    </>],
    ['Physical exposure',<Exposure assessment={a} key="geo" exposure={r.physical_exposure}/>],
    ['Industry implications',<Industry assessment={a} key="industry" business={r.industry_implications}/>],
    ['Potentially exposed assets and dependencies',<Assets assessment={a} key="assets" report={r}/>],
    ['Monitoring actions',<List items={r.monitoring_actions} key="monitor" empty="No monitoring actions supplied."/>],
    ['Precautionary considerations',<List items={r.precautionary_considerations} key="precautions" empty="No precautions supplied."/>],
    ['Uncertainty and limitations',<>
      <h3>Data freshness</h3><List items={uncertainty.freshness}/>
      <h3>Missing information</h3><List items={uncertainty.missing_information}/>
      <h3>Limitations</h3><List items={uncertainty.limitations}/>
    </>],
    ['Evidence and sources',<Evidence assessment={a} key="sources" report={r}/>],
  ]
  function jump(i) {
    sections.current[i].focus({preventScroll:true})
    sections.current[i].scrollIntoView({block:'start'})
  }
  return <div className="bd-reader">
    <nav aria-label="Report contents">
      <h3><BookOpen/>Contents</h3>
      {chapters.map(([title],i)=><button key={i} onClick={()=>jump(i)}><span>0{i+1}</span>{title}</button>)}
    </nav>
    <article>
      {chapters.map(([title,body],i)=><section tabIndex={-1} key={i} ref={node=>{sections.current[i]=node}}>
        <h2><span>0{i+1}</span>{title}</h2>{body}
      </section>)}
    </article>
  </div>
}

export default function Report({assessment:a,example}) {
  const [request,setRequest] = useState({action:'status'})
  const [phase,setPhase] = useState(example?'ready':'loading')
  const [report,setReport] = useState(example || null)
  const [error,setError] = useState('')
  useEffect(()=>{
    if (example) return
    const controller = new AbortController()
    let timer
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(150000)])
    async function run(action) {
      try {
        if (action==='status') {
          const status = await reportFor(a,'status',signal)
          if (controller.signal.aborted) return
          if (status.generation_status==='generating') {
            setPhase('generating')
            timer=setTimeout(()=>run('status'),2000)
            return
          }
          if (status.generation_status==='not_generated') {
            setReport(null)
            setPhase('empty')
            return
          }
        }
        const result = await reportFor(a,action==='status' ? 'latest' : action,signal)
        if (controller.signal.aborted) return
        setReport(result)
        setPhase('ready')
      } catch (err) {
        if (controller.signal.aborted) return
        if (err.status===409) {
          setPhase('generating')
          timer=setTimeout(()=>run('status'),2000)
          return
        }
        setPhase('error')
        setError(err.message)
      }
    }
    run(request.action)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[a,request,example])

  function start(action) {
    setError('')
    setPhase(action==='status' ? 'loading' : 'generating')
    setRequest({action})
  }
  const ai = report?.generation_status==='ai_generated'
  return <section className="bd-panel bd-document">
    <div className="bd-line">
      <h2><FileText/>Intelligence report</h2>
      {!example && phase==='ready' && <button className="bd-button" onClick={()=>start('regenerate')}><RefreshCw size={15}/>Regenerate report</button>}
    </div>
    {phase==='loading' && <p role="status">Checking for a saved report…</p>}
    {phase==='generating' && <p className="bd-note" role="status">Generating report… The saved assessment will stay unchanged.</p>}
    {phase==='error' && <div className="bi-failure" role="alert">Report unavailable. {error}
      <button className="bi-link" onClick={()=>start('status')}>Check report status</button></div>}
    {phase==='empty' && <div className="bd-gap">
      <p>No report has been generated for this assessment. Get a briefing on the saved forecast, dependencies, recommended checks and evidence gaps.</p>
      <p>Local AI selects highlights from the assessment. If unavailable, a deterministic report uses the same evidence.</p>
      <button className="bi-primary" onClick={()=>start('generate')}><Sparkles size={17}/>Generate report</button>
    </div>}
    {report && <>
      {phase!=='ready' && <p><strong>Previously saved report</strong></p>}
      <div className="bd-report-meta">
        <div className="bd-line">
          <strong data-ai={ai}>{ai ? 'AI-generated' : 'Deterministic fallback'}</strong>
          <span>Revision {report.revision} · <Time value={report.report_generated_at}/></span>
        </div>
        <p>{report.generation_note}</p>
        <p>{report.organization_name}{report.model && ' · '+report.provider+' / '+report.model} · Based on the saved assessment only</p>
      </div>
      <Chapters key={report.report_id} assessment={a} report={report}/>
    </>}
  </section>
}
