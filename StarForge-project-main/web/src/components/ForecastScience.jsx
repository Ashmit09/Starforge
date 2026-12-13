import { utc } from '../api'
import './forecastScience.css'

const valid = value => Number.isFinite(value) && value >= 0 && value <= 1
const percent = value => (100 * value).toFixed(1) + '%'
const estimate = value => (100 * value).toFixed(2) + '%'
const score = value => value.toFixed(4)

export function ForecastMath({snapshot}) {
  const {lightgbm, logistic, raw} = snapshot?.inference ?? {}
  const available = [lightgbm, logistic, raw, snapshot?.probability].every(valid)
  return <div className="science-math">
    <div>
      <h3>1. Combine two estimates</h3>
      <p>LightGBM learns combinations of signals. Logistic regression weights each input. Each model gets half the vote.</p>
      <code>Raw probability = (LightGBM + logistic regression) / 2</code>
    </div>
    <div>
      <h3>2. Calibrate against past events</h3>
      <p>Isotonic regression maps the average to observed flare rates in held-out examples. Several raw scores can map to the same probability.</p>
      <code>Forecast = calibration(raw probability)</code>
    </div>
    {available && <div className="science-trace">
      <p>{snapshot.stale ? 'Cached forecast' : 'Forecast issued'} · {utc(snapshot.issued)} · rounded values</p>
      <code>({estimate(lightgbm)} + {estimate(logistic)}) / 2 ≈ {estimate(raw)} → {estimate(snapshot.probability)} after calibration</code>
    </div>}
  </div>
}

export default function ForecastScience({skill, comparison}) {
  const daily = Boolean(comparison)
  const models = comparison ?? skill?.models
  const h = models?.HelioSentry
  const b = models?.[daily ? 'NOAA SWPC' : 'Persistence']
  const baseline = daily ? 'NOAA SWPC' : 'Persistence'
  const n = daily ? comparison.n_days : skill?.n_test_hours
  const dates = daily ? comparison.years : skill?.test_period?.map(t => t.slice(0,10))
  if (!valid(h?.Brier) || !valid(b?.Brier) || !n || h.n !== n || b.n !== n || !dates?.length)
    return <p role="status">A matched comparison is unavailable.</p>
  const skillScore = b.Brier > 0 ? 1 - h.Brier / b.Brier : null
  const interval = skill?.ci95?.BSS_persistence
  const cutoff = comparison?.['HelioSentry (22:00 cut-off)']?.Brier
  const direction = skillScore > 0 ? 'lower' : skillScore < 0 ? 'higher' : 'unchanged'
  return <section className="science-result" aria-label="Historical forecast comparison">
    <p className="science-period">Retrospective test　/　{dates.join(' – ')}　/　{n.toLocaleString('en')} {daily ? 'matched days' : 'overlapping 24-hour windows, issued hourly'}</p>
    <div className="science-pair">
      <div>
        {skillScore !== null ? <>
          <strong>{percent(Math.abs(skillScore))}</strong>
          <h2>{direction} probability error {skillScore === 0 ? 'vs.' : 'than'} {baseline}</h2>
        </> : <h2>Relative improvement unavailable</h2>}
        <p>{daily ? 'We compared NOAA’s daily M-class forecast with HelioSentry using observed M-class or stronger flare peaks.' :
          'Persistence checks whether an M-class or stronger flare peaked in the past 24 hours. For the next 24 hours, it uses the historical flare rate after days with the same answer.'}</p>
      </div>
      <figure>
        <figcaption>Brier score <span>Lower is better</span></figcaption>
        {[[baseline,b.Brier],['HelioSentry',h.Brier]].map(([name,value]) =>
          <div key={name} className="science-bar">
            <div>{name}<b>{score(value)}</b></div>
            <div aria-hidden="true"><i style={{width:100*value/(Math.max(b.Brier,h.Brier)||1)+'%'}}/></div>
          </div>)}
        {skillScore !== null && <code>1 − ({score(h.Brier)} / {score(b.Brier)}) ≈ {percent(skillScore)}</code>}
      </figure>
    </div>
    <p className="science-note">{daily ? <>HelioSentry had two extra hours of observations in this comparison.{valid(cutoff) && <> With NOAA’s 22:00 UTC cutoff, HelioSentry scored {score(cutoff)}.</>}</> :
      <>{interval?.length === 2 && interval.every(Number.isFinite) && <>95% confidence interval for Brier skill: {percent(interval[0])} to {percent(interval[1])}. </>}
      {skill?.gate?.tss_vs_persistence === 'tied' && <>Yes/no alert skill was statistically tied.</>}</>}</p>
    <details className="science-more">
      <summary>How we calculate the scores</summary>
      <div className="science-math">
        <div><h3>Score each probability</h3>
          <p>Use the forecast probability p between 0 and 1. Set y to 1 if an M-class or stronger flare peaked in the next 24 hours, otherwise 0. Average the squared differences.</p>
          <code>Brier score = Σ(p − y)² / N</code>
          <p>N is the number of forecasts. A perfect score is zero.</p>
        </div>
        <div><h3>Compare with {baseline}</h3>
          <p>Divide the model’s error by the baseline error and subtract from one. Positive skill means less error. We use unrounded scores.</p>
          <code>Brier skill = 1 − model error / baseline error</code>
          {!daily && <p>The interval uses 1,000 resamples of 27-day blocks to keep neighbouring observations together.</p>}
        </div>
        {[h.ROC_AUC,b.ROC_AUC,h.TSS,b.TSS].every(Number.isFinite) && <>
          <div><h3>Ranking · ROC AUC</h3><p>How often does a flare window rank above a quiet one? Higher is better. This measures ranking, not percentage accuracy.</p>
            <code>HelioSentry {score(h.ROC_AUC)} · {baseline} {score(b.ROC_AUC)}</code></div>
          <div><h3>Yes/no alerts · True Skill Statistic</h3><p>Subtract the fraction of quiet windows with false alerts from the fraction of event windows correctly flagged.</p>
            <code>HelioSentry {score(h.TSS)} · {baseline} {score(b.TSS)}</code></div>
        </>}
      </div>
      <a href={daily?'/api/compare':'/api/skill'} target="_blank" rel="noreferrer">View evaluation data ↗</a>
    </details>
  </section>
}
