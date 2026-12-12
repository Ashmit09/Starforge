import {Boxes, ChevronDown, RadioTower} from 'lucide-react'
import {industries, orbits} from './profile'
import {assetsFor, basis, levels, profileDetails} from './dashboardData'
import {List, Rows, Time} from './Evidence'

export function Relevance({decision}) {
  return <>
    <div className="bd-level" data-level={decision.level}>{levels[decision.level]}</div>
    <p><strong>{basis[decision.basis]}</strong> · {decision.reason}</p>
    <p className="bd-muted">This describes monitoring needs for this mechanism only. It cannot establish service disruption.</p>
  </>
}

function Finding({finding:f,assessment:a}) {
  const p = a.business_context
  const e = f.evidence
  const locations = ids=>ids.map(i=>p.locations[i]?.label || 'Location '+(i+1)).join(' · ')
  const names = p.assets.filter(s=>e.asset_ids.includes(s.asset_id)).map(s=>s.name)
  return <details className="bd-finding">
    <summary>
      <span>{f.dependency}{f.topic==='spacecraft_electronics' && names.length>0 && ' · '+names.join(' · ')}</span>
      <span className="bd-tag" data-level={f.level}>{levels[f.level]}</span>
      <ChevronDown size={16}/>
    </summary>
    <div>
      <p>{f.reason}</p>
      {f.implication && <p><strong>Possible exposure</strong> · {f.implication}</p>}
      <h4>Supporting evidence</h4>
      <Rows rows={[
        ['Profile fields checked',e.profile_fields.map(v=>v.replace('industry_inputs.','').replaceAll('_',' ')).join(' · ')],
        ['Assets reviewed',names.join(' · ')],
        ['Forecast window',e.uses_forecast_window && <><Time value={a.prediction.issued}/> to <Time value={a.prediction.valid_until}/></>],
        ['Sites sampled',locations(e.site_indices)],
        ['Sites with sunlight',locations(e.sunlit_site_indices)],
        ['Matching region labels',e.sunlit_region_indices.map(i=>p.operating_regions[i]).join(' · ')],
        ['Route lines',e.route_lines.join(', ')],
        ...e.scale_observations.map(s=>['NOAA SWPC',<>{s.scale}{s.value} · <Time value={s.observed}/> · {s.relative_to_issue.replaceAll('_',' ')}</>]),
        ['NOAA bulletins',e.bulletin_indices.map(i=>'#'+(i+1)).join(', ')],
      ].filter(([,value])=>value)}/>
      {[[f.monitoring,'Monitor'],[f.preventive_considerations,'Precautions'],[f.missing_information,'Missing information'],
        [f.limitations,'Limitations']].map(([items,label])=>items?.length>0 && <div key={label}><h4>{label}</h4><List items={items}/></div>)}
    </div>
  </details>
}

export function Industry({assessment:a, business=a.business_assessment}) {
  const p = a.business_context
  const lines = p.industry_inputs.flight_routes?.split(/\r\n|[\r\n\u2028\u2029]/)
  return <>
    <h3><RadioTower/>{industries[p.industry].title} · monitoring relevance</h3>
    <Relevance decision={business.relevance}/>
    <details className="bd-details">
      <summary>Profile used for this assessment · revision {a.profile_revision}</summary>
      <Rows rows={profileDetails(p)}/>
    </details>
    {business.routes?.length>0 && <>
      <h3>Flight routes</h3>
      {business.routes.map(r=><div key={r.line} className="bd-site">
        <strong>{r.line} · {lines?.[r.line-1]}</strong>
        <div>Latitude hint · {r.latitude_hint.replaceAll('_',' ')}<br/>Forecast overlap · {r.window_overlap}
          {r.start && <p><Time value={r.start}/> to <Time value={r.end}/></p>}</div>
      </div>)}
    </>}
    <h3>Dependency findings</h3>
    <p className="bd-muted">Open each finding to review the evidence and suggested checks.</p>
    {business.findings?.length ? business.findings.map((f,i)=>
      <Finding key={i} finding={f} assessment={a}/>) : <p>This assessment predates individual findings.</p>}
    <h3>Conditional effects</h3>
    <List items={business.conditional_effects || business.potential_impacts}
      empty="No conditional effect was identified from the available evidence. This does not establish that operations are unaffected."/>
  </>
}

export function Assets({assessment:a, report}) {
  const p=a.business_context
  const business = report?.industry_implications || a.business_assessment
  const inventory = report?.affected_assets
  const assets = assetsFor(p,business,inventory?.inventory)
  return <>
    <h3><Boxes/>Registered infrastructure</h3>
    <p>{inventory?.explanation || (assets.length ?
      'These are profile records. A link to a finding identifies an item for review. Actual exposure and damage remain unconfirmed.' :
      'No registered assets in this profile revision. Asset-level exposure is unknown.')}</p>
    {assets.length>0 && <p className="bd-muted">Source · Organization profile revision {a.profile_revision}. The inventory does not link individual assets to operating sites.</p>}
    {assets.map(({asset,review,findings})=><div className="bd-asset" key={asset.asset_id}>
      <span className="bi-kicker">{industries[p.industry].asset}</span>
      <h4>{asset.name}</h4>
      {asset.orbit_category && <p>{orbits[asset.orbit_category]} · {asset.orbit_category}</p>}
      {asset.orbital_parameters && <p>Orbital parameters · {asset.orbital_parameters}</p>}
      {asset.radiation_sensitivity && <p>Reported sensitivity · {asset.radiation_sensitivity}</p>}
      {review?.consideration && <p>{review.consideration}</p>}
      {review?.missing_fields?.length>0 && <p>Missing · {review.missing_fields.map(v=>v.replaceAll('_',' ')).join(', ')}</p>}
      {findings.length ? findings.map((f,i)=><Finding key={i} finding={f} assessment={a}/>)
        : <p>Insufficient information for an asset-specific finding.</p>}
    </div>)}
    <h3>Dependencies reviewed</h3>
    {inventory ? <List items={inventory.dependencies_reviewed} empty="No individual dependencies recorded."/> :
      <>
        <Rows rows={profileDetails(p).slice(0,-1)}/>
        {business.findings?.filter(f=>!f.evidence.asset_ids.length).map((f,i)=><Finding key={i} finding={f} assessment={a}/>)}
      </>}
  </>
}
