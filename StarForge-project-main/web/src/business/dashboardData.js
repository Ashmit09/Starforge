import {industries, reliance} from './profile.js'

export const basis = {
  hf_daylight:'HF radio and daylight',
  observed_radiation:'Observed solar radiation',
  observed_geomagnetic:'Observed geomagnetic activity',
}

export const levels = {
  potential_relevance:'Potential relevance',
  limited_relevance:'Limited relevance',
  insufficient_information:'Insufficient information',
}

export function profileDetails(p) {
  const {fields,region} = industries[p.industry]
  return [
    [region,p.operating_regions.join(' · ')],
    ...fields.map(([key,label,type])=>{
      const v = p.industry_inputs[key]
      return [label,type==='dependency' ? reliance[v] : v]
    }),
    ['Infrastructure',p.critical_infrastructure],
    ['Dependencies',p.dependencies],
    ['Registered assets',p.assets.map(asset=>asset.name).join(' · ')],
  ]
}

// Match the assessment's treatment of placeholder text as missing evidence.
const unspecified = value => !value || /^(?:-|[?]|n\/a|na|none|unknown|unspecified|not applicable|not available)$/i.test(value.trim())

export function profileGaps(p) {
  const gaps = []
  if (!p.operating_regions.length || p.operating_regions.some(unspecified)) gaps.push('regions')
  if (!p.locations.length || p.locations.some(site=>!coordinates(site))) gaps.push('site coordinates')
  if (industries[p.industry].fields.some(([key])=>unspecified(p.industry_inputs[key]))) gaps.push('industry details')
  if (!p.assets.length) gaps.push('asset inventory')
  else if (p.industry==='satellite_operations' && p.assets.some(a=>!a.orbit_category)) gaps.push('orbit category')
  return gaps
}

export function coordinates(site) {
  return Number.isFinite(site?.latitude) && Math.abs(site.latitude)<=90 &&
    Number.isFinite(site?.longitude) && Math.abs(site.longitude)<=180
}

// Equirectangular, with north at the top. Never geocode names or extrapolate regions.
export function locationsFor(profile, exposure) {
  return profile.locations.map((location,index)=>{
    const site = exposure?.sites?.find(item=>item.location_index===index)
    const point = coordinates(location) ?
      {x:(location.longitude+180)/360*100, y:(90-location.latitude)/180*100} : null
    return {...location,index,point,sampling:point ? site?.sampling : null,limitation:site?.limitation}
  })
}

export function assetsFor(profile, assessment, inventory=assessment.asset_review) {
  return profile.assets.map(asset=>{
    const review = inventory?.find(r=>r.asset_id===asset.asset_id)
    const findings = assessment.findings?.filter(f=>f.evidence.asset_ids.includes(asset.asset_id)) || []
    return {asset, review, findings}
  })
}

export function safeSource(url) {
  try {
    const parsed = new URL(url)
    if (parsed.protocol==='https:' && !parsed.username && !parsed.password) return parsed.href
  } catch { /* Missing or invalid source URL. Keep its citation as text. */ }
}
