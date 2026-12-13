import { useState } from 'react'
import { Card } from './ui'

const stages = [
  ['Observations', 'Current model', 'NOAA supplies GOES X-ray measurements, flare reports and daily summaries of sunspot groups. Historical observations come from NCEI.'],
  ['Alignment', 'Current model', 'The Python pipeline aligns observations and report availability to each forecast time. Offline and live forecasts share feature engineering.'],
  ['X-ray & time history', 'Current model', 'Recent flux, changes in background X-ray activity and counts of past flares describe how active the Sun has been.'],
  ['Magnetic & region inputs', 'Current model and research', 'HelioSentry uses NOAA magnetic classifications and historical class rates. Vector magnetograms could add measured magnetic flux, field gradients and shear once matched to region IDs and issue times.'],
  ['Solar images', 'Research', 'AIA images and HMI magnetograms can be viewed in Solar Explorer. An image model would require time-aligned training images and chronological validation.'],
  ['Model fusion', 'Current model', 'Monotone LightGBM and logistic regression each estimate the chance of an M-class or stronger flare. The service averages their raw probabilities.'],
  ['Calibration & uncertainty', 'Current model and research', 'Isotonic calibration adjusts the average using earlier forecast outcomes. The performance page shows how well forecasts matched outcomes over the evaluation period. Per-forecast uncertainty intervals are unavailable.'],
  ['24-hour forecast', 'Current model', 'FastAPI serves the calibrated probability, issue time and model drivers. React polls the API and identifies cached and expired readings.'],
]

export default function Pipeline() {
  const [selected, select] = useState(0)
  const [title, role, description] = stages[selected]
  return <Card title="Forecast architecture">
    <div className="tools" role="group" aria-label="Pipeline stages">
      {stages.map(([name], i) => <button key={name} type="button" aria-pressed={selected === i} onClick={() => select(i)}>{name}</button>)}
    </div>
    <div className="mt-4" aria-live="polite">
      <div className="label">{role}</div>
      <h3 className="mt-1 text-lg font-semibold">{title}</h3>
      <p className="mt-1 text-muted">{description}</p>
    </div>
  </Card>
}
