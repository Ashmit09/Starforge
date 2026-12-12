// All positions are integer UTC minutes since the start of the selected record.
export const minute = 60000
const reports = {
  '2024-05-14T16:51': 'X8.7', '2024-10-03T12:18': 'X9.0',
  '2025-11-11T10:04': 'X5.1', '2026-02-01T23:57': 'X8.1',
}
export function report(peak) {
  const cls = reports[peak?.slice(0,16)]
  if (!cls) return null
  const date = peak.slice(0,10).replaceAll('-','')
  return {cls,url:'https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/solar_event_reports/'+
    date.slice(0,4)+'/'+date.slice(4,6)+'/'+date+'events.txt'}
}

export function prepare(data) {
  const start = Date.parse(data.start+'T00:00:00Z')
  const length = (Date.parse(data.end+'T00:00:00Z')-start)/minute + 1440
  if (!(length > 0 && length <= 366*1440)) throw Error('Invalid period')
  const offset = t => (Date.parse(t)-start)/minute
  const valid = m => Number.isInteger(m) && m >= 0 && m < length
  const flux = new Map(), hours = new Map()
  data.flux?.t?.forEach((t,i)=>{
    const m = offset(t), v = data.flux.xrsb?.[i]
    if (valid(m) && m%5===0 && Number.isFinite(v) && v>0) flux.set(m,v)
  })
  data.hours?.forEach(h=>{
    const m = offset(h.t)
    if (valid(m) && m%60===0) hours.set(m,h)
  })
  const flares = (data.flares || []).map(f=>({...f,m:offset(f.peak)}))
    .filter(f=>valid(f.m) && /^[MX][\d.]+$/.test(f.cls) && f.flux>0).sort((a,b)=>a.m-b.m)
  const strongest = flares.reduce((a,b)=>!a || b.flux>a.flux ? b : a,null)
  return {...data,flux,hours,flares,strongest,start,length,offset,
    hasCatalog:Array.isArray(data.flares) && data.flares.length===flares.length,
    iso:m=>new Date(start+m*minute).toISOString().replace('.000Z','Z')}
}
export function sample(e,m) {
  const bin = m-m%5, hour = m-m%60
  const value = e.flux.get(bin)
  const latest = e.flares.findLast(f=>f.m<=m)
  const activity = value ? Math.max(0,Math.min(1,(Math.log10(value)+7)/4)) : null
  return {bin,value,latest,h:e.hours.get(hour),time:e.iso(m),activity,
    previous:e.flares.findLast(f=>f.m<m), next:e.flares.find(f=>f.m>m)}
}
export function advance(m,seconds,rate,last) {
  return Math.max(0,Math.min(last,Math.round(m+seconds*rate*60)))
}
export function sceneAt(view,m,activity) {
  const phase = (1-Math.cos(m*Math.PI/720))/2
  return {clock:m/180,activity,target:[
    1.02+(activity??0)**3*.37, 2.15+phase*1.94, 4.91+phase*.28, 6.22+phase*.08
  ][view]}
}
