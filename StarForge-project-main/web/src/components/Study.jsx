import { useState } from 'react'

// Mount plots after disclosure so Plotly can measure the available width.
export default function Study({ title, summary, overview, evidence, children }) {
  const [open, setOpen] = useState(false)
  return <div className="study">
    <h1>{title}</h1>
    {overview || <p className="study-intro">{summary}</p>}
    <details className="science-more" onToggle={event=>setOpen(event.currentTarget.open)}>
      <summary>Explore the technical evidence</summary>
      {open && <div className="space-y-5">
        <dl className="card">
          {evidence.map(([term, meaning]) => <div key={term}>
            <dt>{term}</dt>
            <dd>{meaning}</dd>
          </div>)}
        </dl>
        {children}
      </div>}
    </details>
  </div>
}
