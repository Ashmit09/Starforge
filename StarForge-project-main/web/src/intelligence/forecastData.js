import {status} from '../solar/telemetryData.js'
import {engineData} from '../journey/engineData.js'
import {localExplanation} from '../journey/shapData.js'

export function outlook(now,model,mode,clock) {
  // Keep the last complete snapshot identifiable after a refresh failure.
  const data=engineData({data:now.data},model)
  const f=data.forecast
  const input=f?.sources?.xrays
  let state='current'
  if (!f) state=now.error || now.data ? 'unavailable' : 'loading'
  else if (Date.parse(f.valid_until)<=clock || mode==='expired') state='expired'
  else if (mode!=='live' || now.error || f.stale || status(input,null,clock)!=='current' ||
    !Number.isFinite(Date.parse(input?.observed)) || clock-Date.parse(f.issued)>900000 ||
    Date.parse(f.issued)>clock+300000) state='delayed'
  return {forecast:f,state,local:localExplanation(data)}
}

const months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
// NOAA validity is part of the product text. Feed expiry only describes retrieval.
export function bulletinTime(line) {
  const match=line?.match(/:\s*(\d{4}) ([A-Za-z]{3}) (\d{1,2}) (\d{2})(\d{2}) UTC\s*$/i)
  if (!match) return null
  const [,year,month,day,hour,min]=match
  const index=months.findIndex(m=>m.toLowerCase()===month.toLowerCase())
  if (index<0 || +hour>23 || +min>59) return null
  const d=new Date(Date.UTC(+year,index,+day,+hour,+min))
  return d.getUTCMonth()===index && d.getUTCDate()===+day ? d.toISOString() : null
}

export function bulletin(item,clock) {
  const lines=item.message.split(/\r?\n/).map(x=>x.trim())
  const headline=lines.find(l=>/^(?:(?:EXTENDED|CONTINUED|UPDATED|CANCELLED) )?(?:ALERT|WARNING|WATCH|SUMMARY|CANCEL\w*)\s*:/i.test(l)) || item.title || item.product
  const prefix=headline.match(/^([^:]+):\s*(.+)$/)
  const from=bulletinTime(lines.find(l=>/^Valid From:/i.test(l)))
  const until=bulletinTime(lines.find(l=>/^Now Valid (Until|To):/i.test(l)) ??
    lines.find(l=>/^Valid (Until|To):/i.test(l)))
  const explanation=lines.find(l=>/^(?:Potential Impacts?|Comment):\s*\S/i.test(l))?.replace(/^[^:]+:\s*/,'')
  let period='Validity unconfirmed'
  if (/^CANCEL/i.test(headline)) period='Cancellation notice'
  else if (until && (!from || from<until)){
    if(clock>=Date.parse(until)) period='Expired'
    else if(from && clock<Date.parse(from)) period='Upcoming window'
    else period=from?'Within stated window':'End time listed'
  }
  return {...item,category:prefix?.[1]||item.product,headline:prefix?.[2]||headline,
    period,from,until,explanation}
}

export function scaleSteps(v) {
  return Number.isInteger(v) && v>=0 && v<=5 ? v : null
}
