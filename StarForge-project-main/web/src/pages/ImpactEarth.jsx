import {useEffect,useRef,useState} from 'react'
import {Pause,Play,Orbit} from 'lucide-react'
import {useMotionPreference} from '../journey/scroll'

export default function ImpactEarth() {
  const reduced = useMotionPreference()
  // A change to the OS preference resets playback to its accessible default.
  return <EarthView key={String(reduced)} reduced={reduced}/>
}

function EarthView({reduced}) {
  const [started,start] = useState(!reduced)
  const [paused,setPaused] = useState(false)
  const [field,setField] = useState(false)
  const [failed,setFailed] = useState(false)
  const [ready,setReady] = useState(false)
  const canvas = useRef(null)
  const scene = useRef(null)
  const animate = !failed && started

  useEffect(()=>{
    if (!animate) return
    let active=true
    const fallback=()=>{if(active)setFailed(true)}
    import('./earthScene').then(({mountEarth})=>{
      if (!active) return
      scene.current=mountEarth(canvas.current,()=>setReady(true),fallback)
    }).catch(fallback)
    return ()=>{
      active=false
      scene.current?.dispose()
      scene.current=null
    }
  },[animate])
  function playback() {
    if (!started) {start(true);return}
    scene.current?.pause(!paused)
    setPaused(!paused)
  }

  return <>
    <div className="earth-stage" aria-hidden="true">
      <div className="earth-planet">
        {field && <svg viewBox="0 0 100 100" className="earth-field" fill="none" stroke="url(#field-fade)">
          <defs>
            <linearGradient id="field-fade" gradientUnits="userSpaceOnUse" x1="7" y1="11" x2="15" y2="18">
              <stop stopColor="currentColor" stopOpacity="0"/>
              <stop offset="1" stopColor="currentColor"/>
            </linearGradient>
          </defs>
          {/* Schematic meridian loops, deliberately independent of NOAA readings. */}
          {[13,19,25,31].map((d,i)=><path key={d} strokeWidth=".13" opacity={.87-i*.14}
            d={`M 42 5 C ${-d} ${-d} ${-d-8} ${100+d} 42 95 M 58 5 C ${100+d} ${-d} ${108+d} ${100+d} 58 95`}/>)}
        </svg>}
        <div className="earth-surface">
          {animate && <canvas ref={canvas} data-rendered={ready}/>}
        </div>
      </div>
    </div>
    <div className="earth-controls">
      <span>{field?'Illustrative field lines':'Earth illustration'}</span>
      <button type="button" aria-pressed={field} onClick={()=>setField(!field)}>
        <Orbit size={16} aria-hidden="true"/>Magnetic field
      </button>
      {!failed && (!started || ready) && <button type="button" aria-label={!started?'Start Earth rotation':paused?'Resume Earth rotation':'Pause Earth rotation'}
        onClick={playback}>{!started||paused?<Play size={15}/>:<Pause size={15}/>}</button>}
    </div>
  </>
}
