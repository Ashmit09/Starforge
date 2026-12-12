import {useState} from 'react'
import {Sun, LocateFixed, MapPin} from 'lucide-react'
import {levels,locationsFor,safeSource} from './dashboardData'
import {List,Time} from './Evidence'

const light = {sunlit:'Sunlit',night:'Night',near_horizon:'Near horizon'}
const siteName = site => site.label || 'Location '+(site.index+1)

export function SiteMap({profile,exposure}) {
  const sites = locationsFor(profile,exposure).filter(s=>s.point && s.sampling)
  const [index,select] = useState(null)
  const active = sites.find(s=>s.index===index) || sites[0]
  if (!active) return <p className="bd-gap">No assessed coordinates are available. Add a latitude and longitude to the organization profile and generate a new assessment to see site illumination.</p>
  return <figure className="bd-map">
    <div className="bd-world" role="group" aria-label="Operating sites with daylight samples">
      <div className="bd-ocean" aria-hidden="true"/>
      {sites.map(site=><button key={site.index} type="button" className="bd-pin"
        style={{left:site.point.x+'%',top:site.point.y+'%'}} title={siteName(site)}
        aria-label={'Locate '+siteName(site)} aria-pressed={active.index===site.index}
        onClick={()=>select(site.index)}/>)}
    </div>
    <figcaption>
      <span><LocateFixed size={16}/> {sites.length>1 ?
        <select aria-label="Locate operating site" value={active.index} onChange={e=>select(Number(e.target.value))}>
          {sites.map(s=><option key={s.index} value={s.index}>{s.index+1} · {siteName(s)}</option>)}
        </select> : siteName(active)}</span>
      <span aria-live="polite">{light[active.sampling.illumination_at_issue]} at issue</span>
    </figcaption>
    <p className="bd-muted">Pins mark supplied operating sites with samples. They do not show affected areas.</p>
  </figure>
}

export default function Exposure({assessment:a,exposure=a.physical_exposure}) {
  const sites = locationsFor(a.business_context,exposure)
  const source = safeSource(exposure.method_source)
  return <>
    <h3><Sun/>Ground illumination</h3>
    <p>{exposure.finding}</p>
    <p>Exposure at flare time · <strong>{levels[exposure.event_exposure]}</strong></p>
    <div className="bd-split">
      <SiteMap profile={a.business_context} exposure={exposure}/>
      <div>
        <h3>Sampling method</h3>
        <p>{exposure.method}</p>
        <p>Profile revision {a.profile_revision} · <Time value={a.prediction.issued}/> to <Time value={a.prediction.valid_until}/></p>
        <p>Every {exposure.sample_interval_minutes} minutes with a ±{exposure.horizon_margin_deg}° horizon margin. Sample counts describe ground lighting only.</p>
        {source && <a href={source} target="_blank" rel="noreferrer">NOAA solar geometry method ↗</a>}
      </div>
    </div>
    {sites.length>0 && <h3><MapPin/>Operating locations</h3>}
    {sites.map(site=>{
      const s=site.sampling
      return <div className="bd-site" key={site.index}>
        <div><strong>{site.index+1} · {siteName(site)}</strong>
          <p>{site.point ? site.latitude+'°, '+site.longitude+'°' : 'Coordinates missing'}</p></div>
        {s ? <div><strong>{light[s.illumination_at_issue]} at issue · zenith {s.zenith_at_issue_deg}°</strong>
          <p>{s.sunlit_samples} sunlit · {s.near_horizon_samples} near horizon · {s.night_samples} night samples</p>
        </div> : <p>{site.limitation || 'Site samples unavailable.'}</p>}
      </div>
    })}
    <h3>Missing exposure information</h3>
    <List items={exposure.missing_information} empty="No additional gaps listed."/>
  </>
}
