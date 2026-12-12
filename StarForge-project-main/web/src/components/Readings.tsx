import {Activity,Sun,ScanLine,RadioTower,ArrowUpRight} from 'lucide-react'
import {utc,pct,useApi} from '../api'
export function Status({now,mode}){
 if(mode==='live')return null
 if(!now.data)return <div role="status" className="notice">{now.error?'Forecast unavailable.':'Connecting to NOAA observations…'} <button onClick={now.reload}>Retry</button> · <a href="/HelioSentry.html">Historical demo</a></div>
 return <div className="notice" role="alert">{mode==='expired'?'Forecast expired':'Live updates unavailable'} · Last observation {utc(now.data.issued)}. Check official alerts before acting.</div>
}
export function Readings({now,mode}){
 const s=now.data
 const {data}=useApi('/api/flux?hours=24',60000)
 const series:number[]=data?.xrsb?.filter(x=>x>0).map(x=>Math.log10(x))||[]
 const bottom=Math.min(...series),span=Math.max(...series)-bottom||1
 const trace=series.map((v,i)=>[i*150/(series.length-1),39-36*(v-bottom)/span].join(',')).join(' ')
 const items=[
  ['Flare probability',Sun,s?pct(s.probability,1):'—','M-class or stronger · 24 h','#live'],
  ['X-ray flux',Activity,s?.flux_class??'—',s?s.flux_now.toExponential(2)+' W/m²':'GOES · 0.1–0.8 nm','#live'],
  ['Active regions',ScanLine,s?.srs_issued?String(s.regions.length).padStart(2,'0'):'—','NOAA sunspot report','#explorer'],
  ['NOAA outlook',RadioTower,pct(s?.noaa?.m_today),'M-class · daily forecast','#noaa']
 ] as const
 return <section className="readings">
   <div className="read-head"><b><span/> {mode==='live'?'Live telemetry':'Forecast telemetry'}</b><time>{s?'Issued '+utc(s.issued):'NOAA SWPC'}</time></div>
   <Status now={now} mode={mode}/>
   <div className="numbers">{items.map(([label,Icon,val,note,href],i)=><a key={label} href={href}>
     <div><Icon size={17}/>{label}<ArrowUpRight size={15}/></div>
     <strong>{val}</strong>
     {i===0&&s&&<em>{s.level.toLowerCase()}</em>}
     {i===1&&series.length>1&&<svg aria-label={'24-hour X-ray trend ending '+utc(data.t.at(-1))} viewBox="0 0 150 42" className="trace"><polyline fill="none" points={trace} stroke="currentColor" strokeWidth="1.4"/></svg>}
     <small>{note}</small>
   </a>)}</div>
 </section>
}
