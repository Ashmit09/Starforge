const minute=60000
const positive=v=>Number.isFinite(v) && v>0
export function series(data,hours,record,flares=[]) {
  const end=Date.parse(data?.t?.at(-1))
  const step=data?.interval_minutes
  if (!Number.isFinite(end) || ![1,5].includes(step)) return null
  const span=hours*60*minute,start=end-span
  const archiveEnd=record?.strongest ? Math.floor(record.strongest.m/5)*5 : null
  const peaks=flares.filter(f=>positive(f.flux) && Date.parse(f.peak)>=start && Date.parse(f.peak)<=end)
  const samples=[]
  data.t.forEach((t,i)=>{
    const time=Date.parse(t)
    const long=data.xrsb?.[i], short=data.xrsa?.[i]
    if (time>=start && time<=end && positive(long)) {
      samples.push({time,long,short:positive(short)?short:null})
    }
  })
  if(!samples.length) return null
  const archive=[]
  if(archiveEnd!=null){
    for(let m=Math.max(0,archiveEnd-hours*60);m<=archiveEnd;m+=5){
      if (record.flux.has(m)) archive.push({time:end+(m-archiveEnd)*minute,long:record.flux.get(m)})
    }
  }
  const values=[...samples.flatMap(s=>[s.long,s.short]),...archive.map(s=>s.long),...peaks.map(f=>f.flux)].filter(positive)
  const low=Math.floor(Math.log10(Math.min(...values)))
  const high=Math.max(low+1,Math.ceil(Math.log10(Math.max(...values))))
  const x=time=>100*(time-start)/span
  const y=v=>100*(high-Math.log10(v))/(high-low)
  function path(rows,key,interval){
    let previous=-Infinity, line=''
    for(const s of rows){
      if(!s[key]) continue
      line+=(s.time-previous>interval*minute?'M':'L')+(x(s.time)*10).toFixed(2)+' '+y(s[key]).toFixed(2)
      previous=s.time
    }
    return line
  }
  return {start,end,low,high,x,y,peaks,archiveEnd,samples,
    long:path(samples,'long',step),short:path(samples,'short',step),comparison:path(archive,'long',5)}
}
