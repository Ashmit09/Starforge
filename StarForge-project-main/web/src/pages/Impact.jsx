import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Bell, BriefcaseBusiness, Globe2, Layers, RadioTower, Satellite, Zap, Activity } from 'lucide-react'
import IndustryArt from '../business/IndustryArt'
import { status } from '../solar/telemetryData'
import { Bulletins, Source } from '../solar/Telemetry'
import { useApi, utc } from '../api'
import ImpactEarth from './ImpactEarth'
import Operations from './ImpactOperations'
import { levels, reference, scaleGuide } from './impactLevels'
import {describeBulletin,feedState} from '../solar/bulletinData'
import './impact.css'

const scales = [
  {
    key:'R', Icon:RadioTower, title:'Radio blackouts',
    summary:'Solar flares can weaken high-frequency radio signals on Earth’s sunlit side.',
  },
  {
    key:'S', Icon:Satellite, title:'Solar radiation storms',
    summary:'Energetic particles from the Sun can pose a risk to astronauts and spacecraft.',
  },
  {
    key:'G', Icon:Zap, title:'Geomagnetic storms',
    summary:'Changes in Earth’s magnetic field can affect satellites, navigation and power grids.',
  },
]

function readingsFor({data,error}) {
  const current = status(data?.meta,error)==='current' &&
    Number.isFinite(Date.parse(data.observed)) && Date.parse(data.meta.expires_at)>Date.now()
  return scales.map(scale=>{
    const value = data?.[scale.key]
    const valid = Number.isInteger(value) && value>=0 && value<=5
    return {...scale, value:valid ? value : null, current:current && valid,
      code:valid ? scale.key+value : '—'}
  })
}

function Answers({prompts, details}) {
  return <dl>{prompts.map((question,i)=><div key={question}>
    <dt>{question}</dt><dd>{details[i]}</dd>
  </div>)}</dl>
}


function LevelLinks({reading, selected}) {
  return <div className="earth-steps" role="group" aria-label={reading.title+' reference levels'}>
    {levels.map((name,n)=><a key={n} href={'#impact/scales/'+reading.key+n}
      aria-current={selected===n?'page':undefined} title={name}>{reading.key}{n}</a>)}
  </div>
}

function LevelSlide({reading, selected, observed}) {
  const {key,Icon,title,summary,current,code}=reading
  const guide=reference[key]
  const [threshold,effects]=guide.levels[selected]
  return <section className="earth-detail" data-scale={key}>
    <div className="level-plate">
      <p className="hero-caption">Educational reference</p>
      <strong>{key}{selected}</strong>
      <span>{levels[selected]}</span>
      <LevelLinks reading={reading} selected={selected}/>
    </div>
    <div>
      <p className="hero-caption"><Icon size={17}/> NOAA scale guide</p>
      <h1>{title}</h1>
      <p>{summary}</p>
      <dl>
        <div><dt>{guide.measure}</dt><dd>{threshold}{selected===0?' · NOAA’s named levels start at 1.':' threshold'}</dd></div>
        <div><dt>Possible effects</dt><dd>{effects}</dd></div>
        <div><dt>What to monitor</dt><dd>{guide.monitor}</dd></div>
      </dl>
      <p className="level-observation">{current?'NOAA observed':reading.value===null?'Observation unavailable':'Last reported · updates delayed'} <b>{code}</b>
        {observed.data && <time dateTime={observed.data.observed}>{utc(observed.data.observed)}</time>}
      </p>
      <a className="earth-reference" href={scaleGuide} target="_blank" rel="noreferrer">Official NOAA scale definitions <ArrowUpRight size={15}/></a>
    </div>
  </section>
}

const impactQuestions = ['What can be affected?', 'Why can it happen?', 'What conditions matter?', 'What should visitors understand?']
const impacts = [
  {
    industry:'satellite_operations', title:'Satellites',
    summary:'Depending on the event, satellite signals can weaken or navigation can become less precise.',
    details:[
      'Satellite calls, data links and GPS positioning.',
      'Changes in the upper atmosphere can delay or weaken signals on their way to Earth.',
      'Signal paths and storm intensity matter. Radiation risk to electronics depends on measured particle levels.',
      'An inaccurate GPS position alone does not mean a satellite has failed.',
    ],
  },
  {
    industry:'aviation', title:'Aviation',
    summary:'On some routes, especially near the poles, crews may have trouble reaching ground stations by radio.',
    details:[
      'Long-range high-frequency (HF) radio and satellite navigation (GNSS).',
      'The upper atmosphere can absorb radio waves or delay navigation signals.',
      'Assessing radiation risk requires particle data, route, altitude and flight time.',
      'Crews may switch frequencies. A flare alone does not require a diversion.',
    ],
  },
  {
    industry:'telecommunications', title:'Radio communication',
    summary:'On Earth’s sunlit side, a solar flare can briefly interrupt long-distance radio calls.',
    details:[
      'High-frequency (HF) links used by ships, aircraft and amateur radio operators.',
      'X-rays from a flare can make the upper atmosphere absorb more of the signal.',
      'Frequency and daylight along the signal path both matter.',
      'An HF blackout does not mean local mobile phone networks are down.',
    ],
  },
  {
    industry:'power_infrastructure', title:'Power infrastructure',
    summary:'During strong geomagnetic storms, extra current can flow through long power lines.',
    details:[
      'Transmission lines and the transformers connected to them.',
      'Changes in Earth’s magnetic field can induce currents that heat transformers.',
      'Operators monitor local magnetic changes. Ground conductivity and grid design also matter.',
      'Flare strength alone cannot tell us whether a geomagnetic storm or a local outage will occur.',
    ],
  },
]


function StoryArt({industry}) {
  return <span className="story-art" data-industry={industry} aria-hidden="true">
    <span className="earth-surface"/>
    <IndustryArt industry={industry}/>
    {industry==='telecommunications' && <svg className="story-link" viewBox="0 0 240 120" preserveAspectRatio="none">
      <path d="M20 109Q120 -58 220 109" stroke="currentColor" fill="none" strokeDasharray="4 4"/>
      <circle cx="20" cy="109" r="3"/><circle cx="220" cy="109" r="3"/>
    </svg>}
  </span>
}

function ImpactSlide({item}) {
  return <section className="earth-detail" data-industry={item.industry}>
    <StoryArt industry={item.industry}/>
    <div>
      <p className="hero-caption">Illustration / Possible effects</p>
      <h1>{item.title}</h1>
      <p>{item.summary}</p>
      <Answers prompts={impactQuestions} details={item.details}/>
    </div>
  </section>
}

function ImpactStories() {
  const [index,select]=useState(0)
  const item=impacts[index]
  return <section className="earth-hero orbit-story">
    <ImpactEarth/>
    <div className="orbit-copy">
      <p className="hero-caption">Possible effects / 0{index+1} of 04</p>
      <div key={item.industry} className="orbit-beat">
        <h1>{item.title}</h1>
        <p>{item.summary}</p>
        <a href={'#impact/impacts/'+item.industry}>How it happens <ArrowRight size={17}/></a>
      </div>
      <div className="orbit-picker">{impacts.map((entry,i)=>
        <button key={entry.industry} aria-pressed={i===index} onClick={()=>select(i)}>
          {['Satellites','Aviation','Radio','Power'][i]}</button>)}</div>
      <small>Illustrative only · No disruption confirmed</small>
    </div>
    <div className="orbit-emblem" key={item.industry}><IndustryArt industry={item.industry}/></div>
  </section>
}

function NoticeJourney() {
  const feed=useApi('/api/alerts',120000)
  const [selected,select]=useState(null)
  const items=feed.data?.items || []
  const index=Math.max(0,items.findIndex(i=>i.product+i.issued===selected))
  const item=items[index]
  const notice=item && describeBulletin(item)
  function move(delta) {
    const next=items[index+delta]
    select(next.product+next.issued)
  }
  return <>
    <section className="earth-hero orbit-story">
      <ImpactEarth/>
      <div className="orbit-copy">
        <p className="hero-caption">NOAA bulletins · {feedState(feed.data?.meta,feed.error)}</p>
        {item ? <>
          <div className="orbit-beat" key={item.product+item.issued}>
            <h1>{notice.subject}</h1>
            <p>{notice.what}</p>
            <small>{notice.kind} · Issued {utc(item.issued)} · May have expired or changed</small>
          </div>
          <div className="orbit-picker">
            <button disabled={!index} onClick={()=>move(-1)}><ArrowLeft size={16}/> Newer</button>
            <span>{index+1} / {items.length}</span>
            <button disabled={index===items.length-1} onClick={()=>move(1)}>Older <ArrowRight size={16}/></button>
          </div>
          <details key={item.issued}><summary>Why it matters &amp; original notice</summary>
            <p>{notice.why}</p><pre>{item.message}</pre></details>
        </> : <p role="status">{feed.error ? <button onClick={feed.reload}>Feed unavailable · Retry</button> : feed.data?'No notices returned':'Loading NOAA notices…'}</p>}
        <a href={alerts}>Official NOAA alerts <ArrowUpRight size={15}/></a>
      </div>
    </section>
    <details className="orbit-archive"><summary>Browse and filter all notices</summary>
      <Bulletins feed={feed}/>
    </details>
  </>
}

const alerts = 'https://www.spaceweather.gov/products/alerts-watches-and-warnings'

function Overview({ observed, readings }) {
  const { data, error } = observed
  const freshness = status(data?.meta,error)
  const condition = !readings.every(r=>r.current) ? 'Unavailable'
    : readings.some(r=>r.value>0) ? 'Active' : 'Quiet'
  return <>
    <header className="earth-hero">
      <ImpactEarth/>
      <div className="hero-copy">
        <p className="hero-caption">Space weather / Earth systems</p>
        <h1><span>Understanding </span><span>Earth’s </span><span>exposure<b aria-hidden="true">.</b></span></h1>
        <p className="hero-description">See how solar activity can affect radio links, satellite navigation and power grids.</p>
        <div className="hero-actions">
          <button onClick={()=>{location.hash='impact/scales'}}>Explore effects <ArrowRight size={17} aria-hidden="true"/></button>
          <a href={alerts}>Official NOAA alerts <ArrowUpRight size={16} aria-hidden="true"/></a>
        </div>
      </div>
    </header>
    <section className="earth-summary" aria-label="Latest NOAA observations">
      <div role="status">
        <h2>What is happening around Earth?</h2>
        {!data && !error ? <p>Loading NOAA observations…</p> : <>
          <p data-status={condition}>{freshness==='delayed' ? 'Updates delayed' : condition}
            {data && <> · NOAA observed <time dateTime={data.observed}>{utc(data.observed)}</time></>}
          </p>
        </>}
      </div>
      <dl>
        {readings.map(({key,Icon,title,code}) => <div key={key}>
          <dt><Icon aria-hidden="true" size={21}/>{title}</dt>
          <dd>{code==='—' ? code : <a href={'#impact/scales/'+code}>{code}</a>}</dd>
        </div>)}
      </dl>
    </section>
  </>
}


function Scales({readings,observed}) {
  const [key,choose]=useState('R')
  const reading=readings.find(r=>r.key===key)
  return <>
    <section className="earth-hero orbit-story">
      <ImpactEarth/>
      <div className="orbit-copy" data-scale={key}>
        <p className="hero-caption">NOAA / Space weather scales</p>
        <div className="orbit-picker">
          {readings.map(({key:k,Icon,code,title})=><button key={k} aria-label={title+' '+code}
            aria-pressed={key===k} onClick={()=>choose(k)}><Icon size={18}/>{code==='—'?k+' —':code}</button>)}
        </div>
        <div key={key} className="orbit-beat">
          <h1>{reading.title}</h1>
          <p>{reading.summary}</p>
          <small>{reading.current ? 'Observed · '+reading.code+' · '+levels[reading.value] :
            reading.value!==null?'Delayed · Last reported '+reading.code : observed.data || observed.error?'Reading unavailable':'Loading…'}
            {observed.data && ' · '+utc(observed.data.observed)}</small>
        </div>
        <div className="orbit-guide">Explore reference levels <ArrowRight size={15}/></div>
        <LevelLinks reading={reading}/>
        <a href={scaleGuide}>NOAA definitions <ArrowUpRight size={15}/></a>
      </div>
    </section>
    <details className="orbit-archive"><summary>Sources, geomagnetic outlook &amp; illustration</summary>
      <div className="earth-sources">
        <p>Each scale runs from 1 (minor) to 5 (extreme). Zero means activity is below the first threshold.</p>
        {observed.data && <Source label="NOAA SWPC observed scales" meta={observed.data.meta} error={observed.error}/>}
        {observed.data && <p className="impact-outlook">{observed.data.outlook
          ? <>NOAA geomagnetic forecast · <time dateTime={observed.data.outlook.date}>{observed.data.outlook.date} UTC</time> · G{observed.data.outlook.G}
            {status(observed.data.meta,observed.error)!=='current' && ' · Updates delayed'}</>
          : 'Geomagnetic outlook unavailable.'}</p>}
        <details className="earth-credits">
          <summary>About the Earth illustration</summary>
          <p>Rotation is accelerated. Sunlight, cloud motion and magnetic field lines are illustrative and independent of NOAA observations.</p>
          <p>Surface and cloud maps by <a href="https://www.solarsystemscope.com/textures/">Solar System Scope</a> under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Resized and encoded as WebP with simulated lighting.</p>
        </details>
      </div>
    </details>
  </>
}

const views = [
  ['','Overview',Globe2],['scales','NOAA scales',Activity],['impacts','Real-world impacts',Layers],
  ['bulletins','Bulletins',Bell],['operations','Operations briefing',BriefcaseBusiness],
]

export default function Impact({ now, mode, entry }) {
  const observed = useApi('/api/scales', 60_000)
  const readings = readingsFor(observed)
  const [,section,detail] = entry.split('/')
  const view = views.find(([key])=>key===section)?.[0] || ''
  const reading = view==='scales' && /^[RSG][0-5]$/.test(detail) && readings.find(r=>r.key===detail[0])
  const item = view==='impacts' && impacts.find(i=>i.industry===detail)
  const screen = useRef(null)
  const previous = useRef(entry)
  useLayoutEffect(()=>{
    // Keep native browser history and support directly opened reference links.
    if (history.state?.impactBack===undefined) {
      history.replaceState({...history.state,impactBack:previous.current!==entry},'')
    }
    if (previous.current!==entry) screen.current.focus({preventScroll:true})
    previous.current=entry
  },[entry])

  function back() {
    if (history.state?.impactBack) history.back()
    else location.hash=reading||item ? 'impact/'+view : 'impact'
  }

  return <div className="earth-center">
    <nav className="earth-nav" aria-label="Earth Impact Center">
      {view && <button onClick={back}><ArrowLeft size={16}/>Back</button>}
      {views.map(([key,label,Icon])=><a key={key} href={'#impact'+(key?'/'+key:'')}
        aria-current={key===view?'page':undefined}><Icon size={16}/>{label}</a>)}
    </nav>
    <div className="earth-view" ref={screen} key={entry} tabIndex={-1}>
      {!view && <Overview observed={observed} readings={readings}/>}
      {view==='scales' && (reading
        ? <LevelSlide reading={reading} selected={Number(detail[1])} observed={observed}/>
        : <Scales observed={observed} readings={readings}/>)}
      {view==='impacts' && (item ? <ImpactSlide item={item}/> : <ImpactStories/>)}
      {view==='bulletins' && <NoticeJourney/>}
      {view==='operations' && <Operations now={now} mode={mode} observed={observed} readings={readings}/>}
    </div>
  </div>
}
