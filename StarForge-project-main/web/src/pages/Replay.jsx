import {useEffect,useEffectEvent,useMemo,useState} from 'react'
import {Aperture} from 'lucide-react'
import {utc} from '../api'
import Observation from '../solar/Observation'
import {Loading} from '../components/ui'
import {ProbTimeline} from '../components/charts'
import {Drivers} from '../components/panels'
import {advance,sample,report} from '../replay/archive'
import {loadRecord,useReplayIndex} from '../replay/records'
import Stage from '../replay/Stage'
import Timeline from '../replay/Timeline'
import '../replay/replay.css'

export default function Replay({embedded=false,initialEvent=null}) {
  const list=useReplayIndex()
  const [records,setRecords]=useState({})
  const [id,select]=useState(null)
  const [retry,setRetry]=useState(0)
  const selected=id || list.data?.events?.find(e=>e.id===initialEvent)?.id || list.data?.events?.[0]?.id
  useEffect(()=>{
    let active=true
    list.data?.events?.forEach(({id})=>loadRecord(id).then(e=>{
      if (active) setRecords(old=>({...old,[id]:e}))
    }))
    return ()=>{active=false}
  },[list.data,retry])
  if (!list.data) return list.error?<button onClick={list.reload}>Archive unavailable · Retry</button>:<Loading what="archive"/>
  if (!selected) return <p>No replay periods available.</p>
  return <section className="storm-replay" aria-label="Historical solar archive">
    {!embedded && <header><div className="sr-label">Historical archive / NOAA GOES</div><h1>Storm replay</h1></header>}
    <div className="sr-events">{list.data.events.map(({id,when},i)=>{
      const e=records[id]
      return <button key={id} aria-pressed={selected===id} onClick={()=>select(id)}>
        <span>0{i+1}</span> {when}
        <small>{e?<>{e.hasCatalog?e.flares.length+' M/X':'Partial catalog'} · {e.strongest?.cls} · {e.flux.size===e.length/5?'Full':'Partial'} XRS</>:e===null?'Record unavailable':'Reading GOES…'}</small>
      </button>
    })}</div>
    {records[selected]?<Player key={selected} event={records[selected]}/>:
      records[selected]===null?<button onClick={()=>setRetry(x=>x+1)}>Record unavailable · Retry</button>:<Loading what="record"/>}
  </section>
}

function Player({event:e}) {
  const [m,setMinute]=useState(e.strongest?.m??0)
  const [rate,setRate]=useState(1)
  const [playing,play]=useState(false)
  const [view,setView]=useState(0)
  const [image,setImage]=useState(false)
  const [frames,setFrames]=useState([])
  const s=sample(e,m)
  const currentMinute=useEffectEvent(()=>m)
  const last=e.length-1
  const end=rate>0?last:0
  useEffect(()=>{
    if (!playing) return
    const start=performance.now(), origin=currentMinute()
    const timer=setInterval(()=>{
      const position=advance(origin,(performance.now()-start)/1000,rate,last)
      setMinute(position)
      if (position===end) play(false)
    },100)
    return ()=>clearInterval(timer)
    // Anchor the clock only when playback starts or its rate changes.
  },[playing,rate,last,end])
  function seek(position) {play(false);setImage(false);setMinute(position)}
  function toggle() {
    if (!playing && m===end) setMinute(last-end)
    setImage(false)
    play(!playing)
  }
  function record(frame) {
    const position=Math.floor(e.offset(frame.observed))
    if(position>=0 && position<=last)
      setFrames(old=>old.some(f=>f.id===frame.id)?old:[...old,{...frame,m:position}])
  }
  const swpc=report(e.strongest?.peak)
  const onset=e.offset('2024-05-10T16:06:00Z')
  return <>
    <div className="sr-player">
      <Stage event={e} m={m} s={s} seek={seek} view={view} setView={setView}/>
      <Timeline {...{event:e,m,s,seek,playing,toggle,rate,setRate,frames}}/>
    </div>
    <div className="sr-notes">
      <div>
        <h3>Observation log</h3>
        <p>NOAA NCEI · GOES XRS · {e.flux.size.toLocaleString('en-US')} of {(e.length/5).toLocaleString('en-US')} five-minute bins. Times mark bin starts. Flare peaks use the catalog minute.</p>
        {swpc && <p>Largest peak · {utc(e.strongest.peak)}<br/>Archive {e.strongest.cls} · <a href={swpc.url} target="_blank" rel="noreferrer">SWPC operational report {swpc.cls} ↗</a></p>}
        {onset>=0 && onset<=last && <p><button onClick={()=>{seek(onset);setView(2)}}>Earth · 10 May 16:06 UTC ↗</button>{m>=onset && <> Magnetic storm began. The event was rated G5 overall. <a href="https://www.usgs.gov/programs/geomagnetism/science/may-10-2024-magnetic-disturbance-peak-dst-351-nt" target="_blank" rel="noreferrer">USGS ↗</a></>}</p>}
        <button className="sr-image" onClick={()=>{play(false);setImage(image?false:{channel:'193',at:s.time})}}><Aperture size={16}/>{image?'Close observation':'Find NASA SDO image'} · {s.time.slice(11,16)} UTC</button>
        {frames.length>0 && <div>{frames.map(f=><button key={f.id} onClick={()=>{seek(f.m);setImage({channel:f.channel,at:f.observed})}}>◆ {f.channel} · {f.observed.replace('T',' ')} </button>)}</div>}
        {image && <Observation key={image.channel+image.at} at={image.at} initial={image.channel} onFrame={record}/>}
      </div>
      <Evaluation event={e} h={s.h} playing={playing}/>
    </div>
  </>
}

function Evaluation({event:e,h,playing}) {
  const [open,show]=useState(false)
  const times=useMemo(()=>Array.from({length:e.length/60},(_,i)=>e.iso(i*60)),[e])
  const probabilities=useMemo(()=>times.map((_,i)=>e.hours.get(i*60)?.p??null),[times,e])
  return <div>
    <h3>Retrospective model test</h3>
    <p>No issued HelioSentry forecast is archived for this period. These scores were calculated later.</p>
    {Number.isFinite(h?.p)?<>
      <p>{utc(h.t)} · following 24 hours</p>
      <b>{(100*h.p).toFixed(1)}% M+ probability</b>
      <p>Recorded outcome · {h.y===1?'M or X flare observed':h.y===0?'No M or X flare':'Unavailable'}
        {e.offset(h.t)+1440>e.length && ' · Saved label extends beyond the displayed catalog.'}</p>
      <details onToggle={ev=>show(ev.currentTarget.open)}><summary>Model drivers &amp; evaluation history</summary>
        {open && (playing?<p>Pause to inspect the evaluation.</p>:<>
          {h.drivers?.length>0 && <Drivers drivers={h.drivers}/>}
          <ProbTimeline t={times} p={probabilities} events={e.flares} nowLine={h.t} height={226}/>
          {e.stats?.slice(2).map(stat=><p key={stat.label}>{stat.label} · {stat.value}</p>)}
        </>)}
      </details>
    </>:<p>Hourly evaluation unavailable.</p>}
  </div>
}
