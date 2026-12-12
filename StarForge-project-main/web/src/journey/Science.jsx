import { useState } from 'react'
import { motion } from 'framer-motion'
import { pct, utc } from '../api'

const stages = {
  noaa: ['NOAA data', 'GOES X-ray flux, recent flare reports, and NOAA active-region summaries supply the observations.'],
  features: ['Feature engineering', 'Observations are aligned to the forecast issue time. The model looks at flux levels and trends, recent flares, and properties of active regions.'],
  lightgbm: ['LightGBM', 'The monotone boosted-tree model learns nonlinear relationships among the input features.'],
  logistic: ['Logistic regression', 'A linear model independently estimates the probability from the same prepared inputs.'],
  mean: ['Ensemble mean', 'The two models run in parallel. HelioSentry averages their probabilities before calibration.'],
  iso: ['Isotonic calibration', 'A monotonic calibration maps the ensemble estimate to a probability using earlier forecast outcomes.'],
  forecast: ['Flare probability', 'The result is the chance of at least one M-class or stronger flare in the next 24 hours.'],
}

export function PredictionFlow({ model }) {
  const [key, setKey] = useState('noaa')
  return <div className="prediction-flow">
    <motion.div className="engine-map" initial={{ opacity: .45 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
      <svg className="engine-edges" viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden="true">
        <path d="M170 130 H215 M350 130 C375 130 367 55 411 55 M350 130 C375 130 367 205 411 205 M572 55 C600 55 592 130 635 130 M572 205 C600 205 592 130 635 130 M732 130 H770 M875 130 H904" />
        <path className="engine-stream" d="M170 130 H215 M350 130 C375 130 367 55 411 55 M350 130 C375 130 367 205 411 205 M572 55 C600 55 592 130 635 130 M572 205 C600 205 592 130 635 130 M732 130 H770 M875 130 H904" />
      </svg>
      {Object.entries(stages).map(([id, [name]]) =>
        <button type="button" key={id} data-node={id} aria-pressed={key === id} onClick={() => setKey(id)}>{name}</button>)}
    </motion.div>
    <div className="engine-detail" aria-live="polite">
      <h3>{stages[key][0]}</h3><p>{stages[key][1]}</p>
      {model?.n_features && <small>{model.n_features} model inputs · {model.horizon_h}-hour forecast horizon</small>}
    </div>
  </div>
}

export function Attribution({ forecast, mode }) {
  const [feature, setFeature] = useState('')
  const drivers = (forecast?.drivers ?? []).filter(row => Number.isFinite(row.impact))
  const selected = drivers.find(row => row.feature === feature) ?? drivers[0]
  const max = Math.max(...drivers.map(row => Math.abs(row.impact)), .01)
  return <div className="shap-experience">
    <div className="shap-forecast">
      <span className="journey-kicker">{mode === 'live' ? 'Current forecast' : forecast ? 'Last available forecast' : 'Forecast unavailable'}</span>
      <strong>{pct(forecast?.probability, 1)}</strong>
      <p>M-class or stronger · 24 hours</p>
      {forecast && <time dateTime={forecast.issued}>{utc(forecast.issued)}</time>}
    </div>
    <div className="shap-graph">
      {selected ? <>
        <div className="shap-axis"><span>Lower score</span><span>Higher score</span></div>
        {drivers.map(row => <button key={row.feature} type="button" aria-pressed={row === selected}
          onClick={() => setFeature(row.feature)} className="shap-row">
          <span>{row.label}</span>
          <span className="shap-track" aria-hidden="true"><i className={row.impact < 0 ? 'negative' : 'positive'}
            style={{ width: (Math.abs(row.impact) / max * 48) + '%' }} /></span>
          <span>{row.impact > 0 ? '+' : ''}{row.impact.toFixed(3)}</span>
        </button>)}
        <p className="shap-selected" aria-live="polite"><strong>{selected.label}</strong> · {selected.text}</p>
      </> : <p role="status">SHAP contributions appear when a forecast with explanations is available.</p>}
      <p className="journey-note">Signed contributions are averaged across models on the log-odds scale. The final probability is calibrated separately.</p>
    </div>
  </div>
}
