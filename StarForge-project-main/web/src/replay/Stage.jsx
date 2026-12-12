import {useEffect,useRef,useState} from 'react'
import {Sun,Orbit,Globe2,Plane} from 'lucide-react'
import {sceneAt} from './archive'

const views = [
  [Sun,'Sun','sun-hero','Increased X-rays can disrupt high-frequency radio on Earth’s sunlit side. Check radio blackout reports before attributing a signal loss.'],
  [Orbit,'Transit','deep-space','A solar eruption can send plasma toward Earth. Flare strength alone cannot confirm a coronal mass ejection or its arrival.'],
  [Globe2,'Orbit','earth-poster','Geomagnetic storms can increase satellite drag, shift auroras and induce currents in power lines. Check tracking and grid measurements for actual effects.'],
  [Plane,'Aviation','aviation','Radio disruption can affect long-range flights. Operators can check route advisories and backup communication coverage.']
]

function World({view,m,activity}) {
  const root=useRef(null), canvas=useRef(null), story=useRef(null)
  const replay=useRef(sceneAt(view,m,activity))
  const [ready,setReady]=useState(false)
  useEffect(()=>{replay.current=sceneAt(view,m,activity)},[view,m,activity])
  useEffect(()=>{
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let dispose, closed=false
    const observer=new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting) return
      observer.disconnect()
      import('../journey/flight').then(({mountFlight})=>{
        if (closed) return
        dispose=mountFlight(canvas.current,root.current,{
          replay, aviationStory:story.current, flightState:{current:null},
          timeline:{current:replay.current.target},opening:{current:{zoom:1}},
          rotation:{current:0},setRendering:setReady,
        })
      }).catch(()=>setReady(false))
    })
    observer.observe(root.current)
    return ()=>{closed=true; observer.disconnect(); dispose?.()}
  },[])
  return <div ref={root} className="sr-world" aria-hidden="true" style={{backgroundImage:ready?'none':'url(/'+views[view][2]+'.webp)'}}>
    <canvas ref={canvas}/>
    <div ref={story} data-route="polar"><span/><span data-air-label hidden/></div>
  </div>
}

export default function Stage({event,m,s,seek,view,setView}) {
  const peak=s.latest
  return <div className="sr-stage">
    <World view={view} m={m} activity={s.activity}/>
    <div className="sr-scene-nav" role="group" aria-label="Illustrative camera">
      {views.map(([Icon,title],i)=><button key={title} onClick={()=>setView(i)} aria-pressed={view===i}><Icon size={15}/>{title}</button>)}
    </div>
    <div className="sr-caption">Illustration · {view===0?'glow follows X-rays':'possible effects only'} · no measured trajectory</div>
    <div className="sr-readout">
      <div className="sr-label">{new Date(s.time).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})}</div>
      <time dateTime={s.time}>{s.time.slice(11,16)} <small>UTC</small></time>
      <div className="sr-measures">
        <div><span>5 min max · {event.iso(s.bin).slice(11,16)}</span><b>{s.value?s.value.toExponential(2):'—'} <small>W/m²</small></b></div>
        <div><span>{peak?.m===m?'Flare peak':'Latest M/X peak'}</span>
          {peak?<button onClick={()=>seek(peak.m)}>{peak.cls} <small>{peak.peak.slice(5,10)} · {peak.peak.slice(11,16)}</small></button>:<b>—</b>}</div>
      </div>
      <p><strong>Potential impact</strong> · {views[view][3]}</p>
    </div>
  </div>
}
