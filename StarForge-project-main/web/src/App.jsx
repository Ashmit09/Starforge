import { useEffect, useState } from 'react'
import Live from './pages/Live'
import Skill from './pages/Skill'
import Compare from './pages/Compare'
import Replay from './pages/Replay'
import Method from './pages/Method'
import { useApi } from './api'
import './briefing.css'

const tabs = [
  ['live', 'Overview', Live],
  ['replay', 'Storm replay', Replay],
  ['skill', 'Performance', Skill],
  ['noaa', 'NOAA comparison', Compare],
  ['method', 'How it works', Method],
]

export default function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    function navigate() { setHash(location.hash); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const [tab,,Page] = tabs.find(([id]) => id === hash.slice(1)) || tabs[0]
  const health = useApi('/api/health', 30000)
  const forecast = useApi('/api/now', 60000)
  const s = forecast.data
  const expired = s && Date.parse(s.valid_until) <= Date.now()
  const paused = forecast.error || health.error || health.data?.error || health.data?.stale ||
    s?.stale || !health.data?.ok || Date.now() - Date.parse(s?.issued) > 15*60000
  const status = expired ? 'Forecast expired' : !s && !forecast.error ? 'Connecting' :
    paused ? (s ? 'Updates paused' : 'Offline') : 'Live · NOAA data'
  return <div className="shell">
    <header className="topline">
      <div className="brand">HelioSentry</div>
      <nav className="navlinks" aria-label="Dashboard">
        {tabs.map(([id,label])=><a key={id} aria-current={id===tab?'page':undefined} href={'#'+id}>{label}</a>)}
      </nav>
      <span role="status" className={'source '+(tab!=='replay' && s && !expired && !paused?'fresh':'')}>{tab==='replay'?'Historical replay':status}</span>
    </header>
    <main><Page now={forecast} mode={expired?'expired':paused?'cached':'live'} /></main>
    <footer>Experimental forecast · NOAA GOES and sunspot data · Follow official warnings. &nbsp;
      <a href="/HelioSentry.html">Offline demo →</a></footer>
  </div>
}
