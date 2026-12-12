import {useEffect,useState} from 'react'
import {ArrowRight,Bell,Check,Columns2,History,RefreshCw} from 'lucide-react'
import {activity,assessmentFor,updateAlerts} from './client'
import {comparison,demoHistory} from './comparison'
import {industries} from './profile'
import {levels} from './dashboardData'
import {List,Time} from './Evidence'

const reportLabels={ai_generated:'AI-generated',deterministic_fallback:'Deterministic fallback'}
function Comparison({pair,close}) {
  const {error,warnings,rows}=comparison(...pair)
  return <section className="bd-panel bd-compare">
    <div className="bd-line"><h2><Columns2/>Compare assessments</h2><button className="bd-button" onClick={close}>Back to history</button></div>
    {error ? <p role="alert">{error}</p> : <>
      <p>Highlighted rows differ between these two snapshots. Two records cannot establish a trend. Flare probability measures a solar event only.</p>
      <List items={warnings}/>
      <div className="bd-pair bd-pair-head"><strong>Saved values</strong>
        {pair.map((a,i)=><strong key={i}>{i?'B':'A'} · <Time value={a.assessed_at} seconds/></strong>)}
      </div>
      {rows.map(({label,state,values})=><div key={label} className="bd-pair" data-state={state}>
        <div><strong>{label}</strong><small>{state}</small></div>
        {values.map((v,i)=><div key={i}><span>{i?'B':'A'} · </span>{v==null || v==='' ? 'Unavailable' : String(v)}</div>)}
      </div>)}
    </>}
  </section>
}

function Timeline({items,org,open,demo,more,extend}) {
  const [ids,choose]=useState([])
  const [pair,setPair]=useState(null)
  const [loading,setLoading]=useState(false)
  const [error,fail]=useState('')
  async function compare() {
    setLoading(true)
    fail('')
    try {
      const data=await Promise.all(ids.map(id=>demo ? demo.records.find(r=>r.assessment.assessment_id===id)?.assessment : assessmentFor(org,{id})))
      setPair(data)
      window.scrollTo(0,0)
    } catch (e) { fail(e.message) }
    finally {setLoading(false)}
  }
  if (pair) return <Comparison pair={pair} close={()=>setPair(null)}/>
  return <>
    <div className="bd-line">
      <h2><History/>Assessment history</h2>
      <button className="bi-primary" onClick={compare} disabled={ids.length!==2 || loading}>
        <Columns2 size={16}/>{loading?'Comparing…':'Compare selected ('+ids.length+'/2)'}
      </button>
    </div>
    <p>{!items.length ? 'No saved assessments. Generate one from Overview.' : items.length===1 ?
      'One assessment saved. Comparison needs two records.' : 'Newest first. Select two records to compare their saved evidence and findings.'}</p>
    {error && <p className="bi-failure" role="alert">{error}</p>}
    {items.map(r=>{
      const id=r.assessment_id
      const checked=ids.includes(id)
      return <section className="bd-event" key={id}>
        <div className="bd-line">
          <label><input type="checkbox" disabled={loading || (!checked && ids.length===2)} checked={checked}
            onChange={()=>choose(checked?ids.filter(v=>v!==id):[...ids,id])}/>
            <strong><Time value={r.assessed_at} seconds/> · {industries[r.industry].title}</strong>
          </label>
          <span className="bd-tag" data-level={r.relevance.level}>{levels[r.relevance.level]}</span>
        </div>
        <p>{r.relevance.reason}</p>
        <p className="bd-muted">Forecast issued <Time value={r.issued}/> · {r.horizon_h} hours · Flare probability {r.probability} · Profile v{r.profile_revision} · Rules v{r.rules_version}</p>
        <details><summary>Prediction reference · {r.prediction_reference.slice(0,19)}…</summary>
          <code>{r.prediction_reference}</code><p>Assessment ID · {id}</p></details>
        <div className="bd-actions">
          <button className="bd-button" onClick={()=>open({id})}>Open assessment <ArrowRight size={15}/></button>
          {reportLabels[r.report_status] ? <button className="bi-link" onClick={()=>open({id,report:true})}>{reportLabels[r.report_status]} report <ArrowRight size={14}/></button> :
          <span className="bd-muted">No saved report</span>}
        </div>
      </section>
    })}
    {more && extend}
  </>
}

function Inbox({data,org,open,more,extend,saving,setSaving}) {
  const [settings,change]=useState(data.preferences)
  const [saved,setSaved]=useState(data.preferences)
  const [states,mark]=useState({})
  const [error,fail]=useState('')
  const [notice,announce]=useState('')
  async function update(id,body) {
    setSaving(true)
    fail('')
    announce('')
    try {
      const result=await updateAlerts(org,id,body)
      if (id==='preferences') {
        setSaved(result)
        announce('Alert preferences saved.')
      } else mark(prev=>({...prev,[id]:result.read_at}))
    } catch(e) {fail(e.message)}
    finally {setSaving(false)}
  }
  const dirty=Object.keys(settings).some(k=>settings[k]!==saved[k])
  return <>
    <h2><Bell/>Alert center</h2>
    <p>In-app only. Alerts appear here when a new assessment is saved for this organization. Open or refresh this view to check for updates.</p>
    <fieldset className="bd-settings" disabled={saving}>
      <legend>Notify me about</legend>
      {[['assessment_saved','New assessments'],['relevant_findings','Findings with potential relevance']].map(([key,label])=>
        <label key={key}><input type="checkbox" checked={settings[key]} onChange={e=>{change({...settings,[key]:e.target.checked});announce('')}}/>{label}</label>)}
      <button className="bi-primary" disabled={!dirty} onClick={()=>update('preferences',settings)}>Save preferences</button>
    </fieldset>
    {saving && <p role="status">Saving changes…</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <div role="alert" className="bi-failure">{error}</div>}
    {!data.items.length && <p className="bd-muted">No alerts yet. Preferences apply to future assessments only.</p>}
    {data.items.map(r=>{
      const id=r.assessment_id
      const read=Object.hasOwn(states,id)?states[id]:r.read_at
      return <section className="bd-event" key={id}>
        <div className="bd-line"><strong>{[r.assessment_saved && 'Assessment saved',r.findings.length>0 && 'Potential relevance'].filter(Boolean).join(' · ')}</strong>
          <span className="bd-tag" data-live={!read}>{read?'Read':'Unread'}</span>
        </div>
        <p>Recorded <Time value={r.created_at}/>{read && <> · Read <Time value={read}/></>}</p>
        {r.findings.length>0 && <p>Review {r.findings.join(', ')}. These findings identify monitoring needs. No disruption is confirmed.</p>}
        <details><summary>Assessment · <Time value={r.assessed_at} seconds/></summary><code>{id}</code><p>Forecast · {r.prediction_reference}</p></details>
        <div className="bd-actions"><button className="bd-button" onClick={()=>open({id})}>Open assessment <ArrowRight size={15}/></button>
          <button className="bi-link" disabled={saving} onClick={()=>update(id,{read:!read})}>{!read && <Check size={16}/>}Mark {read?'unread':'read'}</button></div>
      </section>
    })}
    {more && extend}
  </>
}


export default function ActivityLog({org,open,demo,kind}) {
  const [query,load]=useState({offset:0})
  const [data,setData]=useState(()=>demo?{items:demoHistory(demo)}:null)
  const [error,fail]=useState('')
  const [loading,busy]=useState(!demo)
  const [saving,setSaving]=useState(false)
  useEffect(()=>{
    if (demo) return
    const controller=new AbortController()
    activity(org,kind,query.offset,AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])).then(result=>{
      if (controller.signal.aborted) return
      setData(last=>{
        if (!query.offset) return result
        const seen=new Set(last.items.map(r=>r.assessment_id))
        return {...result,items:[...last.items,...result.items.filter(r=>!seen.has(r.assessment_id))]}
      })
      busy(false)
    }).catch(e=>{if(!controller.signal.aborted){fail(e.message);busy(false)}})
    return ()=>controller.abort()
  },[demo,org,kind,query])
  function reload(offset=0) {
    if (!offset) setData(null)
    fail('')
    busy(true)
    load({offset})
  }
  const View=kind==='alerts'?Inbox:Timeline
  return <div className="bd-panel bd-log">
    {!demo && <button className="bi-link bd-reload" disabled={loading || saving} onClick={()=>reload()}><RefreshCw size={14}/>Refresh {kind==='alerts'?'alerts':'history'}</button>}
    {loading && <p role="status">Loading {kind}…</p>}
    {error && <p role="alert" className="bi-failure">{error}</p>}
    {data && <View saving={saving} setSaving={setSaving} data={data} items={data.items} demo={demo} org={org} open={open} more={data.more}
      extend={<button disabled={loading} className="bd-button" onClick={()=>reload(data.items.length)}>Load more</button>}/>}
  </div>
}
