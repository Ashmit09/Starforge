import { useLayoutEffect, useRef } from 'react'
import { ArrowDownRight, ArrowUpRight, ChevronDown, RadioTower, Satellite, Zap } from 'lucide-react'
import { briefingMarkup, updateBriefing } from '../briefing'
import { Status } from '../components/Readings'
import IndustryArt from '../business/IndustryArt'
import { status } from '../solar/telemetryData'
import { Bulletins, Source } from '../solar/Telemetry'
import { useApi, utc } from '../api'
import ImpactEarth from './ImpactEarth'
import './impact.css'

const scales = [
  {
    key:'R', Icon:RadioTower, title:'Radio blackouts',
    summary:'Solar flares can weaken high-frequency radio signals on Earth’s sunlit side.',
    details:[
      'X-rays from a flare can make the upper atmosphere absorb more radio waves.',
      'Long-distance radio calls can fade or briefly cut out.',
      'Aircraft and ships using high-frequency radio on sunlit routes.',
      'The effect depends on the signal path. A blackout need not affect every radio service.',
    ],
  },
  {
    key:'S', Icon:Satellite, title:'Solar radiation storms',
    summary:'Energetic particles from the Sun can pose a risk to astronauts and spacecraft.',
    details:[
      'Fast-moving protons from the Sun can reach space near Earth.',
      'Exposure can rise for astronauts, particularly during spacewalks.',
      'Spacecraft electronics, satellite cameras and radio links near the poles.',
      'NOAA uses particle measurements for this scale. Flare strength alone cannot tell you the radiation level.',
    ],
  },
  {
    key:'G', Icon:Zap, title:'Geomagnetic storms',
    summary:'Changes in Earth’s magnetic field can affect satellites, navigation and power grids.',
    details:[
      'Changes in the solar wind can disturb Earth’s magnetic field.',
      'Navigation can become less accurate and electrical currents can build up in long power lines.',
      'Satellite operations, GPS receivers and power grid equipment.',
      'A solar flare alone cannot establish a geomagnetic storm. The global level cannot predict a local outage.',
    ],
  },
]

const questions = ['What causes it?', 'Why does it matter?', 'What could be affected?', 'What should visitors know?']
const levels = ['Quiet','Minor','Moderate','Strong','Severe','Extreme']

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

function ScaleCard({reading}) {
  const {key,Icon,title,summary,details,value,current,code} = reading
  return <article>
    <details name="earth-scales">
      <summary>
        <span className="earth-level">
          <Icon size={26} aria-hidden="true"/>
          <span>{current ? levels[value] : value===null ? 'Unavailable' : 'Last reported'}</span>
          <strong>{code}</strong>
        </span>
        <h3>{title}</h3>
        <span className="earth-description">{summary}</span>
        <span className="earth-steps" aria-hidden="true">
          {[1,2,3,4,5].map(n=><span key={n} data-filled={current && value>=n}>{key}{n}</span>)}
        </span>
        <span className="earth-toggle">What this means <ChevronDown size={17} aria-hidden="true"/></span>
      </summary>
      <Answers prompts={questions} details={details}/>
    </details>
  </article>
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

function ImpactStories() {
  return <section className="earth-section" aria-labelledby="stories-heading">
    <div className="earth-heading">
      <div>
        <p className="hero-caption">Real-world impacts</p>
        <h2 id="stories-heading">Where space weather matters</h2>
      </div>
    </div>
    <p className="story-note">These illustrations explain possible effects. They do not indicate live conditions or confirmed disruptions.</p>
    <div className="earth-cards earth-stories">
      {impacts.map(({industry,title,summary,details})=><article key={industry}>
        <details name="earth-stories">
          <summary>
            <span className="story-art" aria-hidden="true">
              <span className="earth-surface"/>
              <IndustryArt industry={industry}/>
              {industry==='telecommunications' && <svg className="story-link" viewBox="0 0 240 120" preserveAspectRatio="none">
                <path d="M20 109Q120 -58 220 109" stroke="currentColor" fill="none" strokeDasharray="4 4"/>
                <circle cx="20" cy="109" r="3"/><circle cx="220" cy="109" r="3"/>
              </svg>}
            </span>
            <h3>{title}</h3>
            <span className="earth-description">{summary}</span>
            <span className="earth-toggle">How it happens <ChevronDown size={17} aria-hidden="true"/></span>
          </summary>
          <Answers prompts={impactQuestions} details={details}/>
        </details>
      </article>)}
    </div>
  </section>
}

const alerts = 'https://www.spaceweather.gov/products/alerts-watches-and-warnings'

function Overview({ observed, readings, onExplore }) {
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
          <button onClick={onExplore}>Explore effects <ArrowDownRight size={17} aria-hidden="true"/></button>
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
          <dd>{code}</dd>
        </div>)}
      </dl>
    </section>
  </>
}

export default function Impact({ now, mode }) {
  const ref = useRef(null)
  const effects = useRef(null)
  const forecast = now.data
  const observed = useApi('/api/scales', 60_000)
  const readings = readingsFor(observed)
  useLayoutEffect(() => {
    if (!forecast) return
    if (!ref.current.firstChild) {
      ref.current.innerHTML = briefingMarkup()
        .replace('<h1>Operations briefing</h1>', '<h2>Operations briefing</h2>')
        .replace('/*SUN*/', '<img src="/sol.png" loading="lazy" alt="" />')
    }
    updateBriefing(ref.current, {
      p: forecast.probability,
      issued: forecast.issued,
      drivers: forecast.drivers.map(d => [d.direction, d.text]),
      mode,
      alert: forecast.alert,
    })
  }, [forecast, mode])

  function explore() {
    effects.current.focus({preventScroll:true})
    effects.current.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
  }

  return <div className="earth-center">
    <Overview observed={observed} readings={readings} onExplore={explore}/>
    <section className="earth-section" aria-labelledby="scale-heading">
      <div className="earth-heading">
        <div>
          <p className="hero-caption">NOAA space-weather scales</p>
          <h2 id="scale-heading" tabIndex={-1} ref={effects}>What do R, S and G mean?</h2>
        </div>
        <a href="https://www.spaceweather.gov/noaa-scales-explanation">Scale definitions <ArrowUpRight size={16} aria-hidden="true"/></a>
      </div>
      <div className="earth-cards">
        {readings.map(reading=><ScaleCard key={reading.key} reading={reading}/>)}
      </div>
      <div className="earth-sources">
        <p>Each scale runs from 1 (minor) to 5 (extreme). Zero means activity is below the first threshold.</p>
        {observed.data && <Source label="NOAA SWPC observed scales" meta={observed.data.meta} error={observed.error} date={false}/>}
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
    </section>
    <ImpactStories/>
    <div className="earth-section earth-notices">
      <p className="hero-caption">Alerts &amp; advisories</p>
      <Bulletins/>
    </div>
    <div className="earth-section earth-operations">
      <p className="hero-caption">HelioSentry / Model forecast</p>
      <Status now={now} mode={mode}/>
      <div ref={ref} className="impact" hidden={!forecast}/>
    </div>
  </div>
}
