import {industries} from './profile.js'
import {validProbability} from '../journey/engineData.js'

const root = '/api/business/v1/organizations'
const selectionKey = 'heliosentry.selectedOrganization'

// Only a navigation preference. The server still checks browser ownership on
// every read, and a stale selection must never be used as a direct lookup.
export function selectedOrganization() {
  try { return sessionStorage.getItem(selectionKey) } catch { return null }
}

export function rememberOrganization(id) {
  try {
    if (id) sessionStorage.setItem(selectionKey, id)
    else sessionStorage.removeItem(selectionKey)
  } catch {
    // Browsers blocking session storage can still use the profile selector.
  }
}

async function request(path, options, service='Profile') {
  let response
  try {
    response = await fetch(root + path, {
      credentials:'same-origin', cache:'no-store', signal:AbortSignal.timeout(15000), ...options,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error(error.name==='TimeoutError' ? service+' request timed out. Check for a saved result before retrying.'
      : 'Cannot reach the '+service.toLowerCase()+' service. Check your connection and try again.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const detail = data?.detail
    const message = typeof detail === 'string' && [403,404,409,422].includes(response.status)
      ? detail : [422,503].includes(response.status) && detail?.code && typeof detail.message==='string'
        ? detail.message : service+' service unavailable. Please try again.'
    const error = new Error(message)
    error.status = response.status
    throw error
  }
  return data
}

export async function loadProfiles(selectedId, signal) {
  const {organizations} = await request('', {signal})
  const current = organizations.find(org => org.organization_id === selectedId) || organizations[0]
  const record = current ? await request('/' + encodeURIComponent(current.organization_id), {signal}) : null
  if (current && record.organization_id!==current.organization_id) throw new Error('Organization selection changed. Reload profiles.')
  return {organizations, record}
}

export function saveProfile(profile, record) {
  return request(record ? '/' + encodeURIComponent(record.organization_id) : '', {
    method: record ? 'PUT' : 'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(record ? {profile, revision:record.revision} : profile),
  })
}

const assessments = id => '/' + encodeURIComponent(id) + '/assessments'
const write = {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'}

export async function assessmentFor(org, {id, generate=false, signal}={}) {
  const path = assessments(org) + (generate ? '' : '/' + encodeURIComponent(id || 'latest'))
  try {
    const a = await request(path, {signal:signal || AbortSignal.timeout(45000), ...(generate && write)}, 'Assessment')
    if (a.organization_id!==org || !a.assessment_id || (id && a.assessment_id!==id) ||
        !Object.hasOwn(industries,a.business_context?.industry) || !a.business_context.industry_inputs ||
        !a.business_assessment?.relevance || !a.prediction_reference || !validProbability(a.prediction?.probability) ||
        ![a.business_context.assets,a.business_context.locations,a.business_context.operating_regions,
          a.business_assessment.monitoring,a.physical_exposure?.sites,a.limitations].every(Array.isArray)) {
      throw new Error('The assessment could not be matched to this organization.')
    }
    return a
  } catch (error) {
    // A missing organization or a lookup by ID is never an empty dashboard.
    if (!generate && !id && error.status===404 && error.message==='Assessment not found in this browser.') return null
    throw error
  }
}

function matchesSnapshot(r,a) {
  const forecast = r.solar_activity?.forecast
  const refs = r.evidence_and_sources
  return r.organization_id===a.organization_id && r.prediction_reference===a.prediction_reference &&
    r.industry===a.business_context.industry && refs?.profile_revision===a.profile_revision &&
    forecast && ['probability','horizon_h','issued','valid_until','model_run','predicted_class','flux_class','target']
      .every(key=>forecast[key]===a.prediction[key]) &&
    r.report_id && r.report_generated_at && r.executive_summary && r.solar_activity.summary &&
    r.industry_implications?.relevance && r.uncertainty_and_limitations &&
    [r.physical_exposure?.sites,r.affected_assets?.inventory,r.monitoring_actions,r.precautionary_considerations,
      refs?.summary_references,refs?.monitoring_references,refs?.precaution_references].every(Array.isArray)
}

export async function reportFor(a, action, signal=AbortSignal.timeout(150000)) {
  const path = assessments(a.organization_id)+'/'+encodeURIComponent(a.assessment_id)+'/reports'
  const post = action==='generate' || action==='regenerate'
  const result = await request(path+(action==='generate' ? '' : '/'+action),
    {signal, ...(post && write)}, 'Report')
  const complete = ['ai_generated','deterministic_fallback'].includes(result.generation_status)
  const valid = action==='status'
    ? complete || ['not_generated','generating'].includes(result.generation_status)
    : complete && matchesSnapshot(result,a)
  if (!valid || result.assessment_id!==a.assessment_id) {
    throw new Error('Report unavailable. The response did not match the saved assessment.')
  }
  return result
}

export async function activity(org,kind,offset,signal) {
  const result=await request('/'+encodeURIComponent(org)+'/'+kind+'?offset='+offset,
    {signal},kind==='alerts'?'Alert center':'History')
  if (result.organization_id!==org || !Array.isArray(result.items)) throw new Error('Unable to verify organization records.')
  return result
}

export function updateAlerts(org,id,body) {
  return request('/'+encodeURIComponent(org)+'/alerts/'+encodeURIComponent(id), {
    method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  }, 'Alert center')
}

export async function loadDemo(industry,signal) {
  const result=await request('/demos/'+encodeURIComponent(industry),{signal},'Demonstration')
  if (!result.simulated || !result.records?.length ||
      !result.records.every(({assessment:a,report:r})=>a.simulated && r.simulated &&
        a.business_context.industry===industry && a.prediction.source==='simulation' &&
        r.assessment_id===a.assessment_id && matchesSnapshot(r,a))) throw new Error('Invalid demonstration data.')
  return result
}
