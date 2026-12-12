import {useState} from 'react'
import {ArrowDownRight,ArrowUpRight} from 'lucide-react'
import {pct,utc,useApi} from '../api'
import {Bars,Explorer} from '../journey/Science'
import {Jump} from '../journey/FieldNotes'
import {validProbability} from '../journey/engineData'

const marks=Array.from({length:101},(_,i)=>
  <path key={i} transform={'rotate('+(-135+i*2.7)+')'} d={'M0 -94V'+(i%10===0?'-86':'-90')}
    stroke={i%10===0?'#d0c7bf':'#74655d'}/>)

function Dial({probability}){
  const valid=validProbability(probability)
  const amount=valid?probability*75:0
  return <div className="lc-dial">
    <svg viewBox="-98 -98 196 174" aria-hidden="true">
      {marks}
      <g transform="rotate(135)" fill="none" strokeWidth="5">
        <circle r="79" pathLength="100" stroke="#292b33" strokeDasharray="75 100"/>
        {valid && <circle className="lc-arc" r="79" pathLength="100" stroke="currentColor"
          strokeDasharray="75 100" strokeDashoffset={75-amount}/>}
      </g>
    </svg>
    <div><span>24 hours</span><strong>{valid?pct(probability,1):'—'}</strong><span>M or X flare</span></div>
  </div>
}

export function Forecast({view,inspect,now}){
  const {forecast:f,state}=view
  return <section className="lc-forecast">
    <h3>AI flare forecast</h3>
    <span className="lc-state" role="status" data-state={state}>
      {{current:'Current · calibrated',loading:'Computing or retrieving',delayed:'Last forecast · delayed',expired:'Expired forecast',unavailable:'Forecast unavailable'}[state]}
    </span>
    <Dial probability={f?.probability}/>
    <p>Chance of at least one M-class or stronger flare peaking in the 24 hours after issue.</p>
    {f && <dl>
      <div><dt>Issued</dt><dd>{utc(f.issued)}</dd></div>
      <div><dt>Valid until</dt><dd>{utc(f.valid_until)}</dd></div>
    </dl>}
    {now.error || state==='unavailable'? <button onClick={now.reload}>Retry forecast</button>:null}
    {f && <button className="lc-cta" onClick={inspect}>Why this forecast? <ArrowDownRight size={16}/></button>}
  </section>
}

function Factors({local}){
  const [name,pick]=useState('')
  const [global,setGlobal]=useState(false)
  const [requested,request]=useState(false)
  const importance=useApi(requested?'/api/importance':null)
  const selected=local.rows.find(r=>r.name===name)??local.rows[0]
  const rows=local.rows.slice(0,4)
  for(const list of [local.up,local.down]) if(list.length && !rows.includes(list[0])) rows.push(list[0])
  return <>
    <p>Orange raises the score and blue lowers it. Contributions show mean log-odds before calibration, not percentage points.</p>
    <Bars rows={rows} max={local.max} open={(_,feature)=>{pick(feature);setGlobal(false)}}/>
    <Explorer local={local} selected={selected} pick={pick} global={global} importance={importance}
      setGlobal={value=>{if(value)request(true);setGlobal(value)}}/>
  </>
}

export function Drivers({view,target,embedded}){
  const {local,forecast:f,state}=view
  return <section className="lc-drivers" ref={target} tabIndex={-1} aria-label="Forecast explanation">
    <div className="lc-line"><h3>Forecast drivers</h3>
      {embedded?<Jump target="shap-explained">SHAP journey</Jump>:<a href="#shap-explained">SHAP journey <ArrowUpRight size={15}/></a>}</div>
    {f && <p>{state==='current'?'Current':'Last available'} forecast · {utc(f.issued)}<br/>
      Model run {f.model_run?<abbr title={f.model_run}>{f.model_run.slice(0,12)}</abbr>:'unavailable'} · Computed {utc(f.generated)}</p>}
    {local?<Factors local={local}/>:<p role="status">{state==='loading'?'Loading model contributions…':'No verified SHAP breakdown for this forecast.'}</p>}
    <a href="#method">How the model works ↗</a>
  </section>
}
