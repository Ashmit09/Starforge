import { useLayoutEffect, useMemo, useState } from 'react'
import { ArrowDownRight, RotateCcw } from 'lucide-react'
import { fmt, pct, utc } from '../api'
import { engineData, families, featureUnit, stages, treeLayout, validProbability } from './engineData'
import './prediction.css'

function seek(event, index) {
  const section = event.currentTarget.closest('section')
  const length = section.offsetHeight - section.firstElementChild.offsetHeight
  const top = window.scrollY + section.getBoundingClientRect().top
  window.scrollTo({ top: top + length * ((index + .5) / stages.length), behavior: 'smooth' })
}

function Readings({ forecast, trace, architecture }) {
  const value = name => trace?.values[architecture.features.findIndex(field=>field.name===name)] ?? '—'
  return <>
    <p>HelioSentry combines minute-by-minute GOES X-ray flux with flare peaks and daily sunspot reports.</p>
    {forecast && <dl className="prediction-rows">
      <div><dt>GOES · 0.1–0.8 nm</dt><dd>{forecast.flux_now?.toExponential(2) ?? '—'} W/m²</dd></div>
      <div><dt>Sunspot groups</dt><dd>{value('ar_n')}</dd></div>
      <div><dt>M+ peaks · past 27 days</dt><dd>{value('fl_nm_27d')}</dd></div>
    </dl>}
    <small>NOAA SWPC &amp; NCEI · Illustrated Sun</small>
  </>
}

function Features({ trace, architecture, index, select }) {
  const fields = architecture?.features ?? []
  const field = fields[index]
  const family = field?.name.split('_')[0]
  return <>
    <p>Hourly log₁₀ flux statistics, flare counts and sunspot properties form one row at issue time.</p>
    {field && <div className="feature-inspector">
      <select aria-label="Inspect a model input" value={index} onChange={event=>select(Number(event.target.value))}>
        {Object.entries(families).map(([prefix, title])=>
          <optgroup key={prefix} label={title}>{fields.map(({name,label},i)=>
            name.startsWith(prefix+'_') && <option key={name} value={i}>{label} · {name}</option>)}</optgroup>)}
      </select>
      <div><span data-family={family}>{field.name}</span> <strong>{trace.values[index] == null ? 'Missing' : fmt(trace.values[index],4)+' '+featureUnit(field.name)}</strong></div>
      <div>Logistic input <strong>{fmt(trace.standardized[index],3)} σ</strong></div>
      <small>The logistic branch fills gaps with training medians, then standardizes each input.</small>
    </div>}
  </>
}

function Inference({ trace, architecture }) {
  return <>
    <p>{architecture
      ? <>LightGBM combines {architecture.tree_count} trees with monotonic constraints on {architecture.constrained} inputs.</>
      : 'LightGBM combines decision trees with monotonic constraints.'} Logistic regression maps a weighted sum to a probability.</p>
    {trace && <dl className="prediction-rows">
      <div><dt>LightGBM</dt><dd>{pct(trace.lightgbm,2)}</dd></div>
      <div><dt>Logistic regression</dt><dd>{pct(trace.logistic,2)}</dd></div>
      <div><dt>Raw mean</dt><dd>{pct(trace.raw,2)}</dd></div>
    </dl>}
    <small>Each model has equal weight before calibration.</small>
  </>
}

function Calibration({ trace, forecast }) {
  return <>
    <p>Isotonic regression maps the raw mean to observed flare rates. The fit uses held-out predictions from 2009–2021 and 2022 validation data.</p>
    {trace && <div className="cal-pair">
      <div><span>Raw mean</span><strong>{pct(trace.raw,2)}</strong></div>
      <span aria-hidden="true">→</span>
      <div><span>Calibrated</span><strong>{pct(forecast.probability,2)}</strong></div>
    </div>}
    <small>A higher raw mean can raise the forecast or leave it unchanged.</small>
  </>
}

export function Gauge({ probability }) {
  return <div className="prediction-gauge">
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="78" stroke="#ffd5ac38" strokeWidth="1"/>
      {validProbability(probability) && <circle className="probability-arc" cx="100" cy="100" r="78" pathLength="1"
        transform="rotate(-90 100 100)" stroke="currentColor" strokeWidth="3"
        strokeDasharray={probability+' 1'}/>}
    </svg>
    <span>M+ flare</span>
    <strong>{validProbability(probability) ? pct(probability,1) : '—'}</strong>
    <span>24 hours</span>
  </div>
}

function Forecast({ forecast, model }) {
  return <>
    <p>Chance of at least one M-class or stronger flare peaking within 24 hours of issue. The exact time is unknown.</p>
    {forecast && <dl className="prediction-rows">
      <div><dt>Issued</dt><dd>{utc(forecast.issued)}</dd></div>
      <div><dt>Valid through</dt><dd>{utc(forecast.valid_until)}</dd></div>
      {validProbability(model?.climatology) && <div><dt>Training rate · 1996–2021</dt><dd>{pct(model.climatology,1)}</dd></div>}
    </dl>}
    {forecast && <small>Run <abbr title={forecast.model_run}>{forecast.model_run?.slice(0,8) ?? 'unavailable'}</abbr> · Computed {utc(forecast.generated,forecast.issued.slice(0,10)!==forecast.generated?.slice(0,10))}</small>}
    {forecast && <button type="button" className="journey-link" onClick={()=>{
      const target = document.getElementById('shap-explained')
      target?.focus({preventScroll:true})
      target?.scrollIntoView()
    }}>Explore the forecast drivers <ArrowDownRight size={16}/></button>}
  </>
}

// Static equivalents for reduced motion, pause and unavailable WebGL.
function Profile({ data }) {
  const { trace, architecture } = data
  return <svg className="static-instrument" viewBox="-50 -50 100 100" aria-hidden="true">
    {Object.keys(families).map((prefix,layer)=>{
      const fields=architecture.features.map((f,i)=>f.name.startsWith(prefix+'_') ? i : null).filter(i=>i!=null)
      const r=39-layer*13
      return <g key={prefix} data-family={prefix}>
        <circle r={r} opacity=".45"/>
        {fields.map((i,j)=>{
          const end=r+6*Math.tanh(trace.standardized[i]*.61)
          return <g key={i} className={i===data.index ? 'chosen' : ''} transform={'rotate('+j*360/fields.length+')'}>
            <path d={'M0 '+r+' V'+end}/><circle cy={end} r={i===data.index ? 1.6 : .72} fill="currentColor"/>
          </g>
        })}
      </g>
    })}
  </svg>
}

function Diagram({ data }) {
  const { trace, architecture }=data
  const nodes=treeLayout(architecture.first_tree,trace.first_leaf)
  const sigmoid=Array.from({length:80},(_,i)=>[3+57*i/79,86-29/(1+Math.exp(5-10*i/79))].join(','))
  return <svg className="static-instrument" viewBox="0 0 100 100" aria-hidden="true">
    <g className="warm" transform="translate(50,50) scale(50,-50)" style={{strokeWidth:.008}}>
      {nodes.map(({point:[x,y],children},i)=><g key={i}>
        <circle cx={x} cy={y} r=".009" fill="currentColor"/>
        {children.map(({point,active},j)=><line key={j} x1={x} y1={y} x2={point[0]} y2={point[1]}
          stroke={active ? 'white' : 'currentColor'} style={{strokeWidth:active ? .012 : .004}}/>)}
      </g>)}
    </g>
    <g className="warm"><path d="M63 29 Q81 29 84 39"/><circle cx="84" cy="50" r="11"/></g>
    <g className="cool"><polyline points={sigmoid.join(' ')}/><path d="M63 71 Q81 71 84 61"/></g>
  </svg>
}

function Instrument({ step, data, rendering }) {
  const { forecast, architecture, trace } = data
  if (step === 4) return <Gauge probability={forecast?.probability}/>
  if (!trace) return null
  if (step === 0) return <span className="dial-caption">GOES XRS · {utc(forecast.sources?.xrays?.observed,false)}</span>
  if (step === 1) return <>{!rendering && <Profile data={data}/>}<div className="dial-legend">{Object.entries(families).map(([id,label])=>
    <span key={id} data-family={id}>{label} · {architecture.features.filter(f=>f.name.startsWith(id+'_')).length}</span>)}</div></>
  if (step === 2) return <>{!rendering && <Diagram data={data}/>}<div className="model-key">
    <span>Tree 01 / {architecture.tree_count} · selected path</span>
    <span>Logistic · {pct(trace.logistic,2)}</span>
    <span>Mean <br/>{pct(trace.raw,2)}</span>
  </div></>
  return <div className="calibration-key">
    {!rendering && <svg viewBox="0 0 100 100" aria-hidden="true">
      <polyline points={architecture.isotonic.map(([x,y])=>[10+80*x,84-68*y].join(',')).join(' ')} fill="none" stroke="currentColor"/>
      <circle cx={10+80*trace.raw} cy={84-68*forecast.probability} r="2" fill="white"/>
    </svg>}
    <span>Calibrated ↑</span><span>Raw mean →</span><span>0</span><span>100%</span><span>100%</span>
  </div>
}

const titles = [<>Read the <br/>Sun.</>, <>Shape the <br/>inputs.</>, <>Two paths. <br/>One mean.</>, <>Calibrate <br/>the score.</>, <>The next <br/>24 hours.</>]
const steps = [Readings, Features, Inference, Calibration, Forecast]

export function PredictionEngine({ now, model, mode, rendering, engineRef }) {
  const [index,select] = useState(0)
  const data = useMemo(()=>({ ...engineData(now,model), index }),[now,model,index])
  const { forecast, loading, trace, architecture } = data
  const label = !forecast ? (loading ? 'Loading forecast' : 'Forecast unavailable')
    : mode === 'expired' ? 'Expired forecast' : mode === 'live' && !forecast.stale ? 'Current forecast' : 'Last forecast · delayed'
  useLayoutEffect(()=>{
    engineRef.current = data
  },[data,engineRef])
  return <section id="prediction-engine" data-flight data-animated={rendering} aria-label="The prediction engine" tabIndex={-1}>
    <div className="prediction-view">
      <header className="prediction-status">
        <span>Prediction engine</span>
        <span data-live={label==='Current forecast'}>{label}
          {forecast && <> · GOES {utc(forecast.sources?.xrays?.observed)}</>}
        </span>
        {!loading && !forecast && <button onClick={now.reload}><RotateCcw size={13}/> Retry</button>}
      </header>
      {steps.map((Step,i)=><article key={stages[i]} data-inference-step={i}>
        <div className="instrument" data-dial={i}><Instrument step={i} data={data} rendering={rendering}/></div>
        <div className="prediction-copy">
          <div className="journey-kicker">0{i+1} / 05 &nbsp; · &nbsp; {['Solar observations',architecture ? architecture.features.length+' model inputs' : 'Feature processing','Model inference','Isotonic calibration','Calibrated forecast'][i]}</div>
          <h2>{titles[i]}</h2>
          <Step {...data} select={select}/>
          {!trace && i<4 && <small role="status">{loading ? 'Loading inputs…' : 'Inference data unavailable.'}</small>}
          {!forecast && i===4 && <small role="status">{label}</small>}
        </div>
      </article>)}
      <nav aria-label="Prediction stages">{stages.map((title,i)=>
        <button type="button" key={title} onClick={event=>seek(event,i)}>{title}</button>)}</nav>
    </div>
  </section>
}
