import { useState } from 'react'
import { FlightConditions } from '../solar/Telemetry'
import './aviation.css'

const routes = [
  ['polar', 'Polar'],
  ['high', 'High latitude'],
  ['lower', 'Lower latitude'],
]

const sequence = [
  {
    start: 0, focus: .067, name: 'Polar flight', topic: 'High-latitude routes',
    alt: 'A passenger jet follows a polar route above the curved horizon.',
    title: <>Above the <br />Arctic.</>,
    text: 'Crossing the Arctic can shorten a flight. Beyond the reach of local radio stations, crews may rely on long-range radio and satellite navigation.',
  },
  {
    start: .16, focus: .268, name: 'HF radio', topic: 'High-frequency radio',
    alt: 'An HF path weakens as it bends through the ionosphere toward a ground station.',
    title: <>A fading <br />signal.</>,
    text: 'Earth’s magnetic field guides energetic protons toward the poles. Extra ionization in the lower ionosphere can then absorb HF signals and cut contact. Flare X-rays can disrupt HF on the sunlit side.',
  },
  {
    start: .348, focus: .474, name: 'GNSS', topic: 'Satellite navigation',
    alt: 'Satellite paths converge on the jet. A ring marks an offset position estimate.',
    title: <>A drifting <br />position.</>,
    text: 'During a geomagnetic storm, changes in the ionosphere can delay or weaken satellite signals. The estimated position may drift even when the receiver works normally.',
  },
  {
    start: .538, focus: .628, name: 'Radiation', topic: 'Solar energetic particles',
    alt: 'Particle tracks descend through the atmosphere around a passenger aircraft.',
    title: <>At cruising <br />altitude.</>,
    text: 'Some solar particle events trigger showers of secondary particles that raise radiation levels at cruising altitude. Exposure depends on event intensity, altitude, latitude and flight duration.',
  },
  {
    start: .729, focus: .86, name: 'Flight plan', topic: 'Operational decisions',
    alt: 'The aircraft turns from a polar track toward a high-latitude alternative. A third route runs farther south.',
    title: <>A different <br />course.</>,
    text: 'Crews and dispatchers may consider a route farther south, a lower altitude or a different radio frequency. Their decision depends on the advisories and conditions along the route.',
  },
]

export function Aviation({ rendering, scales }) {
  const [route, setRoute] = useState('high')

  function seek(event, progress, forwardOnly = false) {
    const section = event.currentTarget.closest('section')
    const distance = section.offsetHeight - section.firstElementChild.offsetHeight
    const top = window.scrollY + section.getBoundingClientRect().top + distance * progress
    if (!forwardOnly || top > window.scrollY) window.scrollTo({ top, behavior: 'smooth' })
  }

  return <section className="aviation" data-animated={rendering} data-route={route} id="aviation" data-flight
    tabIndex={-1} aria-label="Space weather and aviation">
    <div className="aviation-view">
      <div className="aviation-caption">Aviation simulation <span>·</span> Scale exaggerated
        <FlightConditions scales={scales} />
      </div>
      <div className="aviation-copy">
        {sequence.map(({ name, topic, title, text, alt }, i) => <div data-air-copy key={name}>
          {!rendering && <img src="/aviation.webp" width="776" height="520" loading="lazy"
            alt={alt} style={{ objectPosition: 'center ' + (i * 25) + '%' }} />}
          <p className="journey-kicker">{topic}</p>
          <h2>{title}</h2>
          <p className="aviation-text">{text}</p>
          {i === 4 && <div className="flight-legend" role="group" aria-label="Compare simulated routes">
            {routes.map(([id, label]) => rendering
              ? <button type="button" key={id} aria-pressed={route === id} onClick={event => {
                  setRoute(id)
                  seek(event, .89, true)
                }}>{label}</button>
              : <span key={id}>{label}</span>)}
          </div>}
        </div>)}
      </div>
      <span data-air-label hidden aria-hidden="true" />
      <nav className="aviation-nav" aria-label="Aviation scenes">
        {sequence.map(({ name, start, focus }) => <button type="button" key={name} data-air-stop={start}
          disabled={!rendering} onClick={event => seek(event, focus)}>{name}</button>)}
      </nav>
    </div>
  </section>
}
