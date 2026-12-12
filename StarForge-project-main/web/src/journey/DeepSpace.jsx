import './deepSpace.css'

const chapters = [
  {
    label: 'Deep space', start: 0, focus: .204, heading: <>Beyond <br />Earth.</>,
    kicker: 'A wider sky',
    text: 'In the foreground, fragments of rock orbit the Sun. Far beyond them, the light of distant galaxies crosses intergalactic space.',
    alt: 'Earth recedes against a spiral galaxy and a field of stars.',
  },
  {
    label: 'Meteoroid', start: .295, focus: .446, heading: 'Meteoroid.',
    kicker: 'In space',
    text: 'A meteoroid is a small piece of rock or metal moving through space. Many are fragments of asteroids or debris left by comets.',
    alt: 'Sunlight grazes the pitted surface of a tumbling fragment in space.',
  },
  {
    label: 'Meteor', start: .553, focus: .682, heading: 'Meteor.',
    kicker: 'In the atmosphere',
    text: 'As a meteoroid rushes into the atmosphere, it heats the air and sheds material. Glowing gas and vapor trace a brief streak of light called a meteor, or shooting star.',
    alt: 'A luminous streak tapers behind the incoming fragment above Earth’s curved horizon.',
  },
  {
    label: 'Meteorite', start: .767, focus: .856, heading: 'Meteorite.',
    kicker: 'On the ground',
    text: 'Most small fragments vaporize. Any piece that survives the passage and reaches the ground is a meteorite.',
    alt: 'A dark, solid remnant rests among smaller stones on the ground.',
  },
  {
    label: 'Origins', start: .94, focus: .995, heading: <>A separate <br />story.</>,
    kicker: 'Astronomy and space weather',
    text: 'Solar flares, coronal mass ejections and geomagnetic storms do not cause meteors. HelioSentry’s flare forecast uses solar observations and excludes meteor activity.',
    alt: 'Earth under a quiet star field.',
  },
]

function seek(event, progress) {
  const section = event.currentTarget.closest('section')
  const top = window.scrollY + section.getBoundingClientRect().top
  const travel = section.offsetHeight - section.firstElementChild.offsetHeight
  window.scrollTo({ top: top + travel * progress, behavior: 'smooth' })
}

export function DeepSpace({ rendering }) {
  return <section id="deep-space" className="deep-space" data-flight data-animated={rendering}
    tabIndex={-1} aria-label="Deep space and shooting stars">
    <div className="cosmos-view">
      <div className="cosmos-note">Astronomy <span>·</span> Illustration <span>·</span> Not to scale</div>
      <div className="cosmos-copy">
        {chapters.map(({label, start, kicker, heading, text, alt}, index) => <div key={label} data-space-stop={start}>
          {!rendering && <img src="/deep-space.webp" width="776" height="520" loading="lazy"
            alt={alt} style={{ objectPosition: 'center ' + index*25 + '%' }} />}
          <p className="journey-kicker">{kicker}</p>
          <h2>{heading}</h2>
          <p className="cosmos-text">{text}</p>
          {index === 4 && <a href="https://science.nasa.gov/solar-system/meteors-meteorites/"
            target="_blank" rel="noreferrer">NASA’s guide to meteors ↗</a>}
        </div>)}
      </div>
      <span className="cosmos-label" aria-hidden="true" hidden />
      <nav aria-label="Astronomy scenes">
        {chapters.map(({label, focus}) => <button key={label} type="button" data-space-button
          disabled={!rendering} onClick={event => seek(event,focus)}>{label}</button>)}
      </nav>
    </div>
  </section>
}
