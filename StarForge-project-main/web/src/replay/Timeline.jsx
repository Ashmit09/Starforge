import {memo,useId} from 'react'
import {Play,Pause,SkipBack,SkipForward,ArrowLeftRight} from 'lucide-react'

const left=(e,m)=>100*m/(e.length-1)+'%'
const y=v=>Math.max(2,Math.min(99,(-3-Math.log10(v))*20+5))
const Trace=memo(function Trace({event:e}) {
  const id=useId()
  let d='',area='',last=null
  const x=m=>(m*1200/(e.length-1)).toFixed(2)
  for(let m=0;m<e.length;m+=5){
    const v=e.flux.get(m)
    if(!v) continue
    const point=x(m)+' '+y(v).toFixed(2)
    const gap=last===null || last+5!==m
    d+=(gap?'M':'L')+point
    if(gap) area+=(last===null?'':'L'+x(last)+' 100Z')+'M'+x(m)+' 100'
    area+='L'+point
    last=m
  }
  if(last!==null) area+='L'+x(last)+' 100Z'
  return <>
    <svg viewBox="0 0 1200 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="#ff8526" stopOpacity=".65"/><stop offset="1" stopColor="#ff6b12" stopOpacity="0"/></linearGradient></defs>
      <path d={area} fill={'url(#'+id+')'}/>
      <path d={d} stroke="#ffac63" strokeWidth="1.25" vectorEffect="non-scaling-stroke" fill="none"/>
    </svg>
    {['X','M','C','B'].map((c,i)=><span className="sr-grid" style={{top:(25+i*20)+'%'}} key={c}>{c}</span>)}
    {e.flares.map(f=><i key={f.peak} className={'sr-tick '+f.cls[0]} style={{left:left(e,f.m)}}/>)}
    <div className="sr-axis">{[0,.25,.5,.75,1].map(k=><span key={k}>{e.iso(Math.floor(k*(e.length-1))).slice(5,10)}</span>)}</div>
  </>
})

export default function Timeline({event:e,s,m,seek,playing,toggle,rate,setRate,frames}) {
  return <div className="sr-timeline">
    <div className="sr-legend"><span>GOES X-rays · 0.1–0.8 nm · log scale</span><span>│ M <em>│ X</em> {frames.length>0 && '◆ SDO'}</span></div>
    <div className="sr-plot">
      <Trace event={e}/>
      {frames.map(f=><span key={f.id} className="sr-frame" style={{left:left(e,f.m)}}>◆</span>)}
      <div className="sr-hand" style={{left:left(e,m)}}>{s.value && <i style={{top:y(s.value)+'%'}}/>}</div>
      <input aria-label="Replay time" aria-valuetext={s.time} type="range" min={0} max={e.length-1} value={m} onChange={ev=>seek(+ev.target.value)}/>
    </div>
    <div className="sr-controls">
      <button disabled={!s.previous} aria-label="Previous peak" onClick={()=>seek(s.previous.m)}><SkipBack size={17}/></button>
      <button className="sr-play" aria-label={playing?'Pause':'Play replay'} onClick={toggle}>{playing?<Pause size={19}/>:<Play size={19}/>}</button>
      <button disabled={!s.next} aria-label="Next peak" onClick={()=>seek(s.next.m)}><SkipForward size={17}/></button>
      <button onClick={()=>setRate(-rate)} aria-label="Reverse playback" aria-pressed={rate<0}><ArrowLeftRight size={15}/>{rate<0?'Reverse':'Forward'}</button>
      <select aria-label="Replay speed" value={Math.abs(rate)} onChange={ev=>setRate(Math.sign(rate)*Number(ev.target.value))}>
        {[.25,1,4,8].map(v=><option key={v} value={v}>{v===.25?'15 min':v+' h'}/s</option>)}
      </select>
      <select aria-label="Jump to recorded flare" disabled={!e.flares.length} value={s.latest?.m===m?m:''} onChange={ev=>seek(+ev.target.value)}>
        <option value="" disabled>{e.flares.length?'Jump to flare':'No peaks'}</option>
        {e.flares.map(f=><option key={f.peak} value={f.m}>{f.cls} · {f.peak.slice(5,16).replace('T',' ')}</option>)}
      </select>
      {e.strongest && <button className="sr-bright" onClick={()=>seek(e.strongest.m)}>Peak {e.strongest.cls} ↗</button>}
    </div>
  </div>
}
