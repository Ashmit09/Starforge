export function status(meta, error, clock = Date.now()) {
  if (!['current','delayed','archived'].includes(meta?.status)) return 'unavailable'
  if (meta.status === 'archived') return 'archive'
  return error || meta.status === 'delayed' || Date.parse(meta.expires_at) < clock ? 'delayed' : 'current'
}

export function trace(series) {
  if (!series?.t?.length) return null
  const end = Date.parse(series.t.at(-1))
  const start = end - 86400000
  const rows = series.t.map((t,i)=>({time: Date.parse(t), value: series.xrsb[i]}))
    .filter(row=>row.value>0 && Number.isFinite(row.value) && row.time>=start)
  if (!rows.length) return null
  const peak = rows.reduce((a,b)=>b.value>a.value ? b : a)
  const low = Math.floor(Math.log10(Math.min(...rows.map(row=>row.value))))
  const high = Math.max(low+1,Math.ceil(Math.log10(peak.value)))
  let line = ''
  for (const [i,row] of rows.entries()) {
    row.x = ((row.time-start)/86400000)*400
    row.y = 7+76*(high-Math.log10(row.value))/(high-low)
    line += (!i || row.time-rows[i-1].time>90000 ? 'M' : 'L')+row.x.toFixed(2)+' '+row.y.toFixed(2)
  }
  return {line,start,end,peak,last:rows.at(-1),low,high}
}
