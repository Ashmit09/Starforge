import { useState } from 'react'

// Mount plots after disclosure so Plotly can measure the available width.
export default function Study({ title, summary, evidence, children }) {
  const [open, setOpen] = useState(false)
  return <div className="study">
    <h1>{title}</h1>
    <p className="study-intro">{summary}</p>
    <dl className="card">
      {evidence.map(([term, meaning]) => <div key={term}>
        <dt>{term}</dt>
        <dd>{meaning}</dd>
      </div>)}
    </dl>
    <details onToggle={event=>setOpen(event.currentTarget.open)}>
      <summary>Explore the technical evidence</summary>
      {open && <div className="space-y-5">{children}</div>}
    </details>
  </div>
}
