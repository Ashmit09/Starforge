import {useMemo,useState} from 'react'
import {Activity,ArrowUpRight,Radio,Orbit,Zap} from 'lucide-react'
import {fluxClass,useApi,utc} from '../api'
import {status} from '../solar/telemetryData'

const scales=[
  ['R','Radio blackouts',Radio],
  ['S','Solar radiation',Orbit],
  ['G','Geomagnetic storms',Zap],
]

export function Chart(){
  const flux=useApi('/api/flux?hours=24',60000)
  const [hours,range]=useState(24)
  const [cursor,inspect]=useState(null)
  const series=flux.data
  const plot=useMemo(()=>{
    if(!series?.t?.length || !series.xrsb)return null
    const end=Date.parse(series.t.at(-1))
    const start=end-hours*3600000
    const rows=series.t.map((t,i)=>({time:Date.parse(t),value:series.xrsb[i]}))
      .filter(r=>r.time>=start && r.time<=end && Number.isFinite(r.value) && r.value>0)
    if(!rows.length)return null
    const peak=rows.reduce((a,b)=>a.value>b.value?a:b)
    const values=rows.map(r=>Math.log10(r.value))
    const low=Math.min(...values),span=Math.max(.15,Math.max(...values)-low)
    let line=''
    rows.forEach((r,i)=>{
      r.x=600*(r.time-start)/(end-start)
      r.y=90-80*(values[i]-low)/span
      line+=(i===0 || r.time-rows[i-1].time>90000?'M':'L')+r.x.toFixed(1)+' '+r.y.toFixed(1)
    })
    return {rows,line,peak,start,end}
  },[series,hours])
  const active=plot?.rows[Math.min(cursor??Infinity,plot.rows.length-1)]
  return <section className="bd-panel bo-chart">
    <div className="bd-line">
      <h2><Activity/>X-ray activity</h2>
      <div className="bo-range">{[1,6,24].map(h=><button key={h} aria-pressed={h===hours} onClick={()=>{range(h);inspect(null)}}>{h}h</button>)}</div>
    </div>
    {!plot ? <p role="status">{flux.error||series?<button className="bi-link" onClick={flux.reload}>GOES unavailable · Retry</button>:'Loading GOES readings…'}</p> : <>
      <div className="bo-value"><strong>{fluxClass(active.value)}</strong>
        <span>{active.value.toExponential(2)} W/m²<br/>{utc(active.time)}</span>
      </div>
      <div className="bo-plot">
        <svg viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={plot.line} fill="none" stroke="currentColor" strokeWidth="1.65" vectorEffect="non-scaling-stroke"/>
          <path d={`M${active.x} 0v100`} stroke="#ceeeff99" strokeDasharray="3 4"/>
          <circle cx={active.x} cy={active.y} r="4" fill="#fff"/>
        </svg>
        <input aria-label="Inspect observed GOES readings" type="range" min="0" max={plot.rows.length-1}
          value={Math.min(cursor??Infinity,plot.rows.length-1)} aria-valuetext={utc(active.time)+' '+fluxClass(active.value)}
          onChange={e=>inspect(+e.target.value)} onPointerMove={e=>{
            const rect=e.currentTarget.getBoundingClientRect()
            const x=600*(e.clientX-rect.left)/rect.width
            const i=plot.rows.findIndex(row=>row.x>=x)
            inspect(i<0?plot.rows.length-1:i>0 && x-plot.rows[i-1].x<plot.rows[i].x-x?i-1:i)
          }} onPointerLeave={()=>inspect(null)} onBlur={()=>inspect(null)}/>
      </div>
      <div className="bd-line bo-axis"><span>−{hours}h</span><span>Log flux · peak {fluxClass(plot.peak.value)}</span><span>{utc(plot.end,false)}</span></div>
      <div className="bd-line bd-bottom"><span>NOAA GOES · {status(series.meta,flux.error)}</span>
        <a className="bi-link" href="#live">Full observations <ArrowUpRight size={15}/></a>
      </div>
    </>}
  </section>
}

export function Scales(){
  const observed=useApi('/api/scales',60000)
  const {data,error}=observed
  return <div className="bo-scales">
      <div><strong>NOAA scales</strong>{data?<span>{status(data.meta,error)} · {utc(data.observed)}</span>:
        error?<button className="bi-link" onClick={observed.reload}>Unavailable · Retry</button>:<span>Loading…</span>}</div>
      {scales.map(([key,label,Icon])=><div key={key}><Icon/><span>{label}</span><strong>{Number.isInteger(data?.[key])?key+data[key]:'—'}</strong></div>)}
      <a href="https://www.spaceweather.gov/noaa-scales-explanation" target="_blank" rel="noreferrer" aria-label="NOAA scale guide"><ArrowUpRight/></a>
  </div>
}
