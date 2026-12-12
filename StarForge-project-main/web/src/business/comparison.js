import {industries} from './profile.js'
import {basis,levels,profileDetails} from './dashboardData.js'

export function demoHistory({records}) {
  return records.map(({assessment:a,report:r})=>({
    assessment_id:a.assessment_id,assessed_at:a.assessed_at,profile_revision:a.profile_revision,
    industry:a.business_context.industry,issued:a.prediction.issued,horizon_h:a.prediction.horizon_h,
    rules_version:a.rules_version,prediction_reference:a.prediction_reference,probability:a.prediction.probability,
    relevance:a.business_assessment.relevance,report_status:r.generation_status,
  }))
}

function evidence(a) {
  const context = a.scientific_context
  if (a.simulated) return ['Simulated inputs only · No observations']
  return [...Object.entries(a.prediction.sources).map(([name,s])=>name+' · '+s.source+' · '+s.status+
    (s.observed ? ' · '+(s.date_only ? s.observed.slice(0,10) : s.observed) : '')),
    context.readings ? 'NOAA scales · '+context.meta.observed+' · '+Object.entries(context.readings).map(([k,v])=>k+v).join(' ')
      : 'NOAA scales · '+context.status]
}

function siteSample(a) {
  const loc=a.business_context.locations
  return a.physical_exposure.sites.filter(s=>s.sampling).map(s=>{
    const point=loc[s.location_index]
    return (point.label || 'Site')+' · '+point.latitude+'°, '+point.longitude+'° · '+s.sampling.illumination_at_issue.replaceAll('_',' ')
  })
}

// Both documents are retrieved via the same owner-scoped detail route. Only
// highlight differences when the fields carry equivalent scientific meaning.
export function comparison(a,b) {
  if (!a || !b || a.organization_id!==b.organization_id || !!a.simulated!==!!b.simulated)
    return {error:'Choose snapshots from the same organization and data source.'}
  if (a.assessment_id===b.assessment_id) return {error:'Choose two different assessments.'}
  const x=a.prediction,y=b.prediction
  const warnings=[]
  const forecast=x.target===y.target && x.source===y.source && x.horizon_h===y.horizon_h &&
    !!x.target && !!x.horizon_h && !!x.source
  if (!forecast) warnings.push('Forecast targets, sources or horizons differ or are missing. Probabilities cannot be compared.')
  if (x.model_run!==y.model_run) warnings.push('The model run changed. Differences cannot be attributed to solar activity alone.')
  const sameRules=a.rules_version===b.rules_version && a.business_context.industry===b.business_context.industry
  if (!sameRules) warnings.push('Industry or rules changed. Business findings and monitoring actions are not comparable.')
  if (a.profile_revision!==b.profile_revision) warnings.push('Profile revisions differ. Changes can reflect different inputs.')
  if (a.prediction_reference===b.prediction_reference) warnings.push('Both assessments use the same prediction snapshot.')
  const geo=['method','sample_interval_minutes','horizon_margin_deg'].every(k=>a.physical_exposure[k]!=null && a.physical_exposure[k]===b.physical_exposure[k]) &&
    JSON.stringify(a.business_context.locations)===JSON.stringify(b.business_context.locations)
  if (!geo) warnings.push('Site lists or sampling methods differ. Site comparisons are unavailable.')
  if (![a,b].every(s=>s.physical_exposure.sites.some(item=>item.sampling)))
    warnings.push('Site samples are missing from at least one record. Ground illumination cannot be compared.')
  const rows=[]
  function add(label,value,compatible=true) {
    const values=[a,b].map(item=>{
      const v=value(item)
      return Array.isArray(v) ? v.join('\n') : v
    })
    const missing=values.some(v=>v==null || v==='')
    rows.push({label,values,state:!compatible?'Incomparable':missing?'Missing':values[0]!==values[1]?'Changed':'Same'})
  }
  add('Assessed at',s=>s.assessed_at)
  add('Profile',s=>industries[s.business_context.industry].title+' · v'+s.profile_revision)
  add('Rule version',s=>s.rules_version)
  add('Prediction reference',s=>s.prediction_reference)
  add('Forecast issued',s=>s.prediction.issued)
  add('Horizon (hours)',s=>s.prediction.horizon_h)
  add('Forecast source',s=>s.prediction.source)
  add('Forecast target',s=>s.prediction.target?.replaceAll('_',' '))
  add('Model run',s=>s.prediction.model_run)
  add('Flare probability',s=>s.prediction.probability,forecast)
  add('Ground lighting at issue',siteSample,geo)
  add('Physical exposure',s=>s.physical_exposure.finding,geo && forecast)
  add('Monitoring relevance',s=>basis[s.business_assessment.relevance.basis]+' · '+levels[s.business_assessment.relevance.level],sameRules && forecast)
  add('Industry findings',s=>s.business_assessment.findings.map(f=>{
    const names=s.business_context.assets.filter(asset=>f.evidence.asset_ids.includes(asset.asset_id)).map(asset=>asset.name)
    return [f.dependency,names.join(', '),levels[f.level],f.reason,f.implication].filter(Boolean).join(' · ')
  }),sameRules && forecast)
  add('Registered assets',s=>s.business_context.assets.map(v=>[v.name,v.orbit_category].filter(Boolean).join(' · ')),sameRules)
  add('Dependencies and regions',s=>profileDetails(s.business_context).slice(0,-1).filter(([,v])=>v).map(([k,v])=>k+' · '+v),sameRules)
  add('Monitoring actions',s=>s.business_assessment.monitoring,sameRules && forecast)
  add('Evidence at capture',evidence)
  add('Evidence gaps',s=>[...s.physical_exposure.missing_information,...s.business_assessment.missing_information],sameRules)
  return {warnings,rows}
}
