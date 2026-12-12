import {status} from './telemetryData.js'

const categories = {
  R:'Radio blackouts', S:'Solar radiation storms', G:'Geomagnetic storms', other:'Other NOAA bulletins',
}
const relevance = {
  R:'High-frequency radio links on the sunlit side of Earth can weaken.',
  S:'Energetic particles can affect spacecraft electronics and increase astronaut exposure.',
  G:'Magnetic disturbances can affect navigation and power systems, especially at higher latitudes.',
  other:'Check the full notice for its scope, timing and any updates.',
}

export function feedState(meta,error) {
  const state=status(meta,error)
  if (state==='unavailable' || !Number.isFinite(Date.parse(meta.expires_at))) return 'Unavailable'
  return state==='current' ? 'Current' : 'Stale'
}

// Only use the subject and explicit NOAA scale field for storm classification.
// Impact text can mention several systems, unrelated to the type of notice.
export function describeBulletin({title,message}) {
  const prefix=title.match(/^((?:(?:CONTINUED|EXTENDED|UPDATED) )?(?:ALERT|WATCH|WARNING|SUMMARY|CANCEL\w*(?: [A-Z]+)*)):\s*/i)
  const subject=title.slice(prefix?.[0].length || 0)
  const kind=prefix?.[1]
  const scale=message.match(/^NOAA (?:Space Weather )?Scale\s*:\s*([RSG][1-5])\b/im)?.[1]?.toUpperCase()
  const code=scale || subject.match(/\b[RSG][1-5]\b/i)?.[0]?.toUpperCase()
  const group=code?.[0] || (/\bradio blackouts?\b/i.test(subject) ? 'R'
    : /\bsolar radiation storms?\b/i.test(subject) ? 'S'
    : /\bgeomagnetic\b/i.test(subject) ? 'G' : 'other')
  const kIndex=/geomagnetic K-index of \d+\b/i.test(subject)
  const emission=subject.match(/Type (II|IV) Radio Emission/i)
  const result={group,category:categories[group],subject,kind,scale,why:relevance[group]}
  if (group==='G' && !code && !/storm/i.test(subject)) {
    result.category='Geomagnetic activity'
    result.why='NOAA tracks these changes because stronger disturbances can affect satellite navigation.'
  }
  if (/CANCEL/i.test(kind)) result.what='NOAA withdrew the earlier notice. See the original for the cancellation details.'
  else if (kIndex && /WARNING|WATCH/i.test(kind)) result.what='NOAA expected changes in Earth’s magnetic field to reach the stated threshold.'
  else if (kIndex && /ALERT/i.test(kind)) result.what='NOAA reported that changes in Earth’s magnetic field reached the stated threshold.'
  else if (group==='other' && emission) {
    result.what='NOAA detected a Type '+emission[1]+' burst of radio waves from the Sun.'
    result.why='This signals solar activity. It does not confirm a radio blackout on Earth.'
  } else if (group==='other' && /electron.*flux.*exceeded/i.test(subject)) {
    result.what='NOAA reported more high-energy electrons than the alert threshold.'
    result.why='These electrons can cause electrical charge to build up inside satellites.'
  } else if (/WARNING|WATCH/i.test(kind)) result.what='NOAA flagged a possible event. The notice gives the expected timing.'
  else if (group==='R') result.what='NOAA issued a notice about conditions that can interfere with radio signals.'
  else if (group==='S') result.what='NOAA issued a notice about energetic solar particles near Earth.'
  else if (group==='G') result.what='NOAA reported a change in Earth’s magnetic environment.'
  else result.what='NOAA issued an update on space weather. See the original for the reported conditions.'
  return result
}
