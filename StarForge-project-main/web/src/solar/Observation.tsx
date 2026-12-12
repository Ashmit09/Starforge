import { useState } from 'react'
import { utc, useApi } from '../api'
import { status } from './telemetryData'
import './telemetry.css'

const channels = { '171':'AIA 171 Å', '193':'AIA 193 Å', '304':'AIA 304 Å', hmi:'HMI magnetogram' }

function Disk({ frame, title, retry, onFrame }) {
  const [point, zoom] = useState(null)
  const [failed, fail] = useState(false)
  if (failed) return <p role="status">Image unavailable. <button onClick={() => { fail(false); retry() }}>Retry image</button></p>
  return <button className="sdo-disk" type="button" aria-pressed={!!point}
    aria-label={point ? 'Show full disk' : 'Zoom into solar image'}
    onClick={e=>{
      const rect = e.currentTarget.getBoundingClientRect()
      zoom(point ? null : e.detail ? ((e.clientX-rect.left)/rect.width)*100+'% '+((e.clientY-rect.top)/rect.height)*100+'%' : 'center')
    }}>
    <img src={frame.url} alt={title} width="768" height="768" decoding="async" loading="lazy"
      onLoad={()=>onFrame?.(frame)} onError={()=>fail(true)} style={point ? {transformOrigin:point,transform:'scale(2.8)'} : {}} />
  </button>
}

function Frame({channel,at,onFrame}) {
  const image = useApi('/api/sdo?channel='+channel+(at ? '&at='+encodeURIComponent(at) : ''),at ? 0 : 300_000)
  const d = image.data
  if (!d) return <p className="sdo-loading" role="status">{image.error ?
    <>SDO image unavailable for this selection. <button onClick={image.reload}>Retry</button> · <a href="https://helioviewer.org/">Browse Helioviewer ↗</a></>
    : 'Locating and verifying an SDO observation…'}</p>
  const time = d.observed.replace('T',' ').replace('Z',' UTC')
  const title = 'NASA SDO '+channels[channel]+' observed '+time
  return <figure>
    <Disk onFrame={onFrame} key={d.id} frame={d} title={title} retry={image.reload}/>
    <figcaption>
      <a href={d.original} target="_blank" rel="noreferrer">NASA SDO · {channels[channel]} ↗</a> via Helioviewer<br/>
      <time dateTime={d.observed}>{time}</time> · {status(d,image.error)}<br/>
      {at && <>Nearest frame within 12 h of {utc(at)}<br/></>}
      {d.cached_fallback || image.error ? 'Last available frame' : 'Retrieved'} · {utc(d.fetched_at)}
    </figcaption>
  </figure>
}

export default function Observation({at = null, initial='171', onFrame=undefined}) {
  const [channel,set] = useState(initial)
  return <div className="observation">
    <div className="tools" role="group" aria-label="SDO instrument and wavelength">
      {Object.entries(channels).map(([k,title])=><button key={k} type="button" aria-pressed={channel===k} onClick={()=>set(k)}>{title}</button>)}
    </div>
    <Frame onFrame={onFrame} key={channel+at} at={at} channel={channel}/>
    <p>{channel==='hmi' ? 'Light and dark show opposite magnetic polarities along the line of sight.' :
      'Colors represent extreme ultraviolet light at the selected wavelength.'} Select any area to zoom.</p>
  </div>
}
