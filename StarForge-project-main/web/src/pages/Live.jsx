import { useMemo, useState } from 'react'
import { Activity, ArrowUpRight, RadioTower, ScanLine } from 'lucide-react'
import { useApi, pct, utc, fluxClass } from '../api'
import { Card, Gauge, Loading } from '../components/ui'
import { FluxChart, ProbTimeline } from '../components/charts'
import { Drivers, SunDisk, Watchlist } from '../components/panels'
import { Status } from '../components/Readings'

function Measurements({ forecast }) {
  const items = [
    [Activity, 'GOES X-ray intensity', forecast?.flux_class, forecast ? forecast.flux_now.toExponential(2) + ' W/m²' : '0.1–0.8 nm passband'],
    [ScanLine, 'Active regions', forecast?.srs_issued ? forecast.regions.length : null, forecast?.srs_issued ? 'NOAA SRS · ' + utc(forecast.srs_issued) : 'NOAA Solar Region Summary'],
    [RadioTower, 'NOAA daily outlook', pct(forecast?.noaa?.m_today), 'Chance of M-class flares'],
  ]
  return <dl className="measurement-strip">
    {items.map(([Icon, label, value, detail]) => <div key={label}>
      <dt><Icon size={17} aria-hidden="true" />{label}</dt>
      <dd><strong>{value ?? '—'}</strong><span>{detail}</span></dd>
    </div>)}
  </dl>
}

function FluxReadings({ forecast, hours }) {
  const flux = useApi('/api/flux?hours=' + hours, 60_000)
  const series = flux.data
  const flares = useMemo(() => forecast?.recent_flares.filter(f =>
    f.flux >= 1e-5 && f.peak >= series?.t[0] && f.peak <= series?.t.at(-1)) ?? [], [forecast, series])
  if (!series?.t.length) return <p className="chart-feedback" role="status">
    {flux.error ? <>GOES data unavailable. <button onClick={flux.reload}>Retry</button></> : 'Waiting for GOES X-ray observations…'}
  </p>
  return <>
    <FluxChart t={series.t} xrsb={series.xrsb} xrsa={series.xrsa} flares={flares} height={280} />
    <p className="chart-caption">{flux.error ? 'Last available reading' : 'Last plotted reading'} · {utc(series.t.at(-1))}</p>
  </>
}

function XrayChart({ forecast }) {
  const [hours, select] = useState(24)
  return <section className="pane xray-panel">
    <div className="chart-heading">
      <div><h2>Solar X-ray flux</h2><p>NOAA SWPC · GOES primary satellite</p></div>
      <div className="segmented" role="group" aria-label="Flux chart period">
        {[24, 72].map(value => <button key={value} type="button" aria-pressed={hours === value} onClick={() => select(value)}>{value} h</button>)}
      </div>
    </div>
    <FluxReadings key={hours} forecast={forecast} hours={hours} />
  </section>
}

export default function Live({ now, mode, model }) {
  const forecast = now.data
  const [historyOpen, setHistoryOpen] = useState(false)
  return <div className="console-page">
    <header className="page-heading split-heading">
      <div>
        <div className="eyebrow">HelioSentry / solar monitoring</div>
        <h1>Live intelligence</h1>
        <p className="study-intro">Track solar activity and see which observations shape the next 24-hour flare forecast.</p>
      </div>
      <a className="subtle-link" href="#impact">View Earth impact <ArrowUpRight size={16} aria-hidden="true" /></a>
    </header>
    <Status now={now} mode={mode} />
    <div className="forecast-grid">
      <section className="pane forecast-panel">
        <div className="label">24-hour flare outlook</div>
        {forecast ? <Gauge p={forecast.probability} level={forecast.level} size={200} /> :
          <div className="empty-gauge" aria-label="Probability unavailable">—</div>}
        <div>
          <h2>M-class or stronger</h2>
          <p>Chance that at least one M- or X-class flare peaks within the forecast window.</p>
        </div>
        <dl className="forecast-times">
          <div><dt>Issued</dt><dd>{utc(forecast?.issued)}</dd></div>
          <div><dt>Valid through</dt><dd>{utc(forecast?.valid_until)}</dd></div>
        </dl>
      </section>
      <XrayChart forecast={forecast} />
    </div>
    <Measurements forecast={forecast} />
    <div className="forecast-grid">
      <section className="pane">
        <h2>Why this forecast?</h2>
        {forecast?.drivers?.length ? <>
          <p className="section-intro">The readings with the largest influence on the model at {utc(forecast.issued, false)}.</p>
          <Drivers drivers={forecast.drivers} />
        </> : <p role="status">Model explanations are currently unavailable.</p>}
        <a className="subtle-link" href="#method">Learn how the model works <ArrowUpRight size={15} aria-hidden="true" /></a>
      </section>
      <section className="pane">
        <h2>Active-region watchlist</h2>
        <p className="section-intro">{forecast?.srs_issued ? 'NOAA Solar Region Summary · ' + utc(forecast.srs_issued) : 'Waiting for a NOAA region report.'}</p>
        {forecast?.srs_issued && <div className="watchlist-layout">
          {forecast.regions.length > 0 && <SunDisk regions={forecast.regions} size={160} />}
          <Watchlist regions={forecast.regions} />
        </div>}
        <a className="subtle-link" href="#explorer">Open Solar Explorer <ArrowUpRight size={15} aria-hidden="true" /></a>
      </section>
    </div>
    <details className="pane history-panel" onToggle={e => setHistoryOpen(e.currentTarget.open)}>
      <summary>Forecast details and 30-day track record</summary>
      {historyOpen && <History forecast={forecast} model={model} />}
    </details>
  </div>
}

function History({ forecast, model }) {
  const history = useApi('/api/history?days=30', 300_000)
  const archived = history.data?.archive
  return <div className="mt-4 space-y-4">
    {forecast && <dl className="ledger">
      <div><dt>24-hour peak X-ray intensity</dt><dd>{fluxClass(forecast.flux_max_24h)}</dd></div>
      <div><dt>Model alert threshold at issue time</dt><dd>{pct(forecast.threshold, 1)}</dd></div>
      <div><dt>Model alert</dt><dd>{forecast.alert ? 'Triggered' : 'Below threshold'}</dd></div>
      <div><dt>Model run</dt><dd title={model?.mlflow_run_id}>{model?.mlflow_run_id?.slice(0, 12) ?? '—'}</dd></div>
      <div><dt>Validated forecast uncertainty interval</dt><dd>Unavailable</dd></div>
    </dl>}
    <Card title="Archived hourly forecasts and observed flares">
      {archived ? <ProbTimeline t={archived.t} p={archived.p} baseline={archived.persistence} events={history.data.m_flares} /> :
        <Loading what="forecast history" error={history.error} />}
    </Card>
  </div>
}
