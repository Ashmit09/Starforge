import { useLayoutEffect, useMemo, useState } from 'react'
import { pct, utc, useApi } from '../api'
import { Gauge } from './PredictionEngine'
import { engineData, featureUnit } from './engineData'
import { localExplanation, meaning, signed, stops } from './shapData'
import './shap.css'

const headings=['Inside the score.','Pushing higher.','Pulling lower.','One feature.','The balance.','Back to probability.']
const tone=n=>n>0?'higher':n<0?'lower':'neutral'
const value=row=>row.value==null ? 'Missing' : Number(row.value.toPrecision(5))+' '+featureUnit(row.name)

function seek(event,i) {
  const section=event.currentTarget.closest('section')
  const travel=section.offsetHeight-section.firstElementChild.offsetHeight
  window.scrollTo({top:window.scrollY+section.getBoundingClientRect().top+travel*(i+.5)/stops.length,behavior:'smooth'})
}

export function Bars({rows,max,open,global=false}) {
  return <div className="impact-bars" data-global={global}>
    {rows.map(r=><button key={r.name} type="button" onClick={event=>open(event,r.name)}
      data-tone={global?'neutral':tone(r.impact)}>
      <span>{r.label}</span>
      <span className="impact-track"><i style={{width:(max?Math.abs(r.impact)/max:0)*(global?100:50)+'%'}}/></span>
      <strong>{global ? r.impact.toPrecision(3) : signed(r.impact)}</strong>
    </button>)}
    {!rows.length && <small>No contributions in this direction.</small>}
  </div>
}

export function Explorer({local,selected,pick,global,setGlobal,importance}) {
  const {data,error,reload}=importance
  const rankings=global && Array.isArray(data) ? data.filter(r=>r && typeof r.feature==='string').map(r=>({
    name:r.feature,label:r.label,impact:r.mean_abs_shap,
  })).filter(r=>Number.isFinite(r.impact)&&r.impact>=0).sort((a,b)=>b.impact-a.impact) : []
  const current=rankings.find(r=>r.name===selected.name)
  const direction=selected.impact>0?'Raises':selected.impact<0?'Lowers':'No change to'
  return <>
    <div className="scope-switch" role="group" aria-label="Explanation scope">
      <button aria-pressed={!global} onClick={()=>setGlobal(false)}>This forecast</button>
      <button aria-pressed={global} onClick={()=>setGlobal(true)}>Global importance</button>
    </div>
    <select aria-label="Explore a feature" value={selected.name} onChange={e=>pick(e.target.value)}>
      {local.rows.map(row=><option key={row.name} value={row.name}>{row.label} · {row.name}</option>)}
    </select>
    <p>{meaning(selected.name)}</p>
    {global ? <>
      <small>6,000 test hours · Mean absolute SHAP in log-odds. Magnitude only, with no direction.</small>
      {rankings.length ? <>
        <p>{current ? 'Selected feature · '+current.impact.toPrecision(3)+' mean |SHAP|' : 'Feature unavailable'}</p>
        <Bars global rows={rankings.slice(0,4)} max={rankings[0].impact} open={(_,name)=>pick(name)}/>
      </> : <small role="status">{error || data ? <button onClick={reload}>Global importance unavailable · Retry</button> : 'Loading global importance…'}</small>}
    </> : <>
      <dl className="prediction-rows">
        <div><dt>Feature value</dt><dd>{value(selected)}</dd></div>
        <div><dt>Tree SHAP / Linear SHAP</dt><dd>{signed(selected.tree)} / {signed(selected.lr)}</dd></div>
        <div><dt>{direction} the mean score</dt><dd data-tone={tone(selected.impact)}>{signed(selected.impact)}</dd></div>
      </dl>
      <small>{local.total ? pct(Math.abs(selected.impact)/local.total,2) : '—'} of total absolute influence · log-odds</small>
    </>}
  </>
}

function Copy({step,view,local,open,explorer}) {
  const {forecast,trace,loading}=view
  if (!local && step!==5) return <p role="status">{loading ? 'Loading SHAP explanations…' : 'Explanation unavailable for this forecast.'}</p>
  if (step===0) return <>
    <p>SHAP assigns a signed contribution to each of {local.rows.length} inputs. Here we average the two models’ contributions in log-odds.</p>
    <Bars rows={local.rows.slice(0,4)} max={local.max} open={open}/>
    <small>Top influences · Choose a bar to inspect its value. Model contributions do not establish causation.</small>
  </>
  if (step===1 || step===2) return <>
    <p>{step===1?'Amber bars raise the mean model score.':'Blue bars lower the mean model score.'} Length shows impact relative to the largest absolute contribution.</p>
    <Bars rows={(step===1?local.up:local.down).slice(0,5)} max={local.max} open={open}/>
    <small>Signed SHAP · log-odds. Ring segments show each input’s share of total absolute influence.</small>
  </>
  if (step===3) return <Explorer local={local} {...explorer}/>
  if (step===4) return <>
    <p>Start at the average of the two baseline scores. Add every contribution to recover the mean of the two model log-odds.</p>
    <dl className="prediction-rows">
      <div><dt>Baseline</dt><dd>{signed(local.baseline)}</dd></div>
      <div><dt>All positive</dt><dd data-tone="higher">{signed(local.plus)}</dd></div>
      <div><dt>All negative</dt><dd data-tone="lower">{signed(local.minus)}</dd></div>
      <div><dt>Mean score</dt><dd>{signed(local.score)}</dd></div>
    </dl>
    <small>Rounded values · A score change is not a percentage-point change.</small>
  </>
  if (!forecast) return <p role="status">{loading?'Loading forecast…':'Forecast unavailable.'}</p>
  return <>
    <p>HelioSentry averages the two probabilities, then calibrates that mean. The SHAP breakdown explains the model scores before these steps.</p>
    {trace && <dl className="prediction-rows">
      <div><dt>Tree / Logistic</dt><dd>{pct(trace.lightgbm,2)} / {pct(trace.logistic,2)}</dd></div>
      <div><dt>Mean → Calibrated</dt><dd>{pct(trace.raw,2)} → {pct(forecast.probability,2)}</dd></div>
    </dl>}
    <small>M-class or stronger within 24 hours · Valid through {utc(forecast.valid_until)}</small>
    {!local && <small>SHAP explanation unavailable.</small>}
    <a href="#live" className="journey-link">Full forecast ↗</a>
  </>
}

function Focus({step,local,selected,forecast,global}) {
  if (step===5) return <Gauge probability={forecast?.probability}/>
  if (!local) return null
  if (step===3 && global) return <div className="shap-center"><span>Test sample</span><strong>6,000</strong><span>hourly rows</span></div>
  const n=[null,local.plus,local.minus,selected.impact,local.score][step]
  return <div className="shap-center" data-tone={tone(n)}>
    <span>{['Local SHAP','Positive sum','Negative sum',selected.name,'Mean score'][step]}</span>
    <strong>{step===0 ? local.rows.length : signed(n)}</strong>
    <span>{step===0?'inputs':'log-odds'}</span>
  </div>
}

export function Attribution({now,mode,model,rendering,shapRef}) {
  const view=useMemo(()=>engineData(now,model),[now,model])
  const local=useMemo(()=>localExplanation(view),[view])
  const [name,pick]=useState('')
  const [global,showGlobal]=useState(false)
  const [requested,request]=useState(false)
  const importance=useApi(requested?'/api/importance':null)
  function setGlobal(active) {
    if (active) request(true)
    showGlobal(active)
  }
  const selected=local?.rows.find(row=>row.name===name) ?? local?.rows[0]
  useLayoutEffect(()=>{shapRef.current={local,selected,global}},[local,selected,global,shapRef])
  const open=(event,id)=>{
    pick(id)
    setGlobal(false)
    if(rendering) seek(event,3)
    else document.getElementById('inspect-shap').scrollIntoView({block:'center'})
  }
  const {forecast}=view
  const status=!forecast ? (view.loading?'Loading':'Unavailable') : mode==='expired'?'Expired':mode==='live'&&!forecast.stale?'Current':'Delayed'
  return <section id="shap-explained" data-flight data-animated={rendering} tabIndex={-1} aria-label="SHAP explainability">
    <div className="prediction-view">
      <header className="prediction-status">
        <span>SHAP · {forecast?.model_run?.slice(0,8) ?? 'HelioSentry'}</span>
        <span data-live={status==='Current'}>{status}{forecast && ' · Issued '+utc(forecast.issued)}</span>
        {local && <time dateTime={local.explained_at}>Explained {local.explained_at.slice(0,19).replace('T',' ')} UTC</time>}
        {now.error && <button onClick={now.reload}>Retry</button>}
      </header>
      {stops.map((label,i)=><article key={label} data-shap={i} id={i===3?'inspect-shap':undefined}>
        <div className="instrument">
          <Focus step={i} local={local} selected={selected} forecast={forecast} global={global}/>
        </div>
        <div className="prediction-copy">
          <div className="journey-kicker">0{i+1} / 06 · {i===3 && global?'Global importance':'Forecast explanation'}</div>
          <h2>{headings[i]}</h2>
          <Copy step={i} view={view} local={local} open={open} explorer={{selected,pick,global,setGlobal,importance}}/>
        </div>
      </article>)}
      <nav aria-label="Explanation stages">{stops.map((label,i)=>
        <button type="button" key={label} onClick={event=>seek(event,i)}>{label}</button>)}</nav>
    </div>
  </section>
}
