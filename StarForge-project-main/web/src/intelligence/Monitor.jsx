import {memo,useEffect,useMemo,useState} from 'react'
import {utc,fluxClass} from '../api'
import {Source} from '../solar/Telemetry'
import {loadRecord,useReplayIndex} from '../replay/records'
import {series} from './series'

function Trace({plot}){
  const [point,set]=useState(null)
  const {x,y,samples,low,high}=plot
  const index=point==null ? samples.length-1 : Math.min(point,samples.length-1)
  const s=samples[index]
  function inspect(event) {
    const rect=event.currentTarget.getBoundingClientRect()
    const fraction=(event.clientX-rect.left)/rect.width
    const target=plot.start+fraction*(plot.end-plot.start)
    let a=0,b=samples.length-1
    while(a<b) {
      const mid=Math.floor((a+b)/2)
      if(samples[mid].time<target)a=mid+1
      else b=mid
    }
    set(a>0 && target-samples[a-1].time<samples[a].time-target?a-1:a)
  }
  return <>
    <div className="lc-sample">
      <span>{utc(s.time)}</span>
      <b>0.1–0.8 nm · {s.long.toExponential(2)}</b>
      {plot.short && <span>0.05–0.4 nm · {s.short?.toExponential(2)??'—'}</span>}
    </div>
    <div className="lc-plot">
      {Array.from({length:high-low+1},(_,i)=><div className="lc-tick" key={i} style={{top:100*i/(high-low)+'%'}}>
        <span>10<sup>{high-i}</sup></span><span>{({[-8]:'A',[-7]:'B',[-6]:'C',[-5]:'M',[-4]:'X'})[high-i]}</span>
      </div>)}
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        {plot.comparison && <path d={plot.comparison} stroke="#c7a8ff" strokeDasharray="4 3"/>}
        <path d={plot.short} stroke="#75cbfd"/>
        <path d={plot.long} stroke="#ff9a52"/>
      </svg>
      {plot.peaks.map(f=><i className="lc-peak" key={f.peak} style={{left:x(Date.parse(f.peak))+'%',top:y(f.flux)+'%'}}/>)}
      <div className="lc-cursor" style={{left:x(s.time)+'%'}}><i style={{top:y(s.long)+'%'}}/></div>
      <input type="range" min="0" max={samples.length-1} value={index}
        aria-label="Inspect GOES samples" aria-valuetext={utc(s.time)+' · '+s.long.toExponential(2)+' W/m²'}
        onPointerMove={inspect} onPointerDown={ev=>{ev.preventDefault();ev.currentTarget.focus({preventScroll:true});inspect(ev)}} onPointerLeave={()=>set(null)}
        onChange={ev=>set(+ev.target.value)} onBlur={()=>set(null)}/>
      <div className="lc-axis">{[0,.25,.5,.75,1].map(k=>{
        const date=utc(plot.start+k*(plot.end-plot.start))
        return <span key={k}>{date.slice(5,10)}<br/>{date.slice(11,16)}</span>
      })}</div>
    </div>
  </>
}

function ArchiveChoice({id,select}) {
  const list=useReplayIndex()
  return <div className="lc-line lc-compare">
    <label>Compare with <select value={id} onChange={ev=>select(ev.target.value)}>
      <option value="">No overlay</option>
      {list.data?.events?.map(e=><option key={e.id} value={e.id}>{e.when}</option>)}
    </select></label>
    {list.error && <button onClick={list.reload}>Retry archive</button>}
    <a href={id?'#replay/'+id:'#replay'}>Open storm replay ↗</a>
  </div>
}

export const Monitor=memo(function Monitor({flux,hours,setHours,now}){
  const [id,select]=useState('')
  const [record,setRecord]=useState(null)
  const [retry,refresh]=useState(0)
  useEffect(()=>{
    if(!id)return
    let active=true
    loadRecord(id).then(e=>{if(active)setRecord(e)})
    return ()=>{active=false}
  },[id,retry])
  const e=record?.id===id?record:null
  const d=flux.data
  const events=now.data?.recent_flares
  const reported=Array.isArray(events) && now.data?.sources?.flares?.status!=='unavailable'
  const plot=useMemo(()=>series(d,hours,e,events),[d,hours,e,events])
  return <section className="lc-monitor">
    <div className="lc-line">
      <h3>Solar X-ray flux</h3>
      <div className="lc-switch" role="group" aria-label="GOES time range">
        {[6,24,72].map(h=><button key={h} aria-pressed={hours===h} onClick={()=>setHours(h)}>{h} h</button>)}
      </div>
    </div>
    <p>GOES XRS · W/m² · log scale · {hours===72?'5 min maxima at bin start':'1 min averages'}</p>
    {plot ? <>
      <Trace key={hours} plot={plot}/>
      <Source label="NOAA SWPC · GOES" meta={d.meta} error={flux.error}/>
    </>:<p className="lc-empty" role="status">{flux.error || d?'X-ray observations unavailable.':'Retrieving GOES measurements…'}</p>}
    {flux.error && <button onClick={flux.reload}>Retry GOES</button>}
    <ArchiveChoice id={id} select={value=>{setRecord(undefined);select(value)}}/>
    {id && (record===undefined?<p role="status">Loading event…</p>:
      e?.strongest && plot?.comparison?<p className="lc-archive">Dashed · Historical GOES 5 min maxima ending at the {e.strongest.cls} peak bin, {utc(e.iso(plot.archiveEnd))}. Aligned by elapsed time. The date axis applies only to the recent feed.</p>:
      <p>Comparison unavailable. {record===null && <button onClick={()=>{setRecord(undefined);refresh(n=>n+1)}}>Retry event</button>}</p>)}
    <details>
      <summary>Reported C-class and stronger flares · {reported && plot?plot.peaks.length+' marked':'unavailable'}</summary>
      <p>Up to 12 recent SWPC reports within the plotted window. Equivalent flux class alone does not confirm a flare.</p>
      <Source label="GOES flare reports" date={false} meta={now.data?.sources?.flares} error={now.error}/>
      {plot?.peaks.map(f=><div key={f.peak} className="lc-line"><b>{f.cls||fluxClass(f.flux)}</b><time dateTime={f.peak}>{utc(f.peak)}</time></div>)}
    </details>
  </section>
})
