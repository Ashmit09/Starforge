import { useLayoutEffect, useRef } from 'react'
import { ArrowUpRight, RadioTower, Satellite, Zap } from 'lucide-react'
import { briefingMarkup, updateBriefing } from '../briefing'
import { Status } from '../components/Readings'
import { status } from '../solar/telemetryData'
import { Bulletins, ScaleNote } from '../solar/Telemetry'
import { useApi } from '../api'

const scales = [
  ['R', RadioTower, 'Radio blackouts', 'Flare X-rays can interrupt high-frequency radio on the sunlit side of Earth, including some aviation and maritime routes.'],
  ['S', Satellite, 'Solar radiation storms', 'Energetic particles can affect satellite electronics and polar communications.'],
  ['G', Zap, 'Geomagnetic storms', 'An Earth-directed coronal mass ejection can disturb navigation and power systems.'],
]

export default function Impact({ now, mode }) {
  const ref = useRef(null)
  const forecast = now.data
  const observed = useApi('/api/scales', 60_000)
  useLayoutEffect(() => {
    if (!forecast) return
    if (!ref.current.firstChild) {
      ref.current.innerHTML = briefingMarkup()
        .replace('<h1>Operations briefing</h1>', '<h2>Operations briefing</h2>')
        .replace('/*SUN*/', '<img src="/sol.png" alt="" />')
    }
    updateBriefing(ref.current, {
      p: forecast.probability,
      issued: forecast.issued,
      drivers: forecast.drivers.map(d => [d.direction, d.text]),
      mode,
      alert: forecast.alert,
    })
  }, [forecast, mode])

  return <div className="console-page">
    <header className="page-heading split-heading">
      <div>
        <div className="eyebrow">Space weather / Earth systems</div>
        <h1>Earth impact center</h1>
        <p className="study-intro">See which systems can be affected and check the latest NOAA advisories.</p>
      </div>
      <a className="subtle-link" href="https://www.spaceweather.gov/products/alerts-watches-and-warnings">Official NOAA alerts <ArrowUpRight size={16} aria-hidden="true" /></a>
    </header>
    <section aria-labelledby="scale-heading">
      <div className="chart-heading">
        <div><h2 id="scale-heading">NOAA space-weather scales</h2>
          <p className="muteline" role="status"><ScaleNote scales={observed}/></p></div>
        <a className="subtle-link" href="https://www.spaceweather.gov/noaa-scales-explanation">Scale definitions <ArrowUpRight size={15} aria-hidden="true" /></a>
      </div>
      <div className="impact-scales">
        {scales.map(([key, Icon, title, description]) => <article className="pane" key={key}>
          <div><Icon size={19} aria-hidden="true" /><span aria-label={observed.data ? key + observed.data[key] : key + ' scale unavailable'}>
            {observed.data ? key + observed.data[key] : key + ' —'}
          </span></div>
          <h3>{title}</h3><p>{description}</p>
        </article>)}
      </div>
      <p className="scale-context">NOAA rates each phenomenon separately on a scale from 0 to 5. These levels describe global conditions. Local impacts vary.</p>
      {observed.data && <p className="impact-outlook">{observed.data.outlook
        ? <>NOAA SWPC geomagnetic forecast for {observed.data.outlook.date} UTC · G{observed.data.outlook.G} · {status(observed.data.meta,observed.error)}</>
        : 'Geomagnetic outlook unavailable.'}</p>}
    </section>
    <Bulletins/>
    <Status now={now} mode={mode} />
    <div ref={ref} className="impact" hidden={!forecast} />
  </div>
}
