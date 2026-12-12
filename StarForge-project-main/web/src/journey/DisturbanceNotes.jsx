const source = 'https://svs.gsfc.nasa.gov/3999/'

const notes = [
  ['flare', 'Solar Flare', 'A bright burst of electromagnetic radiation near the surface.'],
  ['prominence', 'Solar Prominence', 'Dense plasma suspended in the corona by magnetic fields.'],
  ['cme', 'Coronal Mass Ejection', 'An expanding cloud of plasma carrying a magnetic field.'],
  ['particles', 'Solar Energetic Particles', 'Fast charged particles guided by interplanetary magnetic fields.'],
  ['space', 'Interplanetary Space', 'The solar wind and its magnetic field fill the space between planets.'],
]

export function DisturbanceLabels() {
  return <div className="disturbance-labels" aria-hidden="true">
    {notes.map(([id, title, text]) => <div key={id} data-disturbance-note={id} hidden>
      <strong>{title}</strong><span>{text}</span>
    </div>)}
  </div>
}

export function EruptionReference() {
  return <figure className="eruption-reference">
    <a href={source} target="_blank" rel="noreferrer">
      <img src="/sdo-filament-2012.png" alt="Colorized extreme ultraviolet image of the Sun with an erupting filament at its lower left limb"
        width="320" height="180" loading="lazy" decoding="async" />
    </a>
    <figcaption><strong>Observed filament eruption</strong><br />
      31 August 2012 · AIA 304 Å<br />
      <a href={source} target="_blank" rel="noreferrer">NASA SDO and Goddard SVS ↗</a>
    </figcaption>
  </figure>
}
