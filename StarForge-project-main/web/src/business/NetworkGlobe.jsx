import {useEffect,useMemo,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,Hand,LocateFixed,Minus,Moon,Pause,Play,Plus,Sun,Sunrise} from 'lucide-react'
import {utc} from '../api'
import {samples,steps} from './daylight'
import {coordinates} from './dashboardData'

const examples=[
  ['Mumbai',19.08,72.88],['London',51.51,-.13],['New York',40.71,-74.01],
  ['São Paulo',-23.55,-46.63],['Cape Town',-33.92,18.42],['Singapore',1.35,103.82],
  ['Tokyo',35.68,139.69],['Sydney',-33.87,151.21],
].map(([label,latitude,longitude])=>({label,latitude,longitude}))
const colors={Sunlit:'#ffa15a',Night:'#4769b7','Near horizon':'#ffe4ab'}
const coord=(n,positive,negative)=>Math.abs(n).toFixed(2)+'°'+(n>=0?positive:negative)

function Rings(){
  return <svg className="bo-rings" viewBox="-300 -300 600 600" aria-hidden="true" fill="none">
    <g stroke="#a9d5ff">
      <circle r="267" opacity=".29" strokeWidth="1" strokeDasharray="1 6"/>
      <circle r="280" opacity=".27" strokeWidth=".7"/>
      <circle r="273" opacity=".46" strokeWidth="7" strokeDasharray="1 34.735"/>
      <circle r="280" stroke="#ffac6a" strokeWidth="2" strokeDasharray="75 805" transform="rotate(-40)"/>
      <g transform="rotate(-24)">
        <ellipse rx="354" ry="109" opacity=".32"/>
        <ellipse rx="395" ry="132" strokeDasharray="3 6" opacity=".43"/>
        <circle cx="-354" r="4" fill="#fff"/>
        <circle cx="354" r="4" fill="#fff"/>
      </g>
      <g transform="rotate(36)">
        <ellipse rx="327" ry="86" opacity=".28"/>
        <circle cx="327" r="3" fill="#a9d5ff"/>
      </g>
    </g>
  </svg>
}

// Rotate the view, never the observation time or the selected site's coordinates.
function followScroll(canvas,globe) {
  const stage=canvas.closest('.bo-hero')
  const view=canvas.closest('.bo-viewport')
  const motion=matchMedia('(min-width: 961px) and (prefers-reduced-motion: no-preference)')
  let frame=0
  function update() {
    frame=0
    const rect=stage.getBoundingClientRect()
    const distance=Math.max(1,rect.height-view.offsetHeight)
    const progress=motion.matches ? Math.min(1,Math.max(0,-rect.top/distance)) : 0
    globe.orbit(progress)
    view.style.setProperty('--travel',progress)
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(update)}
  const resize=new ResizeObserver(schedule)
  resize.observe(stage)
  window.addEventListener('scroll',schedule,{passive:true})
  motion.addEventListener('change',schedule)
  update()
  return ()=>{
    resize.disconnect()
    cancelAnimationFrame(frame)
    window.removeEventListener('scroll',schedule)
    motion.removeEventListener('change',schedule)
  }
}

function Earth({site,sun,journey}) {
  const canvas=useRef(null), pin=useRef(null), api=useRef(null), drag=useRef(null)
  const [zoom,setZoom]=useState(1)
  const [center,setCenter]=useState(0)
  const [failed,fail]=useState(false)
  const last=useRef({})
  useEffect(()=>{
    if(failed)return
    let active=true
    let cleanup

    import('./globeRenderer').then(({createGlobe})=>{
      if(!active)return
      api.current=createGlobe(canvas.current,(left,top,visible)=>{
        pin.current.style.left=left+'%'
        pin.current.style.top=top+'%'
        pin.current.dataset.side=left>59?'left':'right'
        pin.current.hidden=!visible || Math.max(Math.abs(left-50),Math.abs(top-50))>48
        canvas.current.dataset.ready='true'
      },()=>fail(true))
      const state=last.current
      api.current.update(state.site,state.sun,state.zoom,true)
      if(journey) cleanup=followScroll(canvas.current,api.current)
    }).catch(()=>{if(active)fail(true)})
    return ()=>{active=false;cleanup?.();api.current?.dispose();api.current=null}
  },[failed,journey])
  useEffect(()=>{
    api.current?.update(site,sun,zoom,last.current.site!==site || last.current.center!==center)
    last.current={site,sun,zoom,center}
  },[site,sun,zoom,center])
  function move(e){
    const prev=drag.current
    if(!prev || prev.pointerId!==e.pointerId)return
    const size=e.currentTarget.clientWidth
    api.current?.drag((e.clientX-prev.clientX)/size,(e.clientY-prev.clientY)/size)
    drag.current=e
  }
  return <div className="bo-viewport">
    {failed ? <div className="bo-flat" aria-label="Selected location on a flat world map" role="img">
      <i className="bo-pin" style={{left:(site.longitude+180)/3.6+'%',top:(90-site.latitude)/1.8+'%'}}/>
    </div> : <>
      <div className="bo-sphere">
        <Rings/>
        <canvas ref={canvas} tabIndex={0} aria-label="Rotate Earth by dragging or using arrow keys" role="group"
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current=e}}
          onPointerMove={move} onLostPointerCapture={()=>{drag.current=null}}
          onKeyDown={e=>{
            const delta={ArrowLeft:[-.07,0],ArrowRight:[.07,0],ArrowUp:[0,-.07],ArrowDown:[0,.07]}[e.key]
            if(delta){e.preventDefault();api.current?.drag(...delta)}
          }}/>
        <i className="bo-pin" ref={pin} hidden aria-hidden="true"><span>{site.label||'Site '+(site.index+1)}</span></i>
      </div>
      <span className="bo-drag" aria-hidden="true"><Hand size={13}/>Drag to rotate</span>
      <div className="bo-tools">
        <button title="Zoom in" aria-label="Zoom in" disabled={zoom>=1.6} onClick={()=>setZoom(zoom+.25)}><Plus/></button>
        <button title="Zoom out" aria-label="Zoom out" disabled={zoom<=1} onClick={()=>setZoom(zoom-.25)}><Minus/></button>
        <button title="Recenter on site" aria-label="Recenter on site" onClick={()=>{setCenter(center+1);setZoom(1)}}><LocateFixed/></button>
      </div>
    </>}
  </div>
}

function Explorer({sites,start,example,children,chapters}) {
  const [index,select]=useState(0)
  const [step,seek]=useState(0)
  const [playing,play]=useState(false)
  const site=sites[index]||sites[0]
  const data=useMemo(()=>samples(site,start),[site,start])
  const {time,sun,altitude,light}=data[step]
  const Light=light==='Sunlit'?Sun:light==='Night'?Moon:Sunrise
  const track=useMemo(()=>data.map(({light},i)=>colors[light]+' '+100*i/steps+'%').join(','),[data])
  useEffect(()=>{
    if(!playing)return
    const timer=setInterval(()=>seek(n=>(n+1)%(steps+1)),140)
    return ()=>clearInterval(timer)
  },[playing])
  return <section className={'bo-stage'+(example?' bo-hero':' bo-saved')} aria-label="Daylight explorer">
    <div className="bo-scene">
      <div className="bo-copy">
        {children}
        <div className="bo-location">
          <span>{example?'City daylight explorer':'Operating site'}</span>
          <div>
            {sites.length>1 && <button aria-label="Previous location" onClick={()=>select((index+sites.length-1)%sites.length)}><ChevronLeft/></button>}
            <select aria-label="Daylight location" value={index} onChange={e=>select(Number(e.target.value))}>
              {sites.map((s,i)=><option key={i} value={i}>{s.label||'Site '+(s.index+1)}</option>)}
            </select>
            {sites.length>1 && <button aria-label="Next location" onClick={()=>select((index+1)%sites.length)}><ChevronRight/></button>}
            <small>{coord(site.latitude,'N','S')} &nbsp; {coord(site.longitude,'E','W')}</small>
          </div>
        </div>
      </div>
      <Earth sun={sun} site={site} journey={!!chapters}/>
    </div>
    <div className="bo-clock">
      <div className="bo-state"><Light/><div><strong>{light}</strong><span>Sun elevation {altitude.toFixed(1)}°</span></div></div>
      <button className="bo-play" aria-label={playing?'Pause daylight':'Play daylight'} onClick={()=>play(!playing)}>
        {playing?<Pause/>:<Play/>}
      </button>
      <div className="bo-time">
        <input type="range" min="0" max={steps} step="1" value={step} aria-label="Daylight over 24 hours"
          aria-valuetext={utc(time)+' · '+light} style={{backgroundImage:'linear-gradient(to right,'+track+')'}}
          onChange={e=>{play(false);seek(+e.target.value)}}/>
        <div>{[0,6,12,18,24].map(h=><span key={h}>{h?'+'+h+'h':example?'Start':'Issue'}</span>)}</div>
      </div>
      <button className="bo-date" title="Return to start" onClick={()=>{play(false);seek(0)}}>
        <strong>{utc(time,false)}</strong><span>{utc(time).slice(0,10)} · Reset</span>
      </button>
    </div>
    {chapters}
  </section>
}

export default function NetworkGlobe({assessment,children,chapters}) {
  const [today]=useState(()=>Math.floor(Date.now()/60000)*60000)
  const profile=assessment?.business_context
  const sites=useMemo(()=>profile?profile.locations.map((s,index)=>({...s,index})).filter(coordinates):examples,[profile])
  if(!sites.length)return null
  return <Explorer sites={sites} start={assessment?Date.parse(assessment.prediction.issued):today} example={!assessment} chapters={chapters}>
    {children||<>
      <div className="bi-kicker">Site explorer / 24 hours</div>
      <h2>Follow the daylight</h2>
      <p>Scrub through the saved forecast window to see sunlight at each registered site. Ground lighting alone cannot establish an impact or predict flare timing.</p>
      <a href="https://gml.noaa.gov/grad/solcalc/solareqns.PDF" target="_blank" rel="noreferrer">NOAA solar geometry ↗</a>
    </>}
  </Explorer>
}
