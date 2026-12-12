export const stops = ['Inputs','Higher','Lower','Explore','Balance','Forecast']

export function localExplanation({forecast,architecture,trace}) {
  const e=forecast?.explanation
  if (!trace || e?.scale!=='mean_member_log_odds' || !Number.isFinite(Date.parse(e.explained_at))) return null
  const {lightgbm,logistic}=e.members ?? {}
  const fields=architecture.features
  for (const member of [lightgbm,logistic]) {
    if (!Array.isArray(member?.impacts) || member.impacts.length!==fields.length || !member.impacts.every(Number.isFinite)) return null
  }
  const rows=fields.map(({name,label},i)=>{
    const tree=lightgbm.impacts[i],lr=logistic.impacts[i]
    return { name,label,value:trace.values[i],tree,lr,impact:(tree+lr)/2 }
  }).sort((a,b)=>Math.abs(b.impact)-Math.abs(a.impact))
  const up=rows.filter(r=>r.impact>0), down=rows.filter(r=>r.impact<0)
  const sum=items=>items.reduce((v,r)=>v+r.impact,0)
  const plus=sum(up), minus=sum(down), total=plus-minus
  if (![e.baseline,e.score].every(Number.isFinite) || Math.abs(e.baseline+plus+minus-e.score)>1e-7) return null
  return {...e,rows,up,down,plus,minus,total,max:Math.abs(rows[0].impact)}
}

export function signed(n) {
  if (!Number.isFinite(n)) return '—'
  const a=Math.abs(n)
  return (n>0?'+':n<0?'−':'')+(a && a<.0005 ? a.toExponential(1) : a.toFixed(3))
}

const meanings = {
  xr_now:'Latest long-band GOES flux on a base-10 logarithmic scale.',
  xr_mean_24h:'Average of hourly mean log flux over the previous day.',
  xr_excess:'Current log flux minus the 24-hour background.',
  xr_std_6h:'Standard deviation of hourly mean log flux over six hours.',
  xr_hours_c_24h:'Hours reaching C-class intensity or higher in the past day.',
  xr_hours_m_72h:'Hours reaching M-class intensity or higher in three days.',
  xr_valid_24h:'Fraction of the last 1,440 minutes with valid X-ray samples.',
  ar_n:'Number of sunspot groups in the available region report.',
  ar_area_total:'Total sunspot area in millionths of a solar hemisphere.',
  ar_area_max:'Largest group area in millionths of a solar hemisphere.',
  ar_spots:'Total reported number of individual sunspots.',
  ar_extent_max:'Largest reported longitudinal span of a sunspot group.',
  ar_n_bg:'Groups with magnetic complexity score of at least three.',
  ar_n_delta:'Groups whose magnetic classification includes delta.',
  ar_mag_max:'Highest magnetic complexity score among reported groups.',
  ar_zur_max:'Highest Zürich group classification score.',
  ar_pen_max:'Highest McIntosh penumbra classification score.',
  ar_comp_max:'Highest McIntosh spot distribution score.',
  ar_lam_sum:'Sum of historical M+ rates estimated from spot and magnetic classes.',
  ar_lam_max:'Highest estimated daily M+ rate among the groups.',
  ar_p_mcintosh:'Poisson chance of at least one M+ flare from class rates alone.',
  ar_area_27d:'Mean total spot area across up to 27 daily reports, in millionths of a hemisphere.',
  ar_lam_27d:'Mean estimated M+ rate across up to 27 daily reports.',
  ar_age_h:'Hours between the region report and this forecast.',
}
export function meaning(name) {
  const span=name.split('_').at(-1).replace(/(\d)([hd])/,'$1 $2')
  if (name.startsWith('xr_max_')) return 'Peak log₁₀ X-ray flux over the previous '+span+'.'
  if (name.startsWith('xr_bg_')) return '10th percentile of hourly mean log₁₀ flux over '+span+'.'
  if (name.startsWith('xr_trend_')) return 'Change in hourly mean log₁₀ flux since '+span+' ago.'
  if (name.startsWith('fl_n')) return 'Reported '+name[4].toUpperCase()+'-class or stronger peaks over '+span+'.'
  if (name.startsWith('fl_hours_since_')) return 'Hours since the latest '+span.toUpperCase()+' or stronger peak, capped at '+({c:240,m:2000,x:8000})[span]+' h.'
  return meanings[name] ?? 'Definition unavailable.'
}
