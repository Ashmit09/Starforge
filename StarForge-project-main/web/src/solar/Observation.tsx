import {useState} from 'react'
import {utc,useApi} from '../api'

const channels={'171':'AIA 171 Å','193':'AIA 193 Å','304':'AIA 304 Å',hmi:'HMI magnetogram'}
function Frame({channel,at}){
 const image=useApi('/api/sdo?channel='+channel+'&at='+encodeURIComponent(at))
 const [failed,fail]=useState(false)
 if(image.error||failed)return <p role="status">Image unavailable for this selection. <a href="https://helioviewer.org/" target="_blank" rel="noreferrer">Browse Helioviewer ↗</a></p>
 if(!image.data)return <p role="status">Locating an SDO observation…</p>
 const d=image.data
 return <figure>
   <a href={d.url} target="_blank" rel="noreferrer"><img src={d.url} alt={'NASA SDO '+channels[channel]+' at '+utc(d.observed)} onError={()=>fail(true)} loading="lazy" decoding="async"/></a>
   <figcaption>NASA SDO via Helioviewer · {utc(d.observed)}<br/>Nearest available image within 12 hours of selection.</figcaption>
 </figure>
}
export default function Observation({at,initial='171'}){
 const [channel,set]=useState(initial)
 return <div className="observation">
   <div className="tools">{Object.entries(channels).map(([k,title])=><button key={k} aria-pressed={channel===k} onClick={()=>set(k)}>{title}</button>)}</div>
   {at&&<Frame key={channel+at} at={at} channel={channel}/>}
   <p>{channel==='hmi'?'Light and dark show opposite line-of-sight magnetic polarity. Projection near the limb limits interpretation. No magnetic shear is calculated.':'Extreme ultraviolet light reveals different layers and temperatures of the solar atmosphere. Colors represent the selected wavelength.'}</p>
 </div>
}
