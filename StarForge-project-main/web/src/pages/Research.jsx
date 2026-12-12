import { ArrowUpRight } from 'lucide-react'
import { Card } from '../components/ui'
import quality from './bulletinQuality.json'
import {useApi,utc} from '../api'
import Pipeline from '../components/Pipeline'

const sources = [
  ['NOAA GOES X-ray flux', 'Satellite measurements used by the live forecast.', 'https://www.spaceweather.gov/products/goes-x-ray-flux'],
  ['NOAA NCEI space-weather archive', 'Historical GOES X-rays and flare records. The bundled hourly forecast archive spans 1996 through November 2026.', 'https://www.ncei.noaa.gov/products/space-weather'],
  ['USAF/NOAA Solar Region Summary', 'Daily report of sunspot groups, coordinates, areas and magnetic classes.', 'https://services.swpc.noaa.gov/text/srs.txt'],
  ['NOAA space-weather scales', 'Separate intensities for radio blackouts, solar radiation storms and geomagnetic storms.', 'https://www.spaceweather.gov/noaa-scales-explanation'],
  ['NOAA alerts, watches and warnings', 'Official advisories and issue times.', 'https://www.spaceweather.gov/products/alerts-watches-and-warnings'],
  ['NOAA forecast archive', 'Daily forecasts for the 2023–24 comparison.', 'https://doi.org/10.5281/zenodo.16620803'],
  ['NASA Solar Dynamics Observatory', 'The mission that supplies AIA and HMI observations.', 'https://science.nasa.gov/mission/sdo/'],
  ['Helioviewer API', 'Metadata and imagery for Solar Explorer and Storm Replay.', 'https://api.helioviewer.org/docs/v2/'],
  ['NASA COFFIES', 'Research on acoustic and magnetic changes before regions become visible.', 'https://science.nasa.gov/science-research/heliophysics/nasas-coffies-uses-ai-to-predict-storm-causing-active-regions-on-sun/'],
  ['NASA CCMC MagPy', 'A reference for magnetic-field features, limb effects and regional aggregation.', 'https://ccmc.gsfc.nasa.gov/models/MagPy~v4/'],
  ['SHARP near-real-time data', 'Candidate vector magnetic-field inputs and observation quality flags.', 'https://catalog.data.gov/dataset/sharp-near-real-time-data'],
  ['Multimodal flare forecasting', 'Published image-based research with a C5+ target and two-hour horizon.', 'https://doi.org/10.3847/1538-4357/ae3827'],
  ['NASA CCMC Flare Scoreboard', 'An external source of model forecasts for future comparisons.', 'https://ccmc.gsfc.nasa.gov/scoreboards/flare/'],
  ['SHAP', 'The feature attribution method used for the baseline model.', 'https://proceedings.neurips.cc/paper/2017/hash/8a20a8621978632d76c43dfd28b67767-Abstract.html'],
]

export default function Research() {
  const skill=useApi('/api/skill')
  const model=skill.data?.models?.HelioSentry
  return <div className="console-page">
    <header className="page-heading">
      <div className="eyebrow">StarForge / Software track SW-2</div>
      <h1>Research & sources</h1>
      <p className="study-intro">The observations, methods and published research behind HelioSentry.</p>
    </header>
    <Card title="Evaluation records">
      <h3>HelioSentry · 24-hour flare forecast</h3>
      <p className="text-muted">{model ? <>Held-out test · {skill.data.test_period.map(t=>t.slice(0,10)).join(' to ')} · {model.n.toLocaleString('en')} hours · ROC AUC {model.ROC_AUC.toFixed(4)} · Brier score {model.Brier.toFixed(4)}</> : skill.error?'Test results unavailable':'Loading test results…'}</p>
      <h3 className="mt-5">Adaption Labs · NOAA bulletin text</h3>
      <p className="text-muted"><a href={quality.source}>NOAA snapshot ↗</a> · {utc(quality.fetched)} · {quality.unique} distinct notices from {quality.original} records</p>
      <p>Dataset evaluation · {quality.status}{quality.scores && <> · Before {quality.scores[0]}/10 · After {quality.scores[1]}/10</>}</p>
      <p className="text-sm text-muted">Text quality is separate from flare forecast accuracy. Generated text stays out of live alerts.</p>
    </Card>
    <Pipeline />
    <Card title="Scientific references">
      <ul className="reference-grid">
        {sources.map(([title, description, url]) => <li key={title} className="reference">
          <a href={url} target="_blank" rel="noreferrer" className="font-semibold">{title} <ArrowUpRight size={15} aria-hidden="true" /></a>
          <p className="text-sm text-muted">{description}</p>
        </li>)}
      </ul>
    </Card>
  </div>
}
