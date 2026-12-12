import {lazy,Suspense,useEffect,useState} from 'react'
import {Menu,X,ChevronDown,ArrowUpRight} from 'lucide-react'
import {MotionConfig} from 'framer-motion'
import Home from './pages/Home'
import {OpeningNav} from './journey/Hero'
import {useApi} from './api'
import './briefing.css'
import './mission.css'

const sections=[
 ['home','Journey',Home],
 ['live','Live forecast',lazy(()=>import('./pages/Live'))],
 ['explorer','Solar explorer',lazy(()=>import('./pages/Explorer'))],
 ['impact','Earth impact',lazy(()=>import('./pages/Impact'))],
 ['replay','Storm replay',lazy(()=>import('./pages/Replay'))],
 ['business','Business intelligence',lazy(()=>import('./business/Organizations'))],
 ['skill','Performance',lazy(()=>import('./pages/Skill'))],
 ['noaa','NOAA comparison',lazy(()=>import('./pages/Compare'))],
 ['method','How it works',lazy(()=>import('./pages/Method'))],
 ['research','Research & sources',lazy(()=>import('./pages/Research'))],
]
function Brand({onClick}){
 return <a href="#home" onClick={onClick} className="wordmark" aria-label="HelioSentry home">
   <svg viewBox="0 0 44 44" width="40" height="40" fill="none" aria-hidden="true">
     <circle cx="22" cy="22" r="14" stroke="currentColor" strokeWidth="3"/>
     <path d="M7 29Q21 10 37 15Q24 18 7 29" fill="currentColor"/>
     <ellipse cx="22" cy="22" rx="23" ry="6" transform="rotate(-30 22 22)" stroke="currentColor" strokeWidth="1.7"/>
   </svg>HELIO<span>SENTRY</span>
 </a>
}
export default function App(){
 const [hash,setHash]=useState(location.hash)
 const [menu,setMenu]=useState(false),[more,setMore]=useState(false)
 useEffect(()=>{
   function nav(){setHash(location.hash);setMenu(false);setMore(false);window.scrollTo(0,0)}
   function close(e){
     // The menu icon swaps on click, so its original SVG may already be detached.
     if(e.key==='Escape'||(e.type==='click'&&!e.composedPath().some(node=>node.classList?.contains('mast')))){
       setMenu(false);setMore(false)
     }
   }
   window.addEventListener('hashchange',nav);document.addEventListener('keydown',close);document.addEventListener('click',close)
   return ()=>{window.removeEventListener('hashchange',nav);document.removeEventListener('keydown',close);document.removeEventListener('click',close)}
 },[])
 const replayId=hash.match(/^#replay\/([a-z0-9_-]+)$/i)?.[1]
 const route=replayId?'#replay':hash.startsWith('#impact/')?'#impact':hash
 const [tab,,Page]=sections.find(([key])=>'#'+key===route)||sections[0]
 const health=useApi('/api/health',30000),now=useApi('/api/now',60000),model=useApi('/api/model')
 const s=now.data,h=health.data
 const mode=!s?(now.error?'offline':'connecting'):Date.parse(s.valid_until)<=Date.now()?'expired':
   now.error||health.error||h?.error||h?.stale||s.stale||!h?.ok||h.context?.refreshed===false||Date.now()-Date.parse(s.issued)>900000?'cached':'live'
 const label={live:'Live data',connecting:'Connecting',expired:'Expired',offline:'Offline',cached:'Updates paused'}
 const entry=([key,name])=><a key={key} href={'#'+key} aria-current={key===tab?'page':undefined}
   onClick={()=>{setMore(false);setMenu(false)}}>{name}</a>
 return <MotionConfig reducedMotion="user"><div className="mission">
   <a className="skip-link" href="#main-content" onClick={event=>{event.preventDefault();document.getElementById('main-content')?.focus()}}>Skip to content</a>
   {tab==='home' ? <OpeningNav sections={sections} status={label[mode]} live={mode==='live'}
     brand={<Brand onClick={event=>{
       event.preventDefault()
       document.getElementById('flight-start')?.focus({preventScroll:true})
       window.scrollTo(0,0)
     }}/>}/> : <header className="mast"><div className="frame mast-inner">
     <Brand/>
     <nav id="primary-nav" className={menu?'expanded':''} aria-label="Primary">
       {sections.slice(0,6).map(entry)}
       <div className="more">
         <button className={sections.slice(6).some(([key])=>key===tab)?'section-active':undefined} aria-controls="science-nav" aria-expanded={more} onClick={()=>setMore(!more)}>Science <ChevronDown size={14}/></button>
         <div id="science-nav" className="submenu" hidden={!more}>{sections.slice(6).map(entry)}</div>
       </div>
     </nav>
     <a className={'feed '+(mode==='live'&&tab!=='replay'?'on':'')} href={tab==='replay'?'#replay':'#live'}><i/>{tab==='replay'?'Archive':label[mode]}</a>
     <button className="menubtn" aria-controls="primary-nav" aria-expanded={menu} aria-label={menu?'Close navigation':'Open navigation'} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
   </div></header>}
   <main id="main-content" tabIndex={-1} key={tab} className={tab==='home'?'':'frame inner'}>
    <Suspense fallback={<p role="status" className="notice">Loading {sections.find(s=>s[0]===tab)[1]}…</p>}>
      <Page key={replayId} entry={hash} initialEvent={replayId} now={now} mode={mode} model={model.data}/>
    </Suspense>
   </main>
   <footer className="frame foot"><span>STARFORGE &nbsp; / &nbsp; SW-2 &nbsp; · &nbsp; Experimental forecast</span>
    <a href="#research">Data sources</a><a href="/HelioSentry.html">Offline demo <ArrowUpRight size={14}/></a>
    <a href="https://www.spaceweather.gov/products/alerts-watches-and-warnings" target="_blank" rel="noreferrer">NOAA alerts <ArrowUpRight size={14}/></a>
   </footer>
 </div></MotionConfig>
}
