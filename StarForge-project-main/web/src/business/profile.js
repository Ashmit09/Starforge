// Keep the API names here in sync with heliosentry/business/profiles.py.
export const industries = {
  telecommunications: {
    title: 'Telecommunications', region: 'Network operating regions', asset: 'Network asset',
    fields: [
      ['satellite_communications', 'Satellite communications', 'dependency'],
      ['gnss_timing', 'GNSS timing', 'dependency'],
      ['hf_radio', 'HF radio', 'dependency'],
    ],
  },
  aviation: {
    title: 'Aviation', region: 'Flight operating regions', asset: 'Aircraft or facility',
    fields: [
      ['flight_routes', 'Flight routes', 'Origin and destination pairs or corridors'],
      ['operational_categories', 'Aircraft or operational categories', 'Fleet types or kinds of operation'],
      ['hf_communications', 'HF communications', 'dependency'],
      ['gnss_navigation', 'GNSS navigation', 'dependency'],
    ],
  },
  satellite_operations: {
    title: 'Satellite operations', region: 'Operating regions', asset: 'Satellite',
    fields: [
      ['communication_dependencies', 'Communication dependencies', 'Ground links, bands or relay services'],
    ],
  },
  power_infrastructure: {
    title: 'Power infrastructure', region: 'Grid operating regions', asset: 'Grid asset',
    fields: [
      ['transmission_infrastructure', 'Transmission infrastructure', 'Lines, corridors or substations'],
      ['transformer_information', 'Transformer information', 'Relevant equipment groups'],
      ['grid_dependencies', 'Grid dependencies', 'Interconnections or external services'],
    ],
  },
}

export const operations = [
  ['critical_services', 'Critical services', 'Which services must stay available?'],
  ['critical_infrastructure', 'Critical infrastructure', 'Which systems support those services?'],
  ['dependencies', 'Important dependencies', 'Which outside services do you rely on?'],
  ['primary_concerns', 'Primary operational concerns', 'What interruptions concern you most?'],
]
export const orbits = {LEO:'Low Earth orbit', MEO:'Medium Earth orbit', GEO:'Geostationary orbit', HEO:'Highly elliptical orbit', other:'Other'}
export const reliance = {yes:'Yes', no:'No', unknown:'Unknown'}
export const steps = ['Organization', 'Operating regions', 'Industry details', 'Operational concerns', 'Review & save']

const text = value => String(value ?? '').trim()
const optional = value => text(value) || null
const hasContent = row => Object.entries(row).some(([key, value]) => key !== 'asset_id' && text(value))
const regionList = value => [...new Set(value.split(/\r?\n/).map(text).filter(Boolean))]
// A small saved coordinate may come back from JSON as a number in exponent
// notation. Keep its precision when the user edits another field.
const decimal = value => Number.isFinite(value) || /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text(value))

export function draftOf(profile) {
  const {industry='', operating_regions=[], locations=[], assets=[], industry_inputs={}, ...common} = profile || {}
  return {
    ...common, industry, regions: operating_regions.join('\n'),
    locations: locations.length ? locations : [{}],
    byIndustry: industry ? {[industry]: {assets, inputs:industry_inputs}} : {},
  }
}

export function detailsOf(draft) {
  return draft.byIndustry[draft.industry] || {
    assets: draft.industry === 'satellite_operations' ? [{}] : [], inputs:{},
  }
}

export function validateStep(draft, step) {
  const errors = {}
  if (step === 0) {
    if (!text(draft.display_name)) errors.display_name = 'Enter your organization name.'
    else if (text(draft.display_name).length > 120) errors.display_name = 'Use up to 120 characters for the organization name.'
    if (!Object.hasOwn(industries, draft.industry)) errors.industry = 'Choose your industry.'
  }
  if (step === 1) {
    const regions = regionList(draft.regions)
    if (regions.length > 60 || regions.some(r => r.length > 120)) errors.regions = 'Use up to 60 regions, each no longer than 120 characters.'
    draft.locations.forEach(({latitude, longitude}, i) => {
      if (!text(latitude) && !text(longitude)) return
      if (!decimal(latitude) || Math.abs(Number(latitude)) > 90) errors['latitude'+i] = 'Enter latitude from −90 to 90.'
      if (!decimal(longitude) || Math.abs(Number(longitude)) > 180) errors['longitude'+i] = 'Enter longitude from −180 to 180.'
    })
  }
  if (step === 2) {
    detailsOf(draft).assets.forEach((asset, i) => {
      if ((asset.asset_id || hasContent(asset)) && !text(asset.name)) errors['asset'+i] = 'Enter a name or identifier, or remove this asset.'
    })
  }
  return errors
}

export function toProfile(draft) {
  const {inputs, assets} = detailsOf(draft)
  const industry = draft.industry
  return {
    display_name: text(draft.display_name), description: optional(draft.description), industry,
    operating_regions: regionList(draft.regions),
    locations: draft.locations.filter(hasContent).map(({label,latitude,longitude}) => ({
      label:optional(label), latitude:text(latitude) ? Number(latitude) : null,
      longitude:text(longitude) ? Number(longitude) : null,
    })),
    ...Object.fromEntries(operations.map(([key]) => [key, optional(draft[key])])),
    industry_inputs: Object.fromEntries(industries[industry].fields.map(([key]) => [key, optional(inputs[key])])),
    assets: assets.filter(hasContent).map(a => ({
      ...(a.asset_id && {asset_id:a.asset_id}), name:text(a.name), notes:optional(a.notes),
      ...(industry === 'satellite_operations' && {
        orbit_category:optional(a.orbit_category), orbital_parameters:optional(a.orbital_parameters),
        radiation_sensitivity:optional(a.radiation_sensitivity),
      }),
    })),
  }
}
