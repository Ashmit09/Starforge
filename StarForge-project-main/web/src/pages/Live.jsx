import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useApi, pct, utc, fluxClass } from '../api'
import { Card, Loading } from '../components/ui'
import { FluxChart, ProbTimeline } from '../components/charts'
import { Drivers, SunDisk, Watchlist } from '../components/panels'
import { briefingMarkup, updateBriefing } from '../briefing'
import sun from '../solar.svg?raw'

function Briefing({s,mode}) {
  const root = useRef(null)
  useLayoutEffect(() => {
    if (!root.current.firstChild) root.current.innerHTML = briefingMarkup().replace('/*SUN*/', sun)
    updateBriefing(root.current, {
      p:s.probability, issued:s.issued, mode, alert:s.alert,
      drivers:s.drivers.map(d=>[d.direction,d.text]),
    })
  }, [s,mode])
  return <div ref={root}/>
}

export default function Live({now,mode}) {
  const [open,setOpen] = useState(false)
  const s = now.data
  if (!s) return <div role="status" className="notice">
    {now.error ? 'Live forecast unavailable. ' : 'Waiting for the first forecast. '}
    <button className="underline mr-4" onClick={now.reload}>Retry</button>
    <a href="/HelioSentry.html">Open historical demo →</a>
  </div>
  return <>
    {mode!=='live' && <div role="alert" className="notice">
      {mode==='expired' ? 'This forecast expired at '+utc(s.valid_until)+'. Historical data only. ' :
        'Updates paused. Showing the last available forecast. '}
      <a href="https://www.spaceweather.gov/products/alerts-watches-and-warnings">Verify current NOAA alerts ↗</a>
    </div>}
    <Briefing s={s} mode={mode}/>
    <details className="mt-6" onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer py-3">Technical details · Satellite readings, model drivers and history</summary>
      {open && <Technical now={now}/>}
    </details>
  </>
}

function Technical({now}) {
  const flux = useApi('/api/flux?hours=72', 60_000)
  const hist = useApi('/api/history?days=30', 300_000)
  const s = now.data

  const mFlares = useMemo(() => s.recent_flares.filter(f=>f.flux>=1e-5), [s])

  return (
    <div className="space-y-5">
      <Card title="Observations at issue time">
        <p>GOES X-rays {s.flux_class} · 24-hour peak {fluxClass(s.flux_max_24h)} · {s.regions.length} active regions</p>
        <p className="text-muted mt-2">NOAA daily M-class outlook {pct(s.noaa?.m_today)} · HelioSentry 24-hour window ends {utc(s.valid_until)}</p>
        <p className="text-muted mt-2">{s.alert?'Model alert':'No model alert'} · The alert triggers at {pct(s.threshold,1)}. This threshold is separate from the likelihood bands.</p>
        <p className="text-muted mt-2">Low below 10% · Moderate from 10% · High from 30% · Very high from 60%</p>
        <p className="text-muted mt-2">Recent flares · {s.recent_flares.slice(0,8).map(f=>f.cls).join(' · ') || 'None reported'}</p>
      </Card>
      {/* ---- flux */}
      <Card title="GOES X-ray flux · last 72 h" right={<span className="text-xs text-muted">NOAA SWPC primary GOES · 1-min</span>}>
        {flux.data ? (
          <FluxChart t={flux.data.t} xrsb={flux.data.xrsb} xrsa={flux.data.xrsa}
            flares={mFlares.filter((f) => f.peak >= flux.data.t[0])}
            range={[flux.data.t[0], flux.data.t[flux.data.t.length - 1]]} />
        ) : <Loading what="flux" error={flux.error} />}
      </Card>

      {/* ---- why + regions */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Card title="Why this forecast?" right={<span className="text-xs text-muted">SHAP · compared with an average hour since 1996</span>}>
          <Drivers drivers={s.drivers} />
        </Card>
        <Card title="Active-region watchlist" right={<span className="text-xs text-muted">NOAA region report {utc(s.srs_issued)}</span>}>
          <div className="flex flex-col items-center gap-5 md:flex-row md:items-start">
            <SunDisk regions={s.regions} />
            <div className="w-full min-w-0 flex-1"><Watchlist regions={s.regions} /></div>
          </div>
        </Card>
      </div>

      {/* ---- track record */}
      <Card title="Track record · 30 archived days" right={<span className="text-xs text-muted">hourly forecasts vs flares that actually happened</span>}>
        {hist.data ? (
          <ProbTimeline t={hist.data.archive.t} p={hist.data.archive.p} baseline={hist.data.archive.persistence}
            events={hist.data.m_flares} />
        ) : <Loading what="history" error={hist.error} />}
      </Card>
    </div>
  )
}
